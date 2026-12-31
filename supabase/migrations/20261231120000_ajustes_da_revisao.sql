-- ============================================================================
-- APPingos — O que a revisão da nova tela de Orçamentos encontrou.
--
--   1. Aplicação classificada como compra pessoal não é gasto. A marca fica na
--      compra, e não só no extrato: todas as telas leem o mesmo, e desconectar o
--      banco (que apaga o extrato) não a perde.
--   2. Ligar uma compra prevista não duplica a que já foi lançada à mão, não refaz
--      o que a pessoa desfez nem tira o interesse que já virou meta.
--   3. Mover a compra de gaveta leva junto a ligação com a prevista.
-- ============================================================================

-- ---- 1. Aplicação não é gasto ------------------------------------------------

alter table public.compra add column aplicacao boolean not null default false;
comment on column public.compra.aplicacao is
  'No banco foi aplicação ou resgate (compra pessoal da conta corrente): não conta como gasto. Mantida por gatilho.';

/* A mesma régua de `pareceAplicacao` (`_shared/conta-do-mes.ts`): mudar uma é mudar a outra. */
create function public.parece_aplicacao(p_descricao text, p_categoria text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_categoria ~* '^investments?$', false)
      or coalesce(p_descricao ~* '\m(aplica[cç][aã]o|resgate|rdb|cdb|caixinha|investimento|tesouro|lci|lca)\M', false);
$$;

/*
  Quem diz é o lançamento da conta corrente, e não o nome da compra: "Caixinha de som"
  é gasto. Só no espaço pessoal: no do casal, os dois precisam ver o mesmo número.
*/
create function public.recalcular_aplicacao(p_compra uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.compra c
  set aplicacao = x.sim
  from (
    select coalesce((
      select bool_and(b.tipo = 'conta' and public.parece_aplicacao(t.descricao, t.categoria_pluggy))
      from public.transacao_bancaria t
      join public.conta_bancaria b on b.id = t.conta_id
      where t.compra_id = p_compra
    ), false) and exists (
      select 1 from public.compra k join public.space s on s.id = k.space_id
      where k.id = p_compra and s.tipo = 'pessoal'
    ) as sim
  ) x
  where c.id = p_compra and c.aplicacao is distinct from x.sim;
$$;

/*
  Roda ao ligar e ao desligar o lançamento, mas não ao APAGAR o extrato: desconectar o
  banco não transforma a aplicação em gasto.

  E leva a recusa junto: "não é esta" foi dito sobre o lançamento, e a compra que
  nasce dele tem outro id.
*/
create function public.ao_mudar_compra_do_lancamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.compra_id is not distinct from old.compra_id then
    -- A categoria às vezes só chega numa leitura seguinte.
    if new.compra_id is not null
       and (new.descricao, new.categoria_pluggy) is distinct from (old.descricao, old.categoria_pluggy) then
      perform public.recalcular_aplicacao(new.compra_id);
    end if;
    return null;
  end if;
  if tg_op = 'UPDATE' and old.compra_id is not null then
    perform public.recalcular_aplicacao(old.compra_id);
  end if;
  if new.compra_id is not null then
    perform public.recalcular_aplicacao(new.compra_id);
    update public.compra_prevista
    set recusadas = array_append(recusadas, new.compra_id)
    where estado = 'prevista' and new.id = any (recusadas) and not new.compra_id = any (recusadas);
  end if;
  return null;
end;
$$;

create trigger transacao_bancaria_mudou_compra
  after insert or update on public.transacao_bancaria
  for each row execute function public.ao_mudar_compra_do_lancamento();

revoke all on function public.parece_aplicacao(text, text) from public, anon;
grant execute on function public.parece_aplicacao(text, text) to authenticated, service_role;
revoke all on function public.recalcular_aplicacao(uuid) from public, anon, authenticated;
revoke all on function public.ao_mudar_compra_do_lancamento() from public, anon, authenticated;

-- As que já foram classificadas.
update public.compra c
set aplicacao = true
from public.space s
where s.id = c.space_id and s.tipo = 'pessoal'
  and (
    select bool_and(b.tipo = 'conta' and public.parece_aplicacao(t.descricao, t.categoria_pluggy))
    from public.transacao_bancaria t join public.conta_bancaria b on b.id = t.conta_id
    where t.compra_id = c.id
  );

/* O mês que a pessoa compartilha com a outra tem de dar o mesmo total que ela vê. */
create or replace function public.financas_gastos_do_mes_de(p_dono uuid, p_competencia date)
returns table (compra_id uuid, descricao text, categoria text, valor numeric, data_compra date)
language sql
security definer
stable
set search_path = ''
as $$
  select c.id, c.descricao, cat.nome, p.valor, c.data_compra
  from public.parcela_mensal p
  join public.compra c on c.id = p.compra_id
  join public.space s on s.id = c.space_id and s.tipo = 'pessoal'
  join public.membership m on m.space_id = s.id and m.user_id = p_dono
  left join public.categoria cat on cat.id = c.categoria_id
  where p.competencia = p_competencia
    and not c.aplicacao
    and public.pode_ver_financas_de(p_dono, 'gastos')
  order by c.data_compra desc;
$$;

-- ---- 2. Ligar a compra prevista ----------------------------------------------

/* Uma compra é de uma previsão só, também quando duas pessoas respondem juntas. */
create unique index compra_prevista_compra_unica on public.compra_prevista (compra_id) where compra_id is not null;

create or replace function public.ligar_compra_prevista_de(
  p_user uuid, p_prevista uuid, p_transacao uuid, p_compra uuid, p_sozinha boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v         public.compra_prevista%rowtype;
  t         public.transacao_bancaria%rowtype;
  v_compra  uuid := p_compra;
  v_total   int;
  v_valor   numeric;
  v_data    date;
  v_criada  boolean := false;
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
    v_valor := coalesce(t.valor_total_compra, t.valor * v_total);
    v_data := coalesce(t.data_compra, t.data);

    -- Já lançada à mão? Liga a ela, com a divisão que a pessoa deu, em vez de criar outra.
    v_compra := public.compra_ja_lancada(p_user, v.space_id, v_valor, v_total, v_data);
    -- "Não é esta" vale aqui também: são duas compras, e o lançamento é da outra.
    if v_compra = any (v.recusadas) then
      v_compra := null;
    end if;
    if v_compra is not null and (
      not exists (select 1 from public.compra c where c.id = v_compra and c.space_id = v.space_id)
      or exists (select 1 from public.compra_prevista o where o.compra_id = v_compra)
    ) then
      raise exception 'essa compra já está lançada em outro lugar: use "Já lancei" na caixa de entrada';
    end if;

    if v_compra is null then
      v_criada := true;
      insert into public.compra (
        space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas, pago_por, registrado_por
      ) values (
        v.space_id, v.descricao, v_valor, v_data,
        (t.competencia - make_interval(months => coalesce(t.parcela_numero, 1) - 1))::date,
        v_total, p_user, p_user
      ) returning id into v_compra;

      insert into public.compra_participante (compra_id, user_id, peso, informado_como)
      select v_compra, m.user_id, 100.0 / count(*) over (), 'percentual'
      from public.membership m where m.space_id = v.space_id;
    end if;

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
  elsif p_sozinha and p_compra = any (v.recusadas) then
    raise exception 'essa compra já foi recusada para esta previsão';
  end if;

  update public.compra_prevista
  set estado = 'comprada', compra_id = v_compra, transacao_id = p_transacao,
      compra_criada = v_criada, ligada_por = p_user, ligada_em = now(), ligada_sozinha = p_sozinha,
      interesse_estado_antes = (select i.estado from public.interesse i where i.id = v.interesse_id)
  where id = v.id;

  -- O que já virou outra coisa (uma meta) continua sendo ela.
  update public.interesse
  set estado = 'convertido', convertido_em = now(), convertido_tipo = 'compra', convertido_ref_id = v_compra
  where id = v.interesse_id and estado <> 'convertido';

  return v_compra;
end;
$$;

create or replace function public.desfazer_compra_prevista(p_prevista uuid)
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
  if (v.compra_criada or v.transacao_id is not null) and v.ligada_por is distinct from auth.uid() then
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
      -- A compra criada aqui some logo abaixo; a que já existia também não pode voltar.
      recusadas = recusadas || array_remove(array[v.transacao_id, case when v.compra_criada then null else v.compra_id end], null)
  where id = v.id;

  -- A compra pode ter sido apagada nesse meio-tempo: o interesse não fica preso a ela.
  update public.interesse i
  set estado = coalesce(v.interesse_estado_antes, 'amadurecendo'),
      convertido_em = null, convertido_tipo = null, convertido_ref_id = null
  where i.id = v.interesse_id and i.convertido_tipo = 'compra'
    and (i.convertido_ref_id = v.compra_id
      or not exists (select 1 from public.compra c where c.id = i.convertido_ref_id));

  -- O lançamento volta para a caixa também quando a compra já existia: antes da ligação
  -- ela não tinha nenhum. A compra só é apagada se nasceu daqui.
  if v.transacao_id is not null and v.compra_id is not null then
    update public.transacao_bancaria
    set destino = null, compra_id = null, classificada_em = null
    where user_id = v.ligada_por and compra_id = v.compra_id;
  end if;
  if v.compra_criada and v.compra_id is not null then
    delete from public.compra where id = v.compra_id;
  end if;
end;
$$;

/* "Não é esta": acrescenta no banco. Regravar a lista da tela apagaria a recusa da outra pessoa. */
create function public.recusar_compra_prevista(p_prevista uuid, p_item uuid)
returns void
language sql
set search_path = ''
as $$
  update public.compra_prevista
  set recusadas = array_append(recusadas, p_item)
  where id = p_prevista and not p_item = any (recusadas);
$$;
revoke all on function public.recusar_compra_prevista(uuid, uuid) from public, anon;
grant execute on function public.recusar_compra_prevista(uuid, uuid) to authenticated;

-- ---- 3. Mover de gaveta --------------------------------------------------------

/*
  Mover apaga e recria a compra, e a previsão ficaria apontando para nada. Só religa a
  previsão que perdeu a compra dela, e só entre espaços de quem chama.
*/
create function public.levar_compra_prevista(p_prevista uuid, p_compra uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_interesse uuid;
begin
  update public.compra_prevista p
  set compra_id = p_compra
  where p.id = p_prevista and p.estado = 'comprada' and p.compra_id is null
    and public.is_space_member(p.space_id)
    and exists (select 1 from public.compra c where c.id = p_compra and public.is_space_member(c.space_id))
  returning p.interesse_id into v_interesse;

  update public.interesse i
  set convertido_ref_id = p_compra
  where i.id = v_interesse and i.convertido_tipo = 'compra'
    and not exists (select 1 from public.compra c where c.id = i.convertido_ref_id);
end;
$$;
revoke all on function public.levar_compra_prevista(uuid, uuid) from public, anon;
grant execute on function public.levar_compra_prevista(uuid, uuid) to authenticated;

create or replace function public.reclassificar_compra(
  p_compra         uuid,
  p_space_destino  uuid,
  p_participantes  jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_ids      uuid[];
  v_prevista uuid;
  v_nova     uuid;
begin
  select array_agg(id) into v_ids
  from public.transacao_bancaria
  where compra_id = p_compra and user_id = auth.uid();
  select id into v_prevista from public.compra_prevista where compra_id = p_compra;

  v_nova := public.mover_compra(p_compra, p_space_destino, p_participantes);

  if v_ids is not null then
    update public.transacao_bancaria
    set destino = 'compra', compra_id = v_nova, classificada_em = now()
    where id = any(v_ids);
  end if;
  if v_prevista is not null then
    perform public.levar_compra_prevista(v_prevista, v_nova);
  end if;

  return v_nova;
end;
$$;
