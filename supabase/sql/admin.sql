-- Admin (28/12/2026): o que a conta que administra vê sobre pessoas, assinaturas, uso e e-mails. Roda por último, depois de jogo.sql.
-- Regra que não se quebra: nada aqui devolve conversa, registro, texto, foto, valor de saúde nem o que a IA sabe de alguém.
-- De quem usa, saem só cadastro, plano, características do perfil (sexo, faixa de idade, estado) e contagem de telas abertas.
-- Abrir Cuidados, Mente, Ciclo ou Peso já diz algo de saúde: essas telas viram uma área só ('cuidado') ainda no aparelho e nunca são gravadas separadas.

-- A medição e as características nascem desligadas e só valem depois que a política de privacidade contar delas:
-- update ritual.abertura set medicao = true;
alter table ritual.abertura add column if not exists medicao boolean not null default false;

create table if not exists ritual.uso (
  user_id uuid not null references auth.users(id) on delete cascade,
  dia date not null, area text not null, n int not null default 0, primary key (user_id, dia, area)
);
create index if not exists uso_dia on ritual.uso (dia);
-- Passos que ajudam a entender onde a pessoa parou: entrada, planos, compra, cancelamento e motivo escolhido numa lista.
create table if not exists ritual.marcos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  marco text not null, detalhe text not null default '', em timestamptz not null default now()
);
create index if not exists marcos_user on ritual.marcos (user_id, em desc);
-- Retrato da assinatura na Stripe, atualizado pela função ritual-admin. Sem dado de cartão.
create table if not exists ritual.stripe_espelho (
  ref text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null, plano text, ciclo text, centavos int,
  criada_em timestamptz, renova_em timestamptz, cancela_no_fim boolean not null default false, cancelada_em timestamptz, encerrada_em timestamptz,
  fatura text, fatura_status text, fatura_centavos int, tentativas int, proxima_tentativa timestamptz,
  teste boolean not null default false, lido_em timestamptz not null default now()
);
create index if not exists stripe_espelho_user on ritual.stripe_espelho (user_id);
-- Quem pediu para não receber novidades. Avisos da conta (teste, pagamento, cancelamento) continuam.
create table if not exists ritual.sem_novidades (user_id uuid primary key references auth.users(id) on delete cascade, em timestamptz not null default now());

-- E-mails: o texto de cada tipo só vale depois de aprovado, e cada envio também é liberado por ela.
create table if not exists ritual.email_modelo (
  tipo text primary key, nome text not null, quando text not null, ordem int not null,
  assunto text not null check (length(assunto) between 3 and 150), corpo text not null check (length(corpo) between 10 and 5000),
  novidade boolean not null default false, aprovado_em timestamptz, mudou_em timestamptz not null default now()
);
create table if not exists ritual.emails (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  para text not null, tipo text not null references ritual.email_modelo(tipo), ref text not null default '',
  estado text not null default 'pendente' check (estado in ('pendente', 'enviando', 'enviado', 'falhou', 'dispensado')),
  assunto text, erro text, criado_em timestamptz not null default now(), mudou_em timestamptz not null default now(),
  unique (para, tipo, ref)
);
create index if not exists emails_user on ritual.emails (user_id);

alter table ritual.uso enable row level security;
alter table ritual.marcos enable row level security;
alter table ritual.stripe_espelho enable row level security;
alter table ritual.sem_novidades enable row level security;
alter table ritual.email_modelo enable row level security;
alter table ritual.emails enable row level security;
revoke all on ritual.uso, ritual.marcos, ritual.stripe_espelho, ritual.sem_novidades, ritual.email_modelo, ritual.emails from public, anon, authenticated;

/* ---------- O app anota ---------- */
create or replace function ritual.sem_medicao(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.records r where r.user_id = p_user and r.kind = 'settings' and not r.deleted and r.data->>'semMedicao' = 'true')
$$;
create or replace function public.medicao_ligada() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not ritual.dona() and coalesce((select medicao from ritual.abertura), false) and not ritual.sem_medicao(auth.uid())
$$;
-- Desligou em Ajustes: o que já tinha sido contado sai na hora.
create or replace function public.uso_apagar() returns void language sql security definer set search_path = '' as $$
  delete from ritual.uso where user_id = auth.uid(); delete from ritual.marcos where user_id = auth.uid();
$$;
-- p_areas: {"treino": 3, "mente": 1}; p_marcos: [{"marco": "entrada", "detalhe": "corpo"}]. Fora das listas, nada entra.
create or replace function public.uso_anotar(p_areas jsonb, p_marcos jsonb default '[]') returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; a text; v text; q int; m jsonb;
begin
  if not public.medicao_ligada() then return; end if;
  if jsonb_typeof(p_areas) = 'object' then
    for a, v in select * from jsonb_each_text(p_areas) limit 40 loop
      continue when not a = any (array['hoje','treino','dieta','cuidado','habitos','tarefas','pauta','carreira','leitura','indicadores','ia','constancia','loja','planos','integracoes','ajustes','perfil','outras']) or v !~ '^\d{1,4}$';
      q := least(v::int, 500);
      continue when q < 1;
      insert into ritual.uso as u values (eu, hoje, a, q)
        on conflict (user_id, dia, area) do update set n = least(u.n + excluded.n, 100000);
    end loop;
  end if;
  if jsonb_typeof(p_marcos) = 'array' and (select count(*) from ritual.marcos where user_id = eu and em > now() - interval '1 day') < 100 then
    for m in select * from jsonb_array_elements(p_marcos) limit 20 loop
      continue when not coalesce(m->>'marco', '') = any (array['entrada', 'entrada_fim', 'viu_planos', 'assinar', 'cancelou', 'motivo', 'erro']);
      insert into ritual.marcos (user_id, marco, detalhe) values (eu, m->>'marco', case when m->>'detalhe' in ('pele', 'mente', 'ciclo', 'peso', 'sono') then 'cuidado' else left(regexp_replace(coalesce(m->>'detalhe', ''), '[^a-z0-9_ -]', '', 'g'), 40) end);
    end loop;
  end if;
end $$;
revoke all on function ritual.sem_medicao(uuid), public.medicao_ligada(), public.uso_apagar(), public.uso_anotar(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.medicao_ligada(), public.uso_apagar(), public.uso_anotar(jsonb, jsonb) to authenticated;

/* ---------- Fila de e-mails ---------- */
-- O e-mail ainda faz sentido agora? Vale para a limpeza da fila e, de novo, na hora de enviar.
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
    else e.criado_em > now() - interval '14 days' end
    and not (exists (select 1 from ritual.email_modelo m where m.tipo = e.tipo and m.novidade) and exists (select 1 from ritual.sem_novidades n where n.user_id = e.user_id))
$$;
revoke all on function ritual.email_vale(ritual.emails) from public, anon, authenticated;

-- Só monta a fila. Nada sai daqui: cada envio espera o toque dela.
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
  on conflict (para, tipo, ref) do nothing;
  -- O que perdeu a hora sai da fila, mesmo se já tinha falhado: ninguém recebe "faltam 3 dias" depois do fim, nem cobrança já resolvida.
  delete from ritual.emails e where e.estado in ('pendente', 'falhou') and not ritual.email_vale(e);
  -- Envio interrompido no meio: não se sabe se saiu. Fica como falha, para ela decidir, e nunca repete sozinho.
  update ritual.emails set estado = 'falhou', erro = 'O envio foi interrompido. Confira nos enviados do Zoho antes de repetir.', mudou_em = now() where estado = 'enviando' and mudou_em < now() - interval '10 minutes';
end $$;

-- O texto pronto para uma pessoa: {nome}, {plano} e {data} (fim do teste ou do período pago).
create or replace function ritual.email_pronto(p_texto text, p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select replace(replace(replace(case when x.nome = '' then replace(p_texto, ', {nome}', '') else p_texto end, '{nome}', x.nome), '{data}', x.dia), '{plano}', x.plano) from (select
    coalesce((select nullif(left(btrim(regexp_replace(r.data->>'callMe', '[\r\n{}<>]', '', 'g')), 40), '') from public.records r where r.user_id = p_user and r.kind = 'settings' and not r.deleted limit 1),
      (select nullif(left(split_part(regexp_replace(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), '[\r\n{}<>]', '', 'g'), ' ', 1), 40), '') from auth.users u where u.id = p_user), '') as nome,
    coalesce(to_char(coalesce(
      (select case when s.cancela_no_fim then s.renova_em else s.encerrada_em end from ritual.stripe_espelho s where s.user_id = p_user order by s.criada_em desc nulls last limit 1),
      ritual.convite_ate(p_user)) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), '') as dia,
    coalesce((select case s.plano when 'completo' then 'Rotina' when 'ia' then 'Ritmo' when 'ia_mais' then 'Rito' when 'ilimitado' then 'Rito Livre' end from ritual.stripe_espelho s where s.user_id = p_user order by s.criada_em desc nulls last limit 1), 'Rittu') as plano) x
$$;

/* ---------- O que a tela lê ---------- */
create or replace function public.admin_painel() returns jsonb language plpgsql security definer set search_path = '' as $$
declare med boolean; dona_ uuid; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not ritual.dona() then raise exception 'Só quem administra o app abre esta tela.'; end if;
  perform ritual.fila_montar();
  select medicao into med from ritual.abertura;
  dona_ := auth.uid();
  return jsonb_build_object(
    'agora', now(), 'hoje', hoje, 'medicao', coalesce(med, false),
    'aberto', coalesce((select aberto from ritual.abertura), false), 'venda', coalesce((select venda from ritual.abertura), false),
    'pessoas', coalesce((select jsonb_agg(p.x order by p.criada desc) from (
      select u.created_at as criada, jsonb_build_object(
        'id', u.id, 'email', u.email, 'nome', coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 'criada', u.created_at,
        -- Renovação da sessão: acontece com o app aberto. Registro não serve, porque a Pauta e o relógio gravam sozinhos.
        'visto', greatest(u.last_sign_in_at, (select max(k.refreshed_at) at time zone 'UTC' from auth.sessions k where k.user_id = u.id)),
        'plano', ritual.plano(u.id), 'convite_ate', ritual.convite_ate(u.id), 'plano_ate', (select s.ate from ritual.assinaturas s where s.user_id = u.id and s.ref is not null), 'cliente', (select s.cliente from ritual.assinaturas s where s.user_id = u.id),
        'entrou', coalesce((c.data->>'onboarded')::boolean, false), 'semIA', coalesce((c.data->>'semIA')::boolean, false),
        'avisos', exists (select 1 from public.push_subs k where k.user_id = u.id), 'novidades', not exists (select 1 from ritual.sem_novidades n where n.user_id = u.id),
        'ia_mes', coalesce((select sum(i.n) from ritual.ai_usage_user i where i.user_id = u.id and i.day >= ritual.mes()), 0), 'ia_teto', ritual.teto_mes(ritual.plano(u.id)),
        'erros', (select count(*) from public.app_errors e where e.user_id = u.id and e.at > now() - interval '30 days'),
        'assinatura', (select to_jsonb(s) - 'user_id' from ritual.stripe_espelho s where s.user_id = u.id order by s.criada_em desc nulls last limit 1),
        'assinaturas', (select count(*) from ritual.stripe_espelho s where s.user_id = u.id),
        'emails', coalesce((select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'estado', e.estado, 'em', e.mudou_em) order by e.mudou_em desc) from ritual.emails e where e.user_id = u.id and e.estado <> 'pendente'), '[]')
      ) || case when not coalesce(med, false) or ritual.sem_medicao(u.id) then '{}'::jsonb else jsonb_build_object(
        'sexo', c.data->'profile'->>'sex', 'nascimento', case when c.data->'profile'->>'birthYear' ~ '^\d{4}$' then (c.data->'profile'->>'birthYear')::int end, 'uf', c.data->'place'->>'uf',
        'uso', coalesce((select jsonb_agg(jsonb_build_array(b.dia, b.area, b.n) order by b.dia) from ritual.uso b where b.user_id = u.id and b.dia > hoje - 90), '[]'),
        'marcos', coalesce((select jsonb_agg(jsonb_build_object('marco', m.marco, 'detalhe', m.detalhe, 'em', m.em) order by m.em desc, m.id desc) from (select * from ritual.marcos k where k.user_id = u.id order by k.em desc, k.id desc limit 40) m), '[]')) end as x
      from auth.users u left join lateral (select r.data from public.records r where r.user_id = u.id and r.kind = 'settings' and not r.deleted limit 1) c on true
      where u.id <> dona_) p), '[]'),
    'erros', coalesce((select jsonb_agg(to_jsonb(z)) from (select e.source as origem, e.message as texto, count(*) as vezes, count(distinct e.user_id) as pessoas, max(e.at) as ultimo from public.app_errors e group by 1, 2 order by max(e.at) desc limit 40) z), '[]'),
    'saude', public.ritual_health(),
    'ia', coalesce((select jsonb_agg(to_jsonb(z)) from (select g.modelo, sum(g.n) as n, sum(g.entrada) as entrada, sum(g.saida) as saida from ritual.ai_gasto g where g.day >= ritual.mes() group by 1 order by 2 desc) z), '[]'),
    'convites', (select count(*) from ritual.convites), 'fila', (select count(*) from ritual.pedidos p where not exists (select 1 from ritual.convites c where c.email = p.email)),
    'cupons', (select count(*) from ritual.resgate r where r.cupom is null),
    'modelos', (select jsonb_agg(to_jsonb(m) order by m.ordem) from ritual.email_modelo m),
    'emails', coalesce((select jsonb_agg(z.x) from (select jsonb_build_object('id', e.id, 'para', e.para, 'tipo', e.tipo, 'estado', e.estado, 'erro', e.erro, 'criado_em', e.criado_em, 'mudou_em', e.mudou_em,
        'assunto', coalesce(e.assunto, ritual.email_pronto(m.assunto, e.user_id)), 'corpo', case when e.estado in ('pendente', 'falhou') then ritual.email_pronto(m.corpo, e.user_id) end) as x
      from ritual.emails e join ritual.email_modelo m using (tipo) order by e.estado in ('pendente', 'falhou') desc, e.mudou_em desc limit 300) z), '[]'));
end $$;

create or replace function public.admin_modelo(p_tipo text, p_assunto text, p_corpo text, p_aprovar boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app muda os textos.'; end if;
  if length(btrim(p_assunto)) not between 3 and 150 or p_assunto ~ '[\r\n]' or length(btrim(p_corpo)) not between 10 and 5000 then raise exception 'Confira o assunto e o texto.'; end if;
  -- Mudou o texto, a aprovação anterior cai.
  update ritual.email_modelo m set aprovado_em = case when p_aprovar then now() when (m.assunto, m.corpo) is distinct from (btrim(p_assunto), btrim(p_corpo)) then null else m.aprovado_em end,
    assunto = btrim(p_assunto), corpo = btrim(p_corpo), mudou_em = now() where m.tipo = p_tipo;
  if not found then raise exception 'E-mail desconhecido.'; end if;
end $$;
-- Sai da fila sem enviar, ou volta para ela.
create or replace function public.admin_email_estado(p_id bigint, p_estado text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app mexe na fila.'; end if;
  if p_estado not in ('dispensado', 'pendente') then raise exception 'Estado desconhecido.'; end if;
  update ritual.emails set estado = p_estado, erro = null, mudou_em = now() where id = p_id and estado in ('pendente', 'falhou', 'dispensado');
end $$;
-- Uma novidade para todas as contas que não recusaram: entra na fila, com o mesmo crivo.
create or replace function public.admin_novidade() returns int language plpgsql security definer set search_path = '' as $$
declare q int;
begin
  if not ritual.dona() then raise exception 'Só quem administra o app envia novidades.'; end if;
  if (select aprovado_em from ritual.email_modelo where tipo = 'novidade') is null then raise exception 'Aprove o texto da novidade antes.'; end if;
  -- A novidade anterior que ainda não saiu dá lugar a esta: ninguém recebe duas vezes o mesmo texto.
  delete from ritual.emails where tipo = 'novidade' and estado in ('pendente', 'falhou');
  insert into ritual.emails (user_id, para, tipo, ref) select u.id, lower(u.email), 'novidade', (now() at time zone 'America/Sao_Paulo')::date::text from auth.users u
    where u.email is not null and u.id <> auth.uid() and not exists (select 1 from ritual.sem_novidades n where n.user_id = u.id) on conflict (para, tipo, ref) do nothing;
  get diagnostics q = row_count;
  if q = 0 then raise exception 'Ninguém para receber: ou não há contas que aceitam novidades, ou todas já receberam uma hoje.'; end if;
  return q;
end $$;
create or replace function public.admin_novidades(p_user uuid, p_recebe boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app muda isto.'; end if;
  if p_recebe then delete from ritual.sem_novidades where user_id = p_user; else insert into ritual.sem_novidades (user_id) values (p_user) on conflict do nothing; end if;
end $$;
revoke all on function public.admin_painel(), public.admin_modelo(text, text, text, boolean), public.admin_email_estado(bigint, text), public.admin_novidade(), public.admin_novidades(uuid, boolean), ritual.fila_montar(), ritual.email_pronto(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_painel(), public.admin_modelo(text, text, text, boolean), public.admin_email_estado(bigint, text), public.admin_novidade(), public.admin_novidades(uuid, boolean) to authenticated;

/* ---------- Só para a função ritual-admin ---------- */
create or replace function public.admin_espelhar(p_lista jsonb, p_teste boolean) returns int language plpgsql security definer set search_path = '' as $$
declare q int;
begin
  insert into ritual.stripe_espelho as e (ref, user_id, status, plano, ciclo, centavos, criada_em, renova_em, cancela_no_fim, cancelada_em, encerrada_em, fatura, fatura_status, fatura_centavos, tentativas, proxima_tentativa, teste, lido_em)
    select x.ref, x.user_id, x.status, x.plano, x.ciclo, x.centavos, x.criada_em, x.renova_em, coalesce(x.cancela_no_fim, false), x.cancelada_em, x.encerrada_em, x.fatura, x.fatura_status, x.fatura_centavos, x.tentativas, x.proxima_tentativa, p_teste, now()
    from jsonb_to_recordset(p_lista) as x(ref text, user_id uuid, status text, plano text, ciclo text, centavos int, criada_em timestamptz, renova_em timestamptz, cancela_no_fim boolean, cancelada_em timestamptz, encerrada_em timestamptz, fatura text, fatura_status text, fatura_centavos int, tentativas int, proxima_tentativa timestamptz)
    join auth.users u on u.id = x.user_id
  on conflict (ref) do update set status = excluded.status, plano = excluded.plano, ciclo = excluded.ciclo, centavos = excluded.centavos, renova_em = excluded.renova_em, cancela_no_fim = excluded.cancela_no_fim, cancelada_em = excluded.cancelada_em,
    encerrada_em = excluded.encerrada_em, fatura = excluded.fatura, fatura_status = excluded.fatura_status, fatura_centavos = excluded.fatura_centavos, tentativas = excluded.tentativas, proxima_tentativa = excluded.proxima_tentativa, teste = excluded.teste, lido_em = now();
  get diagnostics q = row_count;
  -- Trocou a chave de teste pela real: o que era de teste sai.
  if not p_teste then delete from ritual.stripe_espelho where teste; end if;
  return q;
end $$;
-- O agendador monta a fila mesmo com a Stripe fora do ar.
create or replace function public.admin_montar() returns void language sql security definer set search_path = '' as $$ select ritual.fila_montar() $$;
-- Reserva o envio: dois toques seguidos não mandam duas vezes, e texto sem aprovação não sai.
create or replace function public.email_reservar(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  update ritual.emails e set estado = 'enviando', erro = null, mudou_em = now(), assunto = ritual.email_pronto(m.assunto, e.user_id)
    from ritual.email_modelo m where m.tipo = e.tipo and e.id = p_id and e.estado in ('pendente', 'falhou') and m.aprovado_em is not null and ritual.email_vale(e)
    returning jsonb_build_object('para', e.para, 'assunto', e.assunto, 'corpo', ritual.email_pronto(m.corpo, e.user_id)) into r;
  return r;
end $$;
create or replace function public.email_resultado(p_id bigint, p_erro text) returns void language sql security definer set search_path = '' as $$
  update ritual.emails set estado = case when p_erro is null then 'enviado' else 'falhou' end, erro = left(p_erro, 200), mudou_em = now() where id = p_id and estado = 'enviando'
$$;
create or replace function public.email_exemplo(p_tipo text, p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('assunto', ritual.email_pronto(assunto, p_user), 'corpo', ritual.email_pronto(corpo, p_user)) from ritual.email_modelo where tipo = p_tipo
$$;
revoke all on function public.admin_espelhar(jsonb, boolean), public.admin_montar(), public.email_reservar(bigint), public.email_resultado(bigint, text), public.email_exemplo(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_espelhar(jsonb, boolean), public.admin_montar(), public.email_reservar(bigint), public.email_resultado(bigint, text), public.email_exemplo(text, uuid) to service_role;

/* ---------- Limpeza e agenda ---------- */
-- Conta excluída leva os e-mails dela, inclusive o convite mandado antes de ela existir.
create or replace function ritual.apagar_emails() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from ritual.emails where para = lower(old.email); return old; end $$;
revoke all on function ritual.apagar_emails() from public, anon, authenticated;
drop trigger if exists ritual_apagar_emails on auth.users;
create trigger ritual_apagar_emails after delete on auth.users for each row execute function ritual.apagar_emails();
create or replace function ritual.limpar_uso() returns void language sql security definer set search_path = '' as $$
  delete from ritual.uso where dia < (now() at time zone 'America/Sao_Paulo')::date - 365;
  delete from ritual.marcos where em < now() - interval '12 months';
  delete from ritual.emails where user_id is null and criado_em < now() - interval '12 months';
$$;
revoke all on function ritual.limpar_uso() from public, anon, authenticated;
select cron.schedule('ritual-uso', '30 6 * * *', 'select ritual.limpar_uso()');
-- De hora em hora, relê a Stripe e monta a fila.
select cron.schedule('ritual-admin', '7 * * * *', $c$
  select net.http_post(
    url := 'https://bgpnnlumyiqxgkqjicbn.supabase.co/functions/v1/ritual-admin',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.app_secrets where key='cron_secret')),
    body := '{"action":"stripe"}'::jsonb, timeout_milliseconds := 25000);
$c$);

/* ---------- Textos: rascunhos, à espera da aprovação dela ---------- */
insert into ritual.email_modelo (tipo, nome, quando, ordem, novidade, assunto, corpo) values
('convite', 'Convite', 'Quando você libera o e-mail da pessoa', 1, false, 'Seu convite para o Rittu chegou', E'Olá!\n\nSeu lugar no Rittu está garantido.\n\nOs convites saem de sete em sete, porque queremos ouvir cada pessoa e entender como o app entra no dia dela.\n\nPara começar, abra https://app.rittuapp.com.br e entre com o Google, usando este mesmo e-mail. Você tem 14 dias com tudo liberado, incluindo a IA. Depois, segue no plano Começo, sem custo, com duas áreas à sua escolha.\n\nDá para instalar pelo próprio navegador, no celular e no computador.\n\nSe algo não funcionar, responda a este e-mail.\n\nNathalie\nRittu'),
('boas_vindas', 'Boas-vindas', 'Quando a pessoa cria a conta', 2, false, 'Sua conta no Rittu está pronta', E'Olá, {nome}!\n\nSua conta está pronta, e até {data} o app fica todo liberado para você.\n\nMinha sugestão é começar pequeno: escolha uma área que já faz parte da sua rotina, como treino, dieta ou tarefas, e registre nela por três dias. Com esse começo, o Rittu passa a cruzar as informações e o seu dia aparece inteiro na mesma tela.\n\nO que você registra é seu. A IA responde a você só com os seus dados, e em Sua IA dá para ver, corrigir ou apagar o que ela aprendeu.\n\nSe travar em alguma tela, responda a este e-mail e me conte o que aconteceu.\n\nNathalie\nRittu'),
('meio_teste', 'Meio do teste', 'Uma semana antes de o período completo acabar', 3, false, 'Uma semana de Rittu: o que vale experimentar', E'Olá, {nome}!\n\nVocê está na metade dos seus 14 dias completos, que vão até {data}.\n\nSe ainda não experimentou, vale abrir duas telas nesta semana: Sua semana, que junta sono, treino e alimentação numa leitura só, e Sua IA, onde você pergunta sobre a sua própria rotina.\n\nE queria te ouvir: o que já entrou no seu dia e o que ainda não fez sentido? É só responder a este e-mail.\n\nNathalie\nRittu'),
('fim_teste', 'Fim do teste chegando', 'Três dias antes de o período completo acabar', 4, false, 'Seu período completo vai até {data}', E'Olá, {nome}!\n\nSeus 14 dias com tudo liberado terminam em {data}.\n\nDepois disso, sua conta segue no plano Começo, sem custo e sem cobrança automática: você escolhe duas áreas e continua com hábitos e metas. Nada do que registrou é apagado.\n\nPara manter todas as áreas ou a IA, os planos estão em Ajustes, Planos. Por ter vindo com convite, você tem 20% de desconto na primeira assinatura.\n\nSe estiver em dúvida sobre qual combina com o seu uso, responda a este e-mail e eu ajudo.\n\nNathalie\nRittu'),
('teste_acabou', 'Teste encerrado', 'Quando o período completo acaba sem assinatura', 5, false, 'Seu Rittu continua, agora no plano Começo', E'Olá, {nome}!\n\nSeu período completo terminou, e sua conta passou para o plano Começo. Você escolhe duas áreas, com hábitos e metas incluídos, e tudo o que registrou nas outras continua guardado.\n\nSe quiser voltar a usar o app inteiro, os planos estão em Ajustes, Planos. O desconto de 20% do convite vale na sua primeira assinatura.\n\nSe decidiu não assinar, me conte o motivo respondendo a este e-mail. Eu leio todas as respostas.\n\nNathalie\nRittu'),
('pagamento_recusado', 'Pagamento recusado', 'Quando a Stripe não consegue cobrar o cartão', 6, false, 'Não conseguimos renovar o seu plano', E'Olá, {nome}!\n\nA cobrança do plano {plano} não foi aprovada pelo cartão. Pode ser limite, validade ou uma trava de segurança do banco.\n\nPara resolver, abra o Rittu em Ajustes, Planos, e toque em Cartão, recibos e troca de plano. A atualização é feita na página segura da Stripe, e o Rittu não vê os dados do cartão.\n\nSeus registros continuam guardados. Se já resolveu, desconsidere este aviso.\n\nNathalie\nRittu'),
('cancelamento', 'Cancelamento', 'Quando a pessoa cancela a assinatura', 7, false, 'Sua assinatura foi cancelada', E'Olá, {nome}!\n\nRecebemos o cancelamento do plano {plano}. Não haverá nova cobrança, e o plano fica disponível até {data}.\n\nDepois, sua conta segue no Começo, sem custo, com duas áreas à sua escolha. Seus registros continuam guardados.\n\nSe puder, responda contando o que pesou na decisão. Isso me ajuda a melhorar o Rittu para quem fica e para quem quiser voltar.\n\nObrigada pelo tempo que passou com a gente.\n\nNathalie\nRittu'),
('pos_saida', 'Depois da saída', 'Uma semana depois de o plano terminar', 8, true, 'Seu histórico continua no Rittu', E'Olá, {nome}!\n\nFaz uma semana que o seu plano terminou. Seus registros continuam na sua conta, e você pode retomar de onde parou, no Começo ou em qualquer plano.\n\nSe saiu porque faltou alguma coisa, eu gostaria de saber o que foi. É só responder a este e-mail.\n\nSe preferir não receber mais mensagens como esta, responda com a palavra sair.\n\nNathalie\nRittu'),
('novidade', 'Novidades do app', 'Quando você decidir contar uma atualização', 9, true, 'O que mudou no Rittu', E'Olá, {nome}!\n\n[Escreva aqui a novidade, o que muda no dia da pessoa e onde ela encontra.]\n\nSe preferir não receber mais mensagens como esta, responda com a palavra sair.\n\nNathalie\nRittu')
on conflict (tipo) do nothing;
