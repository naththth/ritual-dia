-- Várias pessoas: entrada só por convite, limite de IA por pessoa e exclusão de conta.
-- Sem nenhum convite cadastrado, o cadastro continua fechado.
-- Convidar: insert into ritual.convites (email) values ('pessoa@exemplo.com');  (e permitir novos cadastros no painel)
-- Retirar o acesso à IA: delete from ritual.convites where email = 'pessoa@exemplo.com';

create table if not exists ritual.convites (email text primary key check (email = lower(email)), criado_em timestamptz not null default now());

create or replace function ritual.uma_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users) and not exists (select 1 from ritual.convites c where c.email = lower(new.email)) then
    raise exception 'Cadastro fechado.';
  end if;
  return new;
end $$;

-- Pode usar as funções pagas: a conta mais antiga (dona) ou quem está na lista de convites.
-- Primeira versão; a que vale é a de planos.sql. Rodou este arquivo de novo? Rode planos.sql em seguida.
create or replace function public.pode_usar(p_user uuid) returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u where u.id = p_user and (
      u.id = (select id from auth.users order by created_at limit 1)
      or exists (select 1 from ritual.convites c where c.email = lower(u.email))))
$$;

create table if not exists ritual.ai_usage_user (day date not null, user_id uuid not null, fn text not null, n int not null default 0, primary key (day, user_id, fn));

create or replace function public.ai_allow_user(p_user uuid, p_fn text, p_limit int) returns boolean language sql security definer set search_path = '' as $$
  insert into ritual.ai_usage_user as u values ((now() at time zone 'America/Sao_Paulo')::date, p_user, p_fn, 1)
  on conflict (day, user_id, fn) do update set n = u.n + 1
  returning n <= p_limit
$$;

-- O que não sai sozinho quando a conta é apagada (o resto é apagado em cascata).
create or replace function public.apagar_sobras(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from ritual.records_backup where user_id = p_user;
  delete from public.app_errors where user_id = p_user;
  delete from ritual.ai_usage_user where user_id = p_user;
  delete from ritual.convites c using auth.users u where u.id = p_user and c.email = lower(u.email);
end $$;

revoke all on function public.pode_usar(uuid), public.ai_allow_user(uuid, text, int), public.apagar_sobras(uuid) from public, anon, authenticated;
grant execute on function public.pode_usar(uuid), public.ai_allow_user(uuid, text, int), public.apagar_sobras(uuid) to service_role;

create or replace function public.e_a_primeira_conta(p_user uuid) returns boolean language sql security definer set search_path = '' as $$
  select p_user = (select id from auth.users order by created_at limit 1)
$$;
revoke all on function public.e_a_primeira_conta(uuid) from public, anon, authenticated;
grant execute on function public.e_a_primeira_conta(uuid) to service_role;
