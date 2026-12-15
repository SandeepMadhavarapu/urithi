import * as c from 'node:crypto'
import bank from './bank.cjs'
export const check=(ok,msg='Request refused')=>{if(!ok)throw Error(msg)}
export const rand=()=>c.randomBytes(32).toString('base64url')
export const sha=b=>c.createHash('sha256').update(b).digest()
export const digest=x=>sha(JSON.stringify(x)).toString('hex')
export const parse=s=>Buffer.from(s,'base64url')
export const serial=x=>Buffer.from(JSON.stringify(x))
export function attest(privateKey,claims,bytes){
 const payload={...claims,sha256:sha(bytes).toString('hex')}
 return {payload,sig:c.sign(null,serial(payload),privateKey).toString('base64url')}
}
export function inspect(publicKey,envelope,bytes,scope,now=Date.now()){
 const {payload:p,sig}=envelope
 check(c.verify(null,serial(p),publicKey,parse(sig)),'Issuer signature invalid')
 check(p.sha256===sha(bytes).toString('hex'),'Document changed')
 check(p.scope===scope&&p.type==='synthetic-record'&&p.issuer==='lab'&&Number.isSafeInteger(p.issued)&&Number.isSafeInteger(p.expires)&&p.issued<=now&&now<p.expires,'Wrong scope or expired')
 return p.sha256
}
export function lock(key,id,bytes){
 const iv=c.randomBytes(12),cipher=c.createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(Buffer.from(id))
 return [iv,Buffer.concat([cipher.update(bytes),cipher.final()]),cipher.getAuthTag()].map(x=>x.toString('base64url'))
}
export function unlock(key,id,packet){
 const [iv,data,tag]=packet.map(parse),d=c.createDecipheriv('aes-256-gcm',key,iv)
 d.setAAD(Buffer.from(id));d.setAuthTag(tag)
 return Buffer.concat([d.update(data),d.final()])
}
export function client(proof,origin,challenge,type){
 const json=JSON.parse(parse(proof.client))
 check(json.origin===origin&&json.challenge===challenge&&json.type===type&&!json.crossOrigin,'Client mismatch')
 const a=parse(proof.auth)
 check(a.length>=37&&a.subarray(0,32).equals(sha('localhost'))&&(a[32]&5)===5,'User verification required')
 return a
}
export function assertion(credential,proof,origin,challenge){
 const a=client(proof,origin,challenge,'webauthn.get')
 check(credential.id===proof.id&&c.verify('sha256',Buffer.concat([a,sha(parse(proof.client))]),{key:parse(credential.pub),format:'der',type:'spki'},parse(proof.sig)),'Invalid signature')
 const n=a.readUInt32BE(33)
 check((!credential.counter&&!n)||n>credential.counter,'Counter regression')
 return n
}
export function registration(proof,origin,challenge){
 const a=client(proof,origin,challenge,'webauthn.create')
 check((a[32]&64)&&a.length>55&&a.readUInt16BE(53)>0&&a.subarray(55,55+a.readUInt16BE(53)).equals(parse(proof.id)))
 const pub=c.createPublicKey({key:parse(proof.pub),format:'der',type:'spki'}).export({format:'jwk'})
 check(pub.crv==='P-256'&&pub.kty==='EC')
 // Standard ES256 COSE representation used by the demo authenticator.
 const cose=Buffer.concat([Buffer.from('a5010203262001215820','hex'),parse(pub.x),Buffer.from('225820','hex'),parse(pub.y)])
 check(a.subarray(55+a.readUInt16BE(53),55+a.readUInt16BE(53)+cose.length).equals(cose),'Unsupported authenticator format')
 return {id:proof.id,pub:proof.pub,counter:a.readUInt32BE(33)}
}
export async function simulate(scope,routes){
 check(routes.every(x=>['g','w','d'].includes(x.to)&&x.cents%100===0))
 const store=new bank.MemoryPayoutStore(),out=[]
 for(const [index,leg] of routes.entries()){
 const amount=leg.cents/100
 const key='sim-'+digest([scope,index]).slice(0,24),q='q-'+key,r='R'+key.slice(-9),t=Date.now()
 const ins={key,amountCents:amount*100,msisdn:'25470000000'+index,remarks:'Synthetic'}
 await bank.preparePayout(store,'UR-1001',ins,t)
 let sends=0
 const send=()=>bank.sendPayout(store,key,async()=>{sends++;return {kind:'accepted',conversationId:key,originatorConversationId:key}},t)
 await send();await send();check(sends===1)
 await bank.recordProviderReport(store,bank.parseResultCallback(bank.b2cResult(key,0,{TransactionReceipt:r,TransactionAmount:amount})),'result',t)
 check(!store.postings.some(x=>x.key===key))
 await bank.recordStatusRequested(store,key,q,t)
 const result=bank.parseResultCallback(bank.b2cResult(q,0,{TransactionStatus:'Completed',ReceiptNo:r,Amount:String(amount)}))
 for(let j=0;j<2;j++)check((await bank.recordStatusResult(store,result,t)).state==='confirmed')
 const pair=store.postings.filter(x=>x.key===key)
 check(pair.length===2&&pair[0].deltaCents===-amount*100&&pair[1].deltaCents===amount*100)
 out.push({to:leg.to,key,amount,receipt:r,entries:pair.map(x=>x.deltaCents),sends})
 }
 return out
}
