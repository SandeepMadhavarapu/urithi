import {generateKeyPairSync,sign} from 'node:crypto';
import {bytes,digest,valid} from './evidence.mjs';
import {verifyLog,checkpoint} from './receipts.mjs';
const leaf=row=>digest(bytes('leaf',checkpoint(row)));
const branch=(l,r)=>digest(bytes('branch',l,r));
const signed=c=>bytes('anchor',c.log,c.size,c.root,c.tip);
function tree(rows,index=-1){
  let level=rows.map(leaf),path=[];
  if(!level.length)throw Error('Empty tree');
  while(level.length>1){
    if(index>=0){
      const j=index%2?index-1:index+1;
      path.push(level[j]??null);
      index=Math.floor(index/2);
    }
    const next=[];
    for(let i=0;i<level.length;i+=2)
      next.push(i+1===level.length?level[i]:branch(level[i],level[i+1]));
    level=next;
  }
  return {root:level[0],path};
}
export function inclusion(rows,index){
  if(!Number.isInteger(index)||index<0||index>=rows.length)throw Error('Bad index');
  return tree(rows,index).path;
}
export function included(row,index,path,anchor,key,log){
  try{
    if(anchor.log!==log||!Number.isSafeInteger(anchor.size)||!Number.isInteger(index)||
      index<0||index>=anchor.size||!valid(key,signed(anchor),anchor.signature))return false;
    let h=leaf(row),n=anchor.size,i=0;
    while(n>1){
      const sibling=path[i++];
      if(index%2===0&&index===n-1){if(sibling!==null)return false;}
      else h=index%2?branch(sibling,h):branch(h,sibling);
      index=Math.floor(index/2);n=Math.ceil(n/2);
    }
    return i===path.length&&h===anchor.root;
  }catch{return false;}
}
// One ephemeral process-local witness. It signs only extensions of its pinned receipt prefix.
export function createWitness(log,auditKey){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  let last=null;
  return {publicKey,observe(rows){
    const tip=checkpoint(rows.at(-1));
    if(!verifyLog(rows,auditKey,tip)) throw Error('Invalid chain');
    if(last&&(rows.length<=last.size||checkpoint(rows[last.size-1])!==last.tip))throw Error('Not an extension');
    const c={log,size:rows.length,root:tree(rows).root,tip};
    last=Object.freeze({...c,signature:sign(null,signed(c),privateKey).toString('hex')});
    return last;
  }};
}
