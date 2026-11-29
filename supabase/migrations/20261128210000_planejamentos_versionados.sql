-- ============================================================================
-- APPingos — Planejamentos versionados, com sugestões do outro membro.
--
-- Pedido (28/11/2026): cada pessoa tem quantos planejamentos quiser, um ativo, e
-- todo planejamento é VERSIONADO — para o dono e para as sugestões do outro:
--
--   - O dono edita: a edição vira a versão seguinte (v1, v2, v3...) e a anterior
--     fica no histórico. Ele pode restaurar uma versão antiga (vira a seguinte).
--   - Quem recebeu "Planejar por mim" (ver 20261128200000_financas_compartilhadas)
--     NÃO muda o plano do dono: o que ele escreve vira uma VERSÃO DE SUGESTÃO,
--     que o dono aceita (vira a nova versão vigente) ou recusa (a vigente
--     permanece e a sugestão fica no histórico como recusada).
--   - Um plano NOVO escrito pelo outro é uma proposta: o plano existe só com a
--     sugestão; aceita, ela vira a v1.
--   - Só o dono escolhe o plano ativo, e só um plano com versão vigente pode sê-lo.
--
-- As tabelas são só de leitura para o app (e o dono pode apagar um plano). Toda
-- escrita passa pelas funções abaixo, SECURITY DEFINER, cada uma conferindo quem
-- chama: a máquina de estados (sugerida → vigente/recusada, vigente → anterior)
-- mora num lugar só, e não espalhada em policies de update.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. As tabelas
-- ----------------------------------------------------------------------------

/*
  A identidade do plano. `nome` espelha o da versão vigente (ou da proposta, se
  ainda não há vigente) para a lista não precisar abrir as versões; quem o
  mantém são as funções desta migration.

  `criado_por` é quem escreveu a primeira versão — o próprio dono, ou o outro
  membro numa proposta. Vira nulo se essa pessoa apagar a conta.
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
  Uma versão é o plano inteiro naquele momento (nome e linhas) — um retrato, e
  não uma diferença: aceitar uma sugestão feita em cima da v2 quando a vigente já
  é a v3 troca o conteúdo inteiro, e a tela avisa que a base era outra.

    vigente   — a versão que vale. No máximo uma por plano.
    anterior  — já valeu. Fica para o histórico e para restaurar.
    sugerida  — escrita pelo outro membro, esperando o dono. Uma por autor por
                plano: sugerir de novo atualiza a que está pendente.
    recusada  — o dono disse não. Fica no histórico.

  `numero` (v1, v2...) só existe nas versões que valeram — sugestão não tem
  número até ser aceita, e aí recebe o próximo.
*/
create table public.planejamento_versao (
  id               uuid primary key default gen_random_uuid(),
  planejamento_id  uuid not null references public.planejamento (id) on delete cascade,
  numero           int check (numero > 0),
  estado           text not null check (estado in ('vigente', 'anterior', 'sugerida', 'recusada')),
  autor_id         uuid references auth.users (id) on delete set null,
  base_versao_id   uuid references public.planejamento_versao (id) on delete set null,
  nome             text not null check (trim(nome) <> '' and char_length(nome) <= 80),
  nota             text check (nota is null or char_length(nota) <= 500),
  created_at       timestamptz not null default now(),
  decidida_em      timestamptz,
  decidida_por     uuid references auth.users (id) on delete set null,
  constraint planejamento_versao_numero_coerente
    check ((estado in ('vigente', 'anterior')) = (numero is not null))
);

create unique index planejamento_versao_uma_vigente_idx on public.planejamento_versao (planejamento_id) where estado = 'vigente';
create unique index planejamento_versao_numero_idx on public.planejamento_versao (planejamento_id, numero) where numero is not null;
create unique index planejamento_versao_uma_sugestao_idx on public.planejamento_versao (planejamento_id, autor_id) where estado = 'sugerida';
create index planejamento_versao_plano_idx on public.planejamento_versao (planejamento_id, created_at desc);

/*
  As linhas são da VERSÃO. A categoria é texto, e não FK: categoria mora por
  espaço e o plano é da pessoa; o realizado casa pelo nome (sem caixa nem
  espaços), o mesmo `nome_norm` de `categoria`.
*/
create table public.planejamento_linha (
  id         uuid primary key default gen_random_uuid(),
  versao_id  uuid not null references public.planejamento_versao (id) on delete cascade,
  tipo       text not null check (tipo in ('entra', 'sai', 'guardar')),
  rotulo     text not null check (trim(rotulo) <> '' and char_length(rotulo) <= 80),
  valor      numeric(12,2) not null check (valor > 0),
  categoria  text check (categoria is null or trim(categoria) <> ''),
  ordem      int not null default 0
);

create index planejamento_linha_versao_idx on public.planejamento_linha (versao_id, ordem);

-- ----------------------------------------------------------------------------
-- 2. Peças internas
-- ----------------------------------------------------------------------------

-- As linhas de uma versão, a partir da lista {tipo, rotulo, valor, categoria}; a ordem da lista é a `ordem`.
create function public.gravar_linhas_da_versao(p_versao uuid, p_linhas jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.planejamento_linha (versao_id, tipo, rotulo, valor, categoria, ordem)
  select p_versao, x.tipo, trim(x.rotulo), x.valor, nullif(trim(x.categoria), ''), (n - 1)::int
  from rows from (
    jsonb_to_recordset(coalesce(p_linhas, '[]'::jsonb)) as (tipo text, rotulo text, valor numeric, categoria text)
  ) with ordinality as x(tipo, rotulo, valor, categoria, n);
$$;

-- As linhas de uma versão no formato que `gravar_linhas_da_versao` recebe — para copiar.
create function public.linhas_da_versao(p_versao uuid)
returns jsonb
language sql
security definer
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', l.tipo, 'rotulo', l.rotulo, 'valor', l.valor, 'categoria', l.categoria) order by l.ordem), '[]'::jsonb)
  from public.planejamento_linha l
  where l.versao_id = p_versao;
$$;

/*
  Promove uma versão a vigente: a vigente de agora vira anterior e esta recebe o
  próximo número. Usada pela edição do dono, pelo aceite e pela restauração.
*/
create function public.promover_versao(p_versao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano  uuid;
  v_numero int;
  v_nome   text;
begin
  select planejamento_id, nome into v_plano, v_nome from public.planejamento_versao where id = p_versao;

  -- A trava do PLANO serializa quem mexe nas versões dele: dois aceites (ou um
  -- aceite e uma edição) ao mesmo tempo não calculam o mesmo próximo número.
  perform 1 from public.planejamento where id = v_plano for update;

  select coalesce(max(numero), 0) + 1 into v_numero
  from public.planejamento_versao where planejamento_id = v_plano;

  update public.planejamento_versao set estado = 'anterior'
  where planejamento_id = v_plano and estado = 'vigente';

  update public.planejamento_versao set estado = 'vigente', numero = v_numero
  where id = p_versao;

  update public.planejamento set nome = v_nome, updated_at = now() where id = v_plano;
end;
$$;

-- Um aviso direto para uma pessoa, respeitando as preferências dela. Sem espaço: o plano é da pessoa.
create function public.avisar_sobre_planejamento(p_para uuid, p_tipo text, p_ator uuid, p_plano uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_para is null or p_para = p_ator
     or not exists (select 1 from auth.users u where u.id = p_para)
     or exists (
       select 1 from public.notificacao_preferencia p
       where p.user_id = p_para and p.tipo = p_tipo and not p.ativo
     ) then
    return;
  end if;

  insert into public.notificacao (user_id, space_id, tipo, dados, ator_id, entidade, entidade_id, rota)
  values (
    p_para, null, p_tipo,
    coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('ator_nome', public.nome_para_notificacao(p_ator)),
    p_ator, 'planejamento', p_plano, '/orcamentos/planejamento'
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Escrever: o dono versiona, o outro sugere
-- ----------------------------------------------------------------------------

/*
  Uma porta só para "salvar o que escrevi", e quem chama decide o que acontece:

    dono, plano novo        → plano + v1 vigente
    dono, plano existente   → nova versão vigente (a de agora vira anterior)
    outro, plano novo       → proposta: plano + versão sugerida
    outro, plano existente  → versão sugerida em cima da vigente; se ele já tem
                              uma pendente nesse plano, ela é SUBSTITUÍDA por
                              uma nova (id novo): o dono que estava com a antiga
                              aberta não aceita, sem ver, um conteúdo que mudou

  "Outro" precisa de "Planejar por mim" do dono (`pode_ver_financas_de`). A nota
  é o recado de quem sugere; no dono ela é ignorada. Devolve o id da versão.
*/
create function public.salvar_planejamento(
  p_dono uuid,
  p_nome text,
  p_linhas jsonb,
  p_planejamento uuid default null,
  p_nota text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := auth.uid();
  v_dono    boolean := coalesce(auth.uid() = p_dono, false);
  v_plano   uuid := p_planejamento;
  v_versao  uuid;
  v_vigente uuid;
  v_nota    text := nullif(trim(coalesce(p_nota, '')), '');
  v_nova    boolean := false;
  v_substituiu boolean;
begin
  if v_eu is null then
    raise exception 'entre na sua conta para salvar um planejamento';
  end if;

  if not v_dono and not public.pode_ver_financas_de(p_dono, 'planejar') then
    raise exception 'esta pessoa não abriu os planejamentos para você';
  end if;

  if v_plano is null then
    insert into public.planejamento (user_id, criado_por, nome)
    values (p_dono, v_eu, trim(p_nome))
    returning id into v_plano;
    v_nova := true;
  else
    perform 1 from public.planejamento where id = v_plano and user_id = p_dono for update;
    if not found then
      raise exception 'planejamento não encontrado';
    end if;
  end if;

  select id into v_vigente from public.planejamento_versao where planejamento_id = v_plano and estado = 'vigente';

  if v_dono then
    insert into public.planejamento_versao (planejamento_id, estado, numero, autor_id, base_versao_id, nome)
    values (v_plano, 'sugerida', null, v_eu, v_vigente, trim(p_nome))
    returning id into v_versao;
    perform public.gravar_linhas_da_versao(v_versao, p_linhas);
    -- Nasce como "sugerida" só para passar pelo mesmo `promover_versao` do aceite.
    perform public.promover_versao(v_versao);
    update public.planejamento_versao set decidida_em = now(), decidida_por = v_eu where id = v_versao;
    return v_versao;
  end if;

  -- A pendente de antes sai (com as linhas, em cascata); o aviso vai só na primeira.
  delete from public.planejamento_versao
  where planejamento_id = v_plano and estado = 'sugerida' and autor_id = v_eu
  returning true into v_substituiu;

  insert into public.planejamento_versao (planejamento_id, estado, autor_id, base_versao_id, nome, nota)
  values (v_plano, 'sugerida', v_eu, v_vigente, trim(p_nome), v_nota)
  returning id into v_versao;
  perform public.gravar_linhas_da_versao(v_versao, p_linhas);

  -- Numa proposta (sem vigente), o nome do plano acompanha o da sugestão.
  if v_vigente is null then
    update public.planejamento set nome = trim(p_nome), updated_at = now() where id = v_plano;
  end if;

  if not coalesce(v_substituiu, false) then
    perform public.avisar_sobre_planejamento(
      p_dono, 'planejamento_sugerido', v_eu, v_plano,
      jsonb_build_object('nome', trim(p_nome), 'novo', v_nova)
    );
  end if;

  return v_versao;
end;
$$;

/*
  O dono decide uma sugestão. Aceitar promove a sugestão a vigente (com o
  próximo número); recusar a marca como recusada e a vigente permanece. Quem
  sugeriu é avisado nos dois casos.

  Uma PROPOSTA recusada (plano sem vigente) é descartada: o plano é apagado,
  como a tela promete, e não fica um plano órfão sem versão nenhuma valendo.
*/
create function public.decidir_sugestao(p_versao uuid, p_aceitar boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano  uuid;
  v_versao public.planejamento_versao%rowtype;
  v_dono   uuid;
begin
  select planejamento_id into v_plano from public.planejamento_versao where id = p_versao;
  if v_plano is null then
    raise exception 'esta sugestão não existe mais: quem sugeriu a retirou ou mandou uma nova';
  end if;

  -- Plano primeiro, depois a versão: a mesma ordem de travas de salvar_planejamento.
  select user_id into v_dono from public.planejamento where id = v_plano for update;
  if v_dono is distinct from auth.uid() then
    raise exception 'só o dono do planejamento decide uma sugestão';
  end if;

  select * into v_versao from public.planejamento_versao where id = p_versao for update;
  if v_versao.id is null then
    raise exception 'esta sugestão não existe mais: quem sugeriu a retirou ou mandou uma nova';
  end if;
  if v_versao.estado <> 'sugerida' then
    raise exception 'esta sugestão já foi decidida';
  end if;

  if p_aceitar then
    perform public.promover_versao(p_versao);
  else
    update public.planejamento_versao set estado = 'recusada' where id = p_versao;
  end if;

  update public.planejamento_versao set decidida_em = now(), decidida_por = auth.uid() where id = p_versao;

  perform public.avisar_sobre_planejamento(
    v_versao.autor_id, 'planejamento_sugestao_decidida', auth.uid(), v_plano,
    jsonb_build_object('nome', v_versao.nome, 'aceita', p_aceitar)
  );

  if not p_aceitar and not exists (
    select 1 from public.planejamento_versao where planejamento_id = v_plano and estado in ('vigente', 'anterior')
  ) then
    delete from public.planejamento where id = v_plano;
  end if;
end;
$$;

/*
  Quem sugeriu retira a própria sugestão pendente. Se o plano era só a proposta
  dele (nenhuma outra versão), o plano vai junto.
*/
create function public.retirar_sugestao(p_versao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano uuid;
begin
  delete from public.planejamento_versao
  where id = p_versao and estado = 'sugerida' and autor_id = auth.uid()
  returning planejamento_id into v_plano;

  if v_plano is null then
    raise exception 'só quem sugeriu retira uma sugestão pendente';
  end if;

  delete from public.planejamento p
  where p.id = v_plano
    and not exists (select 1 from public.planejamento_versao v where v.planejamento_id = p.id);
end;
$$;

-- O dono volta a uma versão antiga: ela é copiada como a versão seguinte, e o histórico não se perde.
create function public.restaurar_versao(p_versao uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_versao public.planejamento_versao%rowtype;
  v_dono   uuid;
begin
  select * into v_versao from public.planejamento_versao where id = p_versao;
  select user_id into v_dono from public.planejamento where id = v_versao.planejamento_id;

  if v_versao.id is null or v_dono is distinct from auth.uid() then
    raise exception 'só o dono restaura uma versão';
  end if;
  if v_versao.estado <> 'anterior' then
    raise exception 'só uma versão anterior pode ser restaurada';
  end if;

  return public.salvar_planejamento(v_dono, v_versao.nome, public.linhas_da_versao(p_versao), v_versao.planejamento_id);
end;
$$;

/*
  Duplicar copia a versão vigente para um plano novo do mesmo dono — pelo dono,
  vira a v1; pelo outro membro, uma proposta. Devolve o id do plano novo.
*/
create function public.duplicar_planejamento(p_planejamento uuid, p_nome text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dono    uuid;
  v_vigente uuid;
  v_versao  uuid;
  v_novo    uuid;
begin
  select user_id into v_dono from public.planejamento where id = p_planejamento;
  if v_dono is null or (v_dono is distinct from auth.uid() and not public.pode_ver_financas_de(v_dono, 'planejar')) then
    raise exception 'planejamento não encontrado';
  end if;

  select id into v_vigente from public.planejamento_versao where planejamento_id = p_planejamento and estado = 'vigente';
  if v_vigente is null then
    raise exception 'este planejamento ainda não tem uma versão vigente para duplicar';
  end if;

  v_versao := public.salvar_planejamento(v_dono, p_nome, public.linhas_da_versao(v_vigente));
  select planejamento_id into v_novo from public.planejamento_versao where id = v_versao;
  update public.planejamento set duplicado_de = p_planejamento where id = v_novo;
  return v_novo;
end;
$$;

/*
  Trocar o ativo é desligar um e ligar outro numa transação só — o índice único
  não deixa os dois ligados nem por um instante. Só o dono, e só um plano que já
  tenha versão vigente (uma proposta ainda não aceita não vale como plano).
*/
create function public.ativar_planejamento(p_planejamento uuid, p_ativo boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dono uuid;
begin
  select user_id into v_dono from public.planejamento where id = p_planejamento for update;
  if v_dono is null or v_dono is distinct from auth.uid() then
    raise exception 'só o dono escolhe qual planejamento é o ativo';
  end if;

  if p_ativo then
    if not exists (select 1 from public.planejamento_versao where planejamento_id = p_planejamento and estado = 'vigente') then
      raise exception 'aceite uma versão deste planejamento antes de ativá-lo';
    end if;
    update public.planejamento set ativo = false where user_id = v_dono and ativo and id <> p_planejamento;
  end if;

  update public.planejamento set ativo = p_ativo, updated_at = now() where id = p_planejamento;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. RLS: ler, e o dono apagar
-- ----------------------------------------------------------------------------

alter table public.planejamento        enable row level security;
alter table public.planejamento_versao enable row level security;
alter table public.planejamento_linha  enable row level security;

-- Os planos de alguém: o próprio, ou de quem me deu "Planejar por mim".
create policy planejamento_select on public.planejamento
  for select to authenticated
  using (user_id = auth.uid() or public.pode_ver_financas_de(user_id, 'planejar'));

create policy planejamento_delete on public.planejamento
  for delete to authenticated
  using (user_id = auth.uid());

/*
  As versões que valeram (vigente, anteriores) são vistas por quem vê o plano.
  Sugestões e recusas, só pelo dono e por quem as escreveu — num espaço de mais
  gente, uma pessoa não lê a sugestão da outra.
*/
create policy planejamento_versao_select on public.planejamento_versao
  for select to authenticated
  using (exists (
    select 1 from public.planejamento p
    where p.id = planejamento_id
      and (planejamento_versao.estado in ('vigente', 'anterior')
           or planejamento_versao.autor_id = auth.uid()
           or p.user_id = auth.uid())
  ));

create policy planejamento_linha_select on public.planejamento_linha
  for select to authenticated
  using (exists (select 1 from public.planejamento_versao v where v.id = versao_id));

-- ----------------------------------------------------------------------------
-- 5. Quem executa o quê
-- ----------------------------------------------------------------------------

revoke execute on function public.gravar_linhas_da_versao(uuid, jsonb)                   from public, anon, authenticated;
revoke execute on function public.linhas_da_versao(uuid)                                 from public, anon, authenticated;
revoke execute on function public.promover_versao(uuid)                                  from public, anon, authenticated;
revoke execute on function public.avisar_sobre_planejamento(uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;

revoke execute on function public.salvar_planejamento(uuid, text, jsonb, uuid, text) from public, anon;
revoke execute on function public.decidir_sugestao(uuid, boolean)                    from public, anon;
revoke execute on function public.retirar_sugestao(uuid)                             from public, anon;
revoke execute on function public.restaurar_versao(uuid)                             from public, anon;
revoke execute on function public.duplicar_planejamento(uuid, text)                  from public, anon;
revoke execute on function public.ativar_planejamento(uuid, boolean)                 from public, anon;

grant execute on function public.salvar_planejamento(uuid, text, jsonb, uuid, text) to authenticated;
grant execute on function public.decidir_sugestao(uuid, boolean)                    to authenticated;
grant execute on function public.retirar_sugestao(uuid)                             to authenticated;
grant execute on function public.restaurar_versao(uuid)                             to authenticated;
grant execute on function public.duplicar_planejamento(uuid, text)                  to authenticated;
grant execute on function public.ativar_planejamento(uuid, boolean)                 to authenticated;
