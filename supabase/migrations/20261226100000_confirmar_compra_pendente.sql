-- ============================================================================
-- APPingos — Confirmar a compra antes de o banco lançar.
--
-- No cartão, a compra fica pendente até perto do fechamento da fatura. Até aqui a
-- caixa recusava pendente, então o acerto do casal só ficava certo no fechamento; e
-- quem lançava à mão ganhava uma segunda compra, 50/50, quando o cartão designado
-- ao casal era lançado (`lancar_compras_do_cartao`).
--
-- Agora:
--   1. gasto pendente vira compra (ou se liga a uma) como qualquer outro. A
--      confirmação do banco atualiza a MESMA linha, e o destino dela já era preservado;
--   2. se o banco trocar o código do lançamento, a compra passa para o novo;
--   3. se mudar o valor ou o mês ao confirmar, a compra acompanha;
--   4. o cartão designado procura a compra já lançada à mão antes de criar outra.
--
-- Salário, meta e investimento continuam esperando o banco.
-- ============================================================================

-- ---- 1. A pendente pode virar compra -----------------------------------------

/* Muda a assinatura: a antiga sai, para a chamada de um argumento só não ficar ambígua. */
drop function public.transacao_da_caixa(uuid);

create function public.transacao_da_caixa(p_transacao uuid, p_aceita_pendente boolean default false)
returns public.transacao_bancaria
language plpgsql
set search_path = ''
as $$
declare
  v public.transacao_bancaria%rowtype;
begin
  select * into v from public.transacao_bancaria
  where id = p_transacao and user_id = auth.uid()
  for update;

  if v.id is null then
    raise exception 'transação não encontrada';
  end if;
  if v.destino is not null then
    raise exception 'esta transação já foi classificada';
  end if;
  if v.pendente and not p_aceita_pendente then
    raise exception 'a transação ainda está pendente no banco — espere ela ser lançada';
  end if;

  return v;
end;
$$;

revoke all on function public.transacao_da_caixa(uuid, boolean) from public, anon;
grant execute on function public.transacao_da_caixa(uuid, boolean) to authenticated;

create or replace function public.classificar_compra(
  p_transacao            uuid,
  p_space                uuid,
  p_descricao            text,
  p_valor_total          numeric,
  p_data_compra          date,
  p_competencia_inicial  date,
  p_parcelas             int,
  p_participantes        jsonb,
  p_categoria_nome       text default null,
  p_categoria_cor        text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v       public.transacao_bancaria%rowtype;
  v_compra uuid;
begin
  v := public.transacao_da_caixa(p_transacao, true);

  if v.sentido <> 'saida' then
    raise exception 'só gasto vira compra — uma entrada é salário, resgate ou estorno';
  end if;

  v_compra := public.registrar_compra(
    p_space, p_descricao, p_valor_total, p_data_compra, p_competencia_inicial,
    p_parcelas, auth.uid(), p_participantes, p_categoria_nome, p_categoria_cor
  );

  update public.transacao_bancaria
  set destino = 'compra', compra_id = v_compra, classificada_em = now()
  where user_id = auth.uid()
    and (id = v.id or (v.chave_compra is not null and chave_compra = v.chave_compra and destino is null));

  return v_compra;
end;
$$;

create or replace function public.vincular_transacao(p_transacao uuid, p_compra uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.transacao_bancaria%rowtype;
begin
  v := public.transacao_da_caixa(p_transacao, true);

  if not exists (select 1 from public.compra where id = p_compra) then
    raise exception 'compra não encontrada';
  end if;

  update public.transacao_bancaria
  set destino = 'compra', compra_id = p_compra, classificada_em = now()
  where user_id = auth.uid()
    and (id = v.id or (v.chave_compra is not null and chave_compra = v.chave_compra and destino is null));
end;
$$;

-- ---- 2. O que muda quando o banco confirma ------------------------------------

/*
  A compra acompanha o lançamento confirmado, mas só no que ela copiou dele:
    - o valor, se à vista e ainda igual ao da pendente;
    - o mês, se ainda é o que a pendente dizia (a compra da véspera do fechamento
      muda de mês quando a fatura fecha).
  Se a pessoa já corrigiu à mão, ou se há outro lançamento ligado, fica como está.
*/
create function public.ajustar_compra_confirmada(p_transacao uuid, p_valor_antes numeric, p_competencia_antes date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t       public.transacao_bancaria%rowtype;
  v_antes date;
  v_agora date;
begin
  select * into t from public.transacao_bancaria where id = p_transacao;
  if t.compra_id is null or exists (
    select 1 from public.transacao_bancaria o where o.compra_id = t.compra_id and o.id <> t.id
  ) then
    return;
  end if;

  if t.valor <> p_valor_antes then
    update public.compra set valor_total = t.valor
    where id = t.compra_id and parcelas = 1 and valor_total = p_valor_antes;
  end if;

  v_antes := (p_competencia_antes - make_interval(months => coalesce(t.parcela_numero, 1) - 1))::date;
  v_agora := (t.competencia - make_interval(months => coalesce(t.parcela_numero, 1) - 1))::date;
  if v_agora <> v_antes then
    update public.compra set competencia_inicial = v_agora
    where id = t.compra_id and competencia_inicial = v_antes;
  end if;
end;
$$;

create function public.ao_confirmar_pendente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.ajustar_compra_confirmada(new.id, old.valor, old.competencia);
  return null;
end;
$$;

create trigger transacao_bancaria_confirmar_pendente
  after update of valor, competencia on public.transacao_bancaria
  for each row
  when (old.pendente and new.destino = 'compra' and old.compra_id = new.compra_id
        and (new.valor <> old.valor or new.competencia <> old.competencia))
  execute function public.ao_confirmar_pendente();

revoke all on function public.ajustar_compra_confirmada(uuid, numeric, date) from public, anon, authenticated;
revoke all on function public.ao_confirmar_pendente() from public, anon, authenticated;

create or replace function public.ingerir_transacoes(
  p_conta  uuid,
  p_desde  date,
  p_linhas jsonb
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta public.conta_bancaria%rowtype;
  v_total int;
  v_velha public.transacao_bancaria%rowtype;
  v_nova  public.transacao_bancaria%rowtype;
begin
  select * into v_conta from public.conta_bancaria where id = p_conta;
  if not found then
    raise exception 'conta % não existe', p_conta;
  end if;

  insert into public.transacao_bancaria (
    user_id, conexao_id, conta_id, pluggy_id, provider_id, descricao, valor,
    sentido, data, competencia, pendente, parcela_numero, parcelas_total,
    valor_total_compra, data_compra, fatura_id, chave_compra, contraparte_nome,
    contraparte_documento, metodo, categoria_pluggy, categoria_pluggy_id,
    estabelecimento_nome, estabelecimento_cnpj, motivo_exclusao, destino,
    classificada_em, cartao_final, mcc, tipo_cobranca, data_hora, fatura_prevista,
    lancada_na_fatura_em, moeda, valor_moeda_original, mensagem, tarifa_tipo,
    credito_tipo, boleto
  )
  select
    v_conta.user_id, v_conta.conexao_id, v_conta.id, x.pluggy_id, x.provider_id,
    x.descricao, x.valor, x.sentido, x.data, x.competencia, coalesce(x.pendente, false),
    x.parcela_numero, x.parcelas_total, x.valor_total_compra, x.data_compra,
    x.fatura_id, x.chave_compra, x.contraparte_nome, x.contraparte_documento,
    x.metodo, x.categoria_pluggy, x.categoria_pluggy_id, x.estabelecimento_nome,
    x.estabelecimento_cnpj, x.motivo_exclusao,
    case when x.motivo_exclusao is not null then 'ignorada' end,
    case when x.motivo_exclusao is not null then now() end,
    x.cartao_final, x.mcc, x.tipo_cobranca, x.data_hora, x.fatura_prevista,
    x.lancada_na_fatura_em, x.moeda, x.valor_moeda_original, x.mensagem,
    x.tarifa_tipo, x.credito_tipo, x.boleto
  from jsonb_to_recordset(p_linhas) as x(
    pluggy_id text, provider_id text, descricao text, valor numeric, sentido text,
    data date, competencia date, pendente boolean, parcela_numero int,
    parcelas_total int, valor_total_compra numeric, data_compra date,
    fatura_id text, chave_compra text, contraparte_nome text,
    contraparte_documento text, metodo text, categoria_pluggy text,
    categoria_pluggy_id text, estabelecimento_nome text, estabelecimento_cnpj text,
    motivo_exclusao text, cartao_final text, mcc int, tipo_cobranca text,
    data_hora timestamptz, fatura_prevista date, lancada_na_fatura_em date,
    moeda text, valor_moeda_original numeric, mensagem text, tarifa_tipo text,
    credito_tipo text, boleto jsonb
  )
  on conflict (user_id, provider_id) do update set
    pluggy_id             = excluded.pluggy_id,
    conta_id              = excluded.conta_id,
    conexao_id            = excluded.conexao_id,
    descricao             = excluded.descricao,
    valor                 = excluded.valor,
    sentido               = excluded.sentido,
    data                  = excluded.data,
    competencia           = excluded.competencia,
    pendente              = excluded.pendente,
    parcela_numero        = excluded.parcela_numero,
    parcelas_total        = excluded.parcelas_total,
    valor_total_compra    = excluded.valor_total_compra,
    data_compra           = excluded.data_compra,
    fatura_id             = excluded.fatura_id,
    chave_compra          = excluded.chave_compra,
    contraparte_nome      = excluded.contraparte_nome,
    contraparte_documento = excluded.contraparte_documento,
    metodo                = excluded.metodo,
    categoria_pluggy      = coalesce(excluded.categoria_pluggy, public.transacao_bancaria.categoria_pluggy),
    categoria_pluggy_id   = coalesce(excluded.categoria_pluggy_id, public.transacao_bancaria.categoria_pluggy_id),
    estabelecimento_nome  = coalesce(excluded.estabelecimento_nome, public.transacao_bancaria.estabelecimento_nome),
    estabelecimento_cnpj  = coalesce(excluded.estabelecimento_cnpj, public.transacao_bancaria.estabelecimento_cnpj),
    -- O pareamento (parear_pagamentos_de_fatura) reconhece o que a importação
    -- sozinha não reconhece — o "C6 BANK" que paga a fatura do C6. Com par, o
    -- motivo é dele, e a releitura não pode apagá-lo.
    motivo_exclusao       = case
                              when public.transacao_bancaria.par_id is not null
                                then public.transacao_bancaria.motivo_exclusao
                              else excluded.motivo_exclusao
                            end,
    -- Os campos novos: o que o banco parou de mandar mantém o último valor.
    cartao_final          = coalesce(excluded.cartao_final, public.transacao_bancaria.cartao_final),
    mcc                   = coalesce(excluded.mcc, public.transacao_bancaria.mcc),
    tipo_cobranca         = coalesce(excluded.tipo_cobranca, public.transacao_bancaria.tipo_cobranca),
    data_hora             = coalesce(excluded.data_hora, public.transacao_bancaria.data_hora),
    fatura_prevista       = coalesce(excluded.fatura_prevista, public.transacao_bancaria.fatura_prevista),
    lancada_na_fatura_em  = coalesce(excluded.lancada_na_fatura_em, public.transacao_bancaria.lancada_na_fatura_em),
    moeda                 = coalesce(excluded.moeda, public.transacao_bancaria.moeda),
    valor_moeda_original  = coalesce(excluded.valor_moeda_original, public.transacao_bancaria.valor_moeda_original),
    mensagem              = coalesce(excluded.mensagem, public.transacao_bancaria.mensagem),
    tarifa_tipo           = coalesce(excluded.tarifa_tipo, public.transacao_bancaria.tarifa_tipo),
    credito_tipo          = coalesce(excluded.credito_tipo, public.transacao_bancaria.credito_tipo),
    boleto                = coalesce(excluded.boleto, public.transacao_bancaria.boleto),
    destino               = case
                              when public.transacao_bancaria.destino is null and excluded.motivo_exclusao is not null
                                then 'ignorada'
                              else public.transacao_bancaria.destino
                            end,
    classificada_em       = case
                              when public.transacao_bancaria.destino is null and excluded.motivo_exclusao is not null
                                then now()
                              else public.transacao_bancaria.classificada_em
                            end;

  get diagnostics v_total = row_count;

  /*
    A pendente que a pessoa já confirmou e o banco relançou com OUTRO código. A
    linha nova entrou agora, sem destino; a velha sumiu da resposta. A compra passa
    para a nova. Só casa com linha que nasceu nesta chamada (`importada_em`), para
    não roubar outra compra igual que já estava lá. Sem par, a velha fica: apagar a
    compra que a pessoa confirmou não é decisão da sincronização.
  */
  for v_velha in
    select * from public.transacao_bancaria t
    where t.conta_id = v_conta.id
      and t.pendente
      and t.destino = 'compra'
      and t.compra_id is not null
      and t.data >= p_desde
      and not exists (
        select 1 from jsonb_array_elements(p_linhas) l
        where l ->> 'provider_id' = t.provider_id
      )
    order by t.data, t.id
  loop
    select * into v_nova
    from public.transacao_bancaria n
    where n.conta_id = v_conta.id
      and n.id <> v_velha.id
      and n.importada_em = now()
      and n.sentido = v_velha.sentido
      and n.valor = v_velha.valor
      and n.parcela_numero is not distinct from v_velha.parcela_numero
      and n.parcelas_total is not distinct from v_velha.parcelas_total
      and (n.cartao_final is null or v_velha.cartao_final is null or n.cartao_final = v_velha.cartao_final)
      and abs(n.data - v_velha.data) <= 3
      and n.motivo_exclusao is null
      and (n.destino is null or n.compra_id = v_velha.compra_id)
    order by (n.descricao = v_velha.descricao) desc, abs(n.data - v_velha.data), n.id
    limit 1;

    continue when not found;

    update public.transacao_bancaria
    set destino = 'compra', compra_id = v_velha.compra_id, classificada_em = v_velha.classificada_em
    where id = v_nova.id;
    delete from public.transacao_bancaria where id = v_velha.id;

    perform public.ajustar_compra_confirmada(v_nova.id, v_velha.valor, v_velha.competencia);
  end loop;

  delete from public.transacao_bancaria t
  where t.conta_id = v_conta.id
    and t.pendente
    and t.destino is null
    and t.data >= p_desde
    and not exists (
      select 1 from jsonb_array_elements(p_linhas) l
      where l ->> 'provider_id' = t.provider_id
    );

  return v_total;
end;
$$;

-- ---- 3. A compra lançada à mão ------------------------------------------------

/*
  A compra que a pessoa já lançou e que ainda não tem lançamento do banco: paga por
  ela, mesmo valor e parcelas, até 3 dias de diferença. É mais estreita que o "Já
  lancei" da tela (7 dias), porque aqui ninguém confere. A tolerância de 1 centavo
  por parcela é o arredondamento: R$ 200,00 em 3x chega como 3 x 66,67.
*/
create function public.compra_ja_lancada(p_user uuid, p_space uuid, p_valor numeric, p_parcelas int, p_data date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.compra c
  join public.membership m on m.space_id = c.space_id and m.user_id = p_user
  where c.pago_por = p_user
    and c.parcelas = p_parcelas
    and abs(c.valor_total - p_valor) <= case when p_parcelas > 1 then 0.01 * p_parcelas else 0 end
    and abs(c.data_compra - p_data) <= 3
    and not exists (select 1 from public.transacao_bancaria t where t.compra_id = c.id)
  order by (c.space_id = p_space) desc, abs(c.data_compra - p_data), c.created_at, c.id
  limit 1;
$$;

revoke all on function public.compra_ja_lancada(uuid, uuid, numeric, int, date) from public, anon, authenticated;

create or replace function public.lancar_compras_do_cartao(p_conta uuid, p_compras jsonb, p_cartao uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta    public.conta_bancaria%rowtype;
  v_cartao   public.cartao_bancario%rowtype;
  v_destino  text;
  v_espaco   uuid;
  v_desde    timestamptz;
  v_space    uuid;
  v_item     jsonb;
  v_ids      uuid[];
  v_chave    text;
  v_compra   uuid;
  v_membros  uuid[];
  v_n        int;
  v_fatia    numeric;
  v_total    int := 0;
begin
  select * into v_conta from public.conta_bancaria where id = p_conta;
  if v_conta.id is null then
    return 0;
  end if;

  if p_cartao is not null then
    select * into v_cartao from public.cartao_bancario where id = p_cartao and conta_id = v_conta.id;
    if v_cartao.id is null or v_cartao.destino = 'herdar' then
      return 0;
    end if;
    v_destino := v_cartao.destino;
    v_espaco := v_cartao.space_id;
    v_desde := v_cartao.designada_em;
  else
    v_destino := v_conta.destino;
    v_espaco := v_conta.space_id;
    v_desde := v_conta.designada_em;
  end if;

  if v_destino not in ('casal', 'pessoal') then
    return 0;
  end if;

  if v_destino = 'casal' then
    v_space := v_espaco;
  else
    select s.id into v_space
    from public.space s
    join public.membership m on m.space_id = s.id
    where m.user_id = v_conta.user_id and s.tipo = 'pessoal'
    limit 1;
  end if;

  if v_space is null then
    return 0;
  end if;

  select array_agg(m.user_id order by m.user_id = v_conta.user_id desc, m.user_id)
  into v_membros
  from public.membership m
  where m.space_id = v_space;

  v_n := coalesce(array_length(v_membros, 1), 0);
  if v_n = 0 then
    return 0;
  end if;
  v_fatia := round(100.0 / v_n, 4);

  for v_item in select * from jsonb_array_elements(p_compras) loop
    select array_agg(t.id), max(t.chave_compra)
    into v_ids, v_chave
    from public.transacao_bancaria t
    where t.conta_id = v_conta.id
      and t.provider_id in (select jsonb_array_elements_text(v_item -> 'provider_ids'))
      and t.destino is null
      and not t.pendente
      and t.sentido = 'saida'
      and t.motivo_exclusao is null
      and t.data >= (v_desde at time zone 'America/Sao_Paulo')::date
      and (
        (p_cartao is not null and t.cartao_final = v_cartao.final)
        or (p_cartao is null and not exists (
          select 1 from public.cartao_bancario cb
          where cb.conta_id = v_conta.id
            and cb.final = t.cartao_final
            and cb.destino <> 'herdar'
        ))
      );

    continue when v_ids is null;

    -- Já lançada à mão? Liga a ela, com a divisão que a pessoa deu, em vez de criar outra.
    v_compra := public.compra_ja_lancada(
      v_conta.user_id, v_space, (v_item ->> 'valor_total')::numeric,
      greatest(coalesce((v_item ->> 'parcelas')::int, 1), 1), (v_item ->> 'data_compra')::date
    );
    if v_compra is not null then
      update public.transacao_bancaria
      set destino = 'compra', compra_id = v_compra, classificada_em = now()
      where id = any(v_ids)
         or (v_chave is not null and user_id = v_conta.user_id and chave_compra = v_chave and destino is null);
      continue;
    end if;

    insert into public.compra (
      space_id, descricao, valor_total, data_compra, competencia_inicial,
      parcelas, pago_por, registrado_por
    )
    values (
      v_space,
      v_item ->> 'descricao',
      (v_item ->> 'valor_total')::numeric,
      (v_item ->> 'data_compra')::date,
      date_trunc('month', (v_item ->> 'competencia_inicial')::date)::date,
      greatest(coalesce((v_item ->> 'parcelas')::int, 1), 1),
      v_conta.user_id,
      v_conta.user_id
    )
    returning id into v_compra;

    insert into public.compra_participante (compra_id, user_id, peso, informado_como)
    select
      v_compra,
      u.user_id,
      case when u.ordem = 1 then 100 - v_fatia * (v_n - 1) else v_fatia end,
      'percentual'
    from unnest(v_membros) with ordinality as u(user_id, ordem);

    update public.transacao_bancaria
    set destino = 'compra', compra_id = v_compra, classificada_em = now()
    where id = any(v_ids)
       or (v_chave is not null and user_id = v_conta.user_id and chave_compra = v_chave and destino is null);

    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;
