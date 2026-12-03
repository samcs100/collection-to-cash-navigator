const $=id=>document.getElementById(id);
const money=c=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',maximumFractionDigits:c%100?2:0,minimumFractionDigits:c%100?2:0}).format(c/100);
let events=[], running=false, scenario=null, filter='all', selected=null, reviews=new Set(), timer, source, noticeTimer, lastQuestion='';
const escapeHTML=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function notify(s){clearTimeout(noticeTimer);$('notice').textContent=s;noticeTimer=setTimeout(()=>$('notice').textContent='',4000)}
function stop(){clearInterval(timer);if(source)source.close();source=null;running=false}
function reset(){stop();events=[];scenario=null;filter='all';selected=null;if(!hosted)reviews.clear();lastQuestion='';$('answer').replaceChildren();$('question').value='';$('arrival').value='3';$('amount').value='8000';if($('drawer').open)$('drawer').close();render()}
function ingest(e){events=add(events,e);render()}
function replay(){
 reset();running=true;render();let i=0;
 const finish=()=>{stop();render();notify('Replay complete · 10 collections reconciled')};
 const local=()=>{timer=setInterval(()=>{ingest(stream[i++]);if(i===stream.length)finish()},320)};
 if(!hosted){local();return}
 source=new EventSource('./api/v1/replay');source.onmessage=m=>{const e=JSON.parse(m.data);ingest(e);i++;if(i===stream.length)finish()};
 source.onerror=()=>{if(!running)return;stop();render();$('feed').textContent='Replay interrupted · start again';notify('The event service is unavailable. Replay again to retry.')};
}
function draw(){
 const w=620,h=222,x=i=>52+107*i,y=c=>15+(16000000-c)/12000000*159;
 const points=(data)=>data.map((n,i)=>x(i)+','+y(n)).join(' ');
 const plan=DAY.map((_,i)=>cash([],i)),current=DAY.map((_,i)=>cash(events,i));
 const hyp=current.map((n,i)=>n+(scenario&&i>=scenario.day?scenario.amount:0));
 const hline=(n,label)=>'<line x1="52" x2="587" y1="'+y(n)+'" y2="'+y(n)+'" stroke="#dae3e5" stroke-dasharray="2 4"/><text x="43" y="'+(y(n)+4)+'" text-anchor="end">'+label+'</text>';
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Daily cash outlook. Friday '+money(current[4])+(scenario?', scenario '+money(hyp[4]):'')+'"><g font-family="Arial,sans-serif" font-size="12" fill="#4b6267">';
 svg+='<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fdad6" stop-opacity=".62"/><stop offset="1" stop-color="#dcf3ef" stop-opacity=".12"/></linearGradient></defs>';
 svg+=[15000000,12000000,9000000,6000000].map(n=>hline(n,(n/100000)+'k')).join('');
 svg+='<polygon points="52,174 '+points(current)+' 587,174" fill="url(#shade)"/>';
 svg+='<line x1="52" x2="587" y1="'+y(FLOOR)+'" y2="'+y(FLOOR)+'" stroke="#995221" stroke-dasharray="4 5"/>';
 svg+='<polyline points="'+points(current)+'" fill="none" stroke="#007873" stroke-width="3.5" stroke-linejoin="round"/><polyline points="'+points(plan)+'" fill="none" stroke="#677e81" stroke-width="1.8" stroke-dasharray="5 5"/>';
 if(scenario)svg+='<polyline points="'+points(hyp)+'" fill="none" stroke="#5b49ae" stroke-width="2.6" stroke-dasharray="7 3"/>';
 DAY.forEach((d,i)=>{svg+='<circle cx="'+x(i)+'" cy="'+y(current[i])+'" r="'+(i===4?5:3)+'" fill="#007873" stroke="white" stroke-width="1.5"><title>'+d+' · '+money(current[i])+'</title></circle><text x="'+x(i)+'" y="198" text-anchor="middle">'+d.split(' ').slice(0,2).join(' ')+'</text>'});
 $('plot').innerHTML=svg+'</g></svg>';
}
function render(){
 const gap=lost(events),fr=cash(events,FRIDAY),exc=exceptions(events),items=ledger(events);
 $('closing').textContent=money(fr);$('margin').textContent=money(Math.abs(fr-FLOOR))+(fr>=FLOOR?' above':' below')+' operating floor';
 $('inflows').textContent=money(fr-OPEN+8000000);$('inflowDetail').textContent='Original batch '+money(5000000);
 $('risk').textContent=money(gap);$('riskDetail').textContent=exc.length+' of 10 collections affected';
 $('feed').textContent=running?'Replaying · '+events.length+' / '+stream.length+' events':events.length?'Replay complete · '+events.length+' unique events':'Ready · 10 planned collections';
 $('replay').disabled=running;$('replay').textContent=running?'Replaying…':events.length?'↻  Replay again':'▶  Replay batch';
 $('amount').disabled=$('arrival').disabled=$('apply').disabled=!gap||running;
 $('amount').max=String(gap/100);$('clear').hidden=!scenario;$('hypLegend').hidden=!scenario;
 $('whatif').textContent=scenario?money(fr+(scenario.day<=FRIDAY?scenario.amount:0)):'—';
 $('simNote').textContent=!gap?'Replay the batch to explore a recovery.':scenario?'Assumed '+money(scenario.amount)+' on '+DAY[scenario.day]+(scenario.day>FRIDAY?' · after Friday’s close.':'.'):'Available for simulation: '+money(gap)+'.';
 $('ex').textContent='Exceptions ('+exc.length+')';$('all').setAttribute('aria-pressed',String(filter==='all'));$('ex').setAttribute('aria-pressed',String(filter==='exceptions'));
 const visible=filter==='all'?items:items.filter(r=>['Returned','Rejected','Review'].includes(r.state));
 $('tbody').innerHTML=visible.map(r=>'<tr><td><b>'+r.name+'</b><span class="subid">'+r.id+'</span></td><td><span class="badge '+r.state+'">'+r.state+'</span>'+(r.last?.reason==='UNMAPPED'?' <span class="subid">Reason unconfirmed</span>':'')+'</td><td>'+money(r.cents)+'</td><td><button class="textbtn" data-invoice="'+r.id+'" aria-label="Inspect '+r.id+'">Inspect</button></td></tr>').join('')||'<tr><td colspan="4">No exceptions have arrived.</td></tr>';
 $('count').textContent=visible.length+' of 10 collections';$('dup').disabled=!events.length||running;
 draw();if(selected&&$('drawer').open)detail();if(lastQuestion)answer(lastQuestion);
}
function detail(){
 const r=ledger(events).find(r=>r.id===selected);if(!r)return;
 $('invTitle').textContent=r.id;$('review').hidden=!['Rejected','Returned','Review'].includes(r.state);
 $('review').disabled=reviews.has(r.id);$('review').textContent=reviews.has(r.id)?'Follow-up reviewed':'Mark follow-up reviewed';
 const why=reasons[r.last?.reason];let result='<p><b>'+r.name+'</b> · '+money(r.cents)+'</p><span class="badge '+r.state+'">'+r.state+'</span><h3>Event history</h3><div class="evidenceLine">Collection planned<small>Ledger · '+r.id+' · '+DAY[r.day]+'</small></div>';
 for(const e of events.filter(e=>e.invoice===selected))result+='<div class="evidenceLine">'+e.type+' · '+money(r.cents)+'<small>'+e.id+' · '+DAY[e.day]+' '+e.time+' CET</small></div>';
 if(why)result+='<h3>'+why[0]+'</h3><p>'+why[1]+'</p><small>Source: simulated event '+r.last.id+' · demo reason catalogue</small>';
 if(reviews.has(r.id))result+='<p>Follow-up marked reviewed in this session.</p>';
 $('detail').innerHTML=result;
}
function inspect(id){selected=id;detail();if(!$('drawer').open)$('drawer').showModal()}
function answer(q){
 lastQuestion=q;const intent=intentOf(q),ex=exceptions(events),fr=cash(events,4);let msg,refs=[];
 if(intent==='cash'){msg='Friday closes at '+money(fr)+', '+money(Math.abs(fr-FLOOR))+(fr>=FLOOR?' above':' below')+' the €60,000 operating floor after €80,000 of obligations. '+(ex.length?money(lost(events))+' of planned collections has failed.':'All planned collections are currently included.');refs=ex}
 else if(intent==='invoices'){msg=ex.length?ex.length+' affected invoices total '+money(lost(events))+'. Open an invoice to inspect the recorded events.':'There are no recorded collection exceptions yet.';refs=ex}
 else if(intent==='recovery'){msg=scenario?'The assumption is '+money(scenario.amount)+' on '+DAY[scenario.day]+'. Friday would close at '+money(fr+(scenario.day<=4?scenario.amount:0))+'.':'Apply a recovery amount and date in the simulator. Only money assumed to arrive by Friday changes Friday’s outlook.'}
 else if(intent==='review'){refs=ex.filter(r=>r.last.reason==='UNMAPPED');msg=refs.length?'The rejection is recorded for '+refs[0].name+', but no mapped reason was supplied. Ask operations for the reason before deciding on follow-up.':'No exception with missing reason evidence has been recorded.'}
 else msg='I can answer questions about this batch’s Friday cash, failed invoices, missing evidence and recovery timing. I could not match that question to one of those topics.';
 $('answer').innerHTML='<b>'+escapeHTML(q)+'</b><p>'+msg+'</p>'+refs.map(r=>'<button class="textbtn" data-invoice="'+r.id+'">'+r.id+' · '+r.last.id+'</button>').join('');
}
$('all').onclick=()=>{filter='all';render()};$('ex').onclick=()=>{filter='exceptions';render()};
$('reset').onclick=()=>{reset();notify('Demo reset to the original plan')};$('replay').onclick=replay;
$('dup').onclick=()=>{const before=events;ingest(events[events.length-1]);notify(before===events?'Duplicate ignored · outlook unchanged':'Event added')};
$('apply').onclick=async()=>{const val=$('amount').value.trim();try{if(!/^\d+(\.\d{1,2})?$/.test(val))throw Error('Enter a positive amount or zero, with up to two decimals.');const snapshot=events;
 const draft=recovery(events,Math.round(Number(val)*100),Number($('arrival').value));
 if(hosted){
   const response=await fetch('./api/v1/scenarios',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amountCents:draft.amount,arrivalDay:draft.day})});
   if(!response.ok)throw Error('Scenario service unavailable. Try again.');
   const result=await response.json();
   if(events!==snapshot)return;
   if(result.fridayCents!==cash(events,4)+(draft.day<=4?draft.amount:0))throw Error('Inconsistent source snapshot. Replay the batch.');
 }
 scenario=draft;render();notify('Recovery scenario applied')}catch(err){notify(err.message)}};
$('clear').onclick=()=>{scenario=null;render()};$('dismiss').onclick=()=>$('drawer').close();$('drawer').onclose=()=>{selected=null};
$('review').onclick=async()=>{
 const id=selected;
 try{
   if(hosted){
     const response=await fetch('./api/v1/reviews/'+encodeURIComponent(id),{method:'PUT',headers:{'X-Navigator-Action':'review'}});
     if(!response.ok)throw Error('Review could not be saved. Try again.');
   }
   reviews.add(id);if(selected===id)detail();
 }catch(err){notify(err.message)}
};
if(hosted)fetch('./api/v1/reviews').then(async response=>{
 if(!response.ok)throw Error();
 for(const id of await response.json())reviews.add(id);
 if(selected)detail();
}).catch(()=>notify('Review history is unavailable. Reload to retry.'));
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b?.dataset.invoice)inspect(b.dataset.invoice);if(b?.dataset.ask){$('question').value=b.dataset.ask;answer(b.dataset.ask)}});
$('askform').onsubmit=e=>{e.preventDefault();if($('question').value.trim())answer($('question').value.trim())};render();
