import {designation,plan} from './plan.mjs'
import {verify} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {check,digest,serial,parse} from './core.mjs'
export function audit(x,pin){
 const {publicKeys:k,trail,snapshot:s,designation:d}=x
 check(digest(k)===pin,'Key digest mismatch')
 let prev='',seq=0
 for(const {signature,...event} of trail){
 check(event.tenant===s.tenant&&event.seq===++seq&&event.prev===prev&&verify(null,serial(event),k[event.role],parse(signature)),'Chain invalid')
 prev=digest(signature)
 }
 check(seq===s.version&&prev===x.prev&&trail.at(-1).after===digest(s),'Invalid endpoint')
 check(digest(designation(s))===digest(d))
 for(const r of ['Member','Wanjiru','Daniel','Reviewer','Supervisor']){
 if(s.phase==='Settled')check(s[r])
 if(s[r])check(verify(null,serial([r,d]),k[r],parse(s[r])))
 }
 if(s.phase==='Settled'){
 const routes=plan(s.mode,true).routes
 check(s.ledger.length===routes.length&&s.ledger.every((t,i)=>t.to===routes[i].to&&t.amount*100===routes[i].cents&&t.entries.length===2&&t.entries[0]===-t.amount*100&&t.entries[1]===t.amount*100&&t.sends===1))
 }
 return seq
}
if(process.argv[2]&&process.argv[1].endsWith('audit.mjs')){
 const data=JSON.parse(readFileSync(process.argv[2]))
 console.log('PASS signed events:',audit(data,process.argv[3]||digest(data.publicKeys)),process.argv[3]?'pinned key set':'embedded keys only')
}