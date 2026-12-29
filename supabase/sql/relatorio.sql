-- Relatório do mês de quem está no Começo (pedido dela em 29/12/2026).
-- Roda depois de admin.sql (que cria a fila de e-mails) e sempre que admin.sql rodar de novo: refaz email_vale, fila_montar,
-- email_pronto e email_reservar com o e-mail 'relatorio_mensal'. Pode repetir.
-- A conta, os números e a leitura nascem em ritual-relatorio; o e-mail sai por ritual-admin, só depois do toque dela.

create table if not exists ritual.relatorios (
  user_id uuid not null references auth.users(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  primary key (user_id, mes)
);
-- Só o clique e o destino: nada do que a pessoa registrou.
create table if not exists ritual.cliques (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  mes text not null,
  destino text not null check (destino in ('app', 'planos', 'seumes')),
  em timestamptz not null default now()
);
create index if not exists cliques_user on ritual.cliques (user_id, em);
-- Quem não teve dias suficientes no mês: não entra de novo na lista da geração.
create table if not exists ritual.relatorio_pulou (
  user_id uuid not null references auth.users(id) on delete cascade, mes text not null, primary key (user_id, mes)
);
alter table ritual.relatorios enable row level security;
alter table ritual.cliques enable row level security;
alter table ritual.relatorio_pulou enable row level security;
revoke all on ritual.relatorios, ritual.cliques, ritual.relatorio_pulou from public, anon, authenticated;

create or replace function ritual.mes_nome(p_mes text) returns text language sql immutable set search_path = '' as $$
  select (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[substr(p_mes, 6, 2)::int]
$$;

/* ---------- Regras do e-mail ---------- */
create or replace function ritual.email_vale(e ritual.emails) returns boolean language sql stable security definer set search_path = '' as $$
  select case e.tipo
    when 'convite' then e.user_id is null and exists (select 1 from ritual.convites c where c.email = e.para) and not exists (select 1 from auth.users u where lower(u.email) = e.para)
    when 'boas_vindas' then exists (select 1 from auth.users u where u.id = e.user_id and u.created_at > now() - interval '7 days')
    when 'meio_teste' then now() < ritual.convite_ate(e.user_id) - interval '3 days'
    when 'fim_teste' then now() < ritual.convite_ate(e.user_id)
    when 'teste_acabou' then ritual.plano(e.user_id) = 'gratis' and now() < ritual.convite_ate(e.user_id) + interval '14 days'
    when 'pagamento_recusado' then exists (select 1 from ritual.stripe_espelho s where s.user_id = e.user_id and s.status in ('past_due', 'unpaid') and coalesce(s.fatura, s.ref) = e.ref)
    when 'cancelamento' then exists (select 1 from ritual.stripe_espelho s where s.ref = e.ref and (s.cancela_no_fim or s.status = 'canceled') and s.cancelada_em > now() - interval '7 days')
    when 'pos_saida' then ritual.plano(e.user_id) = 'gratis' and exists (select 1 from ritual.stripe_espelho s where s.ref = e.ref and s.encerrada_em > now() - interval '14 days')
    -- O relatório vale para quem continua no Começo, durante o mês em que foi gerado.
    when 'relatorio_mensal' then ritual.plano(e.user_id) = 'gratis' and exists (select 1 from ritual.relatorios r where r.user_id = e.user_id and r.mes = e.ref) and e.criado_em > now() - interval '25 days'
    else e.criado_em > now() - interval '14 days' end
    and not (exists (select 1 from ritual.email_modelo m where m.tipo = e.tipo and m.novidade) and exists (select 1 from ritual.sem_novidades n where n.user_id = e.user_id))
$$;
revoke all on function ritual.email_vale(ritual.emails) from public, anon, authenticated;

create or replace function ritual.fila_montar() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('ritual.fila'));
  -- Convite mandado antes de a pessoa criar a conta passa a ser dela, e sai junto se ela apagar a conta.
  update ritual.emails e set user_id = u.id from auth.users u where e.user_id is null and lower(u.email) = e.para;
  insert into ritual.emails (user_id, para, tipo, ref)
  with gente as (
    select u.id, lower(u.email) as para, u.created_at, ritual.convite_ate(u.id) as ate, ritual.plano(u.id) as plano
    from auth.users u where u.email is not null and u.id <> (select id from auth.users order by created_at limit 1)
  ), ultima as (select distinct on (user_id) * from ritual.stripe_espelho order by user_id, criada_em desc nulls last)
  select null::uuid, c.email, 'convite', '' from ritual.convites c where not exists (select 1 from auth.users u where lower(u.email) = c.email)
  union all select id, para, 'boas_vindas', '' from gente where created_at > now() - interval '7 days' and ate is not null
  union all select id, para, 'meio_teste', '' from gente where plano = 'convite' and now() >= ate - interval '7 days' and now() < ate - interval '3 days'
  union all select id, para, 'fim_teste', '' from gente where plano = 'convite' and now() >= ate - interval '3 days'
  union all select id, para, 'teste_acabou', '' from gente where plano = 'gratis' and ate between now() - interval '5 days' and now() and not exists (select 1 from ritual.stripe_espelho s where s.user_id = gente.id)
  union all select g.id, g.para, 'pagamento_recusado', coalesce(s.fatura, s.ref) from gente g join ultima s on s.user_id = g.id where s.status in ('past_due', 'unpaid')
  union all select g.id, g.para, 'cancelamento', s.ref from gente g join ultima s on s.user_id = g.id where (s.cancela_no_fim or s.status = 'canceled') and s.cancelada_em > now() - interval '7 days'
  union all select g.id, g.para, 'pos_saida', s.ref from gente g join ultima s on s.user_id = g.id
    where s.status = 'canceled' and s.encerrada_em between now() - interval '14 days' and now() - interval '7 days' and g.plano = 'gratis' and not exists (select 1 from ritual.sem_novidades n where n.user_id = g.id)
  union all select g.id, g.para, 'relatorio_mensal', r.mes from gente g join ritual.relatorios r on r.user_id = g.id
    where g.plano = 'gratis' and r.criado_em > now() - interval '25 days' and not exists (select 1 from ritual.sem_novidades n where n.user_id = g.id)
  on conflict (para, tipo, ref) do nothing;
  -- O que perdeu a hora sai da fila, mesmo se já tinha falhado: ninguém recebe "faltam 3 dias" depois do fim, nem cobrança já resolvida.
  delete from ritual.emails e where e.estado in ('pendente', 'falhou') and not ritual.email_vale(e);
  -- Envio interrompido no meio: não se sabe se saiu. Fica como falha, para ela decidir, e nunca repete sozinho.
  update ritual.emails set estado = 'falhou', erro = 'O envio foi interrompido. Confira nos enviados do Zoho antes de repetir.', mudou_em = now() where estado = 'enviando' and mudou_em < now() - interval '10 minutes';
end $$;

-- O texto pronto para uma pessoa: {nome}, {plano}, {data} (fim do teste ou do período pago) e {mes} (o mês do último relatório).
create or replace function ritual.email_pronto(p_texto text, p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select replace(replace(replace(replace(case when x.nome = '' then replace(p_texto, ', {nome}', '') else p_texto end, '{nome}', x.nome), '{data}', x.dia), '{plano}', x.plano), '{mes}', x.mes) from (select
    coalesce((select nullif(left(btrim(regexp_replace(r.data->>'callMe', '[\r\n{}<>]', '', 'g')), 40), '') from public.records r where r.user_id = p_user and r.kind = 'settings' and not r.deleted limit 1),
      (select nullif(left(split_part(regexp_replace(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), '[\r\n{}<>]', '', 'g'), ' ', 1), 40), '') from auth.users u where u.id = p_user), '') as nome,
    coalesce(to_char(coalesce(
      (select case when s.cancela_no_fim then s.renova_em else s.encerrada_em end from ritual.stripe_espelho s where s.user_id = p_user order by s.criada_em desc nulls last limit 1),
      ritual.convite_ate(p_user)) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), '') as dia,
    coalesce((select case s.plano when 'completo' then 'Rotina' when 'ia' then 'Ritmo' when 'ia_mais' then 'Rito' when 'ilimitado' then 'Rito Livre' end from ritual.stripe_espelho s where s.user_id = p_user order by s.criada_em desc nulls last limit 1), 'Rittu') as plano,
    coalesce((select ritual.mes_nome(r.mes) from ritual.relatorios r where r.user_id = p_user order by r.mes desc limit 1), 'mês') as mes) x
$$;
revoke all on function ritual.email_pronto(text, uuid) from public, anon, authenticated;

-- Reserva o envio: dois toques seguidos não mandam duas vezes, e texto sem aprovação não sai. Devolve também de quem e de que mês, para o relatório.
create or replace function public.email_reservar(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  update ritual.emails e set estado = 'enviando', erro = null, mudou_em = now(), assunto = ritual.email_pronto(m.assunto, e.user_id)
    from ritual.email_modelo m where m.tipo = e.tipo and e.id = p_id and e.estado in ('pendente', 'falhou') and m.aprovado_em is not null and ritual.email_vale(e)
    returning jsonb_build_object('para', e.para, 'assunto', e.assunto, 'corpo', ritual.email_pronto(m.corpo, e.user_id), 'tipo', e.tipo, 'ref', e.ref, 'user', e.user_id) into r;
  return r;
end $$;
revoke all on function public.email_reservar(bigint) from public, anon, authenticated;
grant execute on function public.email_reservar(bigint) to service_role;

/* ---------- Geração (ritual-relatorio) ---------- */
-- Quem recebe o relatório de um mês: está no Começo, aceitou a política que fala da IA e não a desligou, e ainda não tem o relatório do mês.
create or replace function public.relatorio_alvos(p_mes text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user', u.id, 'areas', coalesce((select a.areas from ritual.areas a where a.user_id = u.id), '{}'))), '[]')
  from auth.users u
  join public.records c on c.user_id = u.id and c.kind = 'settings' and not c.deleted
  where u.email is not null and u.id <> (select id from auth.users order by created_at limit 1)
    and ritual.plano(u.id) = 'gratis'
    and coalesce(c.data->'consent'->>'v', '') >= '2026-12-29.2' and (c.data->'consent'->>'revogado') is null
    and coalesce((c.data->>'semIA')::boolean, false) = false
    and not exists (select 1 from ritual.relatorios r where r.user_id = u.id and r.mes = p_mes)
    and not exists (select 1 from ritual.relatorio_pulou k where k.user_id = u.id and k.mes = p_mes)
$$;
create or replace function public.relatorio_pular(p_user uuid, p_mes text) returns void language sql security definer set search_path = '' as $$
  insert into ritual.relatorio_pulou (user_id, mes) values (p_user, p_mes) on conflict do nothing
$$;
create or replace function public.relatorio_gravar(p_user uuid, p_mes text, p_dados jsonb) returns void language sql security definer set search_path = '' as $$
  insert into ritual.relatorios (user_id, mes, dados) values (p_user, p_mes, p_dados) on conflict do nothing
$$;
-- Os dados e o nome de quem vai receber, para montar o e-mail na hora do envio.
create or replace function public.relatorio_do_email(p_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dados', r.dados, 'user', e.user_id, 'mes', e.ref, 'para', e.para, 'assunto', ritual.email_pronto(m.assunto, e.user_id), 'abertura', ritual.email_pronto(m.corpo, e.user_id), 'aprovado', m.aprovado_em is not null)
  from ritual.emails e join ritual.relatorios r on r.user_id = e.user_id and r.mes = e.ref join ritual.email_modelo m on m.tipo = e.tipo where e.id = p_id and e.tipo = 'relatorio_mensal'
$$;
create or replace function public.relatorio_do_usuario(p_user uuid, p_mes text) returns jsonb language sql stable security definer set search_path = '' as $$
  select r.dados from ritual.relatorios r where r.user_id = p_user and r.mes = p_mes
$$;
-- Quem não quer mais: o mesmo registro das novidades, então a fila deixa de ter o e-mail.
create or replace function public.relatorio_sair(p_user uuid) returns void language sql security definer set search_path = '' as $$
  insert into ritual.sem_novidades (user_id) select p_user where exists (select 1 from auth.users u where u.id = p_user) on conflict do nothing
$$;
create or replace function public.relatorio_clique(p_user uuid, p_mes text, p_destino text) returns void language sql security definer set search_path = '' as $$
  insert into ritual.cliques (user_id, mes, destino) select p_user, p_mes, p_destino where exists (select 1 from ritual.relatorios r where r.user_id = p_user and r.mes = p_mes)
$$;
revoke all on function public.relatorio_alvos(text), public.relatorio_gravar(uuid, text, jsonb), public.relatorio_pular(uuid, text), public.relatorio_do_email(bigint), public.relatorio_do_usuario(uuid, text), public.relatorio_sair(uuid), public.relatorio_clique(uuid, text, text) from public, anon, authenticated;
grant execute on function public.relatorio_alvos(text), public.relatorio_gravar(uuid, text, jsonb), public.relatorio_pular(uuid, text), public.relatorio_do_email(bigint), public.relatorio_do_usuario(uuid, text), public.relatorio_sair(uuid), public.relatorio_clique(uuid, text, text) to service_role;

/* ---------- O que o app lê ---------- */
-- O último relatório da própria pessoa (tela "Seu mês").
create or replace function public.meu_relatorio() returns jsonb language sql stable security definer set search_path = '' as $$
  select r.dados from ritual.relatorios r where r.user_id = auth.uid() order by r.mes desc limit 1
$$;
revoke all on function public.meu_relatorio() from public, anon;
grant execute on function public.meu_relatorio() to authenticated;

-- A chave em Ajustes, Privacidade: receber ou não o relatório do mês e as novidades por e-mail (o mesmo registro do descadastro).
create or replace function public.meu_email_novidades() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from ritual.sem_novidades n where n.user_id = auth.uid())
$$;
create or replace function public.mudar_email_novidades(p_recebe boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre para mudar.'; end if;
  if p_recebe then delete from ritual.sem_novidades where user_id = auth.uid();
  else insert into ritual.sem_novidades (user_id) values (auth.uid()) on conflict do nothing; end if;
end $$;
revoke all on function public.meu_email_novidades(), public.mudar_email_novidades(boolean) from public, anon;
grant execute on function public.meu_email_novidades(), public.mudar_email_novidades(boolean) to authenticated;

-- Clique e conversão, para a tela de admin: quantos receberam, quantos clicaram e quantos assinaram em até 30 dias depois do envio.
create or replace function public.admin_relatorios() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app abre esta tela.'; end if;
  return (
    with env as (select e.user_id, e.ref, e.mudou_em as em from ritual.emails e where e.tipo = 'relatorio_mensal' and e.estado = 'enviado' and e.user_id is not null),
    clicou as (select distinct e.user_id, e.ref from env e join ritual.cliques c on c.user_id = e.user_id and c.mes = e.ref),
    assinou as (select e.user_id, e.ref, exists (select 1 from clicou k where k.user_id = e.user_id and k.ref = e.ref) as clicando from env e
      where exists (select 1 from ritual.stripe_espelho s where s.user_id = e.user_id and s.criada_em > e.em and s.criada_em <= e.em + interval '30 days'))
    select jsonb_build_object(
      'gerados', (select count(*) from ritual.relatorios),
      'na_fila', (select count(*) from ritual.emails where tipo = 'relatorio_mensal' and estado in ('pendente', 'falhou')),
      'enviados', (select count(*) from env), 'clicaram', (select count(*) from clicou), 'assinaram', (select count(*) from assinou), 'assinaram_clicando', (select count(*) from assinou where clicando),
      'destinos', coalesce((select jsonb_object_agg(destino, n) from (select c.destino, count(*) as n from ritual.cliques c group by 1) z), '{}'::jsonb))
  );
end $$;
revoke all on function public.admin_relatorios() from public, anon;
grant execute on function public.admin_relatorios() to authenticated;

/* ---------- Agenda ---------- */
-- Todo dia 1, às 6h20 em Brasília: monta o relatório do mês que acabou. Nada sai daqui: o e-mail espera o toque dela.
do $$ begin perform cron.unschedule('ritual-relatorio'); exception when others then null; end $$;
select cron.schedule('ritual-relatorio', '20,35,50 9 1 * *', $c$
  select net.http_post(
    url := 'https://bgpnnlumyiqxgkqjicbn.supabase.co/functions/v1/ritual-relatorio',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.app_secrets where key='cron_secret')),
    body := '{"action":"gerar"}'::jsonb, timeout_milliseconds := 25000);
$c$);

/* ---------- Texto: rascunho, à espera da aprovação dela ---------- */
-- novidade = true: quem pediu para não receber novidades também não recebe o relatório.
insert into ritual.email_modelo (tipo, nome, quando, ordem, novidade, assunto, corpo) values
('relatorio_mensal', 'Relatório do mês', 'Todo dia 1, para quem está no Começo', 10, true, 'Seu {mes} na Rittu',
 'Olá, {nome}! Este é o resumo do seu mês, feito com o que você registrou na Rittu.')
on conflict (tipo) do nothing;
