import {check,digest} from './core.mjs'
import {createHmac} from 'node:crypto'
// Explicit sandbox credentials only. No external requests on app startup.
export async function plaidSandbox(client_id,secret,http=fetch){
 check(client_id&&secret,'Sandbox credentials required')
 async function call(path,fields){
 const response=await http('https://sandbox.plaid.com'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id,secret,...fields})})
 check(response.ok,'Sandbox unavailable')
 return response.json()
 }
 const {public_token}=await call('/sandbox/public_token/create',{institution_id:'ins_109508',initial_products:['auth']})
 check(public_token)
 const {access_token}=await call('/item/public_token/exchange',{public_token})
 check(access_token)
 try{
 const {accounts}=await call('/accounts/get',{access_token})
 check(Array.isArray(accounts))
 return accounts.map(a=>({type:a.type,currency:a.balances.iso_currency_code,current:a.balances.current}))
 }finally{await call('/item/remove',{access_token})}
}
export function prepare(job){
 check(job.status==='Queued'&&['sms','email','print'].includes(job.channel))
 const message='You have a new update. Please sign in through your institution directly.'
 const body=job.channel==='print'?'PRIVATE CORRESPONDENCE\n\n'+message+'\n\nMember services':message
 return {id:job.id,channel:job.channel,body,subject:'Member services update',synthetic:true}
}
// Partner gateway protocol. No real recipient resolution in this lab.
export async function deliver(job,endpoint,key,http=fetch){
 const url=new URL(endpoint)
 check((url.protocol==='https:'||url.protocol==='http:'&&url.hostname==='127.0.0.1')&&!url.username&&!url.password&&key?.length>=32)
 const packet=prepare(job),body=JSON.stringify(packet),stamp=String(Date.now())
 const signature=createHmac('sha256',key).update(stamp+'.'+body).digest('hex')
 const res=await http(url,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':job.id,'X-Time':stamp,'X-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(5000)})
 check(res.ok,'Reconcile delivery before retry')
 const receipt=await res.json()
 check(receipt.id===packet.id&&receipt.digest===digest(packet)&&receipt.accepted===true,'Unknown outcome')
 return receipt
}
