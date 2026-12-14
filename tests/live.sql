-- Run against a scratch Postgres: psql -v ON_ERROR_STOP=1 -f tests/live.sql
-- Stubs the parts of Supabase (auth, realtime) that the migrations rely on.
\set QUIET on
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.id',true),'')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb);
create schema realtime;
create table realtime.messages(id bigserial primary key,topic text,extension text,event text,payload jsonb,private boolean);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$select current_setting('test.topic',true)$$;
create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void
  language sql security definer as $$insert into realtime.messages(topic,extension,event,payload,private) values(topic,'broadcast',event,payload,private)$$;
grant usage on schema realtime, auth to authenticated;
grant select on realtime.messages to authenticated;
insert into auth.users values
 ('10000000-0000-4000-8000-000000000001','owner@example.org',now(),null,null,'{"full_name":"Owner"}'),
 ('10000000-0000-4000-8000-000000000002','student@example.org',now(),null,null,'{"full_name":"Student"}'),
 ('10000000-0000-4000-8000-000000000003','other@example.org',now(),null,null,'{"full_name":"Other"}');
\i supabase/migrations/002_sankalp_accounts.sql
\i supabase/migrations/003_sankalp_live.sql
insert into sankalp.owners values('owner@example.org');
set role authenticated;

create function pg_temp.as_user(n int) returns void language sql as $$select set_config('test.id','10000000-0000-4000-8000-00000000000'||n,false)$$;
create function pg_temp.can_see(topic text) returns boolean language plpgsql as $$
begin perform set_config('test.topic',topic,false); return public.sankalp_live_allowed(topic); end $$;
create function pg_temp.check(ok boolean,what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %',what; end if; raise notice 'ok: %',what; end $$;

select pg_temp.as_user(1); select public.sankalp_portal('load');
select pg_temp.as_user(2); select public.sankalp_portal('load');
select pg_temp.check((select count(*) from realtime.messages where topic='sankalp:admins' and event='requested')=0,
  'clients cannot read admin topic messages through RLS');
reset role;
select pg_temp.check((select count(*) from realtime.messages where topic='sankalp:admins' and event='requested')=2,'sign-up broadcasts to admins');
set role authenticated;

select pg_temp.as_user(2);
select pg_temp.check(pg_temp.can_see('sankalp:member:10000000-0000-4000-8000-000000000002'),'pending student hears own topic');
select pg_temp.check(not pg_temp.can_see('sankalp:member:10000000-0000-4000-8000-000000000003'),'student cannot hear another student');
select pg_temp.check(not pg_temp.can_see('sankalp:catalog'),'pending student cannot hear catalog');
select pg_temp.check(not pg_temp.can_see('sankalp:admins'),'student cannot hear admin topic');
select pg_temp.check(not pg_temp.can_see('sankalp:anything'),'unknown topic denied');

select pg_temp.as_user(1);
select pg_temp.check(pg_temp.can_see('sankalp:admins'),'owner hears admin topic');
select pg_temp.check(pg_temp.can_see('sankalp:catalog'),'owner hears catalog');
select public.sankalp_portal('review','{"id":"10000000-0000-4000-8000-000000000002","status":"approved"}');

select pg_temp.as_user(2);
select pg_temp.check(pg_temp.can_see('sankalp:catalog'),'approved student hears catalog');
set test.topic='sankalp:member:10000000-0000-4000-8000-000000000002';
select pg_temp.check((select count(*) from realtime.messages where event='status' and payload->>'status'='approved')=1,
  'student receives own approval via RLS');
select public.sankalp_portal('save','{"revision":0,"progress":{"x":1}}');
select pg_temp.check((select count(*) from realtime.messages where event='progress' and payload->>'revision'='1')=1,'save broadcasts revision');
select pg_temp.check((select count(*) from realtime.messages where event='progress' and payload ? 'progress')=0,'no study data in broadcasts');

select pg_temp.as_user(1);
select public.sankalp_portal('publish','{"revision":0,"contents":{"tests":[]}}');
select pg_temp.as_user(2);
set test.topic='sankalp:catalog';
select pg_temp.check((select count(*) from realtime.messages where event='published')=1,'publish broadcasts to approved students');
select pg_temp.as_user(3);
select pg_temp.check((select count(*) from realtime.messages where event='published')=0,'pending student does not receive catalog');

reset role;
update auth.users set email_confirmed_at=null where email='owner@example.org';
set role authenticated;
select pg_temp.as_user(1);
select pg_temp.check(not pg_temp.can_see('sankalp:admins'),'unverified owner loses admin topic');
\echo PASS live checks
