-- O mínimo do Supabase e das tabelas de que admin.sql depende. Só para o teste local.
do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema ritual; create schema cron; create schema net; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, created_at timestamptz default now(), last_sign_in_at timestamptz, raw_user_meta_data jsonb default '{}');
create table auth.sessions(user_id uuid references auth.users(id) on delete cascade, refreshed_at timestamp);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
create table public.records(id text,user_id uuid,kind text,data jsonb,deleted boolean default false,client_updated_at timestamptz,server_updated_at timestamptz default now());
create table public.push_subs(user_id uuid, id int); create table public.app_secrets(key text primary key,value text);
create table public.app_errors(id bigint generated always as identity,user_id uuid,at timestamptz default now(),source text,message text);
create table ritual.convites(email text primary key, criado_em timestamptz default now());
create table ritual.ai_usage_user(day date,user_id uuid,fn text,n int);
create table ritual.resgate(id uuid, user_id uuid references auth.users(id) on delete cascade, cupom text);
create function public.ritual_health() returns json language sql as $$ select '{"ok":true}'::json $$;
