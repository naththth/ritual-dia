-- Teto de IA por mês para convidados e assinantes (a conta que administra não tem teto mensal). Renova no dia 1º, no horário de Brasília.
-- Os números ficam em ritual.teto_mes, em planos.sql, que roda depois deste.

create or replace function public.ai_allow_user(p_user uuid, p_fn text, p_limit int) returns boolean language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; do_dia int; teto int := ritual.teto_mes(ritual.plano(p_user));
begin
  insert into ritual.ai_usage_user as u values (hoje, p_user, p_fn, 1)
  on conflict (day, user_id, fn) do update set n = u.n + 1 returning n into do_dia;
  if do_dia > p_limit then return false; end if;
  return teto is null or (select sum(n) from ritual.ai_usage_user where user_id = p_user and day >= date_trunc('month', hoje)::date) <= teto;
end $$;
revoke all on function public.ai_allow_user(uuid, text, int) from public, anon, authenticated;
grant execute on function public.ai_allow_user(uuid, text, int) to service_role;
