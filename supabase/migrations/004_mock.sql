-- Apply after 002 and 003. No default login or public tables.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table sankalp.mock_admin (
 login text primary key, secret text not null, rotate boolean default true,
 failures int default 0, blocked timestamptz
);
create table sankalp.mock_sessions (
 digest bytea primary key, owner_id uuid not null, expires timestamptz not null,
 login text references sankalp.mock_admin
);
create table sankalp.papers (
 id uuid primary key default gen_random_uuid(), body jsonb not null,
 fingerprint text unique, published boolean default false, enabled boolean default false,
 revision int not null default 1, updated timestamptz default now()
);
create table sankalp.attempts (
 id uuid primary key default gen_random_uuid(), student uuid references sankalp.members,
 paper uuid references sankalp.papers, version int, snapshot jsonb not null, serial int,
 started timestamptz default now(), deadline timestamptz, finished timestamptz,
 responses jsonb default '{}', rev int default 0, result jsonb, released boolean default false,
 archived boolean default false, practice boolean default false, extra boolean default false,
 unique(student,paper,serial)
);
create unique index one_open on sankalp.attempts(student,paper) where finished is null and not archived;
create table sankalp.question_bookmarks(student uuid, attempt uuid references sankalp.attempts, idx int, primary key(student,attempt,idx));
create table sankalp.mock_files(path text primary key,owner_id uuid,created timestamptz default now());
create table sankalp.mock_log(actor uuid,action text,target uuid,at_time timestamptz default now());
alter table sankalp.mock_admin enable row level security;
alter table sankalp.mock_sessions enable row level security;
alter table sankalp.papers enable row level security;
alter table sankalp.attempts enable row level security;
alter table sankalp.question_bookmarks enable row level security;
alter table sankalp.mock_files enable row level security;
alter table sankalp.mock_log enable row level security;
-- Private relational projections of versioned documents.
create view sankalp.mock_tests as select id,revision,enabled,published,body-'rows' settings from sankalp.papers;
create view sankalp.paper_questions as select id,revision,n,q-'correct_answer'-'explanation' question from sankalp.papers,
 lateral jsonb_array_elements(body->'rows') with ordinality e(q,n);
create view sankalp.answer_keys as select id,revision,n,q->>'correct_answer' answer,q->>'explanation' explanation from sankalp.papers,
 lateral jsonb_array_elements(body->'rows') with ordinality e(q,n);
create view sankalp.student_responses as select id,student,responses from sankalp.attempts;
create view sankalp.test_results as select id,student,finished,result from sankalp.attempts where finished is not null;
revoke all on all tables in schema sankalp from public,anon,authenticated;

create function sankalp.grade(b jsonb, r jsonb) returns jsonb language sql immutable set search_path='' as $$
 with scoring as (
 select (b->>'pos')::numeric pos,split_part(b->>'neg','/',1)::numeric num,
 coalesce(nullif(split_part(b->>'neg','/',2),''),'1')::numeric den
 ), totals as (
 select count(*) n,count(*) filter(where pick=q->>'correct_answer') c,
 count(*) filter(where pick<>q->>'correct_answer') w
 from jsonb_array_elements(b->'rows') with ordinality e(q,i),
 lateral (select r->'picks'->>((i-1)::text) pick) v
 )
 select jsonb_build_object('correct',c,'wrong',w,'skip',n-c-w,'positive',pos*c,'negative',num*w/den,
 'score',(pos*c*den-num*w)/den,'maximum',pos*n,'accuracy',coalesce(100.0*c/nullif(c+w,0),0),
 'percentage',100*(pos*c*den-num*w)/(den*pos*n),'passed',100*(pos*c*den-num*w)>=(b->>'pass')::numeric*den*pos*n)
 from scoring,totals
$$;
create function sankalp.finish(aid uuid) returns void language plpgsql set search_path='' as $$
declare u uuid;
begin
 update sankalp.attempts set finished=least(now(),deadline),result=sankalp.grade(snapshot,responses),
 released=(snapshot->>'instant')::boolean where id=aid and finished is null and not archived returning student into u;
 if found then
 perform realtime.send('{}','result','sankalp:admins',true);
 perform realtime.send('{}','result','sankalp:member:'||u::text,true);
 end if;
end $$;
create function sankalp.mix(q jsonb) returns jsonb language plpgsql set search_path='' as $$
declare k text; i int:=0; outq jsonb:=q;
begin
 for k in select unnest(array['A','B','C','D']) as letter order by random() loop
 i:=i+1;
 outq:=outq||jsonb_build_object('option_'||chr(96+i),q->('option_'||lower(k)));
 if k=q->>'correct_answer' then outq:=outq||jsonb_build_object('correct_answer',chr(64+i)); end if;
 end loop;
 return outq;
end $$;
create function public.sankalp_mock(op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); own boolean; adm boolean:=false; a sankalp.mock_admin; t text; pw text;
 p sankalp.papers; m sankalp.attempts; prev sankalp.attempts; b jsonb; r jsonb; qs jsonb; f text;
 k uuid:=(payload->>'id')::uuid; n int; cnt int; due timestamptz; ret jsonb;
begin
 select exists(select 1 from sankalp.owners where email=lower(x.email)) into own from auth.users x
 where x.id=u and x.email_confirmed_at is not null and x.deleted_at is null and (x.banned_until is null or x.banned_until<now());
 if own is null or not exists(select 1 from sankalp.members where id=u and (own or status='approved')) then
 raise exception 'Sign in with an approved account first'; end if;
 if op='login' then
 if not own then raise exception 'Verified owner account required'; end if;
 select * into a from sankalp.mock_admin where login='MAN9BHARA' for update;
 if not found then raise exception 'Administrator has not been provisioned'; end if;
 if a.blocked>now() then return '{"error":"Locked for 15 minutes after five failures"}'; end if;
 pw:=coalesce(payload->>'password','');
 if payload->>'login' is distinct from a.login or pw='' or octet_length(pw)>72 or extensions.crypt(pw,a.secret) is distinct from a.secret then
 update sankalp.mock_admin set failures=(failures+1)%5,blocked=case when failures>=4 then now()+interval '15 min' end where login=a.login;
 return '{"error":"Invalid credentials"}';
 end if;
 update sankalp.mock_admin set failures=0,blocked=null where login=a.login;
 delete from sankalp.mock_sessions where expires<now();
 t:=encode(extensions.gen_random_bytes(32),'hex');
 insert into sankalp.mock_sessions values(extensions.digest(t,'sha256'),u,now()+interval '4 hours',a.login);
 return jsonb_build_object('token',t,'rotate',a.rotate);
 end if;
 if payload ? 'token' or op in ('dashboard','save','toggle','reset','grant','release','password','logout','file') then
 if not own then raise exception 'Admin access denied'; end if;
 select d.* into a from sankalp.mock_admin d join sankalp.mock_sessions s using(login)
 where s.owner_id=u and s.digest=extensions.digest(payload->>'token','sha256') and s.expires>now() for update of d;
 if not found then raise exception 'Admin session expired'; end if;
 if op='logout' then delete from sankalp.mock_sessions where owner_id=u; return '{}'; end if;
 if op='password' then
 pw:=coalesce(payload->>'password','');
 if length(pw)<12 or octet_length(pw)>72 or pw!~'[A-Z]' or pw!~'[a-z]' or pw!~'[0-9]' or extensions.crypt(pw,a.secret)=a.secret then
 raise exception 'Use a different password with 12+ characters, uppercase, lowercase and a number (max 72 bytes)'; end if;
 update sankalp.mock_admin set secret=extensions.crypt(pw,extensions.gen_salt('bf',11)),rotate=false where login=a.login;
 delete from sankalp.mock_sessions where login=a.login and digest<>extensions.digest(payload->>'token','sha256');
 return '{}';
 end if;
 if a.rotate then raise exception 'Change the initial password first'; end if;
 adm:=true;
 end if;
 for m in select * from sankalp.attempts where finished is null and not archived and deadline<=now() and (adm or student=u) for update loop
 perform sankalp.finish(m.id);
 end loop;
 if op='file' then
 f:=u::text||'/'||gen_random_uuid()::text;
 insert into sankalp.mock_files(path,owner_id) values(f,u);
 return jsonb_build_object('path',f);
 elsif op='save' then
 b:=payload->'body'; qs:=b->'rows'; n:=jsonb_array_length(qs);
 if not coalesce(jsonb_typeof(qs)='array' and n between 1 and 500 and length(trim(b->>'title'))>0
 and length(trim(b->>'subject'))>0 and (b->>'minutes')::int between 1 and 1440 and (b->>'max')::int between 1 and 100
 and (b->>'pass')::numeric between 0 and 100 and (b->>'pos')::numeric between 0.0001 and 1000
 and b->>'neg' ~ '^[0-9]+([.][0-9]+)?(/[1-9][0-9]*)?$'
 and coalesce((b->>'start')::timestamptz,'-infinity')<coalesce((b->>'end')::timestamptz,'infinity')
 and (select bool_and(jsonb_typeof(b->flag) is not distinct from 'boolean') from unnest(array['shuffle','mix','answers','explain','retest','instant']) flag),false)
 then raise exception 'Check settings, date range and paper length'; end if;
 select count(distinct s),md5(string_agg(s,chr(31) order by s)) into cnt,f from
 (select lower(regexp_replace(trim(q->>'question'),'\s+',' ','g')) s from jsonb_array_elements(qs) q) z;
 if cnt<>n then raise exception 'Duplicate or missing question'; end if;
 if exists(select 1 from sankalp.papers where fingerprint=f and id is distinct from k) then raise exception 'Question paper already exists'; end if;
 if payload->>'publish'='true' and exists(select 1 from jsonb_array_elements(qs) q where
 not coalesce(q->>'correct_answer' in ('A','B','C','D') and q->>'difficulty' in ('Easy','Medium','Hard')
 and (select count(distinct lower(trim(q->>('option_'||opt))))=4 from unnest(array['a','b','c','d']) opt)
 and (select bool_and(coalesce(length(trim(q->>col)),0)>0) from unnest(array['question_id','subject','chapter','question','option_a','option_b','option_c','option_d','explanation']) col),false))
 then raise exception 'Incomplete question, explanation, answer or options'; end if;
 if k is null then
 insert into sankalp.papers(body,fingerprint,published,enabled) values(b,f,coalesce((payload->>'publish')::boolean,false),coalesce((payload->>'publish')::boolean,false) and (payload->>'enabled')::boolean) returning id into k;
 else
 update sankalp.papers set body=b,fingerprint=f,revision=revision+1,updated=now(),published=(payload->>'publish')::boolean,
 enabled=(payload->>'publish')::boolean and (payload->>'enabled')::boolean where id=k and revision=(payload->>'revision')::int;
 if not found then raise exception 'Paper changed. Reopen the latest version.'; end if;
 end if;
 elsif op='toggle' then
 update sankalp.papers set enabled=(payload->>'enabled')::boolean where id=k and published;
 if not found then raise exception 'Publish the paper first'; end if;
 elsif op in ('reset','grant','release') then
 update sankalp.attempts set archived=archived or op='reset',extra=extra or op='grant',released=released or op='release'
 where id=k and finished is not null;
 if not found then raise exception 'Completed attempt required'; end if;
 end if;
 if op in ('save','toggle','grant','release','reset') then
 insert into sankalp.mock_log values(u,op,k,now());
 perform realtime.send('{}','mock','sankalp:catalog',true);
 return jsonb_build_object('id',k);
 end if;
 if op in ('list','dashboard') then
 select jsonb_build_object('now',now(),'papers',coalesce((select jsonb_agg(jsonb_build_object('id',z.id,'revision',z.revision,'published',z.published,'enabled',z.enabled,
 'count',jsonb_array_length(z.body->'rows'),'body',case when adm then z.body else z.body-'rows'-'file' end) order by z.updated desc)
 from sankalp.papers z where adm or (z.published and z.enabled and coalesce((z.body->>'end')::timestamptz,'infinity')>now()
 and (exists(select 1 from sankalp.attempts where student=u and paper=z.id and extra)
 or (select count(*) from sankalp.attempts where student=u and paper=z.id and not archived and not practice and finished is not null)
 < case when (z.body->>'retest')::boolean then (z.body->>'max')::int else 1 end))),'[]'),
 'attempts',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'student',y.student_name,'paper',x.paper,'serial',x.serial,'started',x.started,
 'finished',x.finished,'deadline',x.deadline,'title',x.snapshot->>'title','archived',x.archived,'practice',x.practice,'released',x.released,'result',case when adm or x.released then x.result end)
 order by x.started desc) from sankalp.attempts x join sankalp.members y on y.id=x.student where (adm or x.student=u) and (x.finished is not null or not x.archived)),'[]'),
 'last',(select max(at_time) from sankalp.mock_log where action in ('begin','submit','sync') and (adm or actor=u))) into ret;
 return ret;
 end if;
 if op in ('begin','retry') then
 if op='retry' then
 select * into prev from sankalp.attempts where id=k and student=u and released and finished is not null and (snapshot->>'answers')::boolean;
 if not found then raise exception 'Review unavailable'; end if;
 k:=prev.paper;
 end if;
 select * into p from sankalp.papers where id=k and published and enabled for update;
 b:=p.body;
 if b is null or (b->>'start')::timestamptz>now() or (b->>'end')::timestamptz<=now() then raise exception 'Test not active';end if;
 select * into m from sankalp.attempts where paper=k and student=u and not archived and finished is null;
 if not found then
 select count(*)+1,count(*) filter(where not archived and not practice) into n,cnt from sankalp.attempts where student=u and paper=k;
 if op='retry' then
 b:=prev.snapshot;
 select jsonb_agg(q order by i) into qs from jsonb_array_elements(b->'rows') with ordinality e(q,i) where prev.responses->'picks'->>((i-1)::text)<>q->>'correct_answer';
 if qs is null then raise exception 'No wrong answers'; end if;
 b:=b||jsonb_build_object('rows',qs,'title','Practice · '||(b->>'title'),'instant',true);
 elsif cnt>=(case when (b->>'retest')::boolean then (b->>'max')::int else 1 end) then
 update sankalp.attempts set extra=false where student=u and paper=k and extra;
 if not found then raise exception 'Attempt limit reached'; end if;
 end if;
 select jsonb_agg(case when (b->>'mix')::boolean then sankalp.mix(q) else q end order by case when (b->>'shuffle')::boolean then random() else i end)
 into qs from jsonb_array_elements(b->'rows') with ordinality e(q,i);
 due:=least(now()+make_interval(mins=>(b->>'minutes')::int),(p.body->>'end')::timestamptz);
 insert into sankalp.attempts(student,paper,version,snapshot,serial,deadline,practice) values(u,k,p.revision,b||jsonb_build_object('rows',qs),n,due,op='retry') returning * into m;
 insert into sankalp.mock_log values(u,'begin',m.id,now());
 end if;
 k:=m.id;
 end if;
 select * into m from sankalp.attempts where id=k and (student=u or (adm and op='detail')) for update;
 if not found then raise exception 'Attempt unavailable'; end if;
 if op in ('sync','submit') and m.finished is null then
 if (payload->>'rev')::int is distinct from m.rev then raise exception 'Another device saved changes. Reopen this test.'; end if;
 r:=payload->'responses';
 if jsonb_typeof(r->'picks') is distinct from 'object' or octet_length(r::text)>50000 or exists(
 select 1 from jsonb_each_text(r->'picks') where key!~'^(0|[1-9][0-9]*)$' or key::int>=jsonb_array_length(m.snapshot->'rows') or value is null or value not in ('A','B','C','D'))
 then raise exception 'Invalid responses'; end if;
 update sankalp.attempts set responses=r,rev=rev+1 where id=k returning * into m;
 insert into sankalp.mock_log values(u,op,k,now());
 if op='submit' then perform sankalp.finish(k); select * into m from sankalp.attempts where id=k;
 else return jsonb_build_object('rev',m.rev,'now',now()); end if;
 elsif op='bookmark' and m.finished is not null then
 n:=(payload->>'idx')::int;
 delete from sankalp.question_bookmarks where student=u and attempt=k and idx=n;
 if not found then insert into sankalp.question_bookmarks values(u,k,n); end if;
 end if;
 b:=m.snapshot;
 if m.finished is not null and not (adm or m.released) then return jsonb_build_object('pending',true,'id',k); end if;
 select jsonb_agg((q-'correct_answer'-'explanation') ||
 case when m.finished is not null and (adm or (b->>'answers')::boolean) then
 jsonb_build_object('correct_answer',q->>'correct_answer')||case when adm or (b->>'explain')::boolean then jsonb_build_object('explanation',q->>'explanation') else '{}'::jsonb end
 else '{}'::jsonb end order by i)
 into qs from jsonb_array_elements(b->'rows') with ordinality e(q,i);
 return jsonb_build_object('id',k,'body',(b-'file')||jsonb_build_object('rows',qs),'started',m.started,'deadline',m.deadline,'now',now(),
 'finished',m.finished,'responses',m.responses,'rev',m.rev,'result',m.result,'serial',m.serial,'student',(select student_name from sankalp.members where id=m.student),
 'bookmarks',coalesce((select jsonb_agg(idx) from sankalp.question_bookmarks where student=m.student and attempt=k),'[]'));
end $$;
revoke execute on function public.sankalp_mock(text,jsonb) from public,anon;
grant execute on function public.sankalp_mock(text,jsonb) to authenticated;
