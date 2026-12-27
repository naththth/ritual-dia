-- Cortesia do Grátis e do Completo: a IA lê o plano do profissional e passa para o app, uma vez por área (até 2 áreas no grátis).
-- Quem paga é a conta que administra. A folga nas contagens cobre leitura que falhou e correção; ao usar o plano, a área se encerra.
-- Roda depois de planos.sql e antes de jogo.sql, que usa ritual.cortesias em recursos().
create table if not exists ritual.cortesia (user_id uuid not null references auth.users(id) on delete cascade, area text not null check (area in ('treino', 'dieta', 'pele')),
  lidas int not null default 0, montagens int not null default 0, feita_em timestamptz, primary key (user_id, area));
create table if not exists ritual.cortesia_dia (dia date primary key, n int not null default 0);
alter table ritual.cortesia enable row level security;
alter table ritual.cortesia_dia enable row level security;
revoke all on ritual.cortesia, ritual.cortesia_dia from public, anon, authenticated;

-- As áreas em que a pessoa ainda pode usar a cortesia. null = o plano já tem IA.
create or replace function ritual.cortesias(p_user uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select case when p.plano in ('gratis', 'completo') then coalesce((
    select array_agg(a.area order by a.ordem) from unnest(array['treino', 'dieta', 'pele']) with ordinality a(area, ordem)
      left join ritual.cortesia c on c.user_id = p_user and c.area = a.area
    where c.feita_em is null and coalesce(c.montagens, 0) < 6
      and (c.area is not null or (select count(*) from ritual.cortesia x where x.user_id = p_user) < case p.plano when 'gratis' then 2 else 3 end)
  ), '{}') end from (select ritual.plano(p_user) as plano) p
$$;
revoke all on function ritual.cortesias(uuid) from public, anon, authenticated;

-- Gasta uma leitura ('ler', até 3) ou uma etapa da montagem ('montar', até 6). No dia, 300 no total, somando todo mundo.
create or replace function public.cortesia_usar(p_user uuid, p_area text, p_etapa text) returns boolean language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; q int;
begin
  perform pg_advisory_xact_lock(hashtext('cortesia' || p_user::text));
  if p_etapa not in ('ler', 'montar') or not coalesce(p_area = any (ritual.cortesias(p_user)), false) then return false; end if;
  if p_etapa = 'ler' and coalesce((select lidas from ritual.cortesia where user_id = p_user and area = p_area), 0) >= 3 then return false; end if;
  insert into ritual.cortesia_dia as d values (hoje, 1) on conflict (dia) do update set n = d.n + 1 returning n into q;
  if q > 300 then return false; end if;
  insert into ritual.cortesia as c (user_id, area, lidas, montagens) values (p_user, p_area, (p_etapa = 'ler')::int, (p_etapa = 'montar')::int)
  on conflict (user_id, area) do update set lidas = c.lidas + excluded.lidas, montagens = c.montagens + excluded.montagens;
  return true;
end $$;
revoke all on function public.cortesia_usar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.cortesia_usar(uuid, text, text) to service_role;

-- O app avisa quando o plano foi para o lugar.
create or replace function public.cortesia_fechar(p_area text) returns void language sql security definer set search_path = '' as $$
  update ritual.cortesia set feita_em = now() where user_id = auth.uid() and area = p_area and feita_em is null
$$;
revoke all on function public.cortesia_fechar(text) from public, anon;
grant execute on function public.cortesia_fechar(text) to authenticated;

-- De onde vêm os planos das pessoas, somado e sem dizer quem: mostra que integração vale buscar. Só pelo painel ou pelo conector.
create or replace view ritual.apps_dos_planos as
  select a.area, coalesce(nullif(lower(trim(r.data->'acomp'->a.area->>'appNome')), ''), r.data->'acomp'->a.area->>'app') as aplicativo, count(*) as pessoas
  from public.records r cross join unnest(array['treino', 'dieta']) a(area)
  where r.kind = 'settings' and not r.deleted and r.data->'acomp'->a.area->>'modo' = 'pro' and r.data->'acomp'->a.area->>'app' is not null
  group by 1, 2 order by 3 desc;
revoke all on ritual.apps_dos_planos from public, anon, authenticated;
