-- Real-time updates. Apply after 002_sankalp_accounts.sql.
-- Triggers broadcast tiny "something changed" messages (revision numbers only, never study data)
-- on private Supabase Realtime topics. Clients then re-read through public.sankalp_portal,
-- which keeps doing every access check.
--
--   sankalp:member:<user id>  progress saved on another device, or approval status changed
--   sankalp:catalog           an admin published chapters, questions, tests or reward settings
--   sankalp:admins            someone requested access, or a request was reviewed

-- Who may listen to which topic. Security definer because sankalp tables are closed to clients.
create or replace function public.sankalp_live_allowed(topic text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  mail text;
  owner_ok boolean;
begin
  if who is null then return false; end if;
  if topic = 'sankalp:member:' || who::text then return true; end if;
  select lower(u.email) into mail from auth.users u
    where u.id = who and u.email_confirmed_at is not null and u.deleted_at is null;
  if mail is null then return false; end if;
  owner_ok := exists(select 1 from sankalp.owners where email = mail);
  if topic = 'sankalp:admins' then return owner_ok; end if;
  if topic = 'sankalp:catalog' then
    return owner_ok or exists(select 1 from sankalp.members where id = who and status = 'approved');
  end if;
  return false;
end $$;
revoke execute on function public.sankalp_live_allowed(text) from public, anon;
grant execute on function public.sankalp_live_allowed(text) to authenticated;

-- Only allowed users can receive messages on Sankalp topics. Clients cannot send on them.
drop policy if exists "sankalp live receive" on realtime.messages;
create policy "sankalp live receive" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() like 'sankalp:%'
    and public.sankalp_live_allowed(realtime.topic())
  );

create or replace function sankalp.broadcast_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform realtime.send(jsonb_build_object('id', new.id), 'requested', 'sankalp:admins', true);
    return new;
  end if;
  if new.revision is distinct from old.revision then
    perform realtime.send(jsonb_build_object('revision', new.revision), 'progress',
      'sankalp:member:' || new.id::text, true);
  end if;
  if new.status is distinct from old.status then
    perform realtime.send(jsonb_build_object('status', new.status), 'status',
      'sankalp:member:' || new.id::text, true);
    perform realtime.send(jsonb_build_object('id', new.id), 'reviewed', 'sankalp:admins', true);
  end if;
  return new;
end $$;

create or replace function sankalp.broadcast_catalog()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.revision is distinct from old.revision then
    perform realtime.send(jsonb_build_object('revision', new.revision), 'published', 'sankalp:catalog', true);
  end if;
  return new;
end $$;

revoke execute on function sankalp.broadcast_member() from public, anon, authenticated;
revoke execute on function sankalp.broadcast_catalog() from public, anon, authenticated;

drop trigger if exists sankalp_member_live on sankalp.members;
create trigger sankalp_member_live after insert or update on sankalp.members
  for each row execute function sankalp.broadcast_member();
drop trigger if exists sankalp_catalog_live on sankalp.catalog;
create trigger sankalp_catalog_live after update on sankalp.catalog
  for each row execute function sankalp.broadcast_catalog();
