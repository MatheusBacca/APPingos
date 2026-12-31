-- ============================================================================
-- Verificação de que aplicação não é gasto (`compra.aplicacao`). Transação com ROLLBACK.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/aplicacao_nao_e_gasto.sql
-- ============================================================================

begin;
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@t.test', '{"nome":"Ana"}', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'b@t.test', '{"nome":"Bia"}', 'authenticated', 'authenticated');
select m.space_id as pessoal from public.membership m join public.space s on s.id = m.space_id
where s.tipo = 'pessoal' and m.user_id = 'aaaaaaaa-0000-0000-0000-000000000001' \gset
insert into public.space (id, tipo, nome) values ('5aaaaaaa-0000-0000-0000-00000000000a', 'casal', 'Casal');
insert into public.membership (space_id, user_id, papel) values ('5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'dono'),
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-000000000002', 'membro');
insert into public.financas_compartilhamento (space_id, user_id, escopo) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'gastos');
insert into public.conexao_bancaria (id, user_id, item_id, banco, status) values
  ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'verificacao', 'X', 'UPDATED');
insert into public.conta_bancaria (id, conexao_id, user_id, pluggy_account_id, tipo, nome) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c', 'conta', 'Conta'),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'k', 'cartao', 'Cartão');
insert into public.compra (id, space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas, pago_por, registrado_por)
select x.id::uuid, x.espaco::uuid, 'Compra', 100, '2026-12-10', '2026-12-01', 1, 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'
from (values ('60000000-0000-0000-0000-000000000001', :'pessoal'), ('60000000-0000-0000-0000-000000000002', :'pessoal'),
             ('60000000-0000-0000-0000-000000000003', :'pessoal'), ('60000000-0000-0000-0000-000000000004', '5aaaaaaa-0000-0000-0000-00000000000a')) x(id, espaco);
insert into public.transacao_bancaria (id, user_id, conexao_id, conta_id, pluggy_id, provider_id, descricao, valor, sentido, data, competencia, pendente)
select x.id::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', x.conta::uuid, x.id, x.id, x.nome, 100, 'saida', '2026-12-10', '2026-12-01', false
from (values ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Aplicação RDB'),
             ('50000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 'LOJA DE SOM'),
             ('50000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000002', 'CAIXINHA DE SOM'),
             ('50000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 'Aplicação RDB')) x(id, conta, nome);
update public.transacao_bancaria
set destino = 'compra', compra_id = ('6' || substr(id::text, 2))::uuid
where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';

create function pg_temp.checar(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok — %', msg;
end $$;
create function pg_temp.marca(n int) returns boolean language sql as $$
  select aplicacao from public.compra where id = ('60000000-0000-0000-0000-00000000000' || n)::uuid;
$$;

select pg_temp.checar(pg_temp.marca(1), 'a aplicação da conta corrente é marcada');
select pg_temp.checar(not pg_temp.marca(2), 'a compra comum não');
select pg_temp.checar(not pg_temp.marca(3), 'a "caixinha de som" no cartão é gasto');
select pg_temp.checar(not pg_temp.marca(4), 'no espaço do casal nada muda');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true) \gset x_
select pg_temp.checar(count(*) = 2, 'o mês compartilhado não traz a aplicação')
from public.financas_gastos_do_mes_de('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01');
reset role;

update public.transacao_bancaria set categoria_pluggy = 'Investments' where id = '50000000-0000-0000-0000-000000000002';
select pg_temp.checar(pg_temp.marca(2), 'a categoria que chega depois também marca');
update public.transacao_bancaria set categoria_pluggy = null where id = '50000000-0000-0000-0000-000000000002';

update public.transacao_bancaria set compra_id = '60000000-0000-0000-0000-000000000002' where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.checar(not pg_temp.marca(1) and not pg_temp.marca(2), 'desligado o lançamento, a marca sai; compra mista é gasto');
update public.transacao_bancaria set compra_id = '60000000-0000-0000-0000-000000000001' where id = '50000000-0000-0000-0000-000000000001';
delete from public.conexao_bancaria where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.checar(pg_temp.marca(1), 'desconectar o banco não a transforma em gasto');
rollback;
