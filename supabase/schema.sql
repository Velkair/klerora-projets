-- Klerora - Projets — base de données de synchronisation (Supabase / PostgreSQL)
-- Un « foyer » regroupe les personnes qui partagent les mêmes données.
-- Chaque élément (projet, tâche, historique, réglages partagés) est stocké en JSON.

create extension if not exists pgcrypto;

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null,
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.items (
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('project', 'task', 'history', 'shared')),
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null,           -- date de modification côté appareil
  server_updated_at timestamptz not null default clock_timestamp(), -- curseur de synchro
  updated_by uuid default auth.uid(),
  primary key (household_id, kind, id)
);
create index if not exists items_cursor on public.items (household_id, server_updated_at);

-- Le curseur serveur avance à chaque écriture
create or replace function public.touch_item() returns trigger language plpgsql set search_path = public as $$
begin
  new.server_updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
for each row execute function public.touch_item();

-- Appartenance (security definer pour éviter la récursion des règles)
create or replace function public.is_member(hid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from household_members where household_id = hid and user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.items enable row level security;

drop policy if exists households_read on public.households;
create policy households_read on public.households for select using (public.is_member(id));
drop policy if exists households_rename on public.households;
create policy households_rename on public.households for update using (public.is_member(id));

drop policy if exists members_read on public.household_members;
create policy members_read on public.household_members for select using (public.is_member(household_id));
drop policy if exists members_leave on public.household_members;
create policy members_leave on public.household_members for delete using (user_id = auth.uid());
drop policy if exists members_rename on public.household_members;
create policy members_rename on public.household_members for update using (user_id = auth.uid());

drop policy if exists items_read on public.items;
create policy items_read on public.items for select using (public.is_member(household_id));
-- Pas d'écriture directe : tout passe par push_items (dernière modification gagnante)

-- Créer un foyer : renvoie l'identifiant et le code d'invitation
create or replace function public.create_household(p_name text, p_display_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  hid uuid;
  code text;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  loop
    code := 'FOYER-';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from households where invite_code = code);
  end loop;
  insert into households (name, invite_code) values (coalesce(nullif(trim(p_name), ''), 'Notre foyer'), code) returning id into hid;
  insert into household_members (household_id, user_id, display_name) values (hid, auth.uid(), coalesce(trim(p_display_name), ''));
  return json_build_object('id', hid, 'code', code);
end $$;

-- Rejoindre un foyer avec son code
create or replace function public.join_household(p_code text, p_display_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  h households;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into h from households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'invalid_code'; end if;
  if (select count(*) from household_members where household_id = h.id) >= 8 then raise exception 'household_full'; end if;
  insert into household_members (household_id, user_id, display_name)
  values (h.id, auth.uid(), coalesce(trim(p_display_name), ''))
  on conflict (household_id, user_id) do update set display_name = excluded.display_name;
  return json_build_object('id', h.id, 'code', h.invite_code, 'name', h.name);
end $$;

-- Envoi groupé : la version la plus récente gagne
create or replace function public.push_items(p_household uuid, p_items jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not public.is_member(p_household) then raise exception 'not_member'; end if;
  with src as (
    select x->>'kind' as kind, x->>'id' as id, x->'data' as data, (x->>'updated_at')::timestamptz as updated_at
    from jsonb_array_elements(p_items) as x
  ), up as (
    insert into items (household_id, kind, id, data, updated_at)
    select p_household, kind, id, data, updated_at from src
    on conflict (household_id, kind, id) do update
      set data = excluded.data, updated_at = excluded.updated_at
      where items.updated_at <= excluded.updated_at
    returning 1
  )
  select count(*) into n from up;
  return n;
end $$;

revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.join_household(text, text) from public, anon;
revoke execute on function public.push_items(uuid, jsonb) from public, anon;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.push_items(uuid, jsonb) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

-- Temps réel : prévenir l'autre téléphone dès qu'un élément change
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;

-- Droits de base (les règles RLS ci-dessus filtrent ensuite ligne par ligne)
grant usage on schema public to authenticated;
grant select on public.households, public.household_members, public.items to authenticated;
grant update (name) on public.households to authenticated;
grant update (display_name) on public.household_members to authenticated;
grant delete on public.household_members to authenticated;

revoke all on public.households, public.household_members, public.items from anon;
revoke insert, update, delete on public.items from authenticated;
revoke insert on public.households, public.household_members from authenticated;
