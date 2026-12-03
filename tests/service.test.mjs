import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { config } from '../lib/config.mjs';
import { loadDataset } from '../lib/sources.mjs';

async function freePort(){
  const tcp=net.createServer();tcp.listen(0,'127.0.0.1');await once(tcp,'listening');
  const port=tcp.address().port;await new Promise(resolve=>tcp.close(resolve));return port;
}
async function start(script, extra, readyUrl){
  const proc=spawn(process.execPath,[script],{env:{...process.env,...extra},stdio:'ignore'});
  const ended=once(proc,'exit');
  const stop=async()=>{if(proc.exitCode===null&&proc.signalCode===null)proc.kill();await ended};
  for(let attempt=0;attempt<100;attempt++){
    if(proc.exitCode!==null)throw Error(script+' stopped before readiness');
    try{if((await fetch(readyUrl)).ok)return stop}catch{}
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  await stop();throw Error(script+' readiness timed out');
}
test('configuration rejects unsafe or unsupported modes and bounds',()=>{
  for(const bad of [{SOURCE_MODE:'live'},{MOCK_SOURCE_URL:'https://example.com'},{MAX_STREAMS:'0'},{REPLAY_INTERVAL_MS:'1.1'},{COOKIE_SECURE:'yes'}])assert.throws(()=>config(bad));
});
test('HTTP adapter rejects unrecognised payloads and source outages',async t=>{
  const mock=http.createServer((req,res)=>res.end(JSON.stringify({schemaVersion:1,synthetic:true,payload:[]})));
  mock.listen(0,'127.0.0.1');await once(mock,'listening');
  const options={mode:'mock-http',base:new URL('http://127.0.0.1:'+mock.address().port)};
  await assert.rejects(loadDataset(options),/Unexpected synthetic/);
  await new Promise(resolve=>mock.close(resolve));await assert.rejects(loadDataset(options));
});
test('deployed service, streamed fixtures and durable reviews',async t=>{
  const state=await mkdtemp(join(tmpdir(),'navigator-test-'));
  const port=await freePort(), mockPort=await freePort(), base='http://127.0.0.1:'+port;
  const mockBase='http://127.0.0.1:'+mockPort;
  const stopSource=await start('mock-source.mjs',{MOCK_PORT:String(mockPort)},mockBase+'/v1/account');
  let stop;
  t.after(async()=>{if(stop)await stop();await stopSource();await rm(state,{recursive:true,force:true})});
  const options={PORT:String(port),HOST:'127.0.0.1',STATE_DIR:state,MOCK_SOURCE_URL:mockBase,SOURCE_MODE:'mock-http',REPLAY_INTERVAL_MS:'5'};
  const launch=()=>start('server.mjs',options,base+'/health/ready');stop=await launch();
  const read=async path=>(await fetch(base+path)).json();
  assert.deepEqual(await read('/health/ready'),{ready:true,mode:'mock-http'});
  const batch=await read('/api/v1/batch');assert.equal(batch.events.length,11);
  assert.equal((await read('/api/v1/projection')).fridayCents,5400000);
  const sse=await (await fetch(base+'/api/v1/replay')).text();
  assert.deepEqual(sse.trim().split('\n\n').map(s=>JSON.parse(s.slice(6))),batch.events);
  const page=await fetch(base+'/');
  assert.match(page.headers.get('content-security-policy'),/sha256-/);
  assert.match(await page.text(),/const hosted=true/);
  const cookie=page.headers.get('set-cookie').split(';')[0],headers={cookie,'X-Navigator-Action':'review'};
  const reviewPath=base+'/api/v1/reviews/INV-2410';
  assert.equal((await fetch(reviewPath,{method:'PUT'})).status,401);
  assert.equal((await fetch(reviewPath,{method:'PUT',headers:{cookie}})).status,403);
  for(let i=0;i<2;i++)assert.equal((await fetch(reviewPath,{method:'PUT',headers})).status,200);
  assert.deepEqual(await (await fetch(base+'/api/v1/reviews',{headers})).json(),['INV-2410']);
  const other=(await fetch(base+'/')).headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await fetch(base+'/api/v1/reviews',{headers:{cookie:other}})).json(),[]);
  const scenario=(amountCents,arrivalDay)=>fetch(base+'/api/v1/scenarios',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amountCents,arrivalDay})});
  assert.equal((await (await scenario(800000,3)).json()).fridayCents,6200000);
  assert.equal((await (await scenario(800000,5)).json()).fridayCents,5400000);
  assert.equal((await scenario(2000000,4)).status,400);
  await stop();stop=undefined;stop=await launch();
  assert.deepEqual(await (await fetch(base+'/api/v1/reviews',{headers})).json(),['INV-2410']);
  assert.match(await readFile('dist/index.html','utf8'),/const hosted=false/);
});
