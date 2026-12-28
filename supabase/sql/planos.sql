-- Planos: grátis (2 áreas + hábitos e metas), completo (todas as áreas, sem IA), ia (200 usos), ia_mais (400 usos) e ilimitado (trava de 900 contra abuso). Depende de liberar.sql e limites.sql.
-- Nada aqui abre o cadastro nem liga a venda: update ritual.abertura set aberto = true / set venda = true.
alter table ritual.assinaturas add column if not exists plano text not null default 'ia';
alter table ritual.assinaturas add column if not exists cliente text;
alter table ritual.assinaturas add column if not exists evento_em timestamptz;
alter table ritual.assinaturas drop constraint if exists assinaturas_plano;
alter table ritual.assinaturas add constraint assinaturas_plano check (plano in ('completo', 'ia', 'ia_mais', 'ilimitado'));
alter table ritual.abertura add column if not exists venda boolean not null default false;

-- As 2 áreas de quem está no grátis. A escolha fica no banco para valer em todos os aparelhos.
create table if not exists ritual.areas (user_id uuid primary key references auth.users(id) on delete cascade, areas text[] not null, trocou_em date);
alter table ritual.areas enable row level security;
revoke all on ritual.areas from public, anon, authenticated;

-- Convite (decisão dela em 28/12/2026): 14 dias com tudo, contados da entrada (ou do convite, se a conta já existia). Depois vale a assinatura ou o grátis.
create or replace function ritual.convite_ate(p_user uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(u.created_at, c.criado_em) + interval '14 days' from auth.users u join ritual.convites c on c.email = lower(u.email) where u.id = p_user
$$;
revoke all on function ritual.convite_ate(uuid) from public, anon, authenticated;

create or replace function ritual.plano(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when u.id = (select id from auth.users order by created_at limit 1) then 'dona'
    when ritual.convite_ate(u.id) > now() then 'convite'
    else coalesce((select s.plano from ritual.assinaturas s where s.user_id = u.id and s.ate > now()), 'gratis') end
  from auth.users u where u.id = p_user
$$;
revoke all on function ritual.plano(uuid) from public, anon, authenticated;

create or replace function public.pode_usar(p_user uuid) returns boolean language sql security definer set search_path = '' as $$
  select coalesce(ritual.plano(p_user) in ('dona', 'convite', 'ia', 'ia_mais', 'ilimitado'), false)
$$;
revoke all on function public.pode_usar(uuid) from public, anon, authenticated;
grant execute on function public.pode_usar(uuid) to service_role;

create or replace function ritual.teto_mes(p_plano text) returns int language sql immutable set search_path = '' as $$
  select case p_plano when 'dona' then null when 'convite' then 200 when 'ia' then 200 when 'ia_mais' then 400 when 'ilimitado' then 900 else 0 end
$$;
revoke all on function ritual.teto_mes(text) from public, anon, authenticated;

create or replace function ritual.mes() returns date language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
$$;
revoke all on function ritual.mes() from public, anon, authenticated;

-- Escolher até 2 áreas é livre; tirar uma para pôr outra vale uma vez por mês. Nenhum registro é apagado.
create or replace function public.escolher_areas(p_areas text[]) returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); novas text[]; velho ritual.areas; saem int;
begin
  if eu is null or ritual.plano(eu) is distinct from 'gratis' then raise exception 'A escolha de áreas é só do plano Começo.'; end if;
  select array_agg(distinct a) into novas from unnest(p_areas) a;
  if novas is null or cardinality(novas) > 2 or not novas <@ array['treino', 'dieta', 'pele', 'mente', 'tarefas', 'carreira', 'leitura', 'ciclo'] then
    raise exception 'Escolha até 2 áreas.';
  end if;
  perform pg_advisory_xact_lock(hashtext(eu::text));
  select * into velho from ritual.areas where user_id = eu;
  select count(*) into saem from unnest(coalesce(velho.areas, '{}')) a where not a = any (novas);
  if saem > 1 then raise exception 'Dá para trocar uma área por vez.'; end if;
  if saem = 1 and velho.trocou_em >= ritual.mes() then raise exception 'Você já trocou uma área neste mês. A próxima troca abre no dia 1º.'; end if;
  insert into ritual.areas values (eu, novas, null)
  on conflict (user_id) do update set areas = excluded.areas, trocou_em = case when saem = 1 then (now() at time zone 'America/Sao_Paulo')::date else ritual.areas.trocou_em end;
end $$;
revoke all on function public.escolher_areas(text[]) from public, anon, authenticated;
grant execute on function public.escolher_areas(text[]) to authenticated;

-- Para os lembretes: null = todas as áreas; vazio = grátis que ainda não escolheu.
create or replace function public.areas_abertas(p_user uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select case when ritual.plano(p_user) = 'gratis' then coalesce((select a.areas from ritual.areas a where a.user_id = p_user), '{}') end
$$;

-- Gravada só pela função ritual-pagar, depois de conferir a assinatura na Stripe. Aviso antigo que chega atrasado não passa por cima do novo.
create or replace function public.assinatura_gravar(p_user uuid, p_plano text, p_ate timestamptz, p_ref text, p_cliente text, p_em timestamptz) returns void
language sql security definer set search_path = '' as $$
  insert into ritual.assinaturas as s (user_id, plano, ate, origem, ref, cliente, evento_em)
    select p_user, p_plano, p_ate, 'stripe', p_ref, p_cliente, p_em from auth.users u where u.id = p_user
  on conflict (user_id) do update set plano = excluded.plano, ate = excluded.ate, origem = 'stripe', ref = excluded.ref, cliente = excluded.cliente, evento_em = excluded.evento_em, atualizado_em = now()
    where (s.evento_em is null or s.evento_em <= excluded.evento_em)
      and (s.ref is not distinct from excluded.ref or excluded.ate > now()) -- o fim de uma assinatura antiga não encerra a atual
$$;
-- O cliente da Stripe é guardado antes da compra, ainda sem plano nenhum.
create or replace function public.assinatura_cliente(p_user uuid, p_cliente text) returns void language sql security definer set search_path = '' as $$
  insert into ritual.assinaturas as s (user_id, ate, origem, cliente) values (p_user, now(), 'stripe', p_cliente)
  on conflict (user_id) do update set cliente = excluded.cliente where s.cliente is null
$$;
create or replace function public.assinatura_de(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('plano', ritual.plano(p_user), 'venda', coalesce((select venda from ritual.abertura), false),
    'ref', s.ref, 'cliente', s.cliente, 'ativa', coalesce(s.ate > now(), false), 'convidada', ritual.convite_ate(p_user) is not null)
  from (select 1) x left join ritual.assinaturas s on s.user_id = p_user
$$;
revoke all on function public.areas_abertas(uuid), public.assinatura_gravar(uuid, text, timestamptz, text, text, timestamptz), public.assinatura_de(uuid), public.assinatura_cliente(uuid, text) from public, anon, authenticated;
grant execute on function public.areas_abertas(uuid), public.assinatura_gravar(uuid, text, timestamptz, text, text, timestamptz), public.assinatura_de(uuid), public.assinatura_cliente(uuid, text) to service_role;

-- Busca de alimento e fotos não usam IA e valem em todos os planos: teto diário próprio, fora da conta dos usos de IA.
create table if not exists ritual.buscas (day date not null, user_id uuid not null references auth.users(id) on delete cascade, n int not null default 0, primary key (day, user_id));
alter table ritual.buscas enable row level security;
revoke all on ritual.buscas from public, anon, authenticated;
create or replace function public.pode_buscar(p_user uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; q int;
begin
  insert into ritual.buscas as b values (hoje, p_user, 1) on conflict (day, user_id) do update set n = b.n + 1 returning n into q;
  delete from ritual.buscas where user_id = p_user and day < hoje;
  return q <= 400;
end $$;
revoke all on function public.pode_buscar(uuid) from public, anon, authenticated;
grant execute on function public.pode_buscar(uuid) to service_role;

-- O que o app pergunta ao entrar.
create or replace function public.recursos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('links', true, 'convites', ritual.dona(), 'plano', p.plano, 'teto', ritual.teto_mes(p.plano),
    'usos', coalesce((select sum(u.n) from ritual.ai_usage_user u where u.user_id = auth.uid() and u.day >= ritual.mes()), 0),
    'areas', a.areas, 'trocou', coalesce(a.trocou_em >= ritual.mes(), false),
    'venda', coalesce((select venda from ritual.abertura), false),
    'paga', coalesce(s.ate > now() and s.ref is not null, false), 'gerencia', s.ref is not null,
    -- Convite: até quando vale o período completo e se o desconto da primeira assinatura ainda está de pé.
    'convite_ate', ritual.convite_ate(auth.uid()), 'desconto', p.plano <> 'dona' and s.ref is null and ritual.convite_ate(auth.uid()) is not null)
  from (select ritual.plano(auth.uid()) as plano) p
    left join ritual.areas a on a.user_id = auth.uid()
    left join ritual.assinaturas s on s.user_id = auth.uid()
$$;
revoke all on function public.recursos() from public, anon, authenticated;
grant execute on function public.recursos() to authenticated;
