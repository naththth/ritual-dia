-- Cópias de segurança e saúde do sistema (refeito em 28/12/2026: guarda só o que mudou). Rode depois de protecao.sql e pessoas.sql, inteiro e numa transação só:
-- a tabela antiga some aqui, e quem lia dela (backup, restaurar, saúde e apagar conta) muda junto.

-- Backup diário dentro do banco: os últimos 7 dias e mais os 4 últimos domingos. Protege de apagão por erro, não da perda do projeto.
-- Cada versão de um registro é guardada uma vez só, com o período em que valeu: [desde, ate). Vazio em `ate` = é a versão atual.
-- O registro que não muda não ocupa espaço de novo a cada noite. `backup_dias` diz em que dias a cópia rodou.
create table if not exists ritual.copias (desde date not null, ate date, like public.records);
create unique index if not exists copias_atual on ritual.copias (user_id, id) where ate is null;
create index if not exists copias_fim on ritual.copias (ate);
create table if not exists ritual.backup_dias (dia date primary key, registros int not null);
alter table ritual.copias enable row level security;
alter table ritual.backup_dias enable row level security;

-- Como estava tudo no dia.
create or replace function ritual.copia_do_dia(p_dia date) returns setof ritual.copias language sql stable set search_path = '' as $$
  select c.* from ritual.copias c where c.desde <= p_dia and (c.ate is null or c.ate > p_dia) and exists (select 1 from ritual.backup_dias where dia = p_dia)
$$;

-- Passa as cópias inteiras do formato antigo (dez/2026) para este. Só apaga as antigas se cada dia, refeito, sair idêntico.
do $$
declare d date; dif bigint;
begin
  if to_regclass('ritual.records_backup') is null then return; end if;
  if exists (select 1 from ritual.copias) then raise exception 'Já há cópias no formato novo: confira antes de converter.'; end if;
  lock table ritual.records_backup in access exclusive mode;
  insert into ritual.backup_dias select taken_on, count(*) from ritual.records_backup group by 1;
  insert into ritual.copias (desde, ate, id, user_id, kind, data, deleted, client_updated_at, server_updated_at)
  with dias as (select dia, row_number() over (order by dia) as n, lead(dia) over (order by dia) as seguinte from ritual.backup_dias),
    x as (select b.*, d.n, d.seguinte, lag(d.n) over w as n_antes, lag(b.kind) over w as k_antes, lag(b.data) over w as d_antes, lag(b.deleted) over w as e_antes
      from ritual.records_backup b join dias d on d.dia = b.taken_on window w as (partition by b.user_id, b.id order by b.taken_on)),
    y as (select x.*, sum(case when n_antes = n - 1 and (k_antes, d_antes, e_antes) is not distinct from (kind, data, deleted) then 0 else 1 end) over (partition by user_id, id order by taken_on) as versao from x)
  select distinct on (user_id, id, versao) min(taken_on) over v, last_value(seguinte) over (partition by user_id, id, versao order by taken_on rows between unbounded preceding and unbounded following), id, user_id, kind, data, deleted, client_updated_at, server_updated_at
  from y window v as (partition by user_id, id, versao) order by user_id, id, versao, taken_on;
  for d in select dia from ritual.backup_dias loop
    select count(*) into dif from (
      (select user_id, id, kind, data, deleted from ritual.records_backup where taken_on = d except all select user_id, id, kind, data, deleted from ritual.copia_do_dia(d))
      union all
      (select user_id, id, kind, data, deleted from ritual.copia_do_dia(d) except all select user_id, id, kind, data, deleted from ritual.records_backup where taken_on = d)) t;
    if dif > 0 then raise exception 'A cópia de % não ficou idêntica (% diferenças). Nada foi apagado.', d, dif; end if;
  end loop;
  drop table ritual.records_backup;
end $$;

create or replace function ritual.backup() returns int language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; n int;
begin
  -- Trava: duas cópias ao mesmo tempo não se atropelam.
  perform pg_advisory_xact_lock(hashtext('ritual.backup'));
  -- Encerra a versão do que mudou ou saiu. A que nasceu hoje mesmo é trocada.
  create temp table mudou on commit drop as
    select c.user_id, c.id from ritual.copias c left join public.records r on r.user_id = c.user_id and r.id = c.id
    where c.ate is null and (r.id is null or (r.kind, r.data, r.deleted) is distinct from (c.kind, c.data, c.deleted));
  delete from ritual.copias c using pg_temp.mudou m where c.ate is null and c.desde = hoje and c.user_id = m.user_id and c.id = m.id;
  update ritual.copias c set ate = hoje from pg_temp.mudou m where c.ate is null and c.user_id = m.user_id and c.id = m.id;
  drop table pg_temp.mudou;
  insert into ritual.copias (desde, ate, id, user_id, kind, data, deleted, client_updated_at, server_updated_at)
    select hoje, null, r.id, r.user_id, r.kind, r.data, r.deleted, r.client_updated_at, r.server_updated_at from public.records r
    where not exists (select 1 from ritual.copias c where c.ate is null and c.user_id = r.user_id and c.id = r.id);
  select count(*) into n from ritual.copias where ate is null;
  insert into ritual.backup_dias values (hoje, n) on conflict (dia) do update set registros = excluded.registros;
  -- Limpeza: saem os dias vencidos e as versões que nenhum dia guardado usa mais.
  delete from ritual.backup_dias where dia <= hoje - 7 and (extract(dow from dia) <> 0 or dia <= hoje - 35);
  delete from ritual.copias c where c.ate is not null and not exists (select 1 from ritual.backup_dias b where b.dia >= c.desde and b.dia < c.ate);
  delete from public.app_errors where at < now() - interval '30 days';
  -- O histórico do agendador cresce sem fim. Se não der para limpar, a cópia vale do mesmo jeito.
  begin
    delete from cron.job_run_details where start_time < now() - interval '7 days';
  exception when others then raise warning 'histórico do agendador: %', sqlerrm;
  end;
  return n;
end $$;

-- Restauração: devolve o que sumiu ou foi excluído desde a cópia do dia. Não sobrescreve o que está ativo hoje.
-- A data de alteração vira "agora" para o app baixar de novo. Uso: select ritual.restaurar('2026-12-25', 'workout');
create or replace function ritual.restaurar(dia date, tipo text default null) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from ritual.backup_dias b where b.dia = restaurar.dia) then raise exception 'Não há cópia de %.', dia; end if;
  insert into public.records (id, user_id, kind, data, deleted, client_updated_at, server_updated_at)
  select b.id, b.user_id, b.kind, jsonb_set(b.data, '{updatedAt}', to_jsonb((extract(epoch from now()) * 1000)::bigint)), b.deleted, now(), now()
  from ritual.copia_do_dia(restaurar.dia) b where not b.deleted and (tipo is null or b.kind = tipo)
  on conflict (user_id, id) do update set data = excluded.data, deleted = false, client_updated_at = excluded.client_updated_at
    where public.records.deleted;
  get diagnostics n = row_count;
  return n;
end $$;

-- O que não sai sozinho quando a conta é apagada (o resto é apagado em cascata).
create or replace function public.apagar_sobras(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from ritual.copias where user_id = p_user;
  delete from public.app_errors where user_id = p_user;
  delete from ritual.ai_usage_user where user_id = p_user;
  delete from ritual.convites c using auth.users u where u.id = p_user and c.email = lower(u.email);
end $$;

revoke all on function public.apagar_sobras(uuid) from public, anon, authenticated;
grant execute on function public.apagar_sobras(uuid) to service_role;

-- Saúde do sistema, só com sim ou não (lida pelo monitor do GitHub com a chave pública).
create or replace function public.ritual_health() returns json language sql stable security definer set search_path = '' as $$
  with s as (select
    exists (select 1 from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'ritual-cron' and d.status = 'succeeded' and d.start_time > now() - interval '30 minutes') as agendador,
    (select count(*) from net._http_response where created > now() - interval '1 hour' and (timed_out or status_code >= 400)) < 3 as funcoes,
    exists (select 1 from ritual.backup_dias where dia >= (now() at time zone 'America/Sao_Paulo')::date - 1) as backup,
    (select count(*) from public.app_errors where at > now() - interval '24 hours') < 5 as app)
  select json_build_object('ok', agendador and funcoes and backup and app, 'agendador', agendador, 'funcoes', funcoes, 'backup', backup, 'app', app) from s
$$;
revoke all on function public.ritual_health() from public;
grant execute on function public.ritual_health() to anon, authenticated;

select cron.schedule('ritual-backup', '10 6 * * *', 'select ritual.backup()');
