-- Convites pelo app: só a conta mais antiga (dona) lista, convida e retira. A trava do cadastro continua no gatilho de pessoas.sql.
create or replace function ritual.dona() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and auth.uid() = (select id from auth.users order by created_at limit 1)
$$;
revoke all on function ritual.dona() from public, anon, authenticated;

create or replace function public.convites_listar() returns table (email text, criado_em timestamptz, entrou boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app vê os convites.'; end if;
  return query select c.email, c.criado_em, exists (select 1 from auth.users u where lower(u.email) = c.email)
    from ritual.convites c order by c.criado_em desc;
end $$;

create or replace function public.convidar(p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(p_email));
begin
  if not ritual.dona() then raise exception 'Só quem administra o app convida.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 200 then raise exception 'Confira o e-mail.'; end if;
  if (select count(*) from ritual.convites) >= 50 then raise exception 'Limite de 50 convites. Retire um antes.'; end if;
  insert into ritual.convites (email) values (e) on conflict do nothing;
end $$;

create or replace function public.desconvidar(p_email text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app retira convites.'; end if;
  delete from ritual.convites where email = lower(btrim(p_email));
end $$;

revoke all on function public.convites_listar(), public.convidar(text), public.desconvidar(text) from public, anon, authenticated;
grant execute on function public.convites_listar(), public.convidar(text), public.desconvidar(text) to authenticated;

-- Plano: a IA é de quem administra, de quem foi convidado ou de quem assina. O resto do app é gratuito.
-- A assinatura é gravada só pelo servidor, quando o pagamento for confirmado (cobrança ainda não ligada).
create table if not exists ritual.assinaturas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ate timestamptz not null,
  origem text not null default '',
  ref text,
  atualizado_em timestamptz not null default now()
);
-- Cadastro aberto a todos: começa desligado. Para abrir no lançamento: update ritual.abertura set aberto = true;
create table if not exists ritual.abertura (id boolean primary key default true check (id), aberto boolean not null default false);
insert into ritual.abertura (id) values (true) on conflict do nothing;
alter table ritual.assinaturas enable row level security;
alter table ritual.abertura enable row level security;
revoke all on ritual.assinaturas, ritual.abertura from public, anon, authenticated;

create or replace function ritual.uma_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users)
    and not coalesce((select a.aberto from ritual.abertura a), false)
    and not exists (select 1 from ritual.convites c where c.email = lower(new.email)) then
    raise exception 'Cadastro fechado.';
  end if;
  return new;
end $$;

create or replace function ritual.plano(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when u.id = (select id from auth.users order by created_at limit 1) then 'dona'
    when exists (select 1 from ritual.convites c where c.email = lower(u.email)) then 'convite'
    when exists (select 1 from ritual.assinaturas s where s.user_id = u.id and s.ate > now()) then 'assinante'
    else 'gratis' end
  from auth.users u where u.id = p_user
$$;
revoke all on function ritual.plano(uuid) from public, anon, authenticated;

create or replace function public.pode_usar(p_user uuid) returns boolean language sql security definer set search_path = '' as $$
  select coalesce(ritual.plano(p_user) <> 'gratis', false)
$$;
revoke all on function public.pode_usar(uuid) from public, anon, authenticated;
grant execute on function public.pode_usar(uuid) to service_role;

-- Quanto a IA consome por dia e modelo (só números), base para o preço do plano.
create table if not exists ritual.ai_gasto (day date not null, fn text not null, modelo text not null, n int not null default 0, entrada bigint not null default 0, saida bigint not null default 0, primary key (day, fn, modelo));
alter table ritual.ai_gasto enable row level security;
revoke all on ritual.ai_gasto from public, anon, authenticated;
create or replace function public.ai_gasto(p_fn text, p_modelo text, p_entrada bigint, p_saida bigint) returns void language sql security definer set search_path = '' as $$
  insert into ritual.ai_gasto as g values ((now() at time zone 'America/Sao_Paulo')::date, p_fn, left(p_modelo, 60), 1, greatest(p_entrada, 0), greatest(p_saida, 0))
  on conflict (day, fn, modelo) do update set n = g.n + 1, entrada = g.entrada + excluded.entrada, saida = g.saida + excluded.saida
$$;
revoke all on function public.ai_gasto(text, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_gasto(text, text, bigint, bigint) to service_role;
