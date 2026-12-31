-- ============================================================================
-- APPingos — O aviso de que o mês piorou.
--
-- Depois de cada leitura do banco, a Edge Function refaz a conta do mês da pessoa
-- (`_shared/conta-do-mes.ts`, a mesma da tela) e entrega aqui o selo que deu. Só se
-- avisa quando ele fica PIOR que o pior do mês: oscilar entre Bem e Atenção não vira
-- um aviso por dia, e melhorar não vira aviso nenhum.
-- ============================================================================

create table public.selo_do_mes (
  user_id      uuid not null references auth.users (id) on delete cascade,
  competencia  date not null check (extract(day from competencia) = 1),
  /* O pior a que o mês já chegou. */
  selo         text not null check (selo in ('bem', 'atencao', 'mal')),
  updated_at   timestamptz not null default now(),
  primary key (user_id, competencia)
);

-- Memória do servidor: ninguém logado lê nem escreve.
alter table public.selo_do_mes enable row level security;
revoke all on public.selo_do_mes from anon, authenticated;
grant all on public.selo_do_mes to service_role;

/*
  Sem valores em `dados`: o texto vai também para o e-mail, e o sino não segue o olho
  de Orçamentos. A primeira leitura do mês só guarda o ponto de partida.
*/
create function public.avisar_selo_piorou(p_user uuid, p_competencia date, p_selo text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ordem constant text[] := array['bem', 'atencao', 'mal'];
  v_antes text;
begin
  insert into public.selo_do_mes (user_id, competencia, selo)
  values (p_user, p_competencia, p_selo)
  on conflict do nothing;
  if found then
    return false;
  end if;

  -- A trava da linha faz duas leituras ao mesmo tempo darem um aviso só.
  select selo into v_antes from public.selo_do_mes
  where user_id = p_user and competencia = p_competencia for update;
  if array_position(v_ordem, p_selo) <= array_position(v_ordem, v_antes) then
    return false;
  end if;
  update public.selo_do_mes set selo = p_selo, updated_at = now()
  where user_id = p_user and competencia = p_competencia;

  if exists (
    select 1 from public.notificacao_preferencia p
    where p.user_id = p_user and p.tipo = 'mes_piorou' and not p.ativo
  ) then
    return false;
  end if;

  insert into public.notificacao (user_id, space_id, tipo, dados, rota)
  values (
    p_user, null, 'mes_piorou',
    jsonb_build_object('selo', p_selo, 'competencia', p_competencia),
    '/orcamentos?mes=' || to_char(p_competencia, 'YYYY-MM')
  );
  return true;
end;
$$;

revoke all on function public.avisar_selo_piorou(uuid, date, text) from public, anon, authenticated;
grant execute on function public.avisar_selo_piorou(uuid, date, text) to service_role;

/*
  A tela liga e desliga por categoria, e a tabela guarda por tipo. Quem já desligou
  Orçamentos disse não a este aviso também: ele herda a escolha de `mes_fechado`.
*/
insert into public.notificacao_preferencia (user_id, tipo, ativo, email)
select user_id, 'mes_piorou', ativo, email
from public.notificacao_preferencia
where tipo = 'mes_fechado'
on conflict do nothing;
