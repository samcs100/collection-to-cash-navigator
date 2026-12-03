import http from 'node:http';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './lib/config.mjs';
import { loadDataset } from './lib/sources.mjs';
import { createModel } from './src/domain.mjs';

const settings=config();
const data=await loadDataset(settings);
const model=createModel(data);
const template=await readFile(new URL('dist/index.template.html',import.meta.url),'utf8');
const page=template.replace('/* DATA */',()=>'const hosted=true; const dataset='+JSON.stringify(data).replaceAll('<','\\u003c')+';');
const hashes=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'");
const policy="default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
await mkdir(dirname(settings.db),{recursive:true});
const db=new DatabaseSync(settings.db);
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS review(session TEXT NOT NULL, invoice TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(session,invoice)); CREATE INDEX IF NOT EXISTS review_created ON review(created)');
const insert=db.prepare('INSERT OR IGNORE INTO review VALUES(?,?,?)');
const list=db.prepare('SELECT invoice FROM review WHERE session=? AND created>=? ORDER BY invoice');
const prune=db.prepare('DELETE FROM review WHERE created<?');
const cutoff=()=>Math.floor(Date.now()/1000)-86400;
prune.run(cutoff());
const cleanup=setInterval(()=>prune.run(cutoff()),3600000).unref();
const streams=new Set();
let draining=false;
const log=(entry)=>console.log(JSON.stringify({at:new Date().toISOString(),...entry}));
const json=(res,code,payload)=>res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(payload));
function session(req) {
  return /(?:^|;\s*)navigator_session=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}
async function route(req,res) {
  const path=new URL(req.url,'http://localhost').pathname;
  const key=session(req), requestId=randomUUID();
  res.setHeader('X-Request-ID',requestId);
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',policy);
  const started=Date.now();
  res.once('finish',()=>{if(!path.startsWith('/health/'))log({requestId,method:req.method,status:res.statusCode,ms:Date.now()-started})});
  if(req.method==='GET'){
    switch(path){
      case '/health/live':return json(res,200,{live:true});
      case '/health/ready':
        db.prepare('SELECT 1').get();
        return json(res,draining?503:200,{ready:!draining,mode:settings.mode});
      case '/':case '/index.html':
        if(!key)res.setHeader('Set-Cookie','navigator_session='+randomBytes(24).toString('hex')+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400'+(settings.secureCookie?'; Secure':''));
        return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page);
      case '/api/v1/batch':return json(res,200,{schemaVersion:1,synthetic:true,batchId:'SYN-204',...data});
      case '/api/v1/projection':
        return json(res,200,{currency:'EUR',baselineCents:model.cash([],4),fridayCents:model.cash(model.stream,4),floorCents:model.FLOOR,failedCents:model.lost(model.stream)});
      case '/api/v1/reviews':
        return key?json(res,200,list.all(key,cutoff()).map(r=>r.invoice)):json(res,401,{error:'Open the dashboard to start a session'});
      case '/api/replay':case '/api/v1/replay': {
        if(draining||streams.size>=settings.limit)return json(res,503,{error:'Replay temporarily unavailable'});
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
        res.flushHeaders();streams.add(res);
        let index=0;
        const tick=setInterval(()=>{
          if(res.writableNeedDrain)return;
          res.write('data: '+JSON.stringify(model.stream[index++])+'\n\n');
          if(index===model.stream.length){clearInterval(tick);res.end()}
        },settings.interval);
        res.once('close',()=>{clearInterval(tick);streams.delete(res)});
        return;
      }
      default:return json(res,404,{error:'Unknown path'});
    }
  }
  if(req.method==='POST'&&path==='/api/v1/scenarios'){
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return json(res,415,{error:'Expected application/json'});
    let size=0;const parts=[];
    for await(const chunk of req){
      size+=chunk.length;if(size>4096)return json(res,413,{error:'Body too large'});
      parts.push(chunk);
    }
    let candidate;
    try {const input=JSON.parse(Buffer.concat(parts));candidate=model.recovery(model.stream,input.amountCents,input.arrivalDay)}
    catch {return json(res,400,{error:'Invalid recovery amount or arrival day'})}
    return json(res,200,{currency:'EUR',hypothetical:true,fridayCents:model.cash(model.stream,4)+(candidate.day<=4?candidate.amount:0)});
  }
  if(req.method==='PUT'&&path.startsWith('/api/v1/reviews/')){
    if(!key)return json(res,401,{error:'Session required'});
    if(req.headers['x-navigator-action']!=='review'||req.headers['sec-fetch-site']==='cross-site')return json(res,403,{error:'Same-origin review required'});
    const id=path.slice('/api/v1/reviews/'.length);
    if(!model.exceptions(model.stream).some(r=>r.id===id))return json(res,400,{error:'Unknown exception invoice'});
    insert.run(key,id,Math.floor(Date.now()/1000));return json(res,200,{invoice:id,reviewed:true});
  }
  return json(res,405,{error:'Unsupported operation'});
}
const server=http.createServer({requestTimeout:10000,headersTimeout:8000},(req,res)=>{
  route(req,res).catch(()=>{if(!res.headersSent)json(res,500,{error:'Request failed'});else res.destroy()});
});
server.listen(settings.port,settings.host,()=>log({event:'ready',port:settings.port,source:settings.mode}));
function shutdown(){
  if(draining)return;draining=true;clearInterval(cleanup);
  for(const stream of streams)stream.end();
  server.close(()=>{db.close();process.exit(0)});
  setTimeout(()=>server.closeAllConnections(),5000).unref();
}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
