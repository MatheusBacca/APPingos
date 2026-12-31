-- ============================================================================
-- APPingos — Compras que vêm todo mês.
--
-- "A academia cai todo mês e quem paga é a outra pessoa." A pessoa ensina uma vez,
-- a partir de uma cobrança que já virou compra, e o app espera a próxima: quando o
-- banco traz, mesmo pendente, ela entra na mesma gaveta, com a mesma divisão. Se o
-- mês passa e o banco não traz, foi cancelada: deixa de ser esperada sozinha. Se
-- voltar a vir, volta a valer.
--
-- Fica numa tabela do ESPAÇO, e não em `regra_classificacao`: aquela é o que uma
-- pessoa costuma escolher e só ela vê; esta é um combinado, e os dois do casal veem
-- a mesma previsão. A regra "Classificar sozinha" continua só no pessoal; aqui a
-- entrada no casal foi pedida, cobrança a cobrança.
-- ============================================================================

create table public.compra_recorrente (
  id                  uuid primary key default gen_random_uuid(),
  space_id            uuid not null references public.space (id) on delete cascade,
  /* De quem é o cartão: as cobranças são do extrato dela, e é ela quem paga. */
  user_id             uuid not null references auth.users (id) on delete cascade,
  /* `chaveDoEstabelecimento` da descrição do banco: é por ela que a cobrança é reconhecida. */
  chave               text not null check (trim(chave) <> '' and char_length(chave) <= 200),
  descricao           text not null check (descricao = trim(descricao) and descricao <> '' and char_length(descricao) <= 80),
  categoria_id        uuid references public.categoria (id) on delete set null,
  /* O da última cobrança. Uma que se afaste mais de 20% dele espera a pessoa. */
  valor               numeric(12,2) not null check (valor > 0),
  /* [{user_id, peso, informado_como}], como em `compra_participante`. */
  divisao             jsonb not null check (jsonb_typeof(divisao) = 'array' and jsonb_array_length(divisao) > 0),
  /* A conta da última cobrança: sem notícia dela, não dá para dizer que foi cancelada. */
  conta_id            uuid references public.conta_bancaria (id) on delete set null,
  /* A última cobrança que virou compra, e o mês em que ela entrou. */
  ultima_data         date not null,
  ultima_competencia  date not null check (extract(day from ultima_competencia) = 1),
  /* A última que o banco trouxe, mesmo a que ficou na caixa por ter outro valor. */
  vista_em            date not null,
  /* Não veio quando devia. Volta a nulo se vier de novo. */
  cancelada_em        date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (user_id, chave)
);

create index compra_recorrente_space_idx on public.compra_recorrente (space_id);

alter table public.compra_recorrente enable row level security;

create policy compra_recorrente_select on public.compra_recorrente
  for select to authenticated using (public.is_space_member(space_id));
/* Parar de esperar é de qualquer um dos dois: o combinado é do espaço. */
create policy compra_recorrente_delete on public.compra_recorrente
  for delete to authenticated using (public.is_space_member(space_id));

/* Criar e mudar é só pela função, que copia de uma compra de verdade. */
revoke all on public.compra_recorrente from anon, authenticated;
grant select, delete on public.compra_recorrente to authenticated;
grant all on public.compra_recorrente to service_role;

alter table public.compra
  add column recorrente_id uuid references public.compra_recorrente (id) on delete set null,
  add column lancada_sozinha boolean not null default false;
create index compra_recorrente_idx on public.compra (recorrente_id) where recorrente_id is not null;
comment on column public.compra.recorrente_id is 'A conta de todo mês de que esta compra é uma cobrança.';
comment on column public.compra.lancada_sozinha is
  'Nasceu de uma cobrança pendente ou lançada, sem ninguém tocar: se o banco desistir da pendente, ela sai.';

/*
  As duas marcas são do servidor. A escrita em `compra` é da tabela inteira para
  quem está logado, e uma marca posta à mão faria a sincronização apagar a compra.
*/
create function public.proteger_marcas_da_compra()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.recorrente_id := null;
    new.lancada_sozinha := false;
  else
    new.recorrente_id := old.recorrente_id;
    -- Mexeu, é dela: a sincronização não apaga mais.
    new.lancada_sozinha := false;
  end if;
  return new;
end;
$$;

create trigger compra_proteger_marcas
  before insert or update on public.compra
  for each row execute function public.proteger_marcas_da_compra();

-- ---- Ensinar -----------------------------------------------------------------

/*
  A partir de uma cobrança que já é compra: gaveta, divisão, categoria e valor saem
  dela. Repetir com outra cobrança da mesma chave atualiza tudo — é assim que se muda
  a divisão ou se aceita um preço novo.
*/
create function public.tornar_recorrente(p_transacao uuid, p_chave text, p_descricao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t         public.transacao_bancaria%rowtype;
  c         public.compra%rowtype;
  v_divisao jsonb;
  v_id      uuid;
begin
  select * into t from public.transacao_bancaria where id = p_transacao and user_id = auth.uid();
  if not found or t.destino is distinct from 'compra' or t.compra_id is null or t.sentido <> 'saida' then
    raise exception 'só uma cobrança que já virou compra pode se repetir todo mês';
  end if;
  select * into c from public.compra where id = t.compra_id;
  if c.pago_por <> auth.uid() or not public.is_space_member(c.space_id) then
    raise exception 'essa compra não é sua';
  end if;
  if c.parcelas > 1 then
    raise exception 'compra parcelada já tem as próximas parcelas no mês certo';
  end if;

  select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'peso', p.peso, 'informado_como', p.informado_como) order by p.user_id)
  into v_divisao
  from public.compra_participante p where p.compra_id = c.id;
  -- Divisão em reais (30 e 20) serve como proporção; o "informado como valor" não serve para outro preço.
  if v_divisao is null then
    raise exception 'essa compra não tem divisão';
  end if;
  select jsonb_agg(d || '{"informado_como": "percentual"}'::jsonb) into v_divisao from jsonb_array_elements(v_divisao) d;

  -- O valor e a divisão que valem são os da mais nova: uma antiga não os faz voltar.
  if exists (
    select 1 from public.compra_recorrente r
    where r.user_id = auth.uid() and r.chave = trim(p_chave) and r.ultima_data > t.data
  ) then
    raise exception 'já veio uma cobrança mais nova desta conta: use a mais nova';
  end if;

  insert into public.compra_recorrente as r (
    space_id, user_id, chave, descricao, categoria_id, valor, divisao, conta_id, ultima_data, ultima_competencia, vista_em
  ) values (
    c.space_id, auth.uid(), trim(p_chave), trim(left(trim(p_descricao), 80)), c.categoria_id, t.valor, v_divisao, t.conta_id,
    t.data, c.competencia_inicial, t.data
  )
  on conflict (user_id, chave) do update set
    space_id           = excluded.space_id,
    descricao          = excluded.descricao,
    categoria_id       = excluded.categoria_id,
    valor              = excluded.valor,
    divisao            = excluded.divisao,
    conta_id           = excluded.conta_id,
    ultima_data        = excluded.ultima_data,
    ultima_competencia = greatest(r.ultima_competencia, excluded.ultima_competencia),
    vista_em           = greatest(r.vista_em, excluded.vista_em),
    cancelada_em       = case when excluded.vista_em >= r.vista_em then null else r.cancelada_em end,
    updated_at         = now()
  returning r.id into v_id;

  update public.compra set recorrente_id = v_id where id = c.id;
  return v_id;
end;
$$;

-- ---- Reconhecer --------------------------------------------------------------

/*
  As cobranças que a sincronização reconheceu pela chave (`agruparPorRegra`), já em
  ordem de data. Roda ANTES do cartão designado: a divisão combinada vale mais que o
  "meio a meio" do cartão.

    - outro valor (mais de 20%): fica na caixa, e a pessoa decide;
    - segunda no mesmo mês (menos de 20 dias): também, pode ser outra assinatura;
    - já classificada por ela: conta como a do mês, sem criar nada;
    - já lançada à mão e sem lançamento do banco: liga a ela;
    - mês já acertado: entra no próximo aberto, para não mexer no que foi pago.

  `ultima_data` nunca anda para trás, e só se lança o que é depois dela: a que a
  pessoa devolveu para a caixa não volta sozinha.
*/
create function public.lancar_recorrente(p_conta uuid, p_recorrente uuid, p_compras jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta  public.conta_bancaria%rowtype;
  r        public.compra_recorrente%rowtype;
  t        public.transacao_bancaria%rowtype;
  c        public.compra%rowtype;
  v_item   jsonb;
  v_mes    date;
  v_compra uuid;
  v_nova   boolean;
  v_total  int := 0;
begin
  select * into v_conta from public.conta_bancaria where id = p_conta;
  select * into r from public.compra_recorrente where id = p_recorrente for update;
  if v_conta.id is null or r.id is null or r.user_id <> v_conta.user_id then
    return 0;
  end if;
  -- Alguém saiu do espaço: o combinado acabou, e a cobrança espera na caixa.
  if not exists (select 1 from public.membership m where m.space_id = r.space_id and m.user_id = r.user_id)
     or exists (
       select 1 from jsonb_array_elements(r.divisao) d
       where not exists (
         select 1 from public.membership m where m.space_id = r.space_id and m.user_id = (d ->> 'user_id')::uuid
       )
     ) then
    return 0;
  end if;

  for v_item in
    select i from jsonb_array_elements(p_compras) i order by i ->> 'data_compra'
  loop
    select * into t from public.transacao_bancaria x
    where x.conta_id = v_conta.id
      and x.provider_id = v_item -> 'provider_ids' ->> 0
      and x.sentido = 'saida'
      and x.motivo_exclusao is null
      and coalesce(x.parcelas_total, 1) = 1;
    continue when not found;

    if t.data > r.vista_em then
      r.vista_em := t.data;
      r.conta_id := v_conta.id;
      r.cancelada_em := null;
    end if;

    continue when t.data < r.ultima_data + 20 or abs(t.valor - r.valor) > r.valor * 0.2;

    v_nova := false;
    if t.destino = 'compra' and t.compra_id is not null then
      select * into c from public.compra where id = t.compra_id;
      continue when c.space_id <> r.space_id or c.parcelas > 1;
      v_compra := c.id;
      v_mes := c.competencia_inicial;
    elsif t.destino is null then
      -- A lançada à mão, na mesma gaveta. A que tem o nome de outra conta de todo mês é daquela.
      select * into c from public.compra k
      where k.space_id = r.space_id and k.pago_por = r.user_id and k.parcelas = 1
        and k.valor_total = t.valor and abs(k.data_compra - t.data) <= 3
        and not exists (select 1 from public.transacao_bancaria o where o.compra_id = k.id)
        and not exists (
          select 1 from public.compra_recorrente o
          where o.space_id = r.space_id and o.id <> r.id and lower(o.descricao) = lower(trim(k.descricao))
        )
      order by lower(trim(k.descricao)) = lower(r.descricao) desc, abs(k.data_compra - t.data), k.created_at, k.id
      limit 1;

      if found then
        v_compra := c.id;
        v_mes := c.competencia_inicial;
      else
        v_mes := date_trunc('month', t.competencia)::date;
        while exists (select 1 from public.acerto_mes a where a.space_id = r.space_id and a.competencia = v_mes) loop
          v_mes := (v_mes + interval '1 month')::date;
        end loop;

        insert into public.compra (
          space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas,
          pago_por, registrado_por, categoria_id, recorrente_id, lancada_sozinha
        ) values (
          r.space_id, r.descricao, t.valor, t.data, v_mes, 1, r.user_id, r.user_id, r.categoria_id, r.id, true
        ) returning id into v_compra;

        insert into public.compra_participante (compra_id, user_id, peso, informado_como)
        select v_compra, (d ->> 'user_id')::uuid, (d ->> 'peso')::numeric, d ->> 'informado_como'
        from jsonb_array_elements(r.divisao) d;
        v_nova := true;
      end if;

      update public.transacao_bancaria
      set destino = 'compra', compra_id = v_compra, classificada_em = now()
      where id = t.id;
      v_total := v_total + 1;
    else
      -- Ignorada, salário, aporte: a pessoa disse outra coisa.
      continue;
    end if;

    if not v_nova then
      update public.compra set recorrente_id = r.id where id = v_compra;
    end if;
    r.valor := t.valor;
    r.ultima_data := t.data;
    r.ultima_competencia := greatest(r.ultima_competencia, v_mes);
  end loop;

  update public.compra_recorrente
  set valor = r.valor, ultima_data = r.ultima_data, ultima_competencia = r.ultima_competencia,
      vista_em = r.vista_em, conta_id = r.conta_id, cancelada_em = r.cancelada_em, updated_at = now()
  where id = r.id;
  return v_total;
end;
$$;

-- ---- Desistir ----------------------------------------------------------------

/*
  A pendente que virou compra sozinha e o banco não trouxe mais: a cobrança não
  aconteceu, e a compra sai. Só a que ninguém tocou e de um mês ainda não acertado —
  a confirmada pela pessoa continua sendo decisão dela (ver `ingerir_transacoes`).
  Se o banco relançar com outro código depois, ela entra de novo.
*/
create function public.desfazer_recorrentes_sumidas(p_conta uuid, p_desde date, p_provider_ids jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v       record;
  v_total int := 0;
begin
  for v in
    select t.id as transacao, t.data, c.id as compra, c.recorrente_id, c.data_compra
    from public.transacao_bancaria t
    join public.compra c on c.id = t.compra_id
    where t.conta_id = p_conta
      and t.pendente
      and t.destino = 'compra'
      and t.data >= p_desde
      and not p_provider_ids ? t.provider_id
      and c.lancada_sozinha
      and c.valor_total = t.valor
      and not exists (select 1 from public.transacao_bancaria o where o.compra_id = c.id and o.id <> t.id)
      and not exists (
        select 1 from public.acerto_mes a where a.space_id = c.space_id and a.competencia = c.competencia_inicial
      )
  loop
    delete from public.transacao_bancaria where id = v.transacao;
    delete from public.compra where id = v.compra;
    -- Volta ao que era antes dela, para a próxima cobrança valer e o silêncio contar.
    update public.compra_recorrente r
    set ultima_data = coalesce(x.data, (v.data - interval '1 month')::date),
        ultima_competencia = coalesce(x.mes, (r.ultima_competencia - interval '1 month')::date),
        vista_em = coalesce(x.data, (v.data - interval '1 month')::date),
        updated_at = now()
    from (
      select max(k.data_compra) as data, max(k.competencia_inicial) as mes
      from public.compra k where k.recorrente_id = v.recorrente_id
    ) x
    where r.id = v.recorrente_id and r.ultima_data = v.data;
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

/*
  Um mês e dez dias sem a cobrança: foi cancelada. Só com notícia fresca do banco
  dela — conexão caída não cancela a assinatura de ninguém.
*/
create function public.conferir_recorrentes(p_user uuid, p_hoje date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int;
begin
  update public.compra_recorrente r
  set cancelada_em = p_hoje, updated_at = now()
  from public.conta_bancaria b
  join public.conexao_bancaria k on k.id = b.conexao_id
  where r.user_id = p_user
    and r.cancelada_em is null
    and b.id = r.conta_id
    and k.status = 'UPDATED'
    and k.erro_sincronizacao is null
    and (coalesce(k.atualizada_na_pluggy_em, k.sincronizado_em) at time zone 'America/Sao_Paulo')::date
        > (r.vista_em + interval '1 month')::date + 10
    and p_hoje > (r.vista_em + interval '1 month')::date + 10;
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

revoke all on function public.proteger_marcas_da_compra() from public, anon, authenticated;
revoke all on function public.tornar_recorrente(uuid, text, text) from public, anon;
grant execute on function public.tornar_recorrente(uuid, text, text) to authenticated;
revoke all on function public.lancar_recorrente(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.lancar_recorrente(uuid, uuid, jsonb) to service_role;
revoke all on function public.desfazer_recorrentes_sumidas(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.desfazer_recorrentes_sumidas(uuid, date, jsonb) to service_role;
revoke all on function public.conferir_recorrentes(uuid, date) from public, anon, authenticated;
grant execute on function public.conferir_recorrentes(uuid, date) to service_role;
