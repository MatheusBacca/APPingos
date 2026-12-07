-- ============================================================================
-- APPingos — a regra aprendida guarda o nome que a pessoa escolheu.
--
-- `regra_classificacao.rotulo` é o nome que o app deduz (a marca conhecida, o
-- nome que a Pluggy deu, ou a descrição do extrato arrumada) e serve para casar
-- a regra com a marca. Ele continua assim. `nome` é o que a PESSOA escolheu para
-- o estabelecimento ("Frigo Life" para "PDV*LIFE COMERCIO"): vem da descrição
-- que ela digita ao classificar, ou da tela Regras aprendidas, e passa a ser o
-- nome com que as próximas compras daquele estabelecimento chegam.
--
-- Nulo = sem nome escolhido: vale o `rotulo`, como antes.
-- ============================================================================

alter table public.regra_classificacao
  add column nome text
  constraint regra_classificacao_nome_valido
    check (nome is null or (nome = trim(nome) and nome <> '' and char_length(nome) <= 80));

/*
  `aprender_classificacao` ganha `p_nome`, com três sentidos:
    - nulo: não mexe no nome que a regra já tem (o Aceitar de um toque, o Ignorar);
    - vazio: apaga o nome escolhido (a pessoa voltou para o nome do app);
    - texto: passa a ser o nome da regra.
  A troca de assinatura pede drop + create: um `create or replace` com um
  parâmetro a mais criaria uma segunda função, e a chamada de 4 argumentos
  ficaria ambígua.
*/
drop function public.aprender_classificacao(text, text, text, text);

create function public.aprender_classificacao(
  p_chave          text,
  p_rotulo         text,
  p_destino        text,
  p_categoria_nome text default null,
  p_nome           text default null
)
returns public.regra_classificacao
language plpgsql
set search_path = ''
as $$
declare
  v      public.regra_classificacao%rowtype;
  v_nome text := trim(left(nullif(trim(p_nome), ''), 80));
begin
  insert into public.regra_classificacao (user_id, chave, rotulo, destino, categoria_nome, nome)
  values (auth.uid(), p_chave, p_rotulo, p_destino, nullif(trim(p_categoria_nome), ''), v_nome)
  on conflict (user_id, chave) do update set
    rotulo         = excluded.rotulo,
    vezes          = case
                       when public.regra_classificacao.destino = excluded.destino
                        and lower(coalesce(public.regra_classificacao.categoria_nome, ''))
                          = lower(coalesce(excluded.categoria_nome, ''))
                         then public.regra_classificacao.vezes + 1
                       else 1
                     end,
    -- Mudou a escolha: a automação feita para a escolha antiga não vale mais.
    automatica     = case
                       when public.regra_classificacao.destino = excluded.destino
                        and lower(coalesce(public.regra_classificacao.categoria_nome, ''))
                          = lower(coalesce(excluded.categoria_nome, ''))
                         then public.regra_classificacao.automatica
                       else false
                     end,
    destino        = excluded.destino,
    categoria_nome = excluded.categoria_nome,
    nome           = case when p_nome is null then public.regra_classificacao.nome else excluded.nome end,
    ultima_vez     = now()
  returning * into v;

  return v;
end;
$$;

revoke all on function public.aprender_classificacao(text, text, text, text, text) from public, anon;
grant execute on function public.aprender_classificacao(text, text, text, text, text) to authenticated;

/*
  A regra automática lança a compra com o nome escolhido, quando há um; senão
  com a descrição que a sincronização montou, como antes. O resto é a função de
  20261117130000 sem mudança.
*/
create or replace function public.lancar_compras_por_regra(
  p_conta    uuid,
  p_regra    uuid,
  p_compras  jsonb,
  p_cor      text default 'cinza'
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta     public.conta_bancaria%rowtype;
  v_regra     public.regra_classificacao%rowtype;
  v_space     uuid;
  v_categoria uuid;
  v_item      jsonb;
  v_ids       uuid[];
  v_chave     text;
  v_compra    uuid;
  v_total     int := 0;
begin
  select * into v_conta from public.conta_bancaria where id = p_conta;
  select * into v_regra from public.regra_classificacao where id = p_regra;

  if v_conta.id is null or v_regra.id is null
     or v_conta.destino <> 'perguntar'
     or v_regra.user_id <> v_conta.user_id
     or not v_regra.automatica
     or v_regra.destino <> 'pessoal'
     or v_regra.automatica_desde is null then
    return 0;
  end if;

  select s.id into v_space
  from public.space s
  join public.membership m on m.space_id = s.id
  where m.user_id = v_conta.user_id and s.tipo = 'pessoal'
  limit 1;

  if v_space is null then
    return 0;
  end if;

  if nullif(trim(v_regra.categoria_nome), '') is not null then
    select c.id into v_categoria
    from public.categoria c
    where c.space_id = v_space and c.nome_norm = lower(trim(v_regra.categoria_nome));

    if v_categoria is null then
      insert into public.categoria (space_id, nome, cor)
      values (
        v_space,
        trim(v_regra.categoria_nome),
        case when p_cor in ('cinza', 'marrom', 'laranja', 'amarelo', 'verde', 'azul', 'roxo', 'rosa', 'vermelho')
          then p_cor else 'cinza' end
      )
      returning id into v_categoria;
    end if;
  end if;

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
      and t.data >= (v_regra.automatica_desde at time zone 'America/Sao_Paulo')::date;

    continue when v_ids is null;

    insert into public.compra (
      space_id, descricao, valor_total, data_compra, competencia_inicial,
      parcelas, pago_por, registrado_por, categoria_id
    )
    values (
      v_space,
      coalesce(v_regra.nome, v_item ->> 'descricao'),
      (v_item ->> 'valor_total')::numeric,
      (v_item ->> 'data_compra')::date,
      date_trunc('month', (v_item ->> 'competencia_inicial')::date)::date,
      greatest(coalesce((v_item ->> 'parcelas')::int, 1), 1),
      v_conta.user_id,
      v_conta.user_id,
      v_categoria
    )
    returning id into v_compra;

    insert into public.compra_participante (compra_id, user_id, peso, informado_como)
    values (v_compra, v_conta.user_id, 100, 'percentual');

    update public.transacao_bancaria
    set destino = 'compra', compra_id = v_compra, classificada_em = now()
    where id = any(v_ids)
       or (v_chave is not null and user_id = v_conta.user_id and chave_compra = v_chave and destino is null);

    -- Mais uma vez igual: a regra continua contando.
    update public.regra_classificacao
    set vezes = vezes + 1, ultima_vez = now()
    where id = v_regra.id;

    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;
