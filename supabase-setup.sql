-- MI ARCHIVO · SUPABASE / POSTGRESQL
-- Ejecutar una sola vez desde Supabase > SQL Editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text default '',
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.journal_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  page_date date default current_date,
  title text not null default '',
  body text not null default '',
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, page_number)
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  author text default '',
  genre text default '',
  opinion text default '',
  quote text default '',
  status text default 'Quiero leerlo',
  rating integer check (rating between 1 and 5),
  cover_path text,
  created_at timestamptz not null default now()
);

-- Notas adicionales de cada libro (también actualiza instalaciones existentes).
alter table public.books
  add column if not exists notes text not null default '';

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  title text default '',
  description text default '',
  photo_date date default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.personal_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  note_key text not null,
  content text not null default '',
  updated_at timestamptz not null default now(),
  primary key(user_id, note_key)
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'default',
  created_at timestamptz not null default now()
);

-- Función segura para crear los datos iniciales de cada cuenta.
create or replace function public.create_new_user_data()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name, role)
  values (
    new.id,
    'user_' || replace(left(new.id::text, 8), '-', ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    'user'
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.journal_pages (user_id, page_number)
  select new.id, n
  from generate_series(1, 100) as n
  on conflict (user_id, page_number) do nothing;

  return new;
end;
$$;

drop trigger if exists on_user_created on auth.users;
create trigger on_user_created
after insert on auth.users
for each row execute procedure public.create_new_user_data();

-- Completar cuentas que ya existían antes de ejecutar este SQL.
insert into public.profiles (id, username, display_name, role)
select u.id, 'user_' || replace(left(u.id::text, 8), '-', ''),
       coalesce(u.raw_user_meta_data ->> 'display_name', ''), 'user'
from auth.users u
on conflict (id) do nothing;

insert into public.user_settings (user_id)
select id from auth.users
on conflict (user_id) do nothing;

insert into public.journal_pages (user_id, page_number)
select u.id, n
from auth.users u
cross join generate_series(1, 100) as n
on conflict (user_id, page_number) do nothing;

-- Activar RLS.
alter table public.profiles enable row level security;
alter table public.journal_pages enable row level security;
alter table public.books enable row level security;
alter table public.photos enable row level security;
alter table public.personal_notes enable row level security;
alter table public.user_settings enable row level security;

-- Perfil: cada persona solo ve su perfil.
drop policy if exists "profile_select_own" on public.profiles;
create policy "profile_select_own" on public.profiles
for select to authenticated using (auth.uid() = id);

drop policy if exists "profile_update_own" on public.profiles;
create policy "profile_update_own" on public.profiles
for update to authenticated using (auth.uid() = id)
with check (auth.uid() = id);

-- No permitir que los usuarios cambien su propio rol.
revoke update on public.profiles from authenticated;
grant update (username, display_name) on public.profiles to authenticated;

-- Diario: solo propietario.
drop policy if exists "journal_select_own" on public.journal_pages;
create policy "journal_select_own" on public.journal_pages
for select to authenticated using (auth.uid() = user_id);
drop policy if exists "journal_insert_own" on public.journal_pages;
create policy "journal_insert_own" on public.journal_pages
for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "journal_update_own" on public.journal_pages;
create policy "journal_update_own" on public.journal_pages
for update to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);
drop policy if exists "journal_delete_own" on public.journal_pages;
create policy "journal_delete_own" on public.journal_pages
for delete to authenticated using (auth.uid() = user_id);


-- Impedir que el diario quede con menos de 100 páginas, incluso fuera de la interfaz.
create or replace function public.keep_minimum_journal_pages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  remaining_pages integer;
begin
  select count(*) into remaining_pages
  from public.journal_pages
  where user_id = old.user_id;

  if remaining_pages <= 100 then
    raise exception 'El diario debe conservar al menos 100 páginas.';
  end if;

  return old;
end;
$$;

drop trigger if exists enforce_minimum_journal_pages on public.journal_pages;
create trigger enforce_minimum_journal_pages
before delete on public.journal_pages
for each row execute procedure public.keep_minimum_journal_pages();

-- Libros.
drop policy if exists "books_all_own" on public.books;
create policy "books_all_own" on public.books
for all to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Fotos.
drop policy if exists "photos_all_own" on public.photos;
create policy "photos_all_own" on public.photos
for all to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Notas de portada.
drop policy if exists "notes_all_own" on public.personal_notes;
create policy "notes_all_own" on public.personal_notes
for all to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Configuración.
drop policy if exists "settings_all_own" on public.user_settings;
create policy "settings_all_own" on public.user_settings
for all to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Almacenamiento privado de fotos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-memories', 'private-memories', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists "memory_select_own_folder" on storage.objects;
create policy "memory_select_own_folder" on storage.objects
for select to authenticated using (
  bucket_id = 'private-memories'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "memory_insert_own_folder" on storage.objects;
create policy "memory_insert_own_folder" on storage.objects
for insert to authenticated with check (
  bucket_id = 'private-memories'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "memory_update_own_folder" on storage.objects;
create policy "memory_update_own_folder" on storage.objects
for update to authenticated using (
  bucket_id = 'private-memories'
  and (storage.foldername(name))[1] = auth.uid()::text
) with check (
  bucket_id = 'private-memories'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "memory_delete_own_folder" on storage.objects;
create policy "memory_delete_own_folder" on storage.objects
for delete to authenticated using (
  bucket_id = 'private-memories'
  and (storage.foldername(name))[1] = auth.uid()::text
);
