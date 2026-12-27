-- ============================================================================
-- APPingos — Compras previstas e a correção das contas fixas.
--
-- "Se eu comprar o sofá em março, cabe?" A resposta vira uma linha aqui: uma
-- compra que ainda não aconteceu, marcada para um mês. É uma tabela separada de
-- `compra` de propósito: nada daqui entra no acerto, em Chico Moedas ou no gasto
-- realizado. Ela só pesa na projeção (`_shared/conta-do-mes.ts`).
--
-- Mora no espaço do interesse. No do casal os dois veem, mudam e removem, e cada
-- um conta a sua parte; no pessoal só o dono existe, e a RLS de membro basta.
-- ============================================================================

create table public.compra_prevista (
  id             uuid primary key default gen_random_uuid(),
  space_id       uuid not null references public.space (id) on delete cascade,
  interesse_id   uuid not null references public.interesse (id) on delete cascade,
  criado_por     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  descricao      text not null check (trim(descricao) <> '' and char_length(descricao) <= 200),
  /* O preço do dia em que foi prevista: é contra ele que a tela avisa que mudou. */
  valor          numeric(12,2) not null check (valor > 0),
  parcelas       int not null default 1 check (parcelas between 1 and 120),
  /* O mês da primeira parcela, dia 1 — como em `compra.competencia_inicial`. */
  competencia    date not null check (extract(day from competencia) = 1),
  dia_sugerido   date,
  estado         text not null default 'prevista' check (estado in ('prevista', 'comprada')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index compra_prevista_space_idx on public.compra_prevista (space_id, estado);

/* Um interesse está previsto para UM mês. Escolher outro é mudar a linha, não somar. */
create unique index compra_prevista_uma_por_interesse_idx
  on public.compra_prevista (interesse_id) where estado = 'prevista';

/*
  O interesse e a previsão são da mesma gaveta. Sem isto, um membro do casal
  poderia pendurar no espaço comum a previsão de um interesse pessoal de outra
  pessoa — e o CHECK não consulta outra tabela.
*/
create function public.validar_compra_prevista()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.interesse i
    where i.id = new.interesse_id and i.space_id = new.space_id
  ) then
    raise exception 'o interesse não é deste espaço';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger compra_prevista_validar
  before insert or update on public.compra_prevista
  for each row execute function public.validar_compra_prevista();

alter table public.compra_prevista enable row level security;

create policy compra_prevista_select on public.compra_prevista
  for select to authenticated using (public.is_space_member(space_id));

create policy compra_prevista_insert on public.compra_prevista
  for insert to authenticated
  with check (public.is_space_member(space_id) and criado_por = auth.uid() and estado = 'prevista');

create policy compra_prevista_update on public.compra_prevista
  for update to authenticated
  using (public.is_space_member(space_id) and estado = 'prevista')
  with check (public.is_space_member(space_id));

create policy compra_prevista_delete on public.compra_prevista
  for delete to authenticated using (public.is_space_member(space_id) and estado = 'prevista');

/*
  O estado e as ligações com o extrato só mudam pelas funções: uma previsão
  "comprada" à mão converteria o interesse sem compra nenhuma.
*/
revoke all on public.compra_prevista from anon, authenticated;
grant select, delete on public.compra_prevista to authenticated;
grant insert (space_id, interesse_id, criado_por, descricao, valor, parcelas, competencia, dia_sugerido)
  on public.compra_prevista to authenticated;
grant update (valor, parcelas, competencia, dia_sugerido) on public.compra_prevista to authenticated;
grant all on public.compra_prevista to service_role;

revoke all on function public.validar_compra_prevista() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Contas fixas: o que a pessoa corrige
--
-- As contas fixas são detectadas pela repetição, a cada leitura, e não guardadas.
-- Aqui fica só a correção — "isto não é fixo" ou "isto é, e custa tanto" —, no
-- espaço da conta, para os dois verem a mesma projeção do casal.
-- ----------------------------------------------------------------------------

create table public.conta_fixa_ajuste (
  space_id    uuid not null references public.space (id) on delete cascade,
  /* O nome normalizado (`assinaturaDe`): é por ele que a repetição é achada. */
  assinatura  text not null check (trim(assinatura) <> '' and char_length(assinatura) <= 200),
  descricao   text not null check (trim(descricao) <> '' and char_length(descricao) <= 200),
  fixa        boolean not null,
  valor       numeric(12,2) check (valor > 0),
  dia         int check (dia between 1 and 31),
  autor_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  updated_at  timestamptz not null default now(),
  primary key (space_id, assinatura)
);

alter table public.conta_fixa_ajuste enable row level security;

create policy conta_fixa_ajuste_membros on public.conta_fixa_ajuste
  for all to authenticated
  using (public.is_space_member(space_id))
  with check (public.is_space_member(space_id) and autor_id = auth.uid());

revoke all on public.conta_fixa_ajuste from anon, authenticated;
grant select, insert, update, delete on public.conta_fixa_ajuste to authenticated;
grant all on public.conta_fixa_ajuste to service_role;
