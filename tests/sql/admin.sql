-- Regras do admin num Postgres de verdade, com pessoas inventadas. Rode com scripts/testar-sql.sh.
\set ON_ERROR_STOP 1
create function pg_temp.ok(b boolean, t text) returns void language plpgsql as $$ begin if b is not true then raise exception 'FALHOU: %', t; end if; end $$;
create function pg_temp.barra(q text, t text) returns void language plpgsql as $$ begin begin execute q; exception when others then return; end; raise exception 'NÃO BARROU: %', t; end $$;
grant execute on all functions in schema pg_temp to public;
insert into auth.users(id, email, created_at) values ('00000000-0000-0000-0000-000000000001','dona@x.com',now()-interval '90 days'),('00000000-0000-0000-0000-000000000002','Ana@x.com',now()-interval '12 days'),('00000000-0000-0000-0000-000000000003','bia@x.com',now()-interval '60 days');
insert into ritual.convites values ('ana@x.com',now()-interval '20 days'),('novo@x.com',now());
insert into public.records(id,user_id,kind,data) values ('settings','00000000-0000-0000-0000-000000000002','settings','{"callMe":"Ana","onboarded":true,"profile":{"sex":"F","birthYear":1990,"weightKg":61},"place":{"uf":"PR"},"about":{"geral":"SEGREDO"}}'),('iafato:1','00000000-0000-0000-0000-000000000002','iafato','{"texto":"SEGREDO"}');
insert into auth.sessions values ('00000000-0000-0000-0000-000000000002', now() at time zone 'UTC' - interval '2 days');
select public.admin_espelhar('[{"ref":"sub_1","user_id":"00000000-0000-0000-0000-000000000003","status":"past_due","plano":"ia","ciclo":"mensal","centavos":7990,"criada_em":"2026-11-01","renova_em":"2026-12-20","fatura":"in_1"}]', true);
select public.admin_montar();
select pg_temp.ok((select array_agg(tipo order by tipo) from ritual.emails) = array['convite','fim_teste','pagamento_recusado'], 'o agendador monta a fila sem ninguém abrir a tela');

-- Outra conta: nada abre, nada grava com a medição desligada.
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'; set role authenticated;
select pg_temp.ok(not public.medicao_ligada(), 'medição nasce desligada'); select public.uso_anotar('{"treino":3}');
select pg_temp.barra('select public.admin_painel()', 'painel'); select pg_temp.barra('select public.admin_novidade()', 'novidade'); select pg_temp.barra($$select public.admin_modelo('convite','abc','textotextotexto',true)$$, 'modelo'); select pg_temp.barra($$select public.admin_email_estado(1,'dispensado')$$, 'estado');
select pg_temp.barra('select public.email_reservar(1)', 'reserva'); select pg_temp.barra('select public.admin_montar()', 'montar'); select pg_temp.barra('select * from ritual.emails', 'tabela'); select pg_temp.barra('select * from ritual.uso', 'uso');
reset role; select pg_temp.ok((select count(*) from ritual.uso) = 0, 'desligada não grava');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; set role authenticated;
select pg_temp.ok(not (public.admin_painel()->'pessoas'->0 ?| array['sexo','nascimento','uf','uso','marcos']), 'desligada não mostra características');
reset role; update ritual.abertura set medicao = true;

-- Ligada: só áreas da lista; saúde separada não entra.
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'; set role authenticated;
select public.uso_anotar('{"treino":3,"cuidado":2,"ciclo":1,"hack":9,"dieta":"x"}', '[{"marco":"entrada","detalhe":"corpo"},{"marco":"entrada","detalhe":"ciclo"},{"marco":"zzz"}]');
reset role; select pg_temp.ok((select array_agg(area order by area) from ritual.uso) = array['cuidado','treino'], 'só a lista'); select pg_temp.ok((select array_agg(detalhe order by id) from ritual.marcos) = array['corpo','cuidado'], 'etapa de saúde não é nomeada');
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; set role authenticated;
select pg_temp.ok(public.admin_painel()::text !~ 'SEGREDO|weight|about', 'painel sem registro'); 
select pg_temp.ok((select x->>'sexo' = 'F' and (x->'marcos'->0->>'detalhe') = 'cuidado' and (x->>'visto')::timestamptz < now() - interval '1 day' from jsonb_array_elements(public.admin_painel()->'pessoas') x where x->>'email' = 'Ana@x.com'), 'características, ordem dos passos e último acesso');

-- E-mails: sem aprovação não sai; aprovado sai uma vez; vencido não sai nem com a tela aberta.
reset role; select pg_temp.ok((select bool_and(public.email_reservar(id) is null) from ritual.emails), 'sem aprovação');
set role authenticated; select public.admin_modelo('fim_teste','Até {data}','Oi, {nome}! Até {data}.',true); select public.admin_modelo('pagamento_recusado','Assunto','Oi, {nome}! Texto.',true); reset role;
select pg_temp.ok((select public.email_reservar(id)->>'corpo' ~ '^Oi, Ana! Até \d\d/' from ritual.emails where tipo = 'fim_teste'), 'texto pronto'); select pg_temp.ok((select public.email_reservar(id) is null from ritual.emails where tipo = 'fim_teste'), 'segundo toque não repete');
select public.email_resultado(id, null) from ritual.emails where tipo = 'fim_teste';
update ritual.stripe_espelho set status = 'active'; select pg_temp.ok((select public.email_reservar(id) is null from ritual.emails where tipo = 'pagamento_recusado'), 'cobrança resolvida não é enviada');
update ritual.emails set estado = 'falhou' where tipo = 'pagamento_recusado'; select public.admin_montar(); select pg_temp.ok(not exists (select 1 from ritual.emails where tipo = 'pagamento_recusado'), 'falha vencida sai da fila');
set role authenticated; select public.admin_modelo('convite','Outro assunto','Outro texto do convite',true); select public.admin_modelo('convite','Mais um assunto','Outro texto do convite',false); reset role; select pg_temp.ok((select aprovado_em is null from ritual.email_modelo where tipo = 'convite'), 'mudar o texto derruba a aprovação');
set role authenticated; select public.admin_modelo('novidade','Novidade','Oi, {nome}! Texto.',true); select public.admin_novidade(); select public.admin_novidade(); select public.admin_novidades('00000000-0000-0000-0000-000000000003', false); reset role;
select pg_temp.ok((select count(*) from ritual.emails where tipo = 'novidade') = 2, 'novidade não duplica'); select public.admin_montar(); select pg_temp.ok((select array_agg(para) from ritual.emails where tipo = 'novidade') = array['ana@x.com'], 'quem recusou sai da fila');

-- Recusa e exclusão.
update public.records set data = data || '{"semMedicao":true}' where kind = 'settings'; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002'; set role authenticated; select public.uso_anotar('{"treino":3}'); select public.uso_apagar(); reset role;
select pg_temp.ok((select count(*) from ritual.uso) + (select count(*) from ritual.marcos) = 0, 'recusou: nada guardado');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-000000000004', 'Novo@x.com'); delete from auth.users where email in ('Ana@x.com', 'Novo@x.com');
select pg_temp.ok(not exists (select 1 from ritual.emails where para in ('ana@x.com', 'novo@x.com')), 'conta excluída leva os e-mails, até o convite');
\echo admin.sql: tudo certo
