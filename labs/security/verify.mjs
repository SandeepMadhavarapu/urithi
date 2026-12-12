import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=new URL('.',import.meta.url);
const lines=readFileSync(new URL('MANIFEST.sha256',root),'utf8').trim().split(/\r?\n/);
const names=[];
for(const line of lines){
  const [,expected,name]=/^([0-9a-f]{64})  ([A-Za-z0-9._-]+)$/.exec(line);
  const data=readFileSync(new URL(name,root));
  assert.equal(createHash('sha256').update(data).digest('hex'),expected,name);
  names.push(name);
}
assert.deepEqual(readdirSync(root).sort(),[...names,'MANIFEST.sha256'].sort());
console.log('PASS |',names.length,'files match the unsigned inventory');
