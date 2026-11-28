-- ============================================================================
-- APPingos — Finanças compartilhadas com o outro membro, e planejamentos.
--
-- Pedido (28/11/2026): uma pessoa do casal abre os PRÓPRIOS dados financeiros
-- para a outra, para que ela possa montar planejamentos por ela. Decisões:
--
--   - Por categoria, cada uma ligada e desligada sozinha: salário (que já existia,
--     `renda_compartilhamento`), contas e saldos, extrato do Open Finance
--     (entradas e saídas), cartões e faturas, investimentos e empréstimos, gastos
--     do Pessoal, e "planejar" (ver e criar planejamentos para o dono).
--   - Só leitura nos dados bancários. Escrita, só em `planejamento`: quem recebeu
--     "planejar" cria planos novos e duplica os do dono, e edita/apaga só os que
--     ele mesmo criou. Só o DONO marca um plano como ativo.
--   - Consentimento explícito, revogável, por espaço; cada concessão e revogação
--     fica registrada (`financas_compartilhamento_evento`) e avisa o outro.
--
-- A INVARIANTE 1 DO OPEN FINANCE CONTINUA VALENDO NAS TABELAS: nenhuma policy de
-- `transacao_bancaria`, `conta_bancaria`, `conexao_bancaria`, `cartao_bancario`,
-- `fatura_cartao`, `investimento`, `emprestimo`, `compra` ou `meta_aporte` muda.
-- Elas são lidas pelo app sem filtro de dono em vários lugares (caixa de entrada,
-- cartões, novidades, caixinhas) — abrir o SELECT delas misturaria o extrato do
-- outro nas telas de quem olha, sem erro nenhum.
--
-- A exceção é um portão só, e auditável: as funções `financas_*_de(dono)`, todas
-- SECURITY DEFINER, cada uma perguntando antes `pode_ver_financas_de(dono,
-- escopo)`. Quem quiser saber "quem pode ler o extrato de alguém" lê esta
-- migration, e não trinta policies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. A concessão
-- ----------------------------------------------------------------------------

/*
  A PRESENÇA DA LINHA é o consentimento, como em `renda_compartilhamento`: não
  existe "compartilhado = false". Tudo nasce privado.

  O salário NÃO está na lista de escopos: ele já tem a sua tabela, com a mesma
  semântica, e duas fontes para o mesmo "ela vê o meu salário?" acabariam
  discordando. A tela de compartilhamento grava o salário lá e o resto aqui; a
  função `pode_ver_financas_de` responde pelos dois.

  Por espaço, e o espaço tem de ser compartilhado: no pessoal não há ninguém.
  Quem é "o outro" é decidido pela filiação — e por isso entrar ou sair alguém
  do espaço apaga as concessões dele (seção 3): a plateia mudou, o consentimento
  dado para a plateia antiga não vale para a nova.
*/
create table public.financas_compartilhamento (
  user_id     uuid not null references auth.users (id) on delete cascade,
  space_id    uuid not null references public.space (id) on delete cascade,
  escopo      text not null check (escopo in ('contas', 'extrato', 'cartoes', 'investimentos', 'gastos', 'planejar')),
  created_at  timestamptz not null default now(),
  primary key (user_id, space_id, escopo)
);

create index financas_compartilhamento_space_idx on public.financas_compartilhamento (space_id);

comment on table public.financas_compartilhamento is
  'O que cada pessoa abriu das próprias finanças para um espaço compartilhado. A linha é o consentimento; o salário fica em renda_compartilhamento.';

/*
  A policy já exige dono = quem insere e filiação. O gatilho é a garantia que
  sobrevive a um caminho sem JWT (service_role, script), no espírito de
  `validar_renda_compartilhamento`.
*/
create function public.validar_financas_compartilhamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.membership m
    where m.space_id = new.space_id and m.user_id = new.user_id
  ) then
    raise exception 'só dá para compartilhar as finanças com um espaço de que você faz parte';
  end if;

  if exists (select 1 from public.space s where s.id = new.space_id and s.tipo = 'pessoal') then
    raise exception 'compartilhe com um espaço conjunto — no pessoal não há mais ninguém';
  end if;

  return new;
end;
$$;

create trigger financas_compartilhamento_validar
  before insert or update on public.financas_compartilhamento
  for each row execute function public.validar_financas_compartilhamento();

-- ----------------------------------------------------------------------------
-- 2. O registro: quem abriu ou fechou o quê, e quando
-- ----------------------------------------------------------------------------

/*
  Só o gatilho escreve aqui (não há policy de escrita). Cobre as duas tabelas de
  concessão — o salário entra como escopo 'salario' —, e por isso o registro é a
  resposta completa para "desde quando ela vê o meu extrato?".

  `ator_id` é quem causou: o próprio dono, ou quem saiu/entrou no espaço (a
  limpeza da seção 3), ou nulo num caminho sem JWT.
*/
create table public.financas_compartilhamento_evento (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  space_id    uuid not null references public.space (id) on delete cascade,
  escopo      text not null,
  acao        text not null check (acao in ('concedeu', 'revogou')),
  ator_id     uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index financas_compartilhamento_evento_space_idx
  on public.financas_compartilhamento_evento (space_id, created_at desc);

create function public.registrar_financas_compartilhamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_linha  record;
  v_escopo text;
  v_acao   text;
begin
  if tg_op = 'INSERT' then
    v_linha := new;
    v_acao  := 'concedeu';
  else
    v_linha := old;
    v_acao  := 'revogou';
  end if;

  -- Pelo jsonb: `renda_compartilhamento` não tem a coluna, e o plpgsql reclama do campo mesmo no ramo que não roda.
  v_escopo := coalesce(to_jsonb(v_linha) ->> 'escopo', 'salario');

  /*
    Apagado em cascata — o espaço ou a conta deixaram de existir. Não há mais a
    quem contar, e uma linha nova apontando para a linha que está saindo
    quebraria a própria exclusão.
  */
  if not exists (select 1 from public.space s where s.id = v_linha.space_id)
     or not exists (select 1 from auth.users u where u.id = v_linha.user_id) then
    return null;
  end if;

  insert into public.financas_compartilhamento_evento (user_id, space_id, escopo, acao, ator_id)
  values (v_linha.user_id, v_linha.space_id, v_escopo, v_acao, auth.uid());

  /*
    O aviso vai só quando o próprio dono mexeu: a limpeza de quem saiu do espaço
    não é um gesto dele. Agrupa por dono numa janela de 10 minutos — marcar três
    categorias seguidas é UMA mudança para quem recebe.
  */
  if auth.uid() is not distinct from v_linha.user_id then
    perform public.notificar(
      v_linha.space_id,
      'financas_compartilhadas',
      v_linha.user_id,
      jsonb_build_object('escopo', v_escopo, 'acao', v_acao),
      'financas_compartilhamento',
      v_linha.user_id,
      '/espacos',
      interval '10 minutes'
    );
  end if;

  return null;
end;
$$;

create trigger financas_compartilhamento_registrar
  after insert or delete on public.financas_compartilhamento
  for each row execute function public.registrar_financas_compartilhamento();

create trigger renda_compartilhamento_registrar
  after insert or delete on public.renda_compartilhamento
  for each row execute function public.registrar_financas_compartilhamento();

-- ----------------------------------------------------------------------------
-- 3. Entrou ou saiu alguém do espaço: as concessões caem
-- ----------------------------------------------------------------------------

/*
  As de TODO MUNDO no espaço, e não só as de quem saiu: a concessão é para a
  plateia daquele espaço, e a plateia mudou. Quem fica e quiser continuar
  compartilhando com quem entrar depois concede de novo. A função de leitura
  também confere a filiação dos dois lados — uma linha que sobrasse não abriria
  nada —; isto é a higiene que impede a linha de reviver com outra pessoa.

  O salário (`renda_compartilhamento`) cai junto quando ENTRA alguém: aberto
  para o casal, ele não pode passar a valer para quem chegou depois. Quando
  alguém SAI, vale a regra que já existia — só o de quem saiu cai
  (`limpar_planejamento_ao_sair`); quem fica não ganha plateia nova.
*/
create function public.limpar_financas_ao_mudar_membros()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.financas_compartilhamento
  where space_id = coalesce(new.space_id, old.space_id);

  if tg_op = 'INSERT' then
    delete from public.renda_compartilhamento
    where space_id = new.space_id and user_id <> new.user_id;
  end if;

  return null;
end;
$$;

create trigger membership_limpar_financas
  after insert or delete on public.membership
  for each row execute function public.limpar_financas_ao_mudar_membros();

-- ----------------------------------------------------------------------------
-- 4. A pergunta: posso ver isto de `p_dono`?
-- ----------------------------------------------------------------------------

/*
  O único lugar que decide. Verdadeiro quando o dono concedeu o escopo num
  espaço em que ELE e QUEM PERGUNTA estão hoje. Para si mesmo é falso de
  propósito: o dono lê as próprias tabelas pela RLS de sempre, e nenhuma tela
  dele deve passar pelo portão.

  'salario' responde pela tabela antiga (`renda_visivel`), para a tela ter uma
  pergunta só.

  GRANT para `authenticated`: a resposta só diz o que foi aberto PARA quem
  pergunta, que é o que a tela dele precisa mostrar.
*/
create function public.pode_ver_financas_de(p_dono uuid, p_escopo text)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select p_dono is distinct from auth.uid()
    and case
      when p_escopo = 'salario' then public.renda_visivel(p_dono)
      else exists (
        select 1
        from public.financas_compartilhamento c
        join public.membership dono on dono.space_id = c.space_id and dono.user_id = c.user_id
        where c.user_id = p_dono
          and c.escopo = p_escopo
          and public.is_space_member(c.space_id)
      )
    end;
$$;

-- ----------------------------------------------------------------------------
-- 5. O portão: o que dá para ler de outra pessoa, escopo por escopo
-- ----------------------------------------------------------------------------

/*
  Todas SECURITY DEFINER (leem as tabelas por cima da RLS do dono) e todas
  começando pela mesma pergunta. Sem permissão, a função devolve vazio — a tela
  já sabe o que está aberto por `financas_compartilhamento` e mostra o porquê.

  As colunas são as que servem para PLANEJAR, e não a linha inteira: documento do
  titular, agência e conta, ids da Pluggy e o resto da integração ficam de fora.
*/

-- Contas e saldos ('contas'). Os cartões vêm também: são contas do tipo 'cartao'.
create function public.financas_contas_de(p_dono uuid)
returns table (
  id uuid, banco text, nome text, apelido text, tipo text,
  saldo numeric, limite numeric, limite_disponivel numeric, saldo_atualizado_em timestamptz
)
language sql
security definer
stable
set search_path = ''
as $$
  select c.id, x.banco, c.nome, c.apelido, c.tipo,
         c.saldo, c.limite, c.limite_disponivel, c.saldo_atualizado_em
  from public.conta_bancaria c
  join public.conexao_bancaria x on x.id = c.conexao_id
  where c.user_id = p_dono
    and x.status <> 'DELETED'
    and public.pode_ver_financas_de(p_dono, 'contas')
  order by c.tipo, x.banco, c.nome;
$$;

-- Extrato ('extrato'): entradas e saídas de um período, no máximo 1.000 linhas.
create function public.financas_extrato_de(p_dono uuid, p_desde date, p_ate date)
returns table (
  id uuid, data date, descricao text, valor numeric, sentido text,
  categoria_pluggy text, contraparte_nome text, conta_nome text, banco text,
  cartao_final text, pendente boolean, ignorada boolean
)
language sql
security definer
stable
set search_path = ''
as $$
  select t.id, t.data, t.descricao, t.valor, t.sentido,
         t.categoria_pluggy, t.contraparte_nome, coalesce(c.apelido, c.nome), x.banco,
         t.cartao_final, t.pendente, t.motivo_exclusao is not null or t.destino = 'ignorada'
  from public.transacao_bancaria t
  join public.conta_bancaria c on c.id = t.conta_id
  join public.conexao_bancaria x on x.id = t.conexao_id
  where t.user_id = p_dono
    and x.status <> 'DELETED'
    and t.data between p_desde and p_ate
    and public.pode_ver_financas_de(p_dono, 'extrato')
  order by t.data desc, t.importada_em desc
  limit 1000;
$$;

-- Cartões e faturas ('cartoes'): as faturas dos últimos seis meses para a frente.
create function public.financas_faturas_de(p_dono uuid)
returns table (
  id uuid, conta_nome text, banco text, fechamento date, vencimento date,
  total numeric, minimo numeric, limite numeric, limite_disponivel numeric
)
language sql
security definer
stable
set search_path = ''
as $$
  select f.id, coalesce(c.apelido, c.nome), x.banco, f.fechamento::date, f.vencimento::date,
         f.total, f.minimo, c.limite, c.limite_disponivel
  from public.fatura_cartao f
  join public.conta_bancaria c on c.id = f.conta_id
  join public.conexao_bancaria x on x.id = c.conexao_id
  where f.user_id = p_dono
    and x.status <> 'DELETED'
    and f.vencimento >= (current_date - interval '6 months')
    and public.pode_ver_financas_de(p_dono, 'cartoes')
  order by f.vencimento desc;
$$;

-- Investimentos e empréstimos ('investimentos'), numa lista só, separados por `classe`.
create function public.financas_investimentos_de(p_dono uuid)
returns table (
  id uuid, classe text, nome text, tipo text, banco text,
  saldo numeric, rendimento numeric, vencimento date
)
language sql
security definer
stable
set search_path = ''
as $$
  select i.id, 'investimento', i.nome, coalesce(i.subtipo, i.tipo), x.banco,
         i.saldo, i.rendimento, i.vencimento::date
  from public.investimento i
  join public.conexao_bancaria x on x.id = i.conexao_id
  where i.user_id = p_dono
    and x.status <> 'DELETED'
    and public.pode_ver_financas_de(p_dono, 'investimentos')
  union all
  select e.id, 'emprestimo', coalesce(e.produto, e.tipo, 'Empréstimo'), e.tipo, x.banco,
         e.valor_contratado, null, e.vencimento::date
  from public.emprestimo e
  join public.conexao_bancaria x on x.id = e.conexao_id
  where e.user_id = p_dono
    and x.status <> 'DELETED'
    and public.pode_ver_financas_de(p_dono, 'investimentos')
  order by 2, 6 desc nulls last;
$$;

/*
  Gastos do Pessoal ('gastos'): as parcelas do mês nas compras do espaço pessoal
  do dono, com a categoria — é o "realizado" do planejamento dele — e, numa
  segunda função, o que ele guardou nas metas pessoais no mês.
*/
create function public.financas_gastos_do_mes_de(p_dono uuid, p_competencia date)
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
    and public.pode_ver_financas_de(p_dono, 'gastos')
  order by c.data_compra desc;
$$;

create function public.financas_aportes_do_mes_de(p_dono uuid, p_competencia date)
returns numeric
language sql
security definer
stable
set search_path = ''
as $$
  select coalesce(sum(a.valor), 0)
  from public.meta_aporte a
  join public.meta mt on mt.id = a.meta_id
  join public.space s on s.id = mt.space_id and s.tipo = 'pessoal'
  join public.membership m on m.space_id = s.id and m.user_id = p_dono
  where a.competencia = p_competencia
    and public.pode_ver_financas_de(p_dono, 'gastos');
$$;

/*
  O salário já era legível por `renda_visivel`; o histórico dele (o valor que
  valia num mês passado) segue a mesma regra. A tela do dono filtra por
  `user_id` — conferido antes de abrir.
*/
create policy renda_historico_compartilhada on public.renda_historico
  for select to authenticated
  using (public.renda_visivel(user_id));

-- ----------------------------------------------------------------------------
-- 6. Planejamentos
-- ----------------------------------------------------------------------------

/*
  Um planejamento é o orçamento do mês que a pessoa quer seguir: nome e linhas
  (entra / sai / guardar, com valor mensal e categoria opcional). Cada pessoa tem
  quantos quiser e no máximo UM ativo — o que o Planejamento compara com o mês
  real.

  `user_id` é de quem é o plano; `criado_por`, quem escreveu. São diferentes
  quando o outro membro, com "planejar", cria ou duplica um plano para o dono.
  `criado_por` vira nulo se o autor apagar a conta — o plano continua do dono.
*/
create table public.planejamento (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  criado_por    uuid references auth.users (id) on delete set null,
  nome          text not null check (trim(nome) <> '' and char_length(nome) <= 80),
  ativo         boolean not null default false,
  duplicado_de  uuid references public.planejamento (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index planejamento_user_idx on public.planejamento (user_id);
create unique index planejamento_um_ativo_idx on public.planejamento (user_id) where ativo;

/*
  A categoria é TEXTO, e não FK: categoria mora por espaço, e o plano é da
  pessoa. O realizado casa pelo nome (sem caixa nem espaços), o mesmo
  `nome_norm` de `categoria`.
*/
create table public.planejamento_linha (
  id               uuid primary key default gen_random_uuid(),
  planejamento_id  uuid not null references public.planejamento (id) on delete cascade,
  tipo             text not null check (tipo in ('entra', 'sai', 'guardar')),
  rotulo           text not null check (trim(rotulo) <> '' and char_length(rotulo) <= 80),
  valor            numeric(12,2) not null check (valor > 0),
  categoria        text check (categoria is null or trim(categoria) <> ''),
  ordem            int not null default 0,
  created_at       timestamptz not null default now()
);

create index planejamento_linha_plano_idx on public.planejamento_linha (planejamento_id, ordem);

/*
  O que a policy não deve ser a única a garantir:
    - dono e autor não mudam depois de criado;
    - só o dono ativa ou desativa (vale sem JWT? sem JWT não há "quem", então o
      caminho de manutenção passa);
    - duplicar só de um plano do mesmo dono.
*/
create function public.validar_planejamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- O autor indo para nulo é o `on delete set null` de quem apagou a conta: deixa passar.
    if new.user_id is distinct from old.user_id
       or (new.criado_por is distinct from old.criado_por and new.criado_por is not null) then
      raise exception 'o dono e o autor de um planejamento não mudam';
    end if;
    new.updated_at := now();
  end if;

  if auth.uid() is not null
     and auth.uid() is distinct from new.user_id
     and ((tg_op = 'INSERT' and new.ativo) or (tg_op = 'UPDATE' and new.ativo is distinct from old.ativo)) then
    raise exception 'só o dono escolhe qual planejamento é o ativo';
  end if;

  if new.duplicado_de is not null
     and (tg_op = 'INSERT' or new.duplicado_de is distinct from old.duplicado_de)
     and not exists (
       select 1 from public.planejamento d
       where d.id = new.duplicado_de and d.user_id = new.user_id
     ) then
    raise exception 'só dá para duplicar um planejamento da mesma pessoa';
  end if;

  return new;
end;
$$;

create trigger planejamento_validar
  before insert or update on public.planejamento
  for each row execute function public.validar_planejamento();

/*
  Quem planeja para o outro avisa: um plano novo na lista dele, criado por mim,
  é o tipo de coisa que precisa ser vista para ser ativada.
*/
create function public.avisar_planejamento_sugerido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.criado_por is null or new.criado_por = new.user_id then
    return null;
  end if;

  if exists (
    select 1 from public.notificacao_preferencia p
    where p.user_id = new.user_id and p.tipo = 'planejamento_sugerido' and not p.ativo
  ) then
    return null;
  end if;

  insert into public.notificacao (user_id, space_id, tipo, dados, ator_id, entidade, entidade_id, rota)
  values (
    new.user_id,
    null,
    'planejamento_sugerido',
    jsonb_build_object('nome', new.nome, 'ator_nome', public.nome_para_notificacao(new.criado_por)),
    new.criado_por,
    'planejamento',
    new.id,
    '/orcamentos/planejamento'
  );

  return null;
end;
$$;

create trigger planejamento_avisar
  after insert on public.planejamento
  for each row execute function public.avisar_planejamento_sugerido();

/*
  "Posso escrever neste plano?" — o dono sempre; o autor, enquanto continuar com
  "planejar". Revogar a permissão deixa os planos que ele escreveu com o dono, e
  tira do autor até a leitura.
*/
create function public.pode_editar_planejamento(p_planejamento uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.planejamento p
    where p.id = p_planejamento
      and (
        p.user_id = auth.uid()
        or (p.criado_por = auth.uid() and public.pode_ver_financas_de(p.user_id, 'planejar'))
      )
  );
$$;

alter table public.planejamento       enable row level security;
alter table public.planejamento_linha enable row level security;

create policy planejamento_select on public.planejamento
  for select to authenticated
  using (user_id = auth.uid() or public.pode_ver_financas_de(user_id, 'planejar'));

create policy planejamento_insert on public.planejamento
  for insert to authenticated
  with check (
    criado_por = auth.uid()
    and (user_id = auth.uid() or public.pode_ver_financas_de(user_id, 'planejar'))
  );

create policy planejamento_update on public.planejamento
  for update to authenticated
  using (user_id = auth.uid() or (criado_por = auth.uid() and public.pode_ver_financas_de(user_id, 'planejar')))
  with check (user_id = auth.uid() or (criado_por = auth.uid() and public.pode_ver_financas_de(user_id, 'planejar')));

create policy planejamento_delete on public.planejamento
  for delete to authenticated
  using (user_id = auth.uid() or (criado_por = auth.uid() and public.pode_ver_financas_de(user_id, 'planejar')));

-- As linhas acompanham o plano: lê quem lê o plano, escreve quem escreve nele.
create policy planejamento_linha_select on public.planejamento_linha
  for select to authenticated
  using (exists (select 1 from public.planejamento p where p.id = planejamento_id));

create policy planejamento_linha_insert on public.planejamento_linha
  for insert to authenticated
  with check (public.pode_editar_planejamento(planejamento_id));

create policy planejamento_linha_update on public.planejamento_linha
  for update to authenticated
  using (public.pode_editar_planejamento(planejamento_id))
  with check (public.pode_editar_planejamento(planejamento_id));

create policy planejamento_linha_delete on public.planejamento_linha
  for delete to authenticated
  using (public.pode_editar_planejamento(planejamento_id));

/*
  Trocar o ativo é desligar um e ligar outro numa transação só — o índice único
  não deixa os dois ligados nem por um instante. Roda como quem chama (a policy
  de update e o gatilho já dizem que só o dono pode), e `p_ativo = false` só
  desliga.
*/
create function public.ativar_planejamento(p_planejamento uuid, p_ativo boolean default true)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_dono uuid;
begin
  select p.user_id into v_dono from public.planejamento p where p.id = p_planejamento;

  if v_dono is null or v_dono is distinct from auth.uid() then
    raise exception 'só o dono escolhe qual planejamento é o ativo';
  end if;

  if p_ativo then
    update public.planejamento set ativo = false
    where user_id = v_dono and ativo and id <> p_planejamento;
  end if;

  update public.planejamento set ativo = p_ativo where id = p_planejamento;
end;
$$;

/*
  Duplicar: o plano e as linhas, para o MESMO dono, escrito por quem chama, e
  nunca ativo. Roda como quem chama: as policies de insert decidem se pode.
*/
create function public.duplicar_planejamento(p_planejamento uuid, p_nome text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_origem public.planejamento%rowtype;
  v_novo   uuid;
begin
  select * into v_origem from public.planejamento p where p.id = p_planejamento;
  if v_origem.id is null then
    raise exception 'planejamento não encontrado';
  end if;

  insert into public.planejamento (user_id, criado_por, nome, ativo, duplicado_de)
  values (v_origem.user_id, auth.uid(), p_nome, false, v_origem.id)
  returning id into v_novo;

  insert into public.planejamento_linha (planejamento_id, tipo, rotulo, valor, categoria, ordem)
  select v_novo, l.tipo, l.rotulo, l.valor, l.categoria, l.ordem
  from public.planejamento_linha l
  where l.planejamento_id = p_planejamento;

  return v_novo;
end;
$$;

/*
  Criar ou salvar um plano com as linhas, numa transação: apagar as linhas e
  inserir as novas em duas idas do app deixaria o plano vazio se a segunda
  falhasse. Roda como quem chama — as policies decidem; um update que a RLS
  esconde não acha a linha, e isso vira erro em vez de "salvo" sem ter salvo.

  `p_linhas` é uma lista de {tipo, rotulo, valor, categoria}; a ordem da lista é
  a `ordem` das linhas.
*/
create function public.salvar_planejamento(p_dono uuid, p_nome text, p_linhas jsonb, p_planejamento uuid default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_planejamento;
begin
  if v_id is null then
    insert into public.planejamento (user_id, criado_por, nome)
    values (p_dono, auth.uid(), trim(p_nome))
    returning id into v_id;
  else
    update public.planejamento set nome = trim(p_nome) where id = v_id;
    if not found then
      raise exception 'este planejamento não pode ser editado por você';
    end if;
  end if;

  delete from public.planejamento_linha where planejamento_id = v_id;

  insert into public.planejamento_linha (planejamento_id, tipo, rotulo, valor, categoria, ordem)
  select v_id, x.tipo, trim(x.rotulo), x.valor, nullif(trim(x.categoria), ''), (n - 1)::int
  from rows from (
    jsonb_to_recordset(coalesce(p_linhas, '[]'::jsonb)) as (tipo text, rotulo text, valor numeric, categoria text)
  ) with ordinality as x(tipo, rotulo, valor, categoria, n);

  return v_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RLS das concessões e do registro
-- ----------------------------------------------------------------------------

alter table public.financas_compartilhamento        enable row level security;
alter table public.financas_compartilhamento_evento enable row level security;

-- Os dois lados leem: o dono, para a tela de escolher; quem recebe, para saber o que está aberto.
create policy financas_compartilhamento_select on public.financas_compartilhamento
  for select to authenticated
  using (user_id = auth.uid() or public.is_space_member(space_id));

create policy financas_compartilhamento_insert on public.financas_compartilhamento
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_space_member(space_id));

create policy financas_compartilhamento_delete on public.financas_compartilhamento
  for delete to authenticated
  using (user_id = auth.uid());

-- Quem entrou depois não lê o que os outros abriram ou fecharam antes de ele chegar.
create policy financas_compartilhamento_evento_select on public.financas_compartilhamento_evento
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.membership m
      where m.space_id = financas_compartilhamento_evento.space_id
        and m.user_id = auth.uid()
        and m.created_at <= financas_compartilhamento_evento.created_at
    )
  );

-- ----------------------------------------------------------------------------
-- 8. Quem executa o quê
-- ----------------------------------------------------------------------------

/*
  O Supabase dá EXECUTE a `anon` e `authenticated` em toda função nova do schema
  public. As do portão e as de gatilho não são para `anon`; as internas
  (`registrar_…`, `limpar_…`, `validar_…`, `avisar_…`) não são para ninguém.
*/
revoke execute on function public.validar_financas_compartilhamento()     from public, anon, authenticated;
revoke execute on function public.registrar_financas_compartilhamento()   from public, anon, authenticated;
revoke execute on function public.limpar_financas_ao_mudar_membros()      from public, anon, authenticated;
revoke execute on function public.validar_planejamento()                  from public, anon, authenticated;
revoke execute on function public.avisar_planejamento_sugerido()          from public, anon, authenticated;

revoke execute on function public.pode_ver_financas_de(uuid, text)                 from public, anon;
revoke execute on function public.financas_contas_de(uuid)                         from public, anon;
revoke execute on function public.financas_extrato_de(uuid, date, date)            from public, anon;
revoke execute on function public.financas_faturas_de(uuid)                        from public, anon;
revoke execute on function public.financas_investimentos_de(uuid)                  from public, anon;
revoke execute on function public.financas_gastos_do_mes_de(uuid, date)            from public, anon;
revoke execute on function public.financas_aportes_do_mes_de(uuid, date)           from public, anon;
revoke execute on function public.pode_editar_planejamento(uuid)                   from public, anon;
revoke execute on function public.ativar_planejamento(uuid, boolean)               from public, anon;
revoke execute on function public.duplicar_planejamento(uuid, text)                from public, anon;
revoke execute on function public.salvar_planejamento(uuid, text, jsonb, uuid)     from public, anon;

grant execute on function public.pode_ver_financas_de(uuid, text)                  to authenticated;
grant execute on function public.financas_contas_de(uuid)                          to authenticated;
grant execute on function public.financas_extrato_de(uuid, date, date)             to authenticated;
grant execute on function public.financas_faturas_de(uuid)                         to authenticated;
grant execute on function public.financas_investimentos_de(uuid)                   to authenticated;
grant execute on function public.financas_gastos_do_mes_de(uuid, date)             to authenticated;
grant execute on function public.financas_aportes_do_mes_de(uuid, date)            to authenticated;
grant execute on function public.pode_editar_planejamento(uuid)                    to authenticated;
grant execute on function public.ativar_planejamento(uuid, boolean)                to authenticated;
grant execute on function public.duplicar_planejamento(uuid, text)                 to authenticated;
grant execute on function public.salvar_planejamento(uuid, text, jsonb, uuid)      to authenticated;
