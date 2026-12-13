// Local, fixed mutation sample of the synthetic pre-review gate. Reference behavior is required first.
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {fixture,NOW} from './fixtures.mjs';
import {gate,DAY} from './policy.mjs';
const {bundle:{claim}}=fixture();
const suite=[{}, {amountCents:3000000},{amountCents:3000001},{amountCents:0},
  {amountCents:0.5},{amountCents:1},{priorSettlement:true},{identity:false},{death:false},
  {entitlement:false},{destinationMatched:false},{risk:'pending'},{objection:true},
  {contacts:0,delivered:0},{delivered:1},{noticeAt:NOW-7*DAY},{checkedAt:NOW+1},
  {checkedAt:NOW-300000},{checkedAt:NOW-300001},{sim:'unknown'},
  {noticeAt:NOW-7*DAY-1000},{revision:0},{extra:true},{openedAt:NOW},{estate:'bad'}];
const mutations=[
  ['cap','> 3000000','>= 3000000'],['unit','x > 0','x >= 0'],
  ['freshness','> 300000 ||','>= 300000 ||'],['clock','c.checkedAt > now','c.checkedAt < now'],
  ['delivery','c.delivered !==','c.delivered ==='],['dispute','c.objection !==','c.objection ==='],
  ['risk',"c.risk !== 'clear'","c.risk === 'clear'"],['SIM',"c.sim !== 'clear'","c.sim === 'clear'"],
  ['evidence','.every(x=>x===true)','.some(x=>x===true)'],
  ['settlement','c.priorSettlement !==','c.priorSettlement ==='],
  ['deadline','now-c.noticeAt <=','now-c.noticeAt <'],
  ['post-window','c.checkedAt-c.noticeAt <=','c.checkedAt-c.noticeAt <'],
  ['opening','c.openedAt > c.noticeAt','c.openedAt < c.noticeAt'],
  ['strict shape','Object.keys(x).length ===','Object.keys(x).length >='],
  ['estate','c.id,c.estate,c.subject','c.id,c.subject']
];
const source=readFileSync(new URL('./policy.mjs',import.meta.url),'utf8');
const dir=mkdtempSync(join(tmpdir(),'urithi-test-'));
const expected=['REVIEW','REVIEW','IN_PERSON','INVALID','INVALID','REVIEW','SETTLEMENT_HOLD',
  ...Array(4).fill('EVIDENCE_HOLD'),'DISPUTE_OR_RISK','DISPUTE_OR_RISK','NOTICE_INCOMPLETE',
  'NOTICE_INCOMPLETE','NOTICE_OPEN','RECHECK','REVIEW','RECHECK','RECHECK','RECHECK',
  'INVALID','INVALID','INVALID','INVALID'];
const run=fn=>suite.map(p=>fn({...claim,...p},NOW));
assert.deepEqual(run(gate),expected);
try{
  const survivors=[];
  for(const [label,from,to] of mutations){
    assert.equal(source.split(from).length,2,label);
    const file=join(dir,label.replaceAll(' ','_')+'.mjs');
    writeFileSync(file,source.replace(from,to));
    const mod=await import(pathToFileURL(file).href);
    if(run(mod.gate).every((r,i)=>r===expected[i]))survivors.push(label);
  }
  assert.deepEqual(survivors,[]);
  console.log('PASS | 15 of 15 selected gate mutations detected by 25 targeted scenarios');
}finally{rmSync(dir,{recursive:true,force:true});}
