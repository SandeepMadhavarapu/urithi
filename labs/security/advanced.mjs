import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {fixture,NOW} from './fixtures.mjs';
import {issue,checkpoint,openLedger} from './index.mjs';
import {createWitness,inclusion,included} from './witness.mjs';
const {bundle,trust}=fixture();
const audit=generateKeyPairSync('ed25519'),log='synthetic-001';
const w=createWitness(log,audit.publicKey);
const rows=[];
for(let i=0;i<33;i++){
  rows.push(issue(bundle,trust,NOW+i,audit.privateKey,i?checkpoint(rows.at(-1)):undefined));
  if(i===15)w.observe(rows);
}
const anchor=w.observe(rows);
for(let i=0;i<rows.length;i++){
  const path=inclusion(rows,i);
  assert(included(rows[i],i,path,anchor,w.publicKey,log));
  assert(!included(rows[(i+1)%33],i,path,anchor,w.publicKey,log));
}
assert.throws(()=>w.observe(rows.slice(0,16)),/extension/);
const fork=rows.slice(0,32);
for(let j=0;j<2;j++)fork.push(issue(bundle,trust,NOW+100+j,audit.privateKey,checkpoint(fork.at(-1))));
assert.throws(()=>w.observe(fork),/extension/);
console.log('PASS | 33 Merkle proofs, wrong leaves, rollback and divergent signed branch checked');
for(const timing of ['early','queued']){
  const lab=openLedger(':memory:',trust,()=>NOW);
  const job=timing==='queued'?lab.reserve(()=>bundle):null;
  assert.equal(lab.object(bundle.claim.estate),'DISPUTED');
  assert.equal(lab.reserve(()=>bundle).status,'HOLD');
  if(job)assert.equal(lab.dispatch(job.token,()=>bundle).status,'NO_SEND');
  lab.close();
}
console.log('PASS | persistent dispute gate before reservation and between reservation and dispatch');
if(process.argv[2]==='child'){
  const db=openLedger(process.argv[3],trust,()=>NOW);
  const job=db.reserve(()=>bundle);
  if(process.argv[4]==='committed')db.dispatch(job.token,()=>bundle);
  else db.dispatch(job.token,()=>{process.exit(42);});
  process.exit(42);
}
const dir=mkdtempSync(join(tmpdir(),'urithi-restart-'));
try{
  for(const mode of ['committed','interrupted']){
    const p=join(dir,mode+'.db');
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'child',p,mode]);
    assert.equal(child.status,42,child.stderr.toString());
    const recovered=openLedger(p,trust,()=>NOW);
    const token=recovered.history()[0].token;
    assert.equal(recovered.read(token).state,mode==='committed'?'UNCERTAIN':'QUEUED');
    assert.equal(recovered.history().length,mode==='committed'?2:1);
    if(mode==='committed')assert.equal(recovered.dispatch(token,()=>bundle).status,'NO_SEND');
    recovered.close();
  }
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('PASS | child process exit during transaction and after commit, state restored');
