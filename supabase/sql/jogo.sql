-- Usa ritual.cortesias (cortesia.sql): rode aquele antes.
-- Jogo da constância. O estado só é gravado pela função ritual-jogo. O dia de IA livre libera a IA naquele dia,
-- sem contar no teto do mês; os tetos diários de cada função continuam valendo. Roda por último, depois de planos.sql:
-- rodar planos.sql, limites.sql ou liberar.sql de novo exige rodar este em seguida.
create table if not exists ritual.jogo (user_id uuid primary key references auth.users(id) on delete cascade, estado jsonb not null, versao int not null default 1, atualizado_em timestamptz not null default now());
create table if not exists ritual.dia_livre (user_id uuid not null references auth.users(id) on delete cascade, dia date not null, primary key (user_id, dia));
alter table ritual.jogo enable row level security;
alter table ritual.dia_livre enable row level security;
revoke all on ritual.jogo, ritual.dia_livre from public, anon, authenticated;

create or replace function public.jogo_ler(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('estado', j.estado, 'versao', j.versao) from ritual.jogo j where j.user_id = p_user
$$;

-- Grava só se ninguém gravou depois da leitura.
create or replace function public.jogo_gravar(p_user uuid, p_estado jsonb, p_versao int, p_livre date) returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_versao = 0 then
    insert into ritual.jogo (user_id, estado) values (p_user, p_estado) on conflict (user_id) do nothing;
  else
    update ritual.jogo set estado = p_estado, versao = versao + 1, atualizado_em = now() where user_id = p_user and versao = p_versao;
  end if;
  get diagnostics n = row_count;
  if n = 1 and p_livre is not null then insert into ritual.dia_livre values (p_user, p_livre) on conflict do nothing; end if;
  return n = 1;
end $$;

create or replace function ritual.livre_hoje(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ritual.dia_livre where user_id = p_user and dia = (now() at time zone 'America/Sao_Paulo')::date)
$$;
revoke all on function public.jogo_ler(uuid), public.jogo_gravar(uuid, jsonb, int, date), ritual.livre_hoje(uuid) from public, anon, authenticated;
grant execute on function public.jogo_ler(uuid), public.jogo_gravar(uuid, jsonb, int, date) to service_role;

create or replace function public.pode_usar(p_user uuid) returns boolean language sql security definer set search_path = '' as $$
  select coalesce(ritual.plano(p_user) in ('dona', 'convite', 'ia', 'ia_mais', 'ilimitado') or ritual.livre_hoje(p_user), false)
$$;

create or replace function public.ai_allow_user(p_user uuid, p_fn text, p_limit int) returns boolean language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; do_dia int; teto int := ritual.teto_mes(ritual.plano(p_user));
begin
  insert into ritual.ai_usage_user as u values (hoje, p_user, p_fn, 1)
  on conflict (day, user_id, fn) do update set n = u.n + 1 returning n into do_dia;
  if do_dia > p_limit then return false; end if;
  -- Quem só tem IA pelo dia livre: 30 usos no dia, somando todas as funções. Quem já tem IA no plano não muda.
  if ritual.livre_hoje(p_user) and teto = 0 then
    return (select coalesce(sum(n), 0) from ritual.ai_usage_user a where a.user_id = p_user and a.day = hoje) <= 30;
  end if;
  return teto is null or (select coalesce(sum(n), 0) from ritual.ai_usage_user a where a.user_id = p_user and a.day >= date_trunc('month', hoje)::date
    and not exists (select 1 from ritual.dia_livre l where l.user_id = p_user and l.dia = a.day)) <= teto;
end $$;

create or replace function public.recursos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('links', true, 'convites', ritual.dona(), 'plano', p.plano, 'teto', ritual.teto_mes(p.plano), 'livre', ritual.livre_hoje(auth.uid()), 'cortesia', ritual.cortesias(auth.uid()),
    'usos', coalesce((select sum(u.n) from ritual.ai_usage_user u where u.user_id = auth.uid() and u.day >= ritual.mes()
      and not exists (select 1 from ritual.dia_livre l where l.user_id = u.user_id and l.dia = u.day)), 0),
    'areas', a.areas, 'trocou', coalesce(a.trocou_em >= ritual.mes(), false),
    'venda', coalesce((select venda from ritual.abertura), false),
    'paga', coalesce(s.ate > now() and s.ref is not null, false), 'gerencia', s.ref is not null,
    -- Convite: até quando vale o período completo e se o desconto da primeira assinatura ainda está de pé.
    'convite_ate', ritual.convite_ate(auth.uid()), 'desconto', p.plano <> 'dona' and s.ref is null and ritual.convite_ate(auth.uid()) is not null)
  from (select ritual.plano(auth.uid()) as plano) p
    left join ritual.areas a on a.user_id = auth.uid()
    left join ritual.assinaturas s on s.user_id = auth.uid()
$$;

-- Plano de uma conta, para a função saber quem concorre a prêmio.
create or replace function public.jogo_plano(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select ritual.plano(p_user)
$$;
revoke all on function public.jogo_plano(uuid) from public, anon, authenticated;
grant execute on function public.jogo_plano(uuid) to service_role;

-- Pedidos de troca. Quem administra envia o código do cartão-presente; a pessoa vê o dela no app.
create table if not exists ritual.resgate (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  produto text not null, ritos int not null, caminho text not null, pedido_em timestamptz not null default now(), cupom text, enviado_em timestamptz);
alter table ritual.resgate enable row level security;
revoke all on ritual.resgate from public, anon, authenticated;

create or replace function public.jogo_resgatar(p_user uuid, p_estado jsonb, p_versao int, p_resgate jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.jogo_gravar(p_user, p_estado, p_versao, null) then return false; end if;
  insert into ritual.resgate (user_id, produto, ritos, caminho) values (p_user, p_resgate->>'produto', (p_resgate->>'ritos')::int, p_resgate->>'caminho');
  return true;
end $$;
revoke all on function public.jogo_resgatar(uuid, jsonb, int, jsonb) from public, anon, authenticated;
grant execute on function public.jogo_resgatar(uuid, jsonb, int, jsonb) to service_role;

create or replace function public.meus_resgates() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'produto', r.produto, 'pedido_em', r.pedido_em, 'cupom', r.cupom) order by r.pedido_em desc), '[]'::jsonb)
  from ritual.resgate r where r.user_id = auth.uid()
$$;
create or replace function public.resgates_pendentes() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'produto', r.produto, 'pedido_em', r.pedido_em, 'quem', u.email) order by r.pedido_em), '[]'::jsonb)
  from ritual.resgate r join auth.users u on u.id = r.user_id where ritual.dona() and r.cupom is null
$$;
create or replace function public.enviar_cupom(p_id uuid, p_cupom text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not coalesce(ritual.dona(), false) or length(trim(coalesce(p_cupom, ''))) not between 3 and 200 then return false; end if;
  update ritual.resgate set cupom = trim(p_cupom), enviado_em = now() where id = p_id and cupom is null;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.meus_resgates(), public.resgates_pendentes(), public.enviar_cupom(uuid, text) from public, anon;
grant execute on function public.meus_resgates(), public.resgates_pendentes(), public.enviar_cupom(uuid, text) to authenticated;
