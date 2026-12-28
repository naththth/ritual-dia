-- Pedidos de convite feitos no site (site/). Qualquer pessoa pede; só quem administra lê, convida e apaga.
-- Roda depois de convites.sql.
create table if not exists ritual.pedidos (
  email text primary key check (email = lower(email)),
  areas text[] not null default '{}',
  indicado_por text,
  contato_em timestamptz not null,           -- quando autorizou o contato (LGPD)
  versao text not null default '2026-12-28', -- texto da autorização que a pessoa viu
  pedido_em timestamptz not null default now()
);
-- Só para segurar abuso: impressão do endereço de internet, trocada a cada dia e apagada no dia seguinte.
create table if not exists ritual.pedidos_freio (dia date not null, quem text not null, n int not null default 0, primary key (dia, quem));
-- O segredo do código também é sorteado por dia e apagado com ele: sem o segredo, não dá para voltar ao endereço.
create table if not exists ritual.pedidos_sal (dia date primary key, sal text not null default encode(extensions.gen_random_bytes(32), 'hex'));
alter table ritual.pedidos_sal enable row level security;
alter table ritual.pedidos enable row level security;
alter table ritual.pedidos_freio enable row level security;
revoke all on ritual.pedidos, ritual.pedidos_freio, ritual.pedidos_sal from public, anon, authenticated;

-- Responde sempre a mesma coisa, exista ou não o e-mail na lista: ninguém descobre por aqui quem pediu.
create or replace function public.pedir_convite(p_email text, p_areas text[], p_indicado text, p_contato boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  cab jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  ip text := coalesce(cab->>'cf-connecting-ip', btrim(split_part(coalesce(cab->>'x-forwarded-for', ''), ',', 1)), '');
  quem_ text;
  n_ int;
  a text[];
begin
  if p_contato is not true then raise exception 'Marque a autorização para a gente poder escrever para você.'; end if;
  if e !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or length(e) > 200 then raise exception 'Confira o e-mail.'; end if;
  select coalesce(array_agg(distinct x), '{}') into a from unnest(coalesce(p_areas, '{}')) x
    where x in ('treino','dieta','pele','mente','habitos','tarefas','pauta','carreira','leitura','ciclo');
  insert into ritual.pedidos_sal (dia) values (hoje) on conflict do nothing;
  select encode(extensions.hmac(ip, x.sal, 'sha256'), 'hex') into quem_ from ritual.pedidos_sal x where x.dia = hoje;
  insert into ritual.pedidos_freio as f values (hoje, quem_, 1) on conflict (dia, quem) do update set n = f.n + 1 returning n into n_;
  if n_ > 20 then raise exception 'Muitos pedidos deste lugar hoje. Tente de novo amanhã.'; end if;
  insert into ritual.pedidos_freio as f values (hoje, 'todos', 1) on conflict (dia, quem) do update set n = f.n + 1 returning n into n_;
  if n_ > 3000 then raise exception 'Recebemos pedidos demais hoje. Tente de novo amanhã.'; end if;
  -- Pedir de novo mantém o lugar e só completa o que estava vazio: ninguém troca as respostas de outra pessoa sabendo o e-mail dela.
  insert into ritual.pedidos as p (email, areas, indicado_por, contato_em) values (e, a, nullif(left(btrim(coalesce(p_indicado, '')), 120), ''), now())
    on conflict (email) do update set areas = case when p.areas = '{}' then excluded.areas else p.areas end, indicado_por = coalesce(p.indicado_por, excluded.indicado_por);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.pedidos_listar() returns table (email text, areas text[], indicado_por text, pedido_em timestamptz, convidado boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app vê os pedidos.'; end if;
  return query select p.email, p.areas, p.indicado_por, p.pedido_em, exists (select 1 from ritual.convites c where c.email = p.email)
    from ritual.pedidos p order by p.pedido_em;
end $$;

create or replace function public.pedido_apagar(p_email text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not ritual.dona() then raise exception 'Só quem administra o app apaga pedidos.'; end if;
  delete from ritual.pedidos where email = lower(btrim(p_email));
end $$;

revoke all on function public.pedir_convite(text, text[], text, boolean), public.pedidos_listar(), public.pedido_apagar(text) from public, anon, authenticated;
grant execute on function public.pedir_convite(text, text[], text, boolean) to anon, authenticated;
grant execute on function public.pedidos_listar(), public.pedido_apagar(text) to authenticated;

-- O que o site promete: o freio some no dia seguinte, o pedido sai quando a pessoa cria a conta ou depois de 12 meses.
create or replace function ritual.limpar_pedidos() returns void language sql security definer set search_path = '' as $$
  delete from ritual.pedidos_freio where dia < (now() at time zone 'America/Sao_Paulo')::date;
  delete from ritual.pedidos_sal where dia < (now() at time zone 'America/Sao_Paulo')::date;
  delete from ritual.pedidos p where p.pedido_em < now() - interval '12 months' or exists (select 1 from auth.users u where lower(u.email) = p.email);
$$;
revoke all on function ritual.limpar_pedidos() from public, anon, authenticated;
select cron.schedule('ritual-pedidos', '20 6 * * *', 'select ritual.limpar_pedidos()');
