export function createModel(dataset) {
  const DAY = dataset.account.days, OPEN = dataset.account.openingCents, FLOOR = dataset.account.floorCents, FRIDAY = 4;
  const obligations = dataset.account.obligations, rows = dataset.invoices, stream = dataset.events;
  const reasons = {
   FUNDS:['Insufficient funds','Confirm the recorded reason and review the invoice with the account owner.'],
   MANDATE:['Mandate reference mismatch','Compare the invoice reference with the synthetic mandate record.'],
   RETURN:['Returned after settlement','Reconcile the original settlement with the later return.'],
   UNMAPPED:['Reason unconfirmed','Request the missing reason from collections operations.']
  };
  function order(a,b){return a.day-b.day||a.time.localeCompare(b.time)||a.id.localeCompare(b.id)}
  function add(events,e){if(events.some(x=>x.id===e.id))return events;return [...events,e].sort(order)}
  function status(row,events,day=5){
   let state='Expected', last=null;
   for(const e of events.filter(x=>x.invoice===row.id&&x.day<=day).sort(order)){
     if(state==='Review'||e.currency!=='EUR'||!(state==='Expected'&&['Settled','Rejected'].includes(e.type)||state==='Settled'&&e.type==='Returned'))return {state:'Review',last:e};
     state=e.type; last=e;
   }
   return {state,last};
  }
  function ledger(events){return rows.map(r=>({...r,...status(r,events)}))}
  function exceptions(events){return ledger(events).filter(r=>['Rejected','Returned'].includes(r.state))}
  function lost(events){return exceptions(events).reduce((n,r)=>n+r.cents,0)}
  function cash(events,day){
   return OPEN+rows.reduce((n,r)=>{const {state}=status(r,events,day);
   return n+((state==='Expected'&&r.day<=day||state==='Settled')?r.cents:0)},0)
   -obligations.filter(o=>o.day<=day).reduce((n,o)=>n+o.cents,0);
  }
  function recovery(events,amount,day){
   if(!Number.isSafeInteger(amount)||amount<0||amount>lost(events)||![3,4,5].includes(day))throw new RangeError('Choose a recovery within the failed collections and an available date.');
   return {amount,day};
  }
  const training={
   cash:['cash balance today closing projection friday position','why did the cash position change','how much money after payroll and suppliers','explain operating buffer shortfall floor breach','can we cover payroll how far below threshold'],
   invoices:['which invoices failed name affected customers','list failed collections and returns','show me exception amounts and reasons','who owes us money which debtors','which collection was returned after settlement'],
   recovery:['what if money arrives on thursday monday friday','how would recovery affect the projection','test hypothetical timing of recovered amount','what happens if they pay late next week','does delayed recovery improve friday'],
   review:['what evidence is missing unknown reason','which case needs review or investigation','explain unconfirmed reason unresolved evidence','what should operations follow up next','can you explain the unmapped reason']
  };
  const tokens=s=>Array.from(new Set(s.toLowerCase().match(/[a-z]+/g)||[])).filter(w=>!['the','a','to','of','me','on','in','do','is','what','how','would','and','can','we','us','they','you','which','show','why','much','if','did','does','it','my','i','an','for','be'].includes(w));
  const vocabulary=new Set(), counts={};
  for(const [intent,samples] of Object.entries(training)){
   let freq={},total=0;
   for(const s of samples)for(const token of tokens(s)){vocabulary.add(token);freq[token]=(freq[token]||0)+1;total++}
   counts[intent]={freq,total};
  }
  function intentOf(question){
   const words=tokens(question).filter(w=>vocabulary.has(w));if(!words.length)return 'unknown';
   const ranked=Object.entries(counts).map(([name,{freq,total}])=>[name,words.reduce((n,w)=>n+Math.log(((freq[w]||0)+1)/(total+vocabulary.size)),0)]).sort((a,b)=>b[1]-a[1]);
   return ranked[0][1]-ranked[1][1]<0.46?'unknown':ranked[0][0];
  }

  return { DAY, OPEN, FLOOR, FRIDAY, obligations, rows, stream, reasons, add, status, ledger, exceptions, lost, cash, recovery, intentOf };
}
