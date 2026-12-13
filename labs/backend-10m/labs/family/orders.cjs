const F=require('./family.js'),assert=require('node:assert/strict');
const step=(s,type,d={})=>F.step(s,{type,rev:s.rev,...d});
let base=F.start();
for(const key of F.required(base))base=step(base,'check',{key});
for(const id of ['g','w','d'])base=step(base,'consent',{id});
for(const staff of ['Kamau','Irene'])base=step(base,'approve',{staff});
base=step(base,'seal');
const [a,b,c]=base.final.legs;
let count=0;
for(const order of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]){
 for(let mask=0;mask<8;mask++)for(let point=0;point<4;point++){
  let s=base,settled=0,failed=0;
  for(const l of order)s=step(s,'send',{key:l.key});
  for(let i=0;i<=3;i++){
   if(i===point)s=step(s,'object',{id:'d'});
   if(i===3)break;
   const l=order[i],data={id:l.to,cents:l.cents,key:l.key,reference:'RECEIPT-'+l.key};
   const outcome=(mask>>i)&1?'fail':'confirm';
   s=step(s,outcome,data);
   assert.deepEqual(step(s,outcome,data),s);
   if(outcome==='fail')failed+=l.cents;else settled+=l.cents;
   const x=F.balances(s);
   assert.equal(x.PROTECTED,450000);assert.equal(x.SETTLED,settled);assert.equal(x.FAILED,failed);
   assert.equal(x.UNKNOWN,1395000-failed-settled);
   assert.throws(()=>step(s,'send',{key:l.key}));
  }
  assert.equal(F.result(s).stage,'ESCALATED');
  assert.equal(F.balances(s).UNKNOWN,0);count++;
 }
}
let f=step(step(base,'send',{key:a.key}),'send',{key:b.key});
const data=x=>({id:x.to,key:x.key,cents:x.cents,reference:'SHARED'});
f=step(f,'confirm',data(a));f=step(f,'confirm',data(b));
assert(f.final.paused);assert.equal(F.balances(f).SETTLED,a.cents);
assert.throws(()=>step(f,'send',{key:c.key}));
assert.throws(()=>step(f,'send',{key:'n'}));
console.log('PASS | '+count+' mixed-result histories with all three sends outstanding, 576 exact result repeats, shared reference and no child route');
