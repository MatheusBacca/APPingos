-- ============================================================================
-- APPingos — A compra prevista que aconteceu.
--
-- Quando a compra chega (no extrato ou lançada à mão), a previsão sai da projeção,
-- o interesse vira convertido e a compra fica ligada aos dois. Quem decide se é ela é
-- `_shared/compras-previstas.ts`: com certeza, a leitura diária liga sozinha; em
-- dúvida, a tela pergunta. Aqui só se grava, e se desfaz.
-- ============================================================================

alter table public.compra_prevista
  add column compra_id      uuid references public.compra (id) on delete set null,
  add column transacao_id   uuid references public.transacao_bancaria (id) on delete set null,
  /* Criada pela ligação? Só assim o Desfazer pode apagá-la. */
  add column compra_criada  boolean not null default false,
  add column ligada_por     uuid references auth.users (id) on delete set null,
  add column ligada_em      timestamptz,
  add column ligada_sozinha boolean not null default false,
  add column interesse_estado_antes text,
  /* "Não é esta": o id da compra ou da transação, para não perguntar de novo. */
  add column recusadas      uuid[] not null default '{}';

grant update (recusadas) on public.compra_prevista to authenticated;

/*
  `p_transacao` (na caixa de entrada: vira compra do espaço da previsão, em partes
  iguais) ou `p_compra` (já lançada: só liga). Recebe a pessoa por parâmetro porque a
  leitura diária não tem JWT; por isso é só do service_role, e o app entra pela de baixo.
*/
create function public.ligar_compra_prevista_de(
  p_user uuid, p_prevista uuid, p_transacao uuid, p_compra uuid, p_sozinha boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v        public.compra_prevista%rowtype;
  t        public.transacao_bancaria%rowtype;
  v_compra uuid := p_compra;
  v_total  int;
begin
  if num_nonnulls(p_transacao, p_compra) <> 1 then
    raise exception 'diga qual é a compra';
  end if;

  select * into v from public.compra_prevista where id = p_prevista for update;
  if not found or v.estado <> 'prevista' or not exists (
    select 1 from public.membership m where m.space_id = v.space_id and m.user_id = p_user
  ) then
    raise exception 'essa previsão não está mais aberta';
  end if;

  if p_transacao is not null then
    select * into t from public.transacao_bancaria
    where id = p_transacao and user_id = p_user for update;
    if not found or t.destino is not null or t.motivo_exclusao is not null or t.sentido <> 'saida' then
      raise exception 'esse lançamento não está mais na caixa de entrada';
    end if;
    -- O pendente ainda pode mudar de valor ou sumir.
    if t.pendente then
      raise exception 'esse lançamento ainda não foi confirmado pelo banco';
    end if;

    v_total := greatest(coalesce(t.parcelas_total, 1), 1);
    insert into public.compra (
      space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas, pago_por, registrado_por
    ) values (
      v.space_id, v.descricao, coalesce(t.valor_total_compra, t.valor * v_total), coalesce(t.data_compra, t.data),
      (t.competencia - make_interval(months => coalesce(t.parcela_numero, 1) - 1))::date,
      v_total, p_user, p_user
    ) returning id into v_compra;

    insert into public.compra_participante (compra_id, user_id, peso, informado_como)
    select v_compra, m.user_id, 100.0 / count(*) over (), 'percentual'
    from public.membership m where m.space_id = v.space_id;

    update public.transacao_bancaria
    set destino = 'compra', compra_id = v_compra, classificada_em = now()
    where user_id = p_user
      and (id = t.id or (t.chave_compra is not null and chave_compra = t.chave_compra and destino is null));
  elsif not exists (
    select 1 from public.compra c where c.id = p_compra and c.space_id = v.space_id
  ) or exists (
    select 1 from public.compra_prevista o where o.compra_id = p_compra
  ) then
    raise exception 'essa compra não é deste espaço ou já foi ligada';
  end if;

  update public.compra_prevista
  set estado = 'comprada', compra_id = v_compra, transacao_id = p_transacao,
      compra_criada = p_transacao is not null, ligada_por = p_user, ligada_em = now(), ligada_sozinha = p_sozinha,
      interesse_estado_antes = (select i.estado from public.interesse i where i.id = v.interesse_id)
  where id = v.id;

  update public.interesse
  set estado = 'convertido', convertido_em = now(), convertido_tipo = 'compra', convertido_ref_id = v_compra
  where id = v.interesse_id;

  return v_compra;
end;
$$;

/** Do app: a própria pessoa, com a resposta dela. */
create function public.ligar_compra_prevista(p_prevista uuid, p_transacao uuid default null, p_compra uuid default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.ligar_compra_prevista_de(auth.uid(), p_prevista, p_transacao, p_compra, false);
$$;

/*
  Desfazer: tudo volta a como estava, e a compra errada entra em `recusadas` para a
  próxima leitura não ligar de novo. Se a ligação criou a compra, só quem é dono do
  lançamento desfaz: ele volta para a caixa de entrada dessa pessoa.
*/
create function public.desfazer_compra_prevista(p_prevista uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.compra_prevista%rowtype;
begin
  select * into v from public.compra_prevista where id = p_prevista for update;
  if not found or v.estado <> 'comprada' or not public.is_space_member(v.space_id) then
    raise exception 'não há ligação para desfazer';
  end if;
  if v.compra_criada and v.ligada_por is distinct from auth.uid() then
    raise exception 'só quem pagou a compra desfaz esta ligação';
  end if;
  if exists (
    select 1 from public.compra_prevista o where o.interesse_id = v.interesse_id and o.estado = 'prevista'
  ) then
    raise exception 'esse interesse já está previsto para outro mês';
  end if;

  update public.compra_prevista
  set estado = 'prevista', compra_id = null, transacao_id = null, compra_criada = false,
      ligada_por = null, ligada_em = null, ligada_sozinha = false, interesse_estado_antes = null,
      recusadas = recusadas || array_remove(array[coalesce(v.transacao_id, v.compra_id)], null)
  where id = v.id;

  update public.interesse
  set estado = coalesce(v.interesse_estado_antes, 'amadurecendo'),
      convertido_em = null, convertido_tipo = null, convertido_ref_id = null
  where id = v.interesse_id and convertido_ref_id is not distinct from v.compra_id;

  if v.compra_criada and v.compra_id is not null then
    update public.transacao_bancaria
    set destino = null, compra_id = null, classificada_em = null
    where user_id = v.ligada_por and compra_id = v.compra_id;
    delete from public.compra where id = v.compra_id;
  end if;
end;
$$;

revoke all on function public.ligar_compra_prevista_de(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.ligar_compra_prevista_de(uuid, uuid, uuid, uuid, boolean) to service_role;
revoke all on function public.ligar_compra_prevista(uuid, uuid, uuid) from public, anon;
grant execute on function public.ligar_compra_prevista(uuid, uuid, uuid) to authenticated;
revoke all on function public.desfazer_compra_prevista(uuid) from public, anon;
grant execute on function public.desfazer_compra_prevista(uuid) to authenticated;
