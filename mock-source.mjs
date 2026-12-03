import http from 'node:http';
import { feeds, fixture } from './lib/sources.mjs';
const port = Number(process.env.MOCK_PORT ?? 4180);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid MOCK_PORT');
const server=http.createServer(async (req,res)=>{
  const name=feeds.find(n=>req.url==='/v1/'+n);
  if (!name || req.method!=='GET') {res.writeHead(404).end();return}
  try {res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(await fixture(name)))}
  catch {res.destroy()}
});
server.listen(port,'127.0.0.1',()=>console.log('Synthetic source listening on '+port));
