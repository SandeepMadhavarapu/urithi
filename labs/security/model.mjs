// Independent, finite single-obligation state graph. Enumerate reachable states to a fixed point.
import assert from 'node:assert/strict';
const start={phase:'draft',closed:false,verified:false,disputed:false,approvals:0,
  sends:0,paid:0,debit:0,credit:0,escalated:false};
function next(s){
  const out=[];
  const add=changes=>out.push({...s,...changes});
  if(!s.closed) add({closed:true});
  if(!s.disputed) add({disputed:true,escalated:!!s.sends,approvals:0,
    phase:s.phase==='queued'?'review':s.phase});
  if(!s.sends){
    if(!s.verified) add({verified:true});
    if(s.verified) add({verified:false,approvals:0,phase:s.phase==='queued'?'review':s.phase});
    if(s.closed && s.verified && !s.disputed && s.phase==='draft'){
      for(const bit of [1,2]) add({approvals:s.approvals|bit});
      if(s.approvals===3) add({phase:'queued'});
    }
    if(s.phase==='queued') add({phase:'uncertain',sends:s.sends+1});
  }
  if(s.phase==='uncertain'){
    add({phase:'settled',paid:s.paid+1,debit:s.debit-1,credit:s.credit+1});
    add({phase:'review'});
  }
  add({}); // stutter models a restart preserving durable state
  return out;
}
const q=[start],seen=new Set(),phases=new Set();
let edges=0;
for(const s of q){
  const k=JSON.stringify(s);
  if(seen.has(k))continue;
  seen.add(k);phases.add(s.phase);
  for(const t of next(s)){
    const checks=[
      t.sends<=1,t.paid<=1,t.paid<=t.sends,t.debit+t.credit===0,t.credit===t.paid,
      t.phase!=='queued'||(t.closed&&t.verified&&!t.disputed&&t.approvals===3),
      t.sends===s.sends||(s.phase==='queued'&&!s.disputed&&s.verified&&s.closed&&s.approvals===3),
      t.paid===s.paid||s.phase==='uncertain',!s.paid||t.phase==='settled',
      !t.disputed||!t.sends||t.escalated,!s.disputed||t.disputed,
      !t.approvals||(t.closed&&t.verified&&!t.disputed)
    ];
    assert(checks.every(Boolean),'property '+(checks.indexOf(false)+1));
    q.push(t);edges++;
  }
}
assert.equal(phases.size,5);
console.log('PASS | abstract model: '+seen.size+' states, '+edges+' edges, 12 assertions per edge');
