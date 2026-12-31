create table public.readora_creators (
 id uuid primary key references auth.users(id),
 name text not null check (length(name) between 1 and 60),
 role text not null default 'pending' check (role in ('pending','creator','admin','blocked')),
 created_at timestamptz not null default now()
);
create table public.readora_images (
 id uuid primary key,
 owner uuid not null references public.readora_creators(id),
 url text unique not null,
 bytes integer not null check(bytes between 1 and 10000000),
 created_at timestamptz not null default now()
);
create index readora_images_owner on public.readora_images(owner,created_at);
create table public.readora_series (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references public.readora_creators(id),
 title text not null check(length(title) between 1 and 100),
 cover text not null,
 creator text not null
);
create unique index readora_titles on public.readora_series(lower(title));
create table public.readora_chapters (
 series uuid references public.readora_series(id) not null,
 number integer not null check(number between 1 and 999999),
 images text[] not null check(cardinality(images) between 1 and 150),
 created_at timestamptz not null default now(),
 primary key(series,number)
);
alter table public.readora_creators enable row level security;
alter table public.readora_images enable row level security;
alter table public.readora_series enable row level security;
alter table public.readora_chapters enable row level security;
revoke all on public.readora_creators,public.readora_images,public.readora_series,public.readora_chapters from public,anon,authenticated;
grant all on public.readora_creators,public.readora_images,public.readora_series,public.readora_chapters to service_role;

create function public.readora_publish(actor uuid, existing_id uuid, book_title text, chapter_no integer, cover_id uuid, page_ids uuid[])
returns uuid language plpgsql set search_path='' as $$
declare
  pen text;
  artwork text;
  pages text[];
  size_total bigint;
  target uuid := existing_id;
begin
  select name into strict pen from public.readora_creators where id=actor and role in ('creator','admin') for update;
  select array_agg(i.url order by p.pos),sum(i.bytes) into pages,size_total
  from unnest(page_ids) with ordinality as p(id,pos)
  join public.readora_images i on i.id=p.id and i.owner=actor;
  if pages is null or cardinality(pages)<>cardinality(page_ids) or
    cardinality(page_ids)<>(select count(distinct x) from unnest(page_ids) x) then
    raise exception 'Invalid pages';
  end if;
  if target is null then
    select url,size_total+bytes into strict artwork,size_total from public.readora_images where id=cover_id and owner=actor;
    insert into public.readora_series(owner,title,creator,cover) values(actor,trim(book_title),pen,artwork) returning id into target;
  elsif not exists(select 1 from public.readora_series where id=target and owner=actor) then
    raise exception 'Not owner';
  end if;
  if size_total>100000000 then raise exception 'Too large'; end if;
  insert into public.readora_chapters(series,number,images) values(target,chapter_no,pages);
  return target;
end $$;
revoke all on function public.readora_publish(uuid,uuid,text,integer,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.readora_publish(uuid,uuid,text,integer,uuid,uuid[]) to service_role;

create view public.readora_catalog with (security_invoker=true) as
select s.id,s.title,s.creator,s.cover,
jsonb_agg(jsonb_build_object('id',c.number,'name','Chương '||c.number,'images',c.images,'ready',true) order by c.number) chapters
from public.readora_series s join public.readora_chapters c on s.id=c.series group by s.id;
revoke all on public.readora_catalog from public,anon,authenticated;
grant select on public.readora_catalog to service_role;
