-- Liga o convite pelo app, o plano e o link para o profissional. Rodar uma vez no SQL Editor do Supabase (pode rodar de novo sem problema).
-- É a junção de convites.sql e links.sql, mais a função que avisa o app do que já está ligado.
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

-- Link para o profissional: um resumo congelado, aberto sem conta por quem tem o endereço, com validade e cancelamento.
-- O endereço leva uma chave aleatória de 256 bits; aqui fica só o resumo criptográfico dela, então nem o banco permite abrir o link.
-- Ninguém lê esta tabela direto: tudo passa pela função ritual-link.
create table if not exists public.links_profissional (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chave_hash text not null unique,
  area text not null check (area in ('treino', 'dieta', 'pele')),
  para text not null default '' check (length(para) <= 60),
  resumo jsonb check (octet_length(resumo::text) <= 120000),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  cancelado_em timestamptz,
  visto_em timestamptz,
  visitas int not null default 0,
  devolucao text check (length(devolucao) <= 12000),
  devolvido_por text check (length(devolvido_por) <= 80),
  devolvido_em timestamptz,
  usado_em timestamptz,
  avisado boolean not null default false
);
create index if not exists links_profissional_user on public.links_profissional (user_id, criado_em desc);
alter table public.links_profissional enable row level security;
revoke all on public.links_profissional from anon, authenticated;

-- Vencido ou cancelado: o resumo é apagado na hora do cancelamento ou, no máximo, no dia seguinte ao vencimento; a linha some em 30 dias.
create or replace function ritual.limpar_links() returns void language sql security definer set search_path = '' as $$
  update public.links_profissional set resumo = null where resumo is not null and (expira_em < now() or cancelado_em is not null);
  delete from public.links_profissional where greatest(expira_em, coalesce(devolvido_em, expira_em)) < now() - interval '30 days' or cancelado_em < now() - interval '30 days';
$$;
select cron.schedule('ritual-links', '40 6 * * *', 'select ritual.limpar_links()');

-- Cinto e suspensório: as tabelas e funções internas já estavam fora do alcance (RLS e esquema fechado); aqui sai também a permissão que sobrava.
revoke all on public.app_secrets, public.garmin_import, public.push_sent from anon, authenticated;
revoke all on public.records, public.user_secrets, public.push_subs, public.app_errors from anon;
revoke execute on all functions in schema ritual from public, anon, authenticated;
create index if not exists push_subs_user on public.push_subs (user_id);

create or replace function public.recursos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('links', true, 'convites', ritual.dona(), 'plano', ritual.plano(auth.uid()))
$$;
revoke all on function public.recursos() from public, anon, authenticated;
grant execute on function public.recursos() to authenticated;
select 'Pronto: convites, plano e link ligados.' as resultado;
