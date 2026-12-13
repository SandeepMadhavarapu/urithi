const {open}=require('./journal.cjs'),{body,expected}=require('./attested.cjs');
const {generateKeyPairSync,sign}=require('node:crypto');
const assert=require('node:assert/strict'),F=require('./family.js');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'family-sim-'));
const file=path.join(tmp,'cases.db'),reg=new Map(),keys=new Map(),id='demoestate';
let db=open(file,reg),v=db.initialize(id,'grace');
function envelope(type,args={}){
 const action={type,rev:v.state.rev,...args},actor=expected(action);
 if(!keys.has(actor)){
  const k=generateKeyPairSync('ed25519');keys.set(actor,k.privateKey);
  reg.set(actor,{person:actor,key:k.publicKey,caseId:id,active:true});
 }
 return {actor,action,signature:sign(null,body(id,v.state,action,actor),keys.get(actor)).toString('hex')};
}
function go(type,args){v=db.append(id,v.head,envelope(type,args))}
try{
 assert.throws(()=>db.initialize(id,'adults'));
 for(const key of F.required(v.state))go('check',{key});
 for(const id of ['d','w','g'])go('consent',{id});
 for(const staff of ['Irene','Kamau'])go('approve',{staff});
 go('seal');
 const [a,b,c]=v.state.final.legs;
 const receipt=(x,reference)=>({key:x.key,id:x.to,cents:x.cents,reference});
 const stale=v.head;
 go('send',{key:a.key});
 assert.throws(()=>db.append(id,stale,envelope('send',{key:b.key})));
 db.close();db=open(file,reg);v=db.read(id);
 assert.equal(v.state.final.legs[0].state,'UNKNOWN');
 assert.throws(()=>go('send',{key:a.key}));
 assert.throws(()=>go('confirm',{...receipt(a,'REF1'),cents:1}));
 assert.throws(()=>go('confirm',{...receipt(a,'REF1'),id:'n'}));
 go('confirm',receipt(a,'REF1'));
 go('confirm',receipt(a,'REF1'));
 assert.equal(db.postings(id).length,1);
 go('send',{key:b.key});go('object',{id:'d'});
 assert.throws(()=>go('send',{key:c.key}));
 go('confirm',receipt(b,'REF2'));
 assert.equal(v.result.stage,'ESCALATED');
 assert.equal(db.postings(id).length,2);
 const post=db.postings(id);
 assert(post.every(x=>x.debit+x.credit===0));
 assert.deepEqual(F.balances(v.state),{PLANNED:345000,UNKNOWN:0,SETTLED:1050000,FAILED:0,PROTECTED:450000});
 assert.equal(db.read(id).head,v.head);
 console.log('PASS | signed SQLite replay, stale writer, duplicate estate, restart, delayed results, balanced entries and disputed partial distribution');
}finally{db.close();fs.rmSync(tmp,{recursive:true,force:true})}
const step=(s,type,a={})=>F.step(s,{type,rev:s.rev,...a});
let s=F.start();
const child=s.people[3];
assert.throws(()=>step(s,'edit',{...child,role:'Adult child'}));
assert.throws(()=>step(s,'edit',{...child,cents:1}));
for(const key of F.required(s))s=step(s,'check',{key});
s=step(s,'consent',{id:'g'});
const withdrawn=step(s,'withdraw',{id:'g'});
assert.deepEqual(withdrawn.votes,{});
assert.equal(F.result(withdrawn).stage,'REVIEW');
s=F.start('missing');
s=step(s,'assign',{ticket:'R01',staff:'Maya'});
const finding={ticket:'R01',staff:'Maya',outcome:'Relative added',confirm:true};
assert.throws(()=>step(s,'finding',{...finding,id:'d'}));
s=step(s,'add',{role:'Other kin',house:'B',cents:0});
s=step(s,'finding',{...finding,id:'p1'});
assert.throws(()=>step(s,'resolve',{ticket:'R01',staff:'Maya',confirm:true}));
s=step(s,'resolve',{ticket:'R01',staff:'Owen',confirm:true});
assert.equal(F.active(s).length,1);
console.log('PASS | protected amount floor, no age promotion, withdrawal reset, missing-person linkage, independent disposition, remaining open ticket');
