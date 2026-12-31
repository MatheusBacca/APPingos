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
  /* As de antes dela: é para onde se volta se o banco desistir da pendente. */
  antes_data          date not null,
  antes_competencia   date not null,
  /* A última que o banco trouxe, mesmo a que ficou na caixa por ter outro valor. */
  vista_em            date not null,
  /* Não veio quando devia. Volta a nulo se vier de novo. */
  cancelada_em        date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

/* Sem unicidade: na mesma loja ("APPLE.COM/BILL") cabem duas assinaturas, e o valor as separa. */
create index compra_recorrente_user_idx on public.compra_recorrente (user_id, chave);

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

-- As marcas mudam em compra antiga, até de quem já saiu do espaço: quem pagou e a categoria
-- só se conferem quando mudam.
drop trigger compra_validar on public.compra;
create trigger compra_validar
  before insert or update of space_id, pago_por, categoria_id on public.compra
  for each row execute function public.validar_compra();

create trigger compra_proteger_marcas
  before insert or update on public.compra
  for each row execute function public.proteger_marcas_da_compra();

/*
  Uma cobrança por mês: a vaga está livre se nenhuma outra compra dela fica a menos de
  20 dias. É o que separa duas assinaturas da mesma loja, e a assinatura de um pedido
  avulso.
*/
create function public.vaga_da_recorrente(p_recorrente uuid, p_data date, p_compra uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.compra k
    where k.recorrente_id = p_recorrente and k.id is distinct from p_compra and abs(k.data_compra - p_data) < 20
  );
$$;

-- ---- Ensinar -----------------------------------------------------------------

/*
  A partir de uma cobrança que já é compra: gaveta, divisão, categoria e valor saem
  dela. Repetir com outra cobrança da mesma chave atualiza tudo — é assim que se muda
  a divisão ou se aceita um preço novo. É outra assinatura da mesma loja se o valor não
  é da mesma ordem (metade ao dobro) ou se a daquele mês já é outra compra
  (`vaga_da_recorrente`).

  `p_anteriores`: as cobranças dela que já eram compra, para a previsão não as contar
  como gasto do dia a dia. Só as da própria pessoa, nunca duas a menos de 20 dias, a de valor mais próximo:
  os outros pedidos na mesma loja continuam sendo dia a dia.
*/
create function public.tornar_recorrente(p_transacao uuid, p_chave text, p_descricao text, p_anteriores uuid[] default '{}')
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
  v_vista   date;
  v_existe  public.compra_recorrente%rowtype;
  v_anterior uuid;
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

  -- Dois toques ao mesmo tempo ensinariam duas vezes.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || trim(p_chave), 0));
  select * into v_existe from public.compra_recorrente x
  where x.user_id = auth.uid() and x.chave = trim(p_chave) and t.valor between x.valor / 2 and x.valor * 2
    and (x.id = c.recorrente_id or public.vaga_da_recorrente(x.id, t.data, c.id))
  order by x.id is not distinct from c.recorrente_id desc, abs(x.valor - t.valor), x.id
  limit 1
  for update;

  -- O valor e a divisão que valem são os da mais nova: uma antiga não os faz voltar.
  if v_existe.ultima_data >= t.data + 20 then
    raise exception 'já veio uma cobrança mais nova desta conta: use a mais nova';
  end if;

  -- Ensinar pela de dezembro com a de janeiro já no extrato: a notícia é a de janeiro.
  select greatest(max(x.data), t.data) into v_vista
  from public.transacao_bancaria x
  where x.user_id = auth.uid() and x.sentido = 'saida' and lower(x.descricao) = lower(t.descricao)
    and x.valor between t.valor / 2 and t.valor * 2;

  if v_existe.id is null then
    insert into public.compra_recorrente (
      space_id, user_id, chave, descricao, categoria_id, valor, divisao, conta_id,
      ultima_data, ultima_competencia, antes_data, antes_competencia, vista_em
    ) values (
      c.space_id, auth.uid(), trim(p_chave), trim(left(trim(p_descricao), 80)), c.categoria_id, t.valor, v_divisao, t.conta_id,
      t.data, c.competencia_inicial, t.data, c.competencia_inicial, v_vista
    ) returning id into v_id;
  else
    v_id := v_existe.id;
    update public.compra_recorrente x set
      space_id           = c.space_id,
      descricao          = trim(left(trim(p_descricao), 80)),
      categoria_id       = c.categoria_id,
      valor              = t.valor,
      divisao            = v_divisao,
      conta_id           = t.conta_id,
      antes_data         = case when t.data >= x.ultima_data + 20 then x.ultima_data else x.antes_data end,
      antes_competencia  = case when t.data >= x.ultima_data + 20 then x.ultima_competencia else x.antes_competencia end,
      ultima_data        = t.data,
      ultima_competencia = c.competencia_inicial,
      vista_em           = greatest(x.vista_em, v_vista),
      cancelada_em       = null,
      updated_at         = now()
    where x.id = v_id;
  end if;

  update public.compra set recorrente_id = v_id where id = c.id;
  -- Uma a uma: a vaga só enxerga as que já foram marcadas.
  for v_anterior in
    select x.compra_id
    from public.transacao_bancaria x
    where x.id = any(p_anteriores) and x.user_id = auth.uid() and x.compra_id is not null
      and x.valor between t.valor / 2 and t.valor * 2 and x.data <= t.data - 20
    order by date_trunc('month', x.data) desc, abs(x.valor - t.valor), x.data desc, x.id
  loop
    update public.compra k set recorrente_id = v_id
    where k.id = v_anterior and k.recorrente_id is null and k.pago_por = auth.uid() and k.parcelas = 1
      and public.vaga_da_recorrente(v_id, k.data_compra, k.id);
  end loop;
  return v_id;
end;
$$;

-- ---- Reconhecer --------------------------------------------------------------

/*
  As cobranças que a sincronização reconheceu pela chave e pelo valor
  (`agruparPorRecorrente`). Roda ANTES do cartão designado: a divisão combinada vale mais que o
  "meio a meio" do cartão.

    - outro valor (mais de 20%): fica na caixa, e a pessoa decide;
    - segunda no mesmo mês (menos de 20 dias): também, pode ser outra assinatura;
    - já classificada por ela, em qualquer gaveta, ou ignorada: conta como a do mês, sem
      criar nada;
    - já lançada à mão e sem lançamento do banco: liga a ela;
    - mês já acertado, ou que já tem a dela: entra no próximo livre. A que cai na véspera do
      fechamento vem do banco no mês anterior, que já tem a sua.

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
      and coalesce(x.parcelas_total, 1) = 1
    for update;
    continue when not found;

    if t.data > r.vista_em then
      r.vista_em := t.data;
      r.conta_id := v_conta.id;
      r.cancelada_em := null;
    end if;

    continue when abs(t.valor - r.valor) > r.valor * 0.2;

    -- A que a pessoa classificou é a daquele mês, se ele ainda não tem a sua: em qualquer
    -- gaveta, e ainda que não seja a mais nova.
    if t.destino = 'compra' and public.vaga_da_recorrente(r.id, t.data, t.compra_id) then
      update public.compra set recorrente_id = r.id
      where id = t.compra_id and pago_por = r.user_id and parcelas = 1 and recorrente_id is null;
    end if;

    continue when t.data < r.ultima_data + 20;

    v_mes := date_trunc('month', t.competencia)::date;
    if t.destino = 'compra' and t.compra_id is not null then
      select competencia_inicial into v_mes from public.compra where id = t.compra_id;
    elsif t.destino is null then
      -- A lançada à mão, na mesma gaveta: com o nome dela ("Academia (janeiro)") ou, se só
      -- ela tem esse valor, com qualquer nome. Na dúvida entre duas, não se liga.
      select * into c from public.compra k
      where k.space_id = r.space_id and k.pago_por = r.user_id and k.parcelas = 1
        and k.valor_total = t.valor and abs(k.data_compra - t.data) <= 3
        and not exists (select 1 from public.transacao_bancaria o where o.compra_id = k.id)
        and (
          starts_with(lower(trim(k.descricao)), lower(r.descricao))
          or not exists (
            select 1 from public.compra_recorrente o
            where o.space_id = r.space_id and o.id <> r.id and abs(o.valor - k.valor_total) <= o.valor * 0.2
          )
        )
      order by starts_with(lower(trim(k.descricao)), lower(r.descricao)) desc, abs(k.data_compra - t.data), k.created_at, k.id
      limit 1;

      if found then
        v_compra := c.id;
        v_mes := c.competencia_inicial;
        update public.compra set recorrente_id = r.id where id = v_compra;
      else
        while exists (select 1 from public.acerto_mes a where a.space_id = r.space_id and a.competencia = v_mes)
          or exists (select 1 from public.compra k where k.recorrente_id = r.id and k.competencia_inicial = v_mes) loop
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
      end if;

      update public.transacao_bancaria
      set destino = 'compra', compra_id = v_compra, classificada_em = now()
      where id = t.id;
      v_total := v_total + 1;
    end if;

    r.valor := t.valor;
    r.antes_data := r.ultima_data;
    r.antes_competencia := r.ultima_competencia;
    r.ultima_data := t.data;
    r.ultima_competencia := v_mes;
  end loop;

  update public.compra_recorrente
  set valor = r.valor, ultima_data = r.ultima_data, ultima_competencia = r.ultima_competencia,
      antes_data = r.antes_data, antes_competencia = r.antes_competencia,
      vista_em = r.vista_em, conta_id = r.conta_id, cancelada_em = r.cancelada_em, updated_at = now()
  where id = r.id;
  return v_total;
end;
$$;

-- ---- Desistir ----------------------------------------------------------------

/*
  A pendente que virou compra sozinha e o banco não tem mais: a cobrança não aconteceu,
  e a compra sai. Só a que ninguém tocou e de um mês ainda não acertado — a confirmada
  pela pessoa continua sendo decisão dela (ver `ingerir_transacoes`). Se o banco relançar
  com outro código, ela entra de novo.
*/
create function public.desfazer_lancadas_sozinhas(p_transacoes uuid[])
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
    select t.id as transacao, c.id as compra, c.recorrente_id, c.data_compra
    from public.transacao_bancaria t
    join public.compra c on c.id = t.compra_id
    where t.id = any(p_transacoes)
      and t.pendente
      and t.destino = 'compra'
      and c.lancada_sozinha
      and c.valor_total = t.valor
      and not exists (select 1 from public.transacao_bancaria o where o.compra_id = c.id and o.id <> t.id)
      and not exists (select 1 from public.compra_prevista p where p.compra_id = c.id)
      and not exists (
        select 1 from public.acerto_mes a where a.space_id = c.space_id and a.competencia = c.competencia_inicial
      )
    order by t.id
    for update of t
  loop
    delete from public.transacao_bancaria where id = v.transacao;
    delete from public.compra where id = v.compra;
    -- Volta ao que era antes dela, para a próxima cobrança valer e o silêncio contar.
    update public.compra_recorrente r
    set ultima_data = r.antes_data, ultima_competencia = r.antes_competencia, vista_em = r.antes_data, updated_at = now()
    where r.id = v.recorrente_id and r.ultima_data = v.data_compra;
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

/*
  As que sumiram de uma leitura completa. Roda ANTES de `ingerir_transacoes`: com duas
  academias do mesmo valor, lá a compra de uma passaria para a cobrança da outra.

  A que só trocou de código (chegou outra igual, com o mesmo nome) fica para aquela
  função, que passa a compra adiante: apagar e criar de novo avisaria a outra pessoa duas
  vezes de um gasto que não mudou.
*/
create function public.desfazer_recorrentes_sumidas(p_conta uuid, p_desde date, p_linhas jsonb)
returns int
language sql
security definer
set search_path = ''
as $$
  select public.desfazer_lancadas_sozinhas(coalesce(array_agg(t.id), '{}'))
  from public.transacao_bancaria t
  where t.conta_id = p_conta and t.pendente and t.destino = 'compra' and t.data >= p_desde
    and not exists (select 1 from jsonb_array_elements(p_linhas) l where l ->> 'provider_id' = t.provider_id)
    and not exists (
      select 1 from jsonb_array_elements(p_linhas) l
      where l ->> 'descricao' = t.descricao and (l ->> 'valor')::numeric = t.valor
        and l ->> 'sentido' = t.sentido and abs((l ->> 'data')::date - t.data) <= 3
        and not exists (
          select 1 from public.transacao_bancaria o where o.user_id = t.user_id and o.provider_id = l ->> 'provider_id'
        )
    );
$$;

/*
  Devolvida para a caixa, a compra que nasceu sozinha não tem por que ficar: sem o
  lançamento, ela pesaria no mês junto com ele. A que a pessoa fez ou editou fica, mas solta
  a vaga do mês: a cobrança vai ser classificada de novo.
*/
create function public.ao_devolver_lancada_sozinha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.compra c
  where c.id = old.compra_id and c.lancada_sozinha
    and not exists (select 1 from public.transacao_bancaria o where o.compra_id = c.id);
  update public.compra c set recorrente_id = null
  where c.id = old.compra_id and c.recorrente_id is not null
    and not exists (select 1 from public.transacao_bancaria o where o.compra_id = c.id);
  return null;
end;
$$;

create trigger transacao_bancaria_devolver_sozinha
  after update of compra_id on public.transacao_bancaria
  for each row
  when (old.compra_id is not null and new.compra_id is null and new.destino is null)
  execute function public.ao_devolver_lancada_sozinha();

/*
  A de 20261226100000 com três diferenças: não tira nem põe a compra num mês já acertado, não junta duas
  da mesma conta de todo mês, e
  a conta de todo mês fica sabendo em que mês a cobrança ficou.
*/
create or replace function public.ajustar_compra_confirmada(p_transacao uuid, p_valor_antes numeric, p_competencia_antes date)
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
    update public.compra c set competencia_inicial = v_agora
    where c.id = t.compra_id and c.competencia_inicial = v_antes
      and not exists (select 1 from public.acerto_mes a where a.space_id = c.space_id and a.competencia in (v_antes, v_agora))
      and not exists (select 1 from public.compra k where k.recorrente_id = c.recorrente_id and k.id <> c.id and k.competencia_inicial = v_agora);
    if found then
      update public.compra_recorrente r set ultima_competencia = v_agora
      from public.compra c
      where c.id = t.compra_id and r.id = c.recorrente_id and r.ultima_data = c.data_compra;
    end if;
  end if;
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

revoke all on function public.vaga_da_recorrente(uuid, date, uuid) from public, anon, authenticated;
revoke all on function public.proteger_marcas_da_compra() from public, anon, authenticated;
revoke all on function public.tornar_recorrente(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.tornar_recorrente(uuid, text, text, uuid[]) to authenticated;
revoke all on function public.lancar_recorrente(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.lancar_recorrente(uuid, uuid, jsonb) to service_role;
revoke all on function public.desfazer_recorrentes_sumidas(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.desfazer_recorrentes_sumidas(uuid, date, jsonb) to service_role;
revoke all on function public.desfazer_lancadas_sozinhas(uuid[]) from public, anon, authenticated;
grant execute on function public.desfazer_lancadas_sozinhas(uuid[]) to service_role;
revoke all on function public.ao_devolver_lancada_sozinha() from public, anon, authenticated;
revoke all on function public.conferir_recorrentes(uuid, date) from public, anon, authenticated;
grant execute on function public.conferir_recorrentes(uuid, date) to service_role;
