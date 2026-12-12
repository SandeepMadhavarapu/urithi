const assert=require('node:assert/strict'),F=require('./family.js');
const {sign,generateKeyPairSync}=require('node:crypto');
const {body,expected,replay}=require('./attested.cjs');
const doIt=(s,type,data={})=>F.step(s,{type,rev:s.rev,...data});
function unblock(s){
 for(const t of F.active(s)){
  s=doIt(s,'assign',{ticket:t.id,staff:'Maya'});
  assert.throws(()=>doIt(s,'resolve',{ticket:t.id,staff:'Owen',confirm:true}));
  s=doIt(s,'finding',{ticket:t.id,staff:'Maya',outcome:F.choices(t).at(-1),confirm:true});
  assert.throws(()=>doIt(s,'resolve',{ticket:t.id,staff:'Maya',confirm:true}));
  s=doIt(s,'resolve',{ticket:t.id,staff:'Owen',confirm:true});
 }
 return s;
}
function prepare(s){
 for(const key of F.required(s))s=doIt(s,'check',{key});
 for(const p of s.people.filter(x=>!F.minor(x)))s=doIt(s,'consent',{id:p.id});
 s=doIt(s,'approve',{staff:'Irene'});
 assert.throws(()=>doIt(s,'approve',{staff:'Irene'}));
 return doIt(s,'approve',{staff:'Kamau'});
}
function finish(s){
 const f=doIt(prepare(s),'seal');
 const {routes,protected:h}=f.final;
 assert.equal(routes.concat(h).reduce((a,x)=>a+x.cents,0),s.total);
 for(const m of s.people.filter(F.minor)){
  assert(!routes.some(x=>x.to===m.id||x.for.includes(m.id)));
  assert(h.some(x=>x.beneficiary===m.id&&x.cents===m.cents&&x.recipient===null));
 }
 assert.throws(()=>doIt(f,'seal'));
 return f;
}
let s=F.start();
assert.equal(finish(s).final.routes.length,3);
assert.equal(finish(doIt(s,'mode',{mode:'nominate',id:'g'})).final.routes[0].cents,1395000);
assert.throws(()=>doIt(s,'mode',{mode:'nominate',id:'n'}));
assert.throws(()=>doIt(s,'consent',{id:'g'}));
let voted=prepare(s),proposal=doIt(voted,'mode',{mode:'nominate',id:'w'});
assert.equal(F.result(proposal).pending.length,3);assert.equal(proposal.reviewers.length,0);
assert.throws(()=>doIt(proposal,'seal',{rev:voted.rev}));
let late=doIt(voted,'add',{role:'Adult child',house:'B',cents:0});
assert.equal(F.result(late).stage,'REVIEW');assert.equal(F.result(late).pending.length,4);
assert.equal(F.result(doIt(voted,'missing')).stage,'REVIEW');
let challenge=doIt(voted,'object',{id:'d'});
assert.throws(()=>doIt(challenge,'seal'));assert.deepEqual(F.result(challenge).simulated,[]);
assert.equal(F.result(unblock(challenge)).stage,'EVIDENCE');
console.log('PASS | Grace, split, nomination, dissent, changed roster, missing relative, fresh consent');
s=F.start('guardian');assert.throws(()=>unblock(s));
s=unblock(doIt(s,'edit',{...s.people[3],guardian:'a'}));
assert(!finish(s).final.routes.some(x=>x.to==='a'));
assert.throws(()=>doIt(s,'mode',{mode:'nominate',id:'a'}));
assert.equal(finish(unblock(F.start('houses'))).final.protected.length,2);
assert.equal(finish(F.start('adults')).final.protected.length,0);
assert.equal(F.result(doIt(F.start(),'edit',{...F.start().people[0],cents:450001})).stage,'REVISE');
assert.throws(()=>doIt(s,'edit',{...s.people[0],cents:0.5}));
console.log('PASS | minors, guardian assignment, two households, no minor, cent mismatch, fractional input');
let checks=0;
for(let i=0;i<2048;i++){
 let f=F.start();
 const pennies=(i*7919)%900000;
 f=doIt(f,'edit',{...f.people[0],cents:pennies});
 f=doIt(f,'edit',{...f.people[1],cents:1050000-pennies});
 if(i%2)f=doIt(f,'mode',{mode:'nominate',id:'w'});
 finish(f);checks++;
}
console.log('PASS |',checks,'synthetic cent allocations across both routing modes');
const id='case-04',registry=new Map(),events=[];
let current=F.start('dispute');
function append(type,data){
 const action={type,...data,rev:current.rev},actor=expected(action);
 const kp=generateKeyPairSync('ed25519');
 registry.set(actor,{person:actor,key:kp.publicKey,caseId:id,active:true});
 events.push({actor,action,signature:sign(null,body(id,current,action,actor),kp.privateKey).toString('hex')});
 current=F.step(current,action);
}
append('assign',{ticket:'R01',staff:'Maya'});append('finding',{ticket:'R01',staff:'Maya',outcome:'External determination recorded',confirm:true});append('resolve',{ticket:'R01',staff:'Owen',confirm:true});
append('mode',{mode:'nominate',id:'g'});
for(const key of F.required(current))append('check',{key});
for(const k of ['g','w','d'])append('consent',{id:k});
for(const staff of ['Irene','Kamau'])append('approve',{staff});
append('seal',{});
const verify=rows=>replay(id,'dispute',rows,registry);
assert.equal(verify(events).result.stage,'SEALED');
const altered=structuredClone(events);altered[3].action.id='w';
assert.throws(()=>verify(altered));assert.throws(()=>verify(events.slice(1)));
assert.throws(()=>verify([...events,events.at(-1)]));
registry.get('reviewer/Kamau').person='reviewer/Irene';assert.throws(()=>verify(events));
console.log('PASS | signed replay, role separation, reordering protection and changed nominee');
