-- Proteções do Ritual (dez/2026): cadastro fechado, backup diário, limite de uso da IA, registro de erros e saúde do sistema.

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

-- Backup diário dentro do banco: 7 dias e mais os 4 últimos domingos. Protege de apagão por erro, não da perda do projeto.
create table if not exists ritual.records_backup (taken_on date not null, like public.records);
create index if not exists records_backup_dia on ritual.records_backup (taken_on);

create or replace function ritual.backup() returns int language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; n int;
begin
  delete from ritual.records_backup where taken_on = hoje;
  insert into ritual.records_backup select hoje, r.* from public.records r;
  get diagnostics n = row_count;
  delete from ritual.records_backup where taken_on <= hoje - 7 and (extract(dow from taken_on) <> 0 or taken_on <= hoje - 35);
  delete from public.app_errors where at < now() - interval '30 days';
  return n;
end $$;

-- Restauração: devolve o que sumiu ou foi excluído desde a cópia do dia. Não sobrescreve o que está ativo hoje.
-- A data de alteração vira "agora" para o app baixar de novo. Uso: select ritual.restaurar('2026-12-25', 'workout');
create or replace function ritual.restaurar(dia date, tipo text default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.records (id, user_id, kind, data, deleted, client_updated_at, server_updated_at)
  select b.id, b.user_id, b.kind, jsonb_set(b.data, '{updatedAt}', to_jsonb((extract(epoch from now()) * 1000)::bigint)), b.deleted, now(), now()
  from ritual.records_backup b where b.taken_on = dia and not b.deleted and (tipo is null or b.kind = tipo)
  on conflict (user_id, id) do update set data = excluded.data, deleted = false, client_updated_at = excluded.client_updated_at
    where public.records.deleted;
  get diagnostics n = row_count;
  return n;
end $$;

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

-- Saúde do sistema, só com sim ou não (lida pelo monitor do GitHub com a chave pública).
create or replace function public.ritual_health() returns json language sql stable security definer set search_path = '' as $$
  with s as (select
    exists (select 1 from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'ritual-cron' and d.status = 'succeeded' and d.start_time > now() - interval '30 minutes') as agendador,
    (select count(*) from net._http_response where created > now() - interval '1 hour' and (timed_out or status_code >= 400)) < 3 as funcoes,
    exists (select 1 from ritual.records_backup where taken_on >= (now() at time zone 'America/Sao_Paulo')::date - 1) as backup,
    (select count(*) from public.app_errors where at > now() - interval '24 hours') < 5 as app)
  select json_build_object('ok', agendador and funcoes and backup and app, 'agendador', agendador, 'funcoes', funcoes, 'backup', backup, 'app', app) from s
$$;
revoke all on function public.ritual_health() from public;
grant execute on function public.ritual_health() to anon, authenticated;

alter function public.records_touch() set search_path = public;

select cron.schedule('ritual-backup', '10 6 * * *', 'select ritual.backup()');
