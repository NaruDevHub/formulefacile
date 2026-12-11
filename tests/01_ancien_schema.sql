-- Reproduit l'ANCIENNE base (avant la mise à jour) pour tester la migration sur des données existantes. Test local uniquement.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade, email text, role text not null default 'user',
  plan text not null default 'gratuit', statut text not null default 'aucun', fin_periode timestamptz,
  stripe_customer_id text unique, created_at timestamptz not null default now());
alter table public.profiles add column if not exists pseudo text;
alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists premium_jusqu_au timestamptz;
create unique index if not exists profils_pseudo_unique on public.profiles (lower(pseudo)) where pseudo is not null;
alter table public.profiles enable row level security;
create policy "lire son profil" on public.profiles for select using (auth.uid() = id);
create or replace function public.creer_profil() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing; return new; end; $$;
create trigger apres_inscription after insert on auth.users for each row execute function public.creer_profil();
create table public.annonces (id bigint generated always as identity primary key, titre text not null, texte text not null, created_at timestamptz not null default now());
alter table public.annonces enable row level security;
create policy "tout le monde lit" on public.annonces for select using (true);
create table public.usage (cle text not null, jour date not null default current_date, n int not null default 0, primary key (cle, jour));
alter table public.usage enable row level security;
create table public.stats_mensuelles (user_id uuid not null references auth.users(id) on delete cascade, mois date not null, n int not null default 0, primary key (user_id, mois));
alter table public.stats_mensuelles enable row level security;
create function public.compter_utilisation(p_user uuid) returns void language sql as $$
  insert into public.stats_mensuelles (user_id, mois, n) values (p_user, date_trunc('month', current_date)::date, 1)
  on conflict (user_id, mois) do update set n = public.stats_mensuelles.n + 1; $$;
create function public.classement_mois(p_mois date default null) returns table (pseudo text, avatar text, role text, n int)
language sql stable security definer set search_path = public as $$
  select p.pseudo, p.avatar, p.role, s.n from public.stats_mensuelles s join public.profiles p on p.id = s.user_id
  where s.mois = coalesce(p_mois, date_trunc('month', current_date)::date) and p.pseudo is not null order by s.n desc limit 100; $$;
