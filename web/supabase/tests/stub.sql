-- The parts of a Supabase project the migration relies on.
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
