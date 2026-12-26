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

-- Ao ligar (NO_AR em src/sync/links.ts), acrescentar em public/privacidade.html, em 'Quem recebe':
-- <p><b>Quem te acompanha,</b> só se você criar um link: quem tiver o endereço vê o resumo que você escolheu, até a data que você marcou. Dá para cancelar a qualquer momento, e o resumo sai do servidor. Vencido, sai no dia seguinte. O que a pessoa escrever de volta fica na sua conta.</p>
