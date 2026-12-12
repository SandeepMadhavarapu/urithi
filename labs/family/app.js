const $=id=>document.getElementById(id),F=Family;
let s=F.start();
const fmt=c=>'KSh '+(c/100).toLocaleString('en-KE',{minimumFractionDigits:c%100?2:0,maximumFractionDigits:2});
const names=id=>s.people.find(p=>p.id===id)?.name||'Unassigned';
const colors=['#93d5bb','#80baa9','#c3e9d0','#f3c36e','#b9cedf','#fbdca7'];
const labels={roster:'All relatives listed and independently checked',authority:'Authority and exact shares reviewed',sim:'Recent SIM change cleared by a separate check',notice:'Notice delivered and review period complete',trust:'Child safeguards and representatives checked',mandate:'Separate authority for the nominated payee checked'};
function label(k){
 const [kind,id]=k.split('/');
 if(!id)return labels[k];
 return ({trust:'Independent child protection plan',conflict:'Representative conflict reviewed',notice:'Notice delivered'})[kind]+' · '+names(id);
}
const stages={ESCALATED:'Paused for external review',REVIEW:'Human review',REVISE:'Revise plan',EVIDENCE:'Check evidence',CONSENT:'Family consent',STAFF:'Staff review',READY:'Ready to record',SEALED:'Plan recorded'};
function btn(text,type,id='',cl=''){return '<button class="'+cl+'" data-action="'+type+'" data-id="'+id+'">'+text+'</button>'}
const line=(a,b)=>'<div class=line><span>'+a+'</span>'+b+'</div>';
const note=x=>'<div class=note>'+x+'</div>';
const opts=(list,v)=>list.map(([a,b])=>'<option value="'+a+'" '+(a===v?'selected':'')+'>'+b+'</option>').join('');
function act(a){try{s=F.step(s,{rev:s.rev,...a});$('error').textContent='';render()}catch(e){$('error').textContent=e.message}}
function render(){
 const r=F.result(s),locked=!!s.final;
 const held=r.held.reduce((n,p)=>n+p.cents,0),sum=s.people.reduce((n,p)=>n+p.cents,0);
 const people=s.people.map((p,i)=>'<div class=person><div class=avatar style="background:'+(F.minor(p)?'#f3c36e':colors[i%3])+'">'+p.name[0]+'</div><div class=grow><b>'+p.name+'</b><div class=meta>'+p.role+' · House '+p.house+(F.minor(p)?'<br>Represented by '+names(p.guardian):'')+'</div></div><div class=amt>'+fmt(p.cents)+'<br><span class="pill '+(F.minor(p)?'warn':'')+'">'+(F.minor(p)?'Protected':s.votes[p.id]===s.rev?'Agreed':'Awaiting consent')+'</span></div>'+(!locked?btn('Edit','edit',p.id,'quiet'):'')+'</div>').join('');
 const eligible=s.people.filter(p=>!F.minor(p)&&p.cents>0);
 const card=(title,html)=>'<section class=card><h2>'+title+'</h2>'+html+'</section>';
 const mode='<p class=meta>Choose where adult shares would go. Ownership stays with each beneficiary.</p><select aria-label="Routing" id=route '+(locked?'disabled':'')+'>'+opts([['','Split by confirmed amounts'],...eligible.map(p=>[p.id,'Nominate '+p.name+' for adult shares'])],s.nominee)+'</select>';
 let work='<p class=meta>Act out each role using fictional evidence. No real approvals are collected.</p>';
 for(const e of r.errors)work+=note(e);
 if(r.stage==='REVIEW'){
  for(const t of F.active(s))work+=note('<b>'+t.id+' · '+t.reason+'</b><br>'+(t.person?names(t.person)+' · ':'')+(t.owner?'Assigned to '+t.owner:'Needs a caseworker')+line('No distribution',t.owner?(t.finding?btn('Second review','resolve',t.id):btn('Record finding','finding',t.id)):btn('Assign person','assign',t.id,'primary')));
 }else if(r.stage==='EVIDENCE'){
  work+=note('Grace’s SIM was replaced three days ago. A family vote cannot clear this check. Only simulate clearance after a separate verification.');
  work+='<p class=meta>Simulate verified evidence · '+(F.required(s).length-r.checks.length)+' / '+F.required(s).length+'</p><div class=checks>'+F.required(s).map(k=>s.checks[k]===s.rev?'<div class=ok>✓ '+label(k)+'</div>':btn(label(k),'check',k)).join('')+'</div>';
 }else if(r.stage==='CONSENT'){
  work+=note('Revision '+s.rev+' · Each adult must explicitly agree to this plan. Silence never counts.');
  work+=r.pending.map(p=>line(p.name,btn('Agree as '+p.name,'consent',p.id))).join('');
 }else if(r.stage==='STAFF'){
  work+=['Irene','Kamau'].map(n=>line('Reviewer '+n,s.reviewers.includes(n)?'✓':btn('Approve as '+n,'approve',n))).join('');
 }else if(r.stage==='READY')work+=btn('Record simulated plan','seal','','primary');
 else if(locked){
  const b=F.balances(s);
  work+=s.final.paused?'<p class=warnbox>New instructions are blocked. Record only outstanding results. This exercise cannot reopen a recorded case.</p>':note('Simulate one instruction at a time. An unknown outcome cannot be sent again.');
  for(const t of F.active(s))work+=line(t.id+' · '+t.reason,t.owner?'Assigned to '+t.owner:btn('Assign person','assign',t.id));
  work+=s.final.legs.map(l=>'<div class="leg '+l.state+'"><span class=tag>'+l.key+' · '+l.state+'</span>'+line(names(l.to),'<b>'+fmt(l.cents)+'</b>')+(l.state==='PLANNED'&&!s.final.paused?btn('Simulate send','send',l.key,'primary'):l.state==='UNKNOWN'?btn('Confirm result','confirm',l.key)+' '+btn('Report failure','fail',l.key):'')+'</div>').join('');
  work+=Object.entries(b).map(([k,v])=>line(k,'<b>'+fmt(v)+'</b>')).join('')+note('Accounted for · '+fmt(s.total));
 }
 if(!locked||!s.final.paused)work+='<div class=tools>'+btn('Raise objection','objection','','danger')+btn('Someone is missing','missing')+(!locked?btn('Cannot reach someone','contact'):'')+(Object.keys(s.votes).length?btn('Withdraw consent','revoke'):'')+'</div>';
 const idx=({REVIEW:0,REVISE:0,EVIDENCE:1,CONSENT:2,STAFF:3,READY:3,SEALED:4,ESCALATED:4})[r.stage];
 const track='<div class=track>'+['Roster','Evidence','Consent','Review','Ledger'].map((x,i)=>'<span class="'+(i===idx?'here':i<idx?'done':'')+'">'+x+'</span>').join('')+'</div>';
 const routes=(r.errors.length?'Correct the proposal first.':r.proposed.map(p=>line(names(p.to)+'<div class=meta>For '+p.for.map(names).join(', ')+'</div>','<b>'+fmt(p.cents)+'</b>')).join(''))+r.held.map(h=>line(names(h.beneficiary)+' · No payee','<span class="pill warn">'+fmt(h.cents)+' held</span>')).join('');
 $('app').innerHTML='<section class=hero><small>Josephat Kamau Mwangi &nbsp; / &nbsp; Revision '+s.rev+'</small><h1>'+fmt(s.total)+' for one family</h1><p>Grace is helping her family after her father’s death. Who should be included, who can receive a share, and what must stay protected?</p><div class=bar>'+s.people.map((p,i)=>'<i style="flex:'+p.cents+';background:'+(F.minor(p)?'#f3c36e':colors[i%3])+'"></i>').join('')+'</div><div class=tools><b>'+fmt(sum-held)+' adult shares</b> · <span style="color:#ffdc95">'+fmt(held)+' protected</span> · '+s.people.length+' listed</div></section>'+track+'<div class=grid><div>'+card('Family register',people+(!locked?line(btn('+ Add relative','add'),'<b>'+fmt(s.total-sum)+' unallocated</b>'):'')+note('Listing someone records their relationship. It does not establish a legal share. Edits reset approvals.'))+card('Payment instructions',mode+routes)+'</div><div>'+card('<span aria-live=polite>'+stages[r.stage]+'</span>',work)+card('Case history',s.tickets.map(t=>line(t.id+' · '+t.reason,(t.owner||'Unassigned')+(t.closed?' · Closed':' · Open'))+(t.finding?'<p class=meta>'+t.finding.outcome+(t.counter?' · Checked by '+t.counter:' · Second review pending')+'</p>':'')).join('')+'<details><summary>'+s.events.length+' recorded actions</summary><ol>'+s.events.map(e=>'<li>v'+e.rev+' · '+e.type+' · '+e.actor+'</li>').join('')+'</ol></details>')+card('Why include guardians?','<p>In Kenya’s 2022 DHS, 53% of children under 18 lived with both parents. Household membership alone cannot tell us who can represent a child.</p><span class=meta>KNBS &amp; ICF · KDHS 2022, Table 2.9</span>')+'</div></div>';
 $('route').onchange=e=>act({type:'mode',mode:e.target.value?'nominate':'split',id:e.target.value});
 $('handoff').hidden=!F.active(s).length;
}
function modal(title,content,save){
 const d=$('editor');d.innerHTML='<form><h2>'+title+'</h2>'+content+'<div class=tools><button class=primary>Confirm</button><button type=button id=cancel>Cancel</button></div></form>';
 $('cancel').onclick=()=>d.close();d.querySelector('form').onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.target));d.close();save(v)};d.showModal();
}
$('app').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const {action:type,id}=b.dataset,p=s.people.find(x=>x.id===id),t=s.tickets.find(x=>x.id===id);
 if(type==='add'||type==='edit'){
  modal(p?'Edit '+p.name:'Add a fictional relative','<label>Relationship<select name=role>'+opts(F.roles.map(x=>[x,x]),p?.role)+'</select></label><label>Household<select name=house>'+opts(['A','B','C','D'].map(x=>[x,x]),p?.house)+'</select></label><label>Proposed KSh amount<input required type=number min=0 max=18450 step=.01 name=amount value="'+((p?.cents||0)/100)+'"></label>'+(p?'<label>Representative for a minor<select name=guardian>'+opts([['','None'],...s.people.filter(x=>x!==p&&!F.minor(x)).map(x=>[x.id,x.name])],p.guardian)+'</select></label>':'<p>New relatives get a fictional alias. Edit a minor after adding them to choose a representative.</p>'),v=>act({type,id,role:v.role,house:v.house,cents:Math.round(Number(v.amount)*100),guardian:v.role==='Minor child'?v.guardian||'':''}));
 }else if(type==='objection')modal('Refer a disagreement','<label>Who raised it?<select name=id>'+opts(s.people.map(x=>[x.id,x.name]))+'</select></label><p>The whole plan pauses for human review.</p>',v=>act({type:'object',id:v.id}));
 else if(type==='assign')modal('Assign '+t.id,'<label>Demo caseworker<select name=staff>'+opts(['Maya','Owen','Zuri'].map(x=>[x,x]))+'</select></label>',v=>act({type,ticket:id,staff:v.staff}));
 else if(type==='finding'){
 const added=s.people.filter(x=>!t.known.includes(x.id));
 const reasons=F.choices(t).filter(x=>x!=='Relative added'||added.length);
 modal('Finding by '+t.owner,'<p>Keep unresolved concerns open. These options represent decisions made outside the app.</p><label>Finding<select name=outcome>'+opts(reasons.map(x=>[x,x]))+'</select></label>'+(added.length?'<label>Newly listed person, if applicable<select name=person>'+opts(added.map(x=>[x.id,x.name]))+'</select></label>':'')+'<label><input required type=checkbox style="display:inline;width:auto"> Simulate a documented determination.</label>',v=>act({type,ticket:id,id:v.person,staff:t.owner,outcome:v.outcome,confirm:true}));
 }
 else if(type==='resolve')modal('Second review',note(t.finding.outcome+' · '+t.owner+(t.finding.link?' · '+names(t.finding.link):''))+'<label>Different reviewer<select name=staff>'+opts(['Maya','Owen','Zuri'].filter(x=>x!==t.owner).map(x=>[x,x]))+'</select></label><p>Closing this ticket starts a fresh revision. Other pending findings must be checked again.</p>',v=>act({type,ticket:id,staff:v.staff,confirm:true}));
 else if(type==='contact'||type==='revoke')modal(type==='contact'?'Unreachable relative':'Withdraw consent','<label>Relative<select name=id>'+opts(s.people.filter(x=>type==='contact'||s.votes[x.id]===s.rev).map(x=>[x.id,x.name]))+'</select></label><p>Stop new instructions and refer this to a caseworker.</p>',v=>act({type:type==='contact'?'unreachable':'withdraw',id:v.id}));
 else if(type==='seal')modal('Check the entire plan',note('Revision '+s.rev+' · '+(s.nominee?'Nominee '+names(s.nominee):'Separate adult routes'))+s.people.map(x=>line(x.name+(F.minor(x)?' · HOLD':''),fmt(x.cents))).join('')+'<p>Recording locks this plan. No money moves.</p>',()=>act({type}));
 else if(type==='send')act({type,key:id});
 else if(type==='confirm'||type==='fail'){
  const l=s.final.legs.find(x=>x.key===id);
  modal('Simulate provider response',note(names(l.to)+' · '+fmt(l.cents)+' · '+(type==='fail'?'Failed':'Confirmed')),()=>act({type,key:id,id:l.to,cents:l.cents,reference:'DEMO-'+id}));
 }
 else act({type,id,key:type==='check'?id:undefined,staff:type==='approve'?id:undefined});
};
$('reset').onclick=$('case').onchange=()=>{if(s.events.length&&typeof window!=='undefined'&&!window.confirm('Start a fresh simulation? Unsaved progress will be cleared.')){$('case').value=s.scenario;return} s=F.start($('case').value);$('error').textContent='';render()};
$('print').onclick=()=>window.print();
$('export').onclick=()=>{
 const r=F.result(s);
 const data={demoOnly:true,ledger:s.final,balances:F.balances(s),revision:s.rev,stage:r.stage,issues:r.errors,tickets:s.tickets,register:s.people.map(({name,...p})=>p),mode:s.mode,nominee:s.nominee,checksOutstanding:r.checks,consentsOutstanding:r.pending.map(x=>x.id),protected:r.held,simulatedRoutes:r.simulated,history:s.events};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='Urithi-case-v'+s.rev+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('handoff').onclick=()=>{
 const r=F.result(s);
 const lines=['URITHI  /  FICTIONAL CASE  /  NO PAYMENT AUTHORITY','Josephat • Plan revision '+s.rev,
 'New instructions paused. Preserve child holds.',...(s.final?s.final.legs.map(l=>l.key+' '+l.state+' '+fmt(l.cents)):[]),'',
 ...F.active(s).map(t=>t.id+' • '+t.reason+' • '+(t.person?'Person '+t.person:'Family')+' • '+(t.owner||'Needs assignment')),
 '','MINIMUM HANDOFF',s.people.length+' listed • '+r.held.length+' protected. Review the register only in the authorised case workspace.',
 '','REVIEW QUESTIONS','1. Is anyone absent, unreachable or unable to consent freely?',
 '2. Which authority establishes each entitlement and any nominee mandate?',
 '3. Who independently represents each child? Record conflicts separately.',
 '4. Are all amounts reconciled? '+(r.errors.join(' / ')||'Arithmetic checks passed.'),
 '5. Record the determination outside this lab. If unresolved, keep the case open.',
 '','Keep new instructions paused. Preserve prior settlements and reconcile unknown results.',
 'Caseworker ______________________  Date _______________'];
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([lines.join('\\r\\n')],{type:'text/plain;charset=utf-8'}));
 link.download='Urithi-review-v'+s.rev+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
render();
let story=null;
function frames(){
 let demo=F.start(),list=[];
 const advance=(type,p={})=>{demo=F.step(demo,{type,rev:demo.rev,...p})};
 const capture=(heading,text)=>list.push({heading,text,state:demo});
 const verify=()=>{for(const key of F.required(demo))advance('check',{key})};
 capture('Grace finds a balance of KSh 18,450','Grace has a new SIM. Her family cannot clear that check for her. Peter is a child, so his KSh 4,500 has no payment destination.');
 advance('mode',{mode:'nominate',id:'g'});verify();advance('consent',{id:'w'});advance('consent',{id:'g'});
 capture('Grace is proposed as payee','Only the adult total of KSh 13,950 could go to Grace. Daniel has not agreed. Silence does not count.');
 advance('object',{id:'d'});advance('assign',{ticket:'R01',staff:'Maya'});
 capture('Daniel would prefer separate payments','The nomination stops. Maya receives a review task. Earlier votes no longer apply.');
 advance('mode',{mode:'split'});
 advance('finding',{ticket:'R01',staff:'Maya',confirm:true,outcome:'Agreement documented after mediation'});
 advance('resolve',{ticket:'R01',staff:'Owen',confirm:true});
 capture('The family agrees on a new plan','Maya records a fictional mediation outcome. Owen checks it separately. The split plan still needs new evidence and consent.');
 verify();for(const id of ['g','w','d'])advance('consent',{id});
 for(const staff of ['Irene','Kamau'])advance('approve',{staff});
 advance('seal');
 capture('Three separate instructions','Three adults agree to this exact version. Two staff reviewers approve. Peter stays protected without a payment instruction.');
 const [a,b,c]=demo.final.legs;
 const send=l=>advance('send',{key:l.key});
 const settle=l=>advance('confirm',{id:l.to,cents:l.cents,key:l.key,reference:'DEMO-'+l.key});
 send(a);settle(a);send(b);
 capture('One confirmation is delayed','Grace’s KSh 4,500 is confirmed. Wanjiru’s KSh 6,000 is still uncertain. Urithi waits for the result without sending a duplicate.');
 advance('missing');advance('assign',{ticket:'R02',staff:'Zuri'});settle(b);
 capture('Another relative comes forward','The delayed confirmation is recorded. KSh 10,500 is now confirmed, Daniel’s KSh 3,450 is paused and Peter’s KSh 4,500 stays protected. Zuri must review the case. No automatic redistribution.');
 return list;
}
function showStory(i){
 const f=story.frames[i];s=f.state;render();
 $('storypanel').innerHTML='<small>Guided example · '+(i+1)+' / '+story.frames.length+'</small><h2>'+f.heading+'</h2><p>'+f.text+'</p><div class=tools><button id=prev '+(i?'':'disabled')+'>Back</button><button id=next class=primary>'+(i===story.frames.length-1?'Return to my case':'Continue →')+'</button><button id=exit>Exit story</button></div>';
 $('next').onclick=()=>i<story.frames.length-1?showStory(i+1):endStory();
 $('prev').onclick=()=>i&&showStory(i-1);$('exit').onclick=endStory;
 $('next').focus();
}
function endStory(){
 s=story.saved;story=null;$('app').inert=false;$('storypanel').hidden=true;
 for(const id of ['case','reset','story'])$(id).disabled=false;
 $('case').value=s.scenario;render();$('story').focus();
}
$('story').onclick=()=>{
 if(story)return;
 story={saved:s,frames:frames()};$('case').value='grace';$('error').textContent='';
 for(const id of ['case','reset','story'])$(id).disabled=true;
 $('storypanel').hidden=false;$('app').inert=true;showStory(0);
};
