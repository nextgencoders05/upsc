insert into storage.buckets(id,name,public,file_size_limit) values('sankalp-papers','sankalp-papers',false,31457280) on conflict do nothing;
create function public.sankalp_upload_allowed(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
select exists(select 1 from sankalp.mock_files f join sankalp.mock_sessions s on s.owner_id=f.owner_id
join sankalp.mock_admin a using(login)
where f.path=object_path and f.owner_id=auth.uid() and s.expires>now() and not a.rotate and f.created>now()-interval '5 minutes')
$$;
revoke execute on function public.sankalp_upload_allowed(text) from public,anon;
grant execute on function public.sankalp_upload_allowed(text) to authenticated;
create policy "Only pre-authorized new original files" on storage.objects for insert to authenticated
with check(bucket_id='sankalp-papers' and public.sankalp_upload_allowed(name));
-- No client reads, replacements or deletion of originals.
-- If pg_cron is enabled, run the following as the database owner.
-- select cron.schedule('sankalp-expiry','* * * * *',$job$select sankalp.finish(id) from sankalp.attempts where finished is null and not archived and deadline <= now();$job$);
