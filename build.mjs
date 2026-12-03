import fs from 'node:fs/promises';
import { loadDataset } from './lib/sources.mjs';
const read = name => fs.readFile(new URL(name,import.meta.url),'utf8');
const [page,css,domain,ui,dataset] = await Promise.all([
  read('src/page.html'),read('src/style.css'),read('src/domain.mjs'),read('src/ui.js'),loadDataset({mode:'fixture'})
]);
const bindings='DAY,OPEN,FLOOR,FRIDAY,obligations,rows,stream,reasons,add,status,ledger,exceptions,lost,cash,recovery,intentOf';
const script=domain.replace('export function createModel','function createModel')+'\nconst {'+bindings+'}=createModel(dataset);';
const template=page.replace('/* STYLE */',()=>css).replace('/* MODEL */',()=>script).replace('/* UI */',()=>ui);
const dir=new URL('dist/',import.meta.url);
await fs.mkdir(dir,{recursive:true});
await fs.writeFile(new URL('index.template.html',dir),template);
await fs.writeFile(new URL('index.html',dir),template.replace('/* DATA */',()=>'const hosted=false; const dataset='+JSON.stringify(dataset).replaceAll('<','\\u003c')+';'));
