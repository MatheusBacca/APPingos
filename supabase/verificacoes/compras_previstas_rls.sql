-- ============================================================================
-- Verificação das compras previstas e dos ajustes de conta fixa, com três pessoas.
--
-- Não é migration e não roda sozinho: roda de uma vez contra o banco LOCAL, numa
-- transação que termina em ROLLBACK — nada fica.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/compras_previstas_rls.sql
--
-- Ana (A) e Bia (B) dividem um casal; Caio (C) é de fora. A regra: no casal os
-- dois veem, mudam e removem; no pessoal só o dono; ninguém marca "comprada" à mão.
-- ============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@t.test', '{"nome":"Ana"}', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'b@t.test', '{"nome":"Bia"}', 'authenticated', 'authenticated'),
       ('cccccccc-0000-0000-0000-000000000003', 'c@t.test', '{"nome":"Caio"}', 'authenticated', 'authenticated');
insert into public.space (id, tipo, nome) values ('5aaaaaaa-0000-0000-0000-00000000000a', 'casal', 'Casal AB');
insert into public.membership (space_id, user_id, papel) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'dono'),
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-000000000002', 'membro');
select space_id as pessoal_a from public.membership m join public.space s on s.id = m.space_id
  where m.user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and s.tipo = 'pessoal' \gset
insert into public.interesse (id, space_id, criado_por, titulo) values
  ('10000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sofá'),
  ('10000000-0000-0000-0000-000000000002', :'pessoal_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Monitor');

create function pg_temp.checar(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok — %', msg;
end $$;
create function pg_temp.erro(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALHOU: %', p_msg;
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — % (%)', p_msg, sqlerrm;
end $$;
create function pg_temp.linhas(p_sql text) returns int language plpgsql as $$
declare n int; begin execute p_sql; get diagnostics n = row_count; return n; end $$;

-- ---------- A prevê uma do casal e uma só dela ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true) \gset x_
insert into public.compra_prevista (space_id, interesse_id, descricao, valor, parcelas, competencia) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'Sofá', 2400, 10, '2027-03-01'),
  (:'pessoal_a', '10000000-0000-0000-0000-000000000002', 'Monitor', 2000, 1, '2027-02-01');
select pg_temp.checar((select count(*) from public.compra_prevista) = 2, 'A vê as duas que criou');
select pg_temp.erro($$insert into public.compra_prevista (space_id, interesse_id, descricao, valor, competencia)
  values ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'Sofá de novo', 1, '2027-04-01')$$, 'o mesmo interesse não fica previsto para dois meses');
select pg_temp.erro($$insert into public.compra_prevista (space_id, interesse_id, descricao, valor, competencia)
  values ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'Monitor', 1, '2027-04-01')$$, 'interesse pessoal não vira previsão do casal');
select pg_temp.erro($$insert into public.compra_prevista (space_id, interesse_id, descricao, valor, competencia, estado)
  values ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'x', 1, '2027-04-01', 'comprada')$$, 'não nasce comprada');
select pg_temp.erro($$update public.compra_prevista set estado = 'comprada'$$, 'ninguém marca comprada à mão');
delete from public.compra_prevista where descricao = 'Sofá';
select pg_temp.erro($$insert into public.compra_prevista (space_id, interesse_id, criado_por, descricao, valor, competencia)
  values ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'x', 1, '2027-04-01')$$, 'não assina por outra pessoa');
insert into public.compra_prevista (space_id, interesse_id, descricao, valor, parcelas, competencia) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'Sofá', 2400, 10, '2027-03-01');
insert into public.conta_fixa_ajuste (space_id, assinatura, descricao, fixa) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'luz', 'Luz', false), (:'pessoal_a', 'academia', 'Academia', false);

-- ---------- B: só a do casal, e pode mudar e remover ----------
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true) \gset x_
select pg_temp.checar((select string_agg(descricao, ',') from public.compra_prevista) = 'Sofá', 'B vê só a do casal');
select pg_temp.checar((select string_agg(descricao, ',') from public.conta_fixa_ajuste) = 'Luz', 'B vê só o ajuste do casal');
select pg_temp.checar(pg_temp.linhas($$update public.compra_prevista set competencia = '2027-05-01'$$) = 1, 'B muda o mês da do casal, e só dela');
select pg_temp.checar(pg_temp.linhas($$update public.conta_fixa_ajuste set fixa = true, valor = 200, autor_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$) = 1, 'B corrige a conta fixa do casal');
select pg_temp.checar(pg_temp.linhas($$delete from public.compra_prevista$$) = 1, 'B remove a do casal, e só ela');

-- ---------- C, de fora, e quem não entrou ----------
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true) \gset x_
select pg_temp.checar((select count(*) from public.compra_prevista) = 0 and (select count(*) from public.conta_fixa_ajuste) = 0, 'C não vê nada');
select pg_temp.erro($$insert into public.compra_prevista (space_id, interesse_id, descricao, valor, competencia)
  values ('5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'x', 1, '2027-04-01')$$, 'C não prevê no casal dos outros');
reset role; set local role anon;
select pg_temp.erro($$select * from public.compra_prevista$$, 'sem login não há leitura');

reset role;
select pg_temp.checar((select count(*) from public.compra_prevista where descricao = 'Monitor') = 1, 'a pessoal de A continua lá');
rollback;
