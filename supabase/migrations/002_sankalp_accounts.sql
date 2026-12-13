-- Standalone migration. Do not run the earlier prototype or its seed on a fresh project.
create schema if not exists sankalp;
revoke all on schema sankalp from public, anon, authenticated;
create table sankalp.owners (
  email text primary key check (email = lower(email))
);
create table sankalp.members (
  id uuid primary key references auth.users(id) on delete cascade,
  student_name text not null,
  target_year int not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  progress jsonb not null default '{}',
  revision bigint not null default 0
);
create table sankalp.catalog (
  singleton boolean primary key default true check(singleton),
  contents jsonb not null default '{}',
  revision bigint not null default 0
);
insert into sankalp.catalog default values;
alter table sankalp.owners enable row level security;
alter table sankalp.members enable row level security;
alter table sankalp.catalog enable row level security;
revoke all on all tables in schema sankalp from public, anon, authenticated;

-- Only this function can read private data. Identity comes from the verified session.
create or replace function public.sankalp_portal(op text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  mail text;
  meta jsonb;
  owner_ok boolean;
  member sankalp.members;
  rev bigint;
  yr int;
begin
  select lower(u.email), u.raw_user_meta_data into mail,meta from auth.users u
    where u.id=who and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now());
  if mail is null then raise exception 'Verify your email and sign in again'; end if;
  owner_ok := exists(select 1 from sankalp.owners where email=mail);
  if op='load' then
    yr := extract(year from current_date)::int+1;
    if meta->>'target_year' ~ '^[0-9]{4}$' then yr := (meta->>'target_year')::int; end if;
    insert into sankalp.members(id,student_name,target_year)
    values(who,left(coalesce(nullif(trim(meta->>'full_name'),''),split_part(mail,'@',1)),80),yr)
    on conflict(id) do nothing;
  end if;
  select * into member from sankalp.members where id=who;
  if not found then raise exception 'Please sign in again'; end if;
  if not owner_ok and member.status <> 'approved' then
    if op='load' then return jsonb_build_object('status',member.status); end if;
    raise exception 'Student approval required';
  end if;
  if op='load' then
    return jsonb_build_object('id',who,'name',member.student_name,'year',member.target_year,
      'status',case when owner_ok then 'admin' else member.status end,
      'progress',member.progress,'revision',member.revision,
      'catalog',(select jsonb_build_object('contents',contents,'revision',revision) from sankalp.catalog));
  elsif op='save' then
    update sankalp.members set progress=payload->'progress', revision=revision+1
      where id=who and (owner_ok or status='approved') and revision=(payload->>'revision')::bigint
      and jsonb_typeof(payload->'progress')='object'
      returning revision into rev;
    if not found then raise exception 'Progress changed elsewhere. Reload before continuing.'; end if;
    return to_jsonb(rev);
  end if;
  if not owner_ok then raise exception 'Administrator required'; end if;
  if op='review' then
    update sankalp.members set status=payload->>'status', reviewed_at=now(), reviewed_by=who
      where id=(payload->>'id')::uuid and id<>who and payload->>'status' in ('approved','rejected');
    if not found then raise exception 'Invalid review'; end if;
  end if;
  if op in ('review','students') then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'student_id',m.id,
      'student_email',u.email,'student_name',m.student_name,'target_year',m.target_year,
      'status',m.status,'requested_at',m.requested_at,'reviewed_at',m.reviewed_at)
      order by m.requested_at desc),'[]'::jsonb)
      from sankalp.members m join auth.users u on m.id=u.id
      where not exists(select 1 from sankalp.owners o where o.email=lower(u.email)));
  elsif op='publish' then
    update sankalp.catalog set contents=payload->'contents', revision=revision+1
      where revision=(payload->>'revision')::bigint and jsonb_typeof(payload->'contents')='object'
      returning revision into rev;
    if not found then raise exception 'Another admin published changes. Reload first.'; end if;
    return to_jsonb(rev);
  end if;
  raise exception 'Unknown operation';
end $$;
revoke execute on function public.sankalp_portal(text,jsonb) from public, anon;
grant execute on function public.sankalp_portal(text,jsonb) to authenticated;
