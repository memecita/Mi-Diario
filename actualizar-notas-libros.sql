-- Ejecutar una sola vez en Supabase > SQL Editor.
-- Agrega notas independientes a cada libro sin borrar los registros existentes.

alter table public.books
add column if not exists notes text not null default '';
