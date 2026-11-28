-- ============================================================================
-- APPingos — Open Finance: o aviso do que a sincronização trouxe.
--
-- A sincronização diária (`sincronizar-pluggy`) grava o extrato em silêncio: a
-- pessoa só descobre o que chegou abrindo a caixa de entrada ou os cartões. Este
-- arquivo dá a ela um aviso no sino — "12 lançamentos novos do banco" — que
-- leva à tela `/orcamentos/open-finance/novidades`, com o que entrou em cada
-- sincronização.
--
-- Quem chama é a própria Edge Function, ao fim da rodada de cada pessoa, com o
-- instante em que a rodada começou. A contagem é feita AQUI, sobre
-- `transacao_bancaria.importada_em`, e não recebida pronta da função: o número
-- do aviso é o mesmo que a tela vai mostrar, porque os dois leem a mesma coluna.
--
-- Só recebe quem tem conexão: sem conexão não há sincronização, e sem
-- sincronização ninguém chama esta função.
-- ============================================================================

/*
  Uma rodada é um aviso. O `desde` é o instante em que a rodada começou, e a
  Edge Function pode ser repetida (o pg_net reenviando, alguém chamando à mão):
  repetir a mesma rodada não pode virar um segundo aviso.
*/
create unique index notificacao_open_finance_unica_idx
  on public.notificacao (user_id, (dados ->> 'desde'))
  where tipo = 'open_finance_novidades';

/*
  Sem `notificar()` pelo mesmo motivo de `anunciar_versao`: não existe ator.
  Ninguém do espaço causou isto, foi o banco que mandou. E sem espaço
  (`space_id` nulo): o extrato é da PESSOA (ver a migration de
  `transacao_bancaria`), e quem divide o espaço não fica sabendo que ela tem
  lançamentos novos.

  Conta só o que não nasceu ignorado (`motivo_exclusao`): o pagamento da
  fatura e a transferência entre contas próprias não são novidade para
  ninguém. A tela mostra os dois, mas o número do aviso não os conta.

  `dados` é snapshot, como em todo o motor: quantos chegaram, quanto saiu,
  quanto entrou e quantos ficaram na caixa de entrada naquele momento. O texto
  é montado em supabase/functions/_shared/notificacoes.ts.
*/
create function public.avisar_novidades_open_finance(
  p_user  uuid,
  p_desde timestamptz
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_novas     int;
  v_na_caixa  int;
  v_saidas    numeric;
  v_entradas  numeric;
  v_total     int;
  v_ultimo    timestamptz;
begin
  if p_user is null or p_desde is null then
    raise exception 'avisar_novidades_open_finance: pessoa e início da rodada são obrigatórios';
  end if;

  /*
    O que um aviso anterior já contou não entra de novo. A Pluggy manda
    `transactions/created` e `item/updated` do mesmo item com segundos de
    diferença, cada um vira uma chamada com o seu próprio `p_desde`, e as
    janelas se sobrepõem: sem isto, a segunda chamada repetiria o aviso da
    primeira. O aviso nasce depois de tudo o que ele contou, então o
    `created_at` dele é a fronteira.
  */
  select max(n.created_at) into v_ultimo
  from public.notificacao n
  where n.user_id = p_user and n.tipo = 'open_finance_novidades';

  select
    count(*),
    count(*) filter (where t.destino is null),
    coalesce(sum(t.valor) filter (where t.sentido = 'saida'), 0),
    coalesce(sum(t.valor) filter (where t.sentido = 'entrada'), 0)
  into v_novas, v_na_caixa, v_saidas, v_entradas
  from public.transacao_bancaria t
  where t.user_id = p_user
    and t.importada_em >= p_desde
    and (v_ultimo is null or t.importada_em > v_ultimo)
    and t.motivo_exclusao is null;

  if v_novas = 0 then
    return 0;
  end if;

  if exists (
    select 1 from public.notificacao_preferencia p
    where p.user_id = p_user and p.tipo = 'open_finance_novidades' and not p.ativo
  ) then
    return 0;
  end if;

  insert into public.notificacao (user_id, space_id, tipo, dados, rota)
  values (
    p_user,
    null,
    'open_finance_novidades',
    jsonb_build_object(
      'desde',     to_char(p_desde at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'novas',     v_novas,
      'na_caixa',  v_na_caixa,
      'saidas',    v_saidas,
      'entradas',  v_entradas
    ),
    '/orcamentos/open-finance/novidades?desde='
      || to_char(p_desde at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  )
  on conflict do nothing;

  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

-- Só a Edge Function (service_role). Exposta a `authenticated`, ela deixaria
-- qualquer pessoa logada fabricar avisos na caixa de outra.
revoke all on function public.avisar_novidades_open_finance(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.avisar_novidades_open_finance(uuid, timestamptz) to service_role;

/*
  A tela de novidades agrupa por rodada a partir de `importada_em`, das mais
  recentes: um índice por pessoa nessa coluna evita ler o extrato inteiro.
*/
create index if not exists transacao_bancaria_importada_idx
  on public.transacao_bancaria (user_id, importada_em desc);
