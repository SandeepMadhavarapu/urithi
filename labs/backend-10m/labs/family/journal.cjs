// Isolated test backend. Each estate has exactly one stream. Registry and case ID are trusted host inputs.
const {DatabaseSync}=require('node:sqlite');
const {replay}=require('./attested.cjs');
function open(path,registry){
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS cases(estate TEXT PRIMARY KEY,scenario TEXT NOT NULL,head TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS log(estate TEXT NOT NULL,seq INTEGER NOT NULL,event TEXT NOT NULL,PRIMARY KEY(estate,seq)) STRICT;
 CREATE TABLE IF NOT EXISTS book(estate TEXT NOT NULL,leg TEXT NOT NULL,receipt TEXT UNIQUE NOT NULL,
 debit INTEGER NOT NULL,credit INTEGER NOT NULL,CHECK(credit>0 AND debit=-credit),PRIMARY KEY(estate,leg)) STRICT;`);
 const find=id=>db.prepare('SELECT * FROM cases WHERE estate=?').get(id);
 function load(id){
  const c=find(id);if(!c)throw Error('Unknown estate');
  const events=db.prepare('SELECT event FROM log WHERE estate=? ORDER BY seq').all(id).map(x=>JSON.parse(x.event));
  const view=replay(id,c.scenario,events,registry);
  if(view.head!==c.head)throw Error('Stored head mismatch');
  return {events,view,c};
 }
 function tx(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 return {
  initialize(id,scenario){
   if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(id))throw Error('Estate ID');
   const v=replay(id,scenario,[],registry);
   db.prepare('INSERT INTO cases VALUES(?,?,?)').run(id,scenario,v.head);return v;
  },
  read:id=>load(id).view,
  postings:id=>db.prepare('SELECT * FROM book WHERE estate=? ORDER BY leg').all(id),
  append(id,prior,event){return tx(()=>{
   const {events,view,c}=load(id);
   if(view.head!==prior)throw Error('Refresh before submitting');
   const json=JSON.stringify(event);
   const next=replay(id,c.scenario,[...events,JSON.parse(json)],registry);
   if(next.head===prior)return view;
   for(const l of next.state.final?.legs||[]){
    const old=view.state.final?.legs.find(x=>x.key===l.key);
    if(l.state==='SETTLED'&&old?.state!=='SETTLED'){
      db.prepare('INSERT INTO book VALUES(?,?,?,?,?)').run(id,l.key,l.receipt,-l.cents,l.cents);
    }
   }
   db.prepare('INSERT INTO log VALUES(?,?,?)').run(id,events.length+1,json);
   db.prepare('UPDATE cases SET head=? WHERE estate=?').run(next.head,id);
   return next;
  })},
  close:()=>db.close()
 };
}
module.exports={open};
