-- ============================================================================
-- Verificação das finanças compartilhadas e dos planejamentos, com três pessoas.
--
-- Não é migration e não roda sozinho: é o roteiro de "dois usuários no Studio"
-- que o README pede para toda policy nova, escrito para rodar de uma vez contra o
-- banco LOCAL. Tudo acontece numa transação que termina em ROLLBACK — nada fica.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/financas_compartilhadas_rls.sql
--
-- Cada verificação imprime "ok — ..."; qualquer falha para no ponto com
-- "FALHOU: ...". Ana (A) é a dona dos dados, Bia (B) divide o casal com ela, Caio
-- (C) divide espaço só com B — e entra no casal de A no fim. A invariante:
--
--   As tabelas bancárias continuam só do dono; o outro membro lê apenas pelo
--   portão `financas_*_de`, e só o que foi aberto para o espaço em comum.
-- ============================================================================

\set ON_ERROR_STOP on
begin;

-- Três pessoas: A (dona dos dados), B (divide o casal com A), C (casal com B, não com A)
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@t.test', '{"nome":"Ana"}', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'b@t.test', '{"nome":"Bia"}', 'authenticated', 'authenticated'),
       ('cccccccc-0000-0000-0000-000000000003', 'c@t.test', '{"nome":"Caio"}', 'authenticated', 'authenticated');

insert into public.space (id, tipo, nome) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'casal', 'Casal AB'),
  ('5ccccccc-0000-0000-0000-00000000000c', 'casal', 'Casal BC');
insert into public.membership (space_id, user_id, papel) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'dono'),
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-000000000002', 'membro'),
  ('5ccccccc-0000-0000-0000-00000000000c', 'bbbbbbbb-0000-0000-0000-000000000002', 'dono'),
  ('5ccccccc-0000-0000-0000-00000000000c', 'cccccccc-0000-0000-0000-000000000003', 'membro');

-- Os dados bancários de A
insert into public.conexao_bancaria (id, user_id, item_id, banco, status)
values ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'item-a', 'Nubank', 'UPDATED');
insert into public.conta_bancaria (id, user_id, conexao_id, pluggy_account_id, nome, tipo, saldo)
values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'acc-a', 'Conta A', 'conta', 1234.56);
insert into public.transacao_bancaria (user_id, conexao_id, conta_id, pluggy_id, provider_id, descricao, valor, sentido, data, competencia)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'tx-1', 'p-1', 'Salário', 5000, 'entrada', current_date, date_trunc('month', current_date)::date),
       ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'tx-2', 'p-2', 'Mercado', 300, 'saida', current_date, date_trunc('month', current_date)::date);

-- Compras no Pessoal de A
insert into public.compra (space_id, descricao, valor_total, competencia_inicial, pago_por, registrado_por)
select m.space_id, 'Farmácia', 80, date_trunc('month', current_date)::date, m.user_id, m.user_id
from public.membership m join public.space s on s.id = m.space_id and s.tipo = 'pessoal'
where m.user_id = 'aaaaaaaa-0000-0000-0000-000000000001';

create function pg_temp.checar(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok — %', msg;
end $$;

-- ---------- B, sem concessão nenhuma ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);

select pg_temp.checar((select count(*) from public.transacao_bancaria) = 0, 'B não lê a tabela do extrato de A');
select pg_temp.checar((select count(*) from public.conta_bancaria) = 0, 'B não lê a tabela de contas de A');
select pg_temp.checar((select count(*) from public.financas_extrato_de('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, current_date)) = 0, 'sem concessão, o portão do extrato devolve vazio');
select pg_temp.checar((select count(*) from public.financas_contas_de('aaaaaaaa-0000-0000-0000-000000000001')) = 0, 'sem concessão, o portão das contas devolve vazio');
select pg_temp.checar(not public.pode_ver_financas_de('aaaaaaaa-0000-0000-0000-000000000001', 'extrato'), 'pode_ver = falso sem concessão');

do $$ begin
  insert into public.financas_compartilhamento (user_id, space_id, escopo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'extrato');
  raise exception 'FALHOU: B concedeu em nome de A';
exception when insufficient_privilege then raise notice 'ok — B não concede em nome de A';
end $$;

do $$ begin
  insert into public.planejamento (user_id, criado_por, nome)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Plano intruso');
  raise exception 'FALHOU: B criou plano para A sem permissão';
exception when insufficient_privilege then raise notice 'ok — sem "planejar", B não cria plano para A';
end $$;

-- ---------- A concede ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

do $$ begin
  insert into public.financas_compartilhamento (user_id, space_id, escopo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', (select s.id from public.space s join public.membership m on m.space_id = s.id where s.tipo = 'pessoal' and m.user_id = auth.uid()), 'extrato');
  raise exception 'FALHOU: concedeu no espaço pessoal';
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — não concede no pessoal (%)', sqlerrm;
end $$;

do $$ begin
  insert into public.financas_compartilhamento (user_id, space_id, escopo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '5ccccccc-0000-0000-0000-00000000000c', 'extrato');
  raise exception 'FALHOU: concedeu num espaço de que não é membro';
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — não concede em espaço alheio (%)', sqlerrm;
end $$;

insert into public.financas_compartilhamento (user_id, space_id, escopo) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'extrato'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'contas'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'gastos'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'planejar');

select pg_temp.checar((select count(*) from public.financas_extrato_de('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, current_date)) = 0, 'A não passa pelo portão para os próprios dados');
insert into public.planejamento (id, user_id, criado_por, nome, ativo)
values ('d0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana', true);
insert into public.planejamento_linha (planejamento_id, tipo, rotulo, valor, categoria)
values ('d0000000-0000-0000-0000-000000000001', 'entra', 'Salário', 5000, null),
       ('d0000000-0000-0000-0000-000000000001', 'sai', 'Mercado', 1200, 'Mercado');

-- ---------- B, com concessão ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);

select pg_temp.checar((select count(*) from public.transacao_bancaria) = 0, 'com concessão, a TABELA do extrato continua fechada para B (invariante 1)');
select pg_temp.checar((select count(*) from public.financas_extrato_de('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, current_date)) = 2, 'B lê entradas e saídas de A pelo portão');
select pg_temp.checar((select saldo from public.financas_contas_de('aaaaaaaa-0000-0000-0000-000000000001')) = 1234.56, 'B lê o saldo de A');
select pg_temp.checar((select count(*) from public.financas_faturas_de('aaaaaaaa-0000-0000-0000-000000000001')) = 0 and not public.pode_ver_financas_de('aaaaaaaa-0000-0000-0000-000000000001', 'cartoes'), 'cartões não concedidos continuam fechados');
select pg_temp.checar((select count(*) from public.financas_gastos_do_mes_de('aaaaaaaa-0000-0000-0000-000000000001', date_trunc('month', current_date)::date)) = 1, 'B lê os gastos do Pessoal de A');
select pg_temp.checar((select count(*) from public.compra) = 0, 'a tabela de compras do Pessoal de A continua fechada para B');
select pg_temp.checar((select count(*) from public.planejamento) = 1 and (select count(*) from public.planejamento_linha) = 2, 'B lê o plano de A e as linhas');

update public.planejamento set nome = 'mexido' where id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.checar((select nome from public.planejamento where id = 'd0000000-0000-0000-0000-000000000001') = 'Plano da Ana', 'B não renomeia o plano de A');
delete from public.planejamento_linha where planejamento_id = 'd0000000-0000-0000-0000-000000000001';
select pg_temp.checar((select count(*) from public.planejamento_linha) = 2, 'B não apaga linhas do plano de A');

select public.duplicar_planejamento('d0000000-0000-0000-0000-000000000001', 'Plano da Bia para a Ana') as copia \gset
select pg_temp.checar((select criado_por from public.planejamento where id = :'copia') = 'bbbbbbbb-0000-0000-0000-000000000002' and (select user_id from public.planejamento where id = :'copia') = 'aaaaaaaa-0000-0000-0000-000000000001', 'a cópia é de A, escrita por B');
select pg_temp.checar((select count(*) from public.planejamento_linha where planejamento_id = :'copia') = 2, 'a cópia leva as linhas');
update public.planejamento_linha set valor = 900 where planejamento_id = :'copia' and rotulo = 'Mercado';
select pg_temp.checar((select valor from public.planejamento_linha where planejamento_id = :'copia' and rotulo = 'Mercado') = 900, 'B edita a própria cópia');

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Bia para a Ana', '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":900,"categoria":"Mercado"},{"tipo":"guardar","rotulo":"Reserva","valor":300,"categoria":" "}]', :'copia');
select pg_temp.checar((select string_agg(rotulo || ':' || ordem || ':' || coalesce(categoria, '-'), ',' order by ordem) from public.planejamento_linha where planejamento_id = :'copia') = 'Salário:0:-,Mercado:1:Mercado,Reserva:2:-', 'B salva a cópia com as linhas em ordem (categoria em branco vira nula)');
do $$ begin
  perform public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'tomado', '[]', 'd0000000-0000-0000-0000-000000000001');
  raise exception 'FALHOU: B salvou o plano de A';
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — B não salva o plano de A (%)', sqlerrm;
end $$;
select pg_temp.checar((select count(*) from public.planejamento_linha where planejamento_id = 'd0000000-0000-0000-0000-000000000001') = 2, 'o plano de A continua com as 2 linhas');

do $$ begin
  perform public.ativar_planejamento((select id from public.planejamento where nome = 'Plano da Bia para a Ana'));
  raise exception 'FALHOU: B ativou plano de A';
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — B não ativa (%)', sqlerrm;
end $$;

do $$ begin
  insert into public.planejamento (user_id, criado_por, nome, ativo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Já nasce ativo', true);
  raise exception 'FALHOU: B criou plano já ativo';
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — B não cria plano ativo (%)', sqlerrm;
end $$;

-- ---------- C ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.financas_extrato_de('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, current_date)) = 0, 'C (casal com B, não com A) não lê nada de A');
select pg_temp.checar((select count(*) from public.planejamento) = 0, 'C não vê os planos de A');
select pg_temp.checar((select count(*) from public.financas_compartilhamento) = 0, 'C não vê as concessões de A');

-- ---------- A troca o ativo e vê o aviso ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.ativar_planejamento(:'copia');
select pg_temp.checar((select count(*) from public.planejamento where ativo) = 1 and (select ativo from public.planejamento where id = :'copia'), 'A ativa a cópia e o antigo desliga');
select pg_temp.checar((select count(*) from public.notificacao where tipo = 'planejamento_sugerido') = 1, 'A recebeu o aviso do plano sugerido');

-- ---------- B vê o aviso e o registro ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.notificacao where tipo = 'financas_compartilhadas') = 1, 'B recebeu UM aviso agrupado das concessões');
select pg_temp.checar((select count(*) from public.financas_compartilhamento_evento where acao = 'concedeu') = 4, 'o registro tem as 4 concessões');
select pg_temp.checar(not public.pode_ver_financas_de('aaaaaaaa-0000-0000-0000-000000000001', 'salario'), 'salário não aberto continua fechado');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.renda (user_id, valor_liquido, recebimento_tipo, recebimento_dia) values ('aaaaaaaa-0000-0000-0000-000000000001', 5000, 'dia_fixo', 5);
insert into public.renda_compartilhamento (user_id, space_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar(public.pode_ver_financas_de('aaaaaaaa-0000-0000-0000-000000000001', 'salario'), 'salário aberto pela tabela antiga responde pelo portão');
select pg_temp.checar((select count(*) from public.financas_compartilhamento_evento where escopo = 'salario' and acao = 'concedeu') = 1, 'abrir o salário entra no registro');

-- ---------- A revoga "planejar" ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
delete from public.financas_compartilhamento where escopo = 'planejar';

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento) = 0, 'revogado "planejar", B não vê mais planos de A');
update public.planejamento_linha set valor = 1 where planejamento_id = :'copia';
reset role;
select pg_temp.checar((select count(*) from public.planejamento_linha where planejamento_id = :'copia' and valor = 1) = 0, 'revogado, B não edita mais a cópia que escreveu');
select pg_temp.checar((select count(*) from public.planejamento where id = :'copia') = 1, 'a cópia continua de A');

-- ---------- B sai do casal ----------
delete from public.membership where space_id = '5aaaaaaa-0000-0000-0000-00000000000a' and user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.checar((select count(*) from public.financas_compartilhamento where space_id = '5aaaaaaa-0000-0000-0000-00000000000a') = 0, 'saiu alguém: as concessões do espaço caem');
select pg_temp.checar((select count(*) from public.financas_compartilhamento_evento where acao = 'revogou') = 4, 'o registro tem as 4 revogações (1 de A + 3 da saída)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.financas_contas_de('aaaaaaaa-0000-0000-0000-000000000001')) = 0, 'fora do espaço, B não lê mais as contas de A');

-- ---------- C entra no casal de A (depois): o salário de A fecha e o registro antigo não aparece ----------
reset role;
select pg_temp.checar((select count(*) from public.renda_compartilhamento where space_id = '5aaaaaaa-0000-0000-0000-00000000000a') = 1, 'antes de C entrar, o salário de A está aberto no casal');
-- created_at um instante depois: dentro de uma transação, now() é o mesmo para tudo.
insert into public.membership (space_id, user_id, papel, created_at)
values ('5aaaaaaa-0000-0000-0000-00000000000a', 'cccccccc-0000-0000-0000-000000000003', 'membro', now() + interval '1 second');
select pg_temp.checar((select count(*) from public.renda_compartilhamento where space_id = '5aaaaaaa-0000-0000-0000-00000000000a') = 0, 'entrou alguém: o salário aberto no espaço fecha');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true);
select pg_temp.checar(not public.pode_ver_financas_de('aaaaaaaa-0000-0000-0000-000000000001', 'salario'), 'C, recém-chegado, não vê o salário de A');
select pg_temp.checar((select count(*) from public.financas_compartilhamento_evento where created_at < now() + interval '1 second' and escopo <> 'salario') = 0, 'C não lê o registro de antes de entrar');

-- ---------- Apagar a conta de quem escreveu um plano para o outro ----------
reset role;
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.checar((select criado_por from public.planejamento where id = :'copia') is null, 'apagar a conta do autor passa e o plano fica com A, sem autor');

-- ---------- Excluir o espaço ----------
reset role;
delete from public.space where id = '5aaaaaaa-0000-0000-0000-00000000000a';
select pg_temp.checar(true, 'excluir o espaço com concessões e registro passa');

select 'financas_compartilhadas_rls: tudo certo' as resultado;

rollback;
