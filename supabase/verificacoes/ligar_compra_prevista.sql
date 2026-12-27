-- ============================================================================
-- Verificação da ligação entre compra prevista e compra. Transação com ROLLBACK.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/ligar_compra_prevista.sql
--
-- Ana (A) e Bia (B) dividem um casal; o extrato é da Ana; Caio (C) é de fora.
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
insert into public.interesse (id, space_id, criado_por, titulo, estado) values
  ('10000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sofá', 'rascunho');
insert into public.compra_prevista (id, space_id, interesse_id, criado_por, descricao, valor, parcelas, competencia) values
  ('20000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sofá', 1200, 3, '2027-01-01');
insert into public.conexao_bancaria (id, user_id, item_id, banco, status) values
  ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'verificacao', 'X', 'UPDATED');
insert into public.conta_bancaria (id, conexao_id, user_id, pluggy_account_id, tipo, nome, destino) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'v', 'cartao', 'X', 'perguntar');
insert into public.transacao_bancaria (id, user_id, conexao_id, conta_id, pluggy_id, provider_id, descricao, valor, sentido, data, competencia, pendente, parcela_numero, parcelas_total, chave_compra) values
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'v1', 'v1', 'TOK SOFA', 400, 'saida', '2027-01-08', '2027-01-01', false, 1, 3, 'k'),
  ('50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'v2', 'v2', 'TOK SOFA', 400, 'saida', '2027-01-08', '2027-02-01', false, 2, 3, 'k'),
  ('50000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'v3', 'v3', 'PENDENTE', 1200, 'saida', '2027-01-08', '2027-01-01', true, null, null, null);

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
create function pg_temp.sou(p_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
end $$;

-- ---------- Quem não pode ----------
set local role authenticated;
select pg_temp.sou('cccccccc-0000-0000-0000-000000000003');
select pg_temp.erro($$select public.ligar_compra_prevista('20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001')$$, 'quem é de fora não liga');
select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.erro($$select public.ligar_compra_prevista('20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001')$$, 'B não usa o extrato de A');
select pg_temp.erro($$select public.ligar_compra_prevista_de('aaaaaaaa-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', null, true)$$, 'ninguém logado chama a do servidor');
select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.erro($$select public.ligar_compra_prevista('20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000003')$$, 'lançamento pendente não liga');

-- ---------- A leitura diária liga sozinha, sem JWT ----------
reset role;
select set_config('request.jwt.claims', '', true) \gset x_
set local role service_role;
select public.ligar_compra_prevista_de('aaaaaaaa-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', null, true) as compra \gset
reset role;
select pg_temp.checar(valor_total = 1200 and parcelas = 3 and competencia_inicial = '2027-01-01' and descricao = 'Sofá', 'a compra nasce inteira, em 3 parcelas') from public.compra where id = :'compra';
select pg_temp.checar(count(*) = 2 and min(peso) = 50 and max(peso) = 50, 'dividida meio a meio') from public.compra_participante where compra_id = :'compra';
select pg_temp.checar(count(*) = 2, 'as duas parcelas que já vieram foram juntas') from public.transacao_bancaria where compra_id = :'compra';
select pg_temp.checar(estado = 'convertido' and convertido_ref_id = :'compra', 'o interesse virou convertido') from public.interesse where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.checar(estado = 'comprada' and ligada_sozinha, 'a previsão saiu da projeção') from public.compra_prevista where id = '20000000-0000-0000-0000-000000000001';

-- ---------- Desfazer ----------
set local role authenticated;
select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.erro($$select public.desfazer_compra_prevista('20000000-0000-0000-0000-000000000001')$$, 'B não devolve lançamento à caixa de A');
select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
select public.desfazer_compra_prevista('20000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.checar(count(*) = 0, 'a compra criada pela ligação sumiu') from public.compra where id = :'compra';
select pg_temp.checar(count(*) = 3, 'o extrato voltou inteiro para a caixa') from public.transacao_bancaria where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and destino is null and compra_id is null;
select pg_temp.checar(estado = 'rascunho' and convertido_em is null, 'o interesse voltou ao estado de antes') from public.interesse where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.checar(estado = 'prevista' and recusadas = '{50000000-0000-0000-0000-000000000001}', 'prevista de novo, e esta não é mais oferecida') from public.compra_prevista where id = '20000000-0000-0000-0000-000000000001';

-- ---------- Ligar a uma compra já lançada, e desfazer sem apagá-la ----------
insert into public.compra (id, space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas, pago_por, registrado_por) values
  ('60000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'Sofá da sala', 1200, '2027-01-08', '2027-01-01', 1, 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
set local role authenticated;
select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
select public.ligar_compra_prevista('20000000-0000-0000-0000-000000000001', null, '60000000-0000-0000-0000-000000000001') \gset x_
select pg_temp.erro($$select public.ligar_compra_prevista('20000000-0000-0000-0000-000000000001', null, '60000000-0000-0000-0000-000000000001')$$, 'não liga duas vezes');
select public.desfazer_compra_prevista('20000000-0000-0000-0000-000000000001');
select pg_temp.checar(count(*) = 1, 'a compra que já existia continua') from public.compra where id = '60000000-0000-0000-0000-000000000001';
rollback;
