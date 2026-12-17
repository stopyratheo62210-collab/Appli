-- Artois Loc · base de données (à coller dans Supabase > SQL Editor, une seule fois)

-- Un seul tableau pour tout : une ligne = un document (col = parc, locations, clients, reglages, public, demandes, resas)
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);

-- Les e-mails autorisés à gérer (mode gestion). À remplir plus bas.
create table if not exists public.admins (email text primary key);

-- Les réservations déjà envoyées par e-mail (pour ne jamais envoyer deux fois)
create table if not exists public.notified (req_id text primary key, at timestamptz not null default now());

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  -- compte non anonyme, e-mail confirmé, et présent dans la liste admins
  select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
     and exists (select 1 from auth.users u join public.admins a on lower(a.email) = lower(u.email)
                 where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;

create or replace function public.touch() returns trigger language plpgsql as $$
begin
  -- mêmes données renvoyées : on ignore (pas d'écriture, pas d'alerte « en direct » aux visiteurs)
  if new.data = old.data then return null; end if;
  new.updated_at := now(); return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs for each row execute function public.touch();

alter table public.docs enable row level security;
alter table public.admins enable row level security;
alter table public.notified enable row level security;
-- admins et notified : aucune règle = personne n'y touche depuis le site (seules les fonctions serveur y accèdent)

drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select using (
  col in ('public', 'resas')
  or public.is_admin()
  or (col = 'demandes' and id = auth.uid()::text)
);

-- Réservations en ligne ouvertes ? (interrupteur Gestion › Menu, publié dans public/catalogue). Fermées par défaut.
create or replace function public.resa_ouvertes() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'ouvert')::boolean from public.docs where col = 'public' and id = 'catalogue'), false)
$$;
grant execute on function public.resa_ouvertes() to anon, authenticated;

-- Un visiteur ne peut écrire que SA demande et SA réservation (document à son identifiant), de taille limitée
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert with check (
  public.is_admin()
  or (col in ('demandes', 'resas') and id = auth.uid()::text and pg_column_size(data) < 60000 and public.resa_ouvertes())
);
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update using (
  public.is_admin() or (col in ('demandes', 'resas') and id = auth.uid()::text)
) with check (
  public.is_admin()
  or (col in ('demandes', 'resas') and id = auth.uid()::text and pg_column_size(data) < 60000 and public.resa_ouvertes())
);
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete using (public.is_admin());

-- Mise à jour en direct
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Photos (bon de sortie, retour, signature, photos du matériel)
insert into storage.buckets (id, name, public) values ('photos', 'photos', true)
on conflict (id) do nothing;
drop policy if exists photos_admin_write on storage.objects;
create policy photos_admin_write on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_admin());
drop policy if exists photos_admin_del on storage.objects;
create policy photos_admin_del on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_admin());

-- >>> Mets ici l'adresse e-mail du compte gestion <<<
insert into public.admins (email) values ('artoislocation@gmail.com') on conflict do nothing;
create table if not exists public.acceptations(
  req_id text primary key,
  uid uuid,
  kind text,
  cgl_version text,
  cgl_date text,
  client_at text,
  qualite text,
  anticipation boolean,
  recorded_at timestamptz not null default now()
);
alter table public.acceptations enable row level security;

-- Compteur de visites anonyme (un total par jour, sans cookie ni identifiant)
create table if not exists public.visites (jour date primary key, n integer not null default 0);
alter table public.visites enable row level security;
create or replace function public.compter_visite() returns void
language sql volatile security definer set search_path = public as $$
  insert into public.visites (jour, n) values ((now() at time zone 'Europe/Paris')::date, 1)
  on conflict (jour) do update set n = least(public.visites.n + 1, 1000000);
$$;
create or replace function public.stats_visites(depuis date) returns table (jour date, n integer)
language sql stable security definer set search_path = public as $$
  select v.jour, v.n from public.visites v where public.is_admin() and v.jour >= depuis order by v.jour;
$$;
revoke all on function public.compter_visite() from public;
revoke all on function public.stats_visites(date) from public;
grant execute on function public.compter_visite() to anon, authenticated;
grant execute on function public.stats_visites(date) to authenticated;
revoke execute on function public.stats_visites(date) from anon;
