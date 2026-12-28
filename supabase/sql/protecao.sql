-- Proteções do Ritual (dez/2026): cadastro fechado, limite de uso da IA e registro de erros. O backup e a saúde do sistema estão em copias.sql.

create schema if not exists ritual;
revoke all on schema ritual from public, anon, authenticated;

-- App de uma pessoa só: depois da primeira conta, ninguém mais se cadastra.
-- Para reabrir (ex.: recriar a conta dela): drop trigger ritual_uma_conta on auth.users;
create or replace function ritual.uma_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users) then raise exception 'Cadastro fechado.'; end if;
  return new;
end $$;
drop trigger if exists ritual_uma_conta on auth.users;
create trigger ritual_uma_conta before insert on auth.users for each row execute function ritual.uma_conta();

-- Erros do app, para aparecerem no aviso diário.
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  at timestamptz not null default now(),
  source text not null check (length(source) <= 40),
  message text not null check (length(message) <= 500)
);
alter table public.app_errors enable row level security;
drop policy if exists app_errors_insert_own on public.app_errors;
create policy app_errors_insert_own on public.app_errors for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists app_errors_select_own on public.app_errors;
create policy app_errors_select_own on public.app_errors for select to authenticated using ((select auth.uid()) = user_id);

-- Teto diário de chamadas de IA por função.
create table if not exists ritual.ai_usage (day date not null, fn text not null, n int not null, primary key (day, fn));
create or replace function public.ai_allow(p_fn text, p_limit int) returns boolean language sql security definer set search_path = '' as $$
  insert into ritual.ai_usage as u values ((now() at time zone 'America/Sao_Paulo')::date, p_fn, 1)
  on conflict (day, fn) do update set n = u.n + 1
  returning n <= p_limit
$$;
revoke all on function public.ai_allow(text, int) from public, anon, authenticated;
grant execute on function public.ai_allow(text, int) to service_role;

alter function public.records_touch() set search_path = public;
