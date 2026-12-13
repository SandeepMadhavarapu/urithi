const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),ok=require('node:assert/strict')
const [, ,file,id,cut]=process.argv
const open=f=>{const db=new DatabaseSync(f);db.exec('pragma busy_timeout=15000; pragma synchronous=FULL');return db}
function settle(db,i,at){
 db.exec('begin immediate')
 const crash=n=>{if(at===String(n))process.exit(77)}
 const state=db.prepare('select state from payout where id=?').get(i).state
 if(!state){
 const add=db.prepare('insert into entry values(?,?,?)')
 add.run(i,1,-100*i);crash(1)
 add.run(i,2,100*i);crash(2)
 db.prepare('update payout set state=1 where id=?').run(i);crash(3)
 }
 db.exec('commit');crash(4)
}
if(file){
 const db=open(file);settle(db,Number(id),cut);db.close()
}else (async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'urithi-ledger-'))
 const f=path.join(root,'demo.sqlite')
 let db=open(f)
 db.exec('pragma journal_mode=WAL; create table payout(id integer primary key,state integer);create table entry(id integer,leg integer,amount integer,primary key(id,leg))')
 for(let i=1;i<=41;i++)db.prepare('insert into payout values(?,0)').run(i)
 db.close()
 function check(i,paid){
 const db=open(f);ok.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok')
 ok.equal(db.prepare('select state from payout where id=?').get(i).state,Number(paid))
 ok.deepEqual(db.prepare('select amount from entry where id=? order by leg').all(i).map(x=>x.amount),paid?[-100*i,100*i]:[])
 db.close()
 }
 for(let i=1;i<=40;i++){
 const point=1+i%4
 ok.equal(cp.spawnSync(process.execPath,['--no-warnings',__filename,f,i,point]).status,77)
 check(i,point===4);db=open(f);settle(db,i);settle(db,i);db.close();check(i,true)
 }
 await Promise.all(Array.from({length:12},()=>new Promise((res,rej)=>cp.spawn(process.execPath,['--no-warnings',__filename,f,41,0],{windowsHide:true,stdio:'inherit'}).on('exit',n=>n?rej(Error(String(n))):res()))))
 check(41,true)
 console.log('PASS | standalone SQLite model | 40 child exits across four commit points, reopen, replay and integrity check | 12 processes targeting a shared key | one pair')
 fs.unlinkSync(f);fs.rmdirSync(root)
})()

