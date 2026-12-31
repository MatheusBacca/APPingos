-- ============================================================================
-- Verificação de confirmar a compra antes de o banco lançar. Transação com ROLLBACK.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/confirmar_compra_pendente.sql
--
-- Ana (A) e Bia (B) dividem um casal; o cartão é da Ana, com o final 0750 do casal.
-- Os lançamentos entram por `ingerir_transacoes`, como na sincronização.
-- ============================================================================

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@t.test', '{"nome":"Ana"}', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'b@t.test', '{"nome":"Bia"}', 'authenticated', 'authenticated');
insert into public.space (id, tipo, nome) values ('5aaaaaaa-0000-0000-0000-00000000000a', 'casal', 'Casal AB');
insert into public.membership (space_id, user_id, papel) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'dono'),
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-000000000002', 'membro');
insert into public.conexao_bancaria (id, user_id, item_id, banco, status) values
  ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'verificacao', 'X', 'UPDATED');
insert into public.conta_bancaria (id, conexao_id, user_id, pluggy_account_id, tipo, nome, destino) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'v', 'cartao', 'X', 'pessoal');
insert into public.cartao_bancario (id, user_id, conta_id, final) values
  ('70000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '0750');
update public.cartao_bancario set destino = 'casal', space_id = '5aaaaaaa-0000-0000-0000-00000000000a' where id = '70000000-0000-0000-0000-000000000001';
update public.cartao_bancario set designada_em = '2026-11-19' where id = '70000000-0000-0000-0000-000000000001';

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
-- Um lançamento como a sincronização manda.
create function pg_temp.l(p_id text, p_desc text, p_valor numeric, p_data date, p_mes date, p_pendente boolean, p_n int default null, p_t int default null, p_chave text default null, p_sentido text default 'saida')
returns jsonb language sql as $$
  select jsonb_build_object('pluggy_id', p_id, 'provider_id', p_id, 'descricao', p_desc, 'valor', p_valor, 'sentido', p_sentido,
    'data', p_data, 'competencia', p_mes, 'pendente', p_pendente, 'cartao_final', '0750',
    'parcela_numero', p_n, 'parcelas_total', p_t, 'chave_compra', p_chave, 'data_compra', case when p_t > 1 then p_data end);
$$;
create function pg_temp.sincronizar(p_linhas jsonb) returns void language sql as $$
  select public.ingerir_transacoes('40000000-0000-0000-0000-000000000001', '2026-11-25', p_linhas);
$$;
create function pg_temp.lancar(p_id text, p_desc text, p_valor numeric, p_data date, p_parcelas int default 1) returns int language sql as $$
  select public.lancar_compras_do_cartao('40000000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object(
    'provider_ids', jsonb_build_array(p_id), 'descricao', p_desc, 'valor_total', p_valor, 'parcelas', p_parcelas,
    'data_compra', p_data, 'competencia_inicial', '2026-12-01')), '70000000-0000-0000-0000-000000000001');
$$;
create function pg_temp.confirmar(p_id text, p_valor numeric, p_mes date, p_quem text, p_parcelas int default 1) returns uuid language sql as $$
  select public.classificar_compra(t.id, '5aaaaaaa-0000-0000-0000-00000000000a', t.descricao, p_valor, t.data, p_mes, p_parcelas,
    jsonb_build_array(jsonb_build_object('user_id', p_quem, 'peso', 100)))
  from public.transacao_bancaria t where t.provider_id = p_id and t.user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;

select pg_temp.sincronizar(jsonb_build_array(
  pg_temp.l('p1', 'MESMO CODIGO', 100, '2026-12-10', '2026-12-01', true),
  pg_temp.l('p2', 'OUTRO CODIGO', 200, '2026-12-11', '2026-12-01', true),
  pg_temp.l('p3', 'VALOR MUDA', 50, '2026-12-12', '2026-12-01', true),
  pg_temp.l('p4', 'VESPERA', 70, '2026-12-03', '2026-11-01', true),
  pg_temp.l('p5', 'VESPERA A MAO', 80, '2026-12-03', '2026-11-01', true),
  pg_temp.l('p6', 'PARCELADA', 60, '2026-12-14', '2026-12-01', true, 1, 3, 'k6'),
  pg_temp.l('p7', 'SALARIO', 900, '2026-12-05', '2026-12-01', true, p_sentido => 'entrada'),
  pg_temp.l('p8', 'SUMIU', 33, '2026-12-13', '2026-12-01', true)));

-- ---------- Confirmar a pendente ----------
set local role authenticated;
select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.checar(count(*) = 0, 'B não vê o extrato de A') from public.transacao_bancaria;
select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.confirmar('p1', 100, '2026-12-01', 'bbbbbbbb-0000-0000-0000-000000000002') as c1 \gset
select pg_temp.confirmar('p2', 200, '2026-12-01', 'bbbbbbbb-0000-0000-0000-000000000002') as c2 \gset
select pg_temp.confirmar('p3', 50, '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001') as c3 \gset
select pg_temp.confirmar('p4', 70, '2026-11-01', 'aaaaaaaa-0000-0000-0000-000000000001') as c4 \gset
select pg_temp.confirmar('p5', 80, '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001') as c5 \gset
select pg_temp.confirmar('p6', 180, '2026-12-01', 'bbbbbbbb-0000-0000-0000-000000000002', 3) as c6 \gset
select pg_temp.confirmar('p8', 33, '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001') as c8 \gset
select pg_temp.erro($$select pg_temp.confirmar('p1', 100, '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001')$$, 'não confirma duas vezes');
select pg_temp.erro(format('select public.classificar_renda(%L, %L)', (select id from public.transacao_bancaria where provider_id = 'p7'), '2026-12-01'), 'salário pendente continua esperando o banco');
reset role;
select set_config('request.jwt.claims', '', true) \gset x_

-- ---------- Lançadas à mão, sem lançamento do banco ----------
insert into public.compra (id, space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas, pago_por, registrado_por) values
  ('60000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'Carne', 209.43, '2026-12-30', '2026-12-01', 1, 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('60000000-0000-0000-0000-000000000002', '5aaaaaaa-0000-0000-0000-00000000000a', 'Longe', 45, '2026-12-01', '2026-12-01', 1, 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('60000000-0000-0000-0000-000000000003', '5aaaaaaa-0000-0000-0000-00000000000a', 'Da Bia', 47, '2026-12-20', '2026-12-01', 1, 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000004', '5aaaaaaa-0000-0000-0000-00000000000a', 'Em 4x', 200, '2026-12-29', '2026-12-01', 4, 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.compra_participante (compra_id, user_id, peso) values
  ('60000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 100);
select count(*) as antes from public.compra \gset

-- ---------- O banco lança tudo ----------
/* `now()` não anda dentro da transação, e é por ele que se sabe o que acabou de chegar. */
update public.transacao_bancaria set importada_em = now() - interval '1 day' where conta_id = '40000000-0000-0000-0000-000000000001';
select pg_temp.sincronizar(jsonb_build_array(
  pg_temp.l('p1', 'MESMO CODIGO', 100, '2026-12-10', '2026-12-01', false),
  pg_temp.l('n2', 'OUTRO CODIGO', 200, '2026-12-12', '2026-12-01', false),
  pg_temp.l('p3', 'VALOR MUDA', 55.5, '2026-12-12', '2026-12-01', false),
  pg_temp.l('p4', 'VESPERA', 70, '2026-12-03', '2026-12-01', false),
  pg_temp.l('p5', 'VESPERA A MAO', 80, '2026-12-03', '2026-12-01', false),
  pg_temp.l('n6', 'PARCELADA', 60, '2026-12-14', '2026-12-01', false, 1, 3, 'k6'),
  pg_temp.l('m1', 'LIFE COMERCIO', 209.43, '2026-12-31', '2026-12-01', false),
  pg_temp.l('m2', 'OUTRA DE 45', 45, '2026-12-20', '2026-12-01', false),
  pg_temp.l('m3', 'OUTRA DE 47', 47, '2026-12-20', '2026-12-01', false),
  pg_temp.l('m4', 'LOJA', 50, '2026-12-29', '2026-12-01', false, 1, 4, 'k4')));
select pg_temp.lancar(p, d, v, dt, n) from (values
  ('p1', 'MESMO CODIGO', 100, date '2026-12-10', 1), ('n2', 'OUTRO CODIGO', 200, '2026-12-12', 1), ('p3', 'VALOR MUDA', 55.5, '2026-12-12', 1),
  ('p4', 'VESPERA', 70, '2026-12-03', 1), ('p5', 'VESPERA A MAO', 80, '2026-12-03', 1), ('n6', 'PARCELADA', 180, '2026-12-14', 3),
  ('m1', 'LIFE COMERCIO', 209.43, '2026-12-31', 1), ('m4', 'LOJA', 200, '2026-12-29', 4)) x(p, d, v, dt, n);

select pg_temp.checar(count(*) = :antes, 'nenhuma compra duplicada') from public.compra;
select pg_temp.checar(compra_id = :'c1' and not pendente, 'mesmo código: continua ligada') from public.transacao_bancaria where provider_id = 'p1';
select pg_temp.checar(compra_id = :'c2', 'código novo: a compra passou para ele') from public.transacao_bancaria where provider_id = 'n2';
select pg_temp.checar(count(*) = 0, 'as pendentes trocadas sumiram') from public.transacao_bancaria where provider_id in ('p2', 'p6');
select pg_temp.checar(valor_total = 55.5, 'o valor acompanha o do banco') from public.compra where id = :'c3';
select pg_temp.checar(competencia_inicial = '2026-12-01', 'o mês acompanha a fatura') from public.compra where id = :'c4';
select pg_temp.checar(competencia_inicial = '2026-12-01', 'o mês corrigido à mão fica') from public.compra where id = :'c5';
select pg_temp.checar(compra_id = :'c6', 'parcelada com código novo continua ligada') from public.transacao_bancaria where provider_id = 'n6';
select pg_temp.checar(valor_total = 180 and competencia_inicial = '2026-12-01', 'e a compra parcelada não muda') from public.compra where id = :'c6';
select pg_temp.checar(compra_id = :'c8' and pendente, 'a que sumiu do banco não apaga a compra') from public.transacao_bancaria where provider_id = 'p8';
select pg_temp.checar(count(*) = 1 and min(user_id::text) = 'bbbbbbbb-0000-0000-0000-000000000002', 'a divisão da pessoa fica') from public.compra_participante where compra_id = :'c1';
select pg_temp.checar(compra_id = '60000000-0000-0000-0000-000000000001', 'a lançada à mão foi achada') from public.transacao_bancaria where provider_id = 'm1';
select pg_temp.checar(count(*) = 1, 'com a divisão dela') from public.compra_participante where compra_id = '60000000-0000-0000-0000-000000000001';
select pg_temp.checar(compra_id = '60000000-0000-0000-0000-000000000004', 'a parcelada à mão também') from public.transacao_bancaria where provider_id = 'm4';

-- ---------- O que não pode casar ----------
select pg_temp.checar(pg_temp.lancar('m2', 'OUTRA DE 45', 45, '2026-12-20') = 1, 'mesmo valor, data longe: compra nova');
select pg_temp.checar(pg_temp.lancar('m3', 'OUTRA DE 47', 47, '2026-12-20') = 1, 'paga pela outra pessoa: compra nova');

-- ---------- Sincronizar de novo não muda nada ----------
select count(*) as antes from public.compra \gset
select pg_temp.lancar('m1', 'LIFE COMERCIO', 209.43, '2026-12-31') \gset x_
select pg_temp.checar(count(*) = :antes, 'repetir a leitura não duplica') from public.compra;

-- ---------- Quem pode chamar ----------
set local role authenticated;
select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.erro($$select public.compra_ja_lancada('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 1, 1, '2026-12-01')$$, 'a busca é só do servidor');
select pg_temp.erro($$select public.ajustar_compra_confirmada('50000000-0000-0000-0000-000000000001', 1, '2026-12-01')$$, 'o ajuste é só do servidor');
rollback;
\echo 'confirmar_compra_pendente: tudo certo'
