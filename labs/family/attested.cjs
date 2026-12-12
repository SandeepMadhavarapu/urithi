// Optional server-side reference for a synthetic case. Never accept the key registry from a claimant.
const {createHash,verify}=require('node:crypto');
const F=require('./family.js');
const hash=b=>createHash('sha256').update(b).digest('hex');
const encode=v=>Buffer.from(JSON.stringify(v));
const actionFields=['type','id','ticket','staff','confirm','mode','key','role','house','guardian','cents','outcome','reference'];
function body(caseId,state,action,actor){
 if(typeof caseId!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(caseId))throw Error('Case ID');
 if(Object.keys(action).some(k=>!actionFields.includes(k)&&k!=='rev'))throw Error('Unexpected field');
 if(Object.values(action).some(v=>!['string','boolean','number'].includes(typeof v)))throw Error('Primitive fields only');
 return encode(['URITHI-FAMILY-DEMO-5',caseId,hash(encode(state)),actor,
  actionFields.concat('rev').map(k=>Object.hasOwn(action,k)?[k,action[k]]:[])]);
}
function expected(a){
 switch(a.type){
 case 'withdraw':case 'consent':case 'object':return 'kin/'+a.id;
 case 'finding':case 'resolve':return 'caseworker/'+a.staff;
 case 'approve':return 'reviewer/'+a.staff;
 case 'check':return 'evidence/'+a.key;
 case 'assign':return 'dispatcher';
 case 'seal':return 'recorder';
 case 'send':return 'operator';
 case 'confirm':case 'fail':return 'provider';
 case 'unreachable':case 'missing':case 'add':case 'edit':case 'mode':return 'intake';
 default:throw Error('No role');
 }
}
function replay(caseId,scenario,events,registry){
 if(!['grace','dispute','guardian','adults','houses','unreachable','missing'].includes(scenario))throw Error('Scenario');
 let s=F.start(scenario);
 const persons=new Map(),keys=new Map();
 for(const {actor,action,signature} of events){
  const user=registry.get(actor);
  if(actor!==expected(action)||user?.active!==true||user.caseId!==caseId||!user.person||
     user.key?.type!=='public'||user.key.asymmetricKeyType!=='ed25519')throw Error('Assignment');
  const fp=hash(user.key.export({format:'der',type:'spki'}));
  for(const [map,k] of [[persons,user.person],[keys,fp]]){
   if(map.has(k)&&map.get(k)!==actor)throw Error('Roles must be separate');
   map.set(k,actor);
  }
  if(typeof signature!=='string'||!(/^[0-9a-f]{128}$/.test(signature))||
     !verify(null,body(caseId,s,action,actor),user.key,Buffer.from(signature,'hex')))throw Error('Signature');
  s=F.step(s,action);
 }
 return {state:s,head:hash(encode(s)),result:F.result(s)};
}
module.exports={body,replay,expected};
