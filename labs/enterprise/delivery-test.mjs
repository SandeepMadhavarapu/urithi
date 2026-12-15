import {createServer} from 'node:http'
import {createHmac} from 'node:crypto'
import {once} from 'node:events'
import {digest,rand} from './core.mjs'
import {deliver,plaidSandbox} from './providers.mjs'
import assert from 'node:assert/strict'
const key=rand(),seen=new Map()
const server=createServer(async(req,res)=>{
 let b='';for await(const c of req)b+=c
 const h=req.headers,p=JSON.parse(b)
 if(Math.abs(Date.now()-Number(h['x-time']))>60000||h['idempotency-key']!==p.id||createHmac('sha256',key).update(h['x-time']+'.'+b).digest('hex')!==h['x-signature']){res.writeHead(403);res.end();return}
 const old=seen.get(p.id)
 if(old&&old.digest!==digest(p)){res.writeHead(409);res.end();return}
 if(!old)seen.set(p.id,{id:p.id,digest:digest(p),accepted:true})
 res.end(JSON.stringify(seen.get(p.id)))
})
server.listen(0,'127.0.0.1');await once(server,'listening')
try{
 const url='http://127.0.0.1:'+server.address().port
 for(const channel of ['sms','email','print']){
 const j={id:rand(),channel,status:'Queued'}
 await deliver(j,url,key);await deliver(j,url,key)
 await assert.rejects(deliver(j,url,rand()))
 await assert.rejects(deliver({...j,status:'Cancelled'},url,key))
 }
 assert.equal(seen.size,3)
}finally{server.close();server.closeAllConnections()}
const paths=[]
const stub=async url=>{
 const path=new URL(url).pathname;paths.push(path)
 return Response.json(({'/sandbox/public_token/create':{public_token:'demo'},'/item/public_token/exchange':{access_token:'test'},'/accounts/get':{accounts:[{type:'depository',balances:{current:500,iso_currency_code:'USD'}}]}})[path]||{})
}
assert.equal((await plaidSandbox('fake','fake',stub))[0].current,500)
assert.equal(paths.at(-1),'/item/remove')
console.log('PASS | three loopback channels, retry deduplication, cancelled jobs, wrong key, mocked Plaid flow and cleanup')
