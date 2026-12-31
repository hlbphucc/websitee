alter table public.readora_creators add column handle text;
create table public.readora_signup_limits (
  bucket timestamptz primary key,
  attempts int not null
);
alter table public.readora_signup_limits enable row level security;
revoke all on public.readora_signup_limits from public,anon,authenticated;
grant all on public.readora_signup_limits to service_role;
create function public.readora_signup_slot() returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
  delete from public.readora_signup_limits where bucket < now()-interval '2 days';
  insert into public.readora_signup_limits as limits values(date_trunc('hour',now()),1)
  on conflict(bucket) do update set attempts=limits.attempts+1 returning attempts into n;
  return n<=30;
end $$;
revoke all on function public.readora_signup_slot() from public,anon,authenticated;
grant execute on function public.readora_signup_slot() to service_role;
