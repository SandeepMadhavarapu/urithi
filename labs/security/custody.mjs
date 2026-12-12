// Ephemeral subprocess demonstration. The parent gets public keys and signed checkpoints only.
import {fork} from 'node:child_process';
import {generateKeyPairSync,createPublicKey} from 'node:crypto';
import {once} from 'node:events';
import {issue,checkpoint,inclusion,included,createWitness} from './index.mjs';
import {fixture,NOW} from './fixtures.mjs';
import assert from 'node:assert/strict';
const log='lab-subprocess';
if(process.argv[2]==='witness'){
  let witness;
  process.on('message',({key,rows})=>{
    witness??=createWitness(log,createPublicKey(key));
    try{process.send({anchor:witness.observe(rows),key:witness.publicKey.export({type:'spki',format:'pem'})});}
    catch{process.send({rejected:true});}
  });
}else{
  const actor=fork(new URL(import.meta.url),['witness'],{serialization:'advanced'});
  const {bundle,trust}=fixture();
  const auditor=generateKeyPairSync('ed25519');
  const ask=async rows=>{
    const response=once(actor,'message',{signal:AbortSignal.timeout(10000)});
    actor.send({key:auditor.publicKey.export({type:'spki',format:'pem'}),rows});
    return (await response)[0];
  };
  try{
    const first=issue(bundle,trust,NOW,auditor.privateKey);
    const start=await ask([first]);
    start.key=createPublicKey(start.key);
    assert.equal(start.key.type,'public');
    const second=issue(bundle,trust,NOW+1,auditor.privateKey,checkpoint(first));
    const end=await ask([first,second]);
    assert(included(second,1,inclusion([first,second],1),end.anchor,start.key,log));
    assert((await ask([first])).rejected);
    console.log('PASS | separate local witness process, pinned public key and rollback rejection');
  }finally{actor.disconnect();}
}
