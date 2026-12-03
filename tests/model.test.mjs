import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const dataset = Object.fromEntries(['account','invoices','events'].map(key => [key,JSON.parse(fs.readFileSync(new URL('../fixtures/'+key+'.json',import.meta.url))).payload]));
import { createModel } from '../src/domain.mjs';
const ctx=vm.createContext(createModel(dataset));

const run=code=>vm.runInContext(code,ctx);
const cases=[
 ['baseline Friday cash','cash([],4)',7000000],
 ['ten synthetic invoices','rows.length',10],
 ['original invoice total','rows.reduce((n,r)=>n+r.cents,0)',5000000],
 ['six settled collections',"ledger(stream).filter(r=>r.state==='Settled').length",6],
 ['four affected collections','exceptions(stream).length',4],
 ['failed receipts total','lost(stream)',1600000],
 ['cash after exceptions','cash(stream,4)',5400000],
 ['late return keeps earlier settlement',"status(rows[8],stream,1).state",'Settled'],
 ['return reverses the previous credit',"status(rows[8],stream,2).state",'Returned'],
 ['duplicate cannot change cash','cash(add(stream,stream[8]),4)',5400000],
 ['duplicate cannot extend ledger','add(stream,stream[8]).length',11],
 ['out-of-order arrival gives same result','cash([...stream].reverse(),4)',5400000],
 ['unmapped reason remains unresolved',"reasons[ledger(stream)[9].last.reason][0]",'Reason unconfirmed'],
 ['conflicting record needs review',"status(rows[0],add(stream,{...stream[0],id:'EV-044',type:'Rejected',day:3})).state",'Review'],
 ['mixed currency needs review',"status(rows[0],[{...stream[0],currency:'USD'}]).state",'Review'],
 ['operating floor breach','FLOOR-cash(stream,4)',600000],
 ['Thursday scenario','cash(stream,4)+(recovery(stream,800000,3).day<=4?800000:0)',6200000],
 ['Monday scenario','cash(stream,4)+(recovery(stream,800000,5).day<=4?800000:0)',5400000],
 ['missing-reason intent',"intentOf('Which case needs review?')",'review'],
 ['out-of-scope query',"intentOf('Banana piano symphony')",'unknown']
];
for(const [label,expression,expected] of cases)test(label,()=>assert.equal(run(expression),expected));
for(const [label,amount,date] of [['excess amount',1600001,3],['negative amount',-1,3],['fraction of cent',10.5,3],['invalid arrival',100,0]])test(label,()=>assert.throws(()=>run('recovery(stream,'+amount+','+date+')')));
