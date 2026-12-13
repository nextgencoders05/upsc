import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=await PGlite.create()
await db.exec(`create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select current_setting('test.id')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb);
`)
const ids=[1,2,3].map(i=>'10000000-0000-4000-8000-00000000000'+i)
for(const [i,id] of ids.entries())await db.query("insert into auth.users values($1,$2,now(),null,null,$3)",[id,'user'+i+'@example.org',JSON.stringify({role:'admin',full_name:'Test '+i})])
await db.exec(readFileSync('supabase/migrations/002_sankalp_accounts.sql','utf8'))
await db.exec("insert into sankalp.owners values('user0@example.org');set role authenticated;")
async function call(i,op,p={}){
 await db.query("select set_config('test.id',$1,false)",[ids[i]])
 return (await db.query("select public.sankalp_portal($1,$2) as x",[op,JSON.stringify(p)])).rows[0].x
}
assert.equal((await call(0,'load')).status,'admin')
assert.equal((await call(1,'load')).status,'pending')
assert.equal((await call(2,'load')).status,'pending')
await assert.rejects(call(1,'save',{progress:{},revision:0}),/approval required/)
assert.equal((await call(0,'students')).length,2)
await call(0,'review',{id:ids[1],status:'approved'})
assert.equal((await call(1,'load')).status,'approved')
await assert.rejects(call(1,'review',{id:ids[2],status:'approved'}),/Administrator required/)
await assert.rejects(call(1,'publish',{revision:0,contents:{}}),/Administrator required/)
await assert.rejects(call(1,'students'),/Administrator required/)
await assert.rejects(db.query('select * from sankalp.members'),/permission denied/)
await call(0,'publish',{revision:0,contents:{tests:['test']}})
assert.equal((await call(1,'load')).catalog.contents.tests[0],'test')
await call(1,'save',{revision:0,id:ids[0],progress:{test:4}})
assert.equal((await call(1,'load')).progress.test,4)
assert.equal((await call(0,'load')).progress.test,undefined)
await assert.rejects(call(1,'save',{revision:0,progress:{}}),/changed elsewhere/)
await call(0,'review',{id:ids[1],status:'rejected'})
assert.equal((await call(1,'load')).status,'rejected')
await assert.rejects(call(1,'save',{progress:{},revision:1}),/approval required/)
await db.exec("reset role;update auth.users set email_confirmed_at=null;set role authenticated;")
await assert.rejects(call(0,'load'),/Verify your email/)
await db.exec('set role anon')
await assert.rejects(call(0,'load'),/permission denied/)
console.log('PASS database checks')
await db.close()
