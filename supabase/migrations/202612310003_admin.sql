alter table public.readora_series add column hidden boolean not null default false;
alter table public.readora_chapters add column hidden boolean not null default false;

create or replace view public.readora_catalog with (security_invoker=true) as
select s.id,s.title,s.creator,s.cover,
jsonb_agg(jsonb_build_object('id',c.number,'name','Chương '||c.number,'images',c.images,'ready',true) order by c.number) chapters
from public.readora_series s join public.readora_chapters c on s.id=c.series
where not s.hidden and not c.hidden group by s.id;

-- Only the Edge Function supplies actor, after checking the Supabase session.
create function public.readora_admin(actor uuid, cmd text, payload jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  target uuid := (payload->>'id')::uuid;
  new_title text := trim(payload->>'title');
begin
  perform 1 from public.readora_creators where id=actor and role='admin' for share;
  if not found then raise exception 'Forbidden'; end if;
  if cmd='list' then
    return jsonb_build_object(
      'creators',coalesce((select jsonb_agg(u order by u.created_at desc) from public.readora_creators u where u.role<>'admin'),'[]'),
      'stories',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('chapters',(
        select jsonb_agg(jsonb_build_object('number',c.number,'hidden',c.hidden,'pages',cardinality(c.images)) order by c.number desc)
        from public.readora_chapters c where c.series=s.id
      )) order by s.title) from public.readora_series s),'[]')
    );
  elsif cmd='preview' then
    return (select to_jsonb(images) from public.readora_chapters where series=target and number=(payload->>'number')::int);
  elsif cmd='role' and payload->>'role' in ('creator','blocked') then
    update public.readora_creators set role=payload->>'role'
      where id=target and role<>'admin' and role=payload->>'before' and role<>payload->>'role';
  elsif cmd='rename' and length(new_title) between 1 and 100 then
    update public.readora_series set title=new_title where id=target and title=payload->>'before';
  elsif cmd='series' and jsonb_typeof(payload->'hidden')='boolean' then
    update public.readora_series set hidden=not hidden where id=target and hidden<>(payload->>'hidden')::boolean;
  elsif cmd='chapter' and jsonb_typeof(payload->'hidden')='boolean' then
    update public.readora_chapters set hidden=not hidden where series=target and number=(payload->>'number')::int
      and hidden<>(payload->>'hidden')::boolean;
  else raise exception 'Invalid command';
  end if;
  if not found then raise exception 'Stale change'; end if;
  return 'true'::jsonb;
end $$;
revoke all on function public.readora_admin(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.readora_admin(uuid,text,jsonb) to service_role;
