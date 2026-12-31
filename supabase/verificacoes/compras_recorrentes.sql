-- ============================================================================
-- Verificação das compras que vêm todo mês. Transação com ROLLBACK.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/compras_recorrentes.sql
--
-- Ana (A) e Bia (B) dividem um casal; o cartão é da Ana. Duas academias do mesmo
-- valor e no mesmo dia, pagas pela Ana e devidas pela Bia, e um jogo que cai perto do
-- fechamento. Os lançamentos entram por `ingerir_transacoes`, como na sincronização.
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
insert into public.conexao_bancaria (id, user_id, item_id, banco, status, sincronizado_em, atualizada_na_pluggy_em) values
  ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'verificacao', 'X', 'UPDATED', '2026-12-10', '2026-12-10');
insert into public.conta_bancaria (id, conexao_id, user_id, pluggy_account_id, tipo, nome, destino) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'v', 'cartao', 'X', 'perguntar');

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
create function pg_temp.l(p_id text, p_desc text, p_valor numeric, p_data date, p_mes date, p_pendente boolean) returns jsonb language sql as $$
  select jsonb_build_object('pluggy_id', p_id, 'provider_id', p_id, 'descricao', p_desc, 'valor', p_valor, 'sentido', 'saida',
    'data', p_data, 'competencia', p_mes, 'pendente', p_pendente);
$$;
-- Uma rodada: desfaz o que sumiu, ingere e lança, na ordem da Edge Function.
create function pg_temp.rodada(p_desde date, p_linhas jsonb, p_rec text default null) returns int language plpgsql as $$
declare v int;
begin
  perform public.desfazer_recorrentes_sumidas('40000000-0000-0000-0000-000000000001', p_desde, p_linhas);
  perform public.ingerir_transacoes('40000000-0000-0000-0000-000000000001', p_desde, p_linhas);
  select coalesce(sum(public.lancar_recorrente('40000000-0000-0000-0000-000000000001', r.id, x.compras)), 0) into v
  from public.compra_recorrente r
  cross join lateral (
    select jsonb_agg(jsonb_build_object('provider_ids', jsonb_build_array(l ->> 'provider_id'), 'data_compra', l ->> 'data')) compras
    from jsonb_array_elements(p_linhas) l where lower(l ->> 'descricao') = r.chave and (l ->> 'valor')::numeric between r.valor / 2 and r.valor * 2
  ) x where x.compras is not null and (p_rec is null or r.chave = p_rec);
  return v;
end $$;
create function pg_temp.tx(p_id text) returns uuid language sql as $$ select id from public.transacao_bancaria where provider_id = p_id $$;
create function pg_temp.da(p_id text) returns public.compra language sql as $$
  select c from public.transacao_bancaria t join public.compra c on c.id = t.compra_id where t.provider_id = p_id $$;
create function pg_temp.deve(p_id text) returns text language sql as $$
  select string_agg(left(p.user_id::text, 1) || '=' || p.peso::int, ',' order by p.user_id)
  from public.transacao_bancaria t join public.compra_participante p on p.compra_id = t.compra_id where t.provider_id = p_id $$;

-- ---- Ensinar ------------------------------------------------------------------

select pg_temp.rodada('2026-11-01', jsonb_build_array(
  pg_temp.l('bia12', 'Academia Bia', 199.99, '2026-12-06', '2026-12-01', true),
  pg_temp.l('mae12', 'Academia Mae', 199.99, '2026-12-06', '2026-12-01', true),
  pg_temp.l('ana12', 'Academia Ana', 183.30, '2026-12-06', '2026-12-01', true),
  pg_temp.l('jogo12', 'Jogo', 76.90, '2026-12-02', '2026-12-01', true)));

select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
set local role authenticated;
select pg_temp.erro(format('select public.tornar_recorrente(%L, %L, %L)', (select id from public.transacao_bancaria where provider_id = 'bia12'), 'academia bia', 'Academia Bia'),
  'a que ainda está na caixa não ensina');
select public.classificar_compra(t.id, '5aaaaaaa-0000-0000-0000-00000000000a', t.descricao || ' (dezembro)', t.valor, t.data, t.competencia, 1,
  '[{"user_id":"bbbbbbbb-0000-0000-0000-000000000002","peso":100,"informado_como":"percentual"}]', 'Assinaturas')
from public.transacao_bancaria t where t.provider_id in ('bia12', 'mae12', 'jogo12');
select public.tornar_recorrente(t.id, lower(t.descricao), t.descricao)
from public.transacao_bancaria t where t.provider_id in ('bia12', 'mae12', 'jogo12');
select pg_temp.checar((select count(*) = 3 and bool_and(valor > 0 and ultima_competencia = '2026-12-01' and categoria_id is not null) from public.compra_recorrente), 'ensinar copia valor, mês e categoria da compra');
select pg_temp.erro('insert into public.compra_recorrente (space_id, user_id, chave, descricao, valor, divisao, ultima_data, ultima_competencia, antes_data, antes_competencia, vista_em) select space_id, user_id, ''x'', descricao, valor, divisao, ultima_data, ultima_competencia, antes_data, antes_competencia, vista_em from public.compra_recorrente limit 1', 'ninguém cria à mão');
select pg_temp.erro('update public.compra_recorrente set valor = 1', 'nem muda à mão');
update public.compra set lancada_sozinha = true, recorrente_id = null where descricao like 'Academia Bia%';
select pg_temp.checar((select not lancada_sozinha and recorrente_id is not null from public.compra where descricao like 'Academia Bia%'), 'as marcas da compra são do servidor');
select pg_temp.erro('select public.lancar_recorrente(gen_random_uuid(), gen_random_uuid(), ''[]'')', 'lançar é só do servidor');

select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.checar((select count(*) = 3 from public.compra_recorrente), 'a outra pessoa do casal vê o que é esperado');
select pg_temp.erro(format('select public.tornar_recorrente(%L, %L, %L)', pg_temp.tx('bia12'), 'x', 'x'), 'mas não ensina pela cobrança de quem não é ela');
select pg_temp.sou('cccccccc-0000-0000-0000-000000000003');
select pg_temp.checar((select count(*) = 0 from public.compra_recorrente), 'quem é de fora não vê nada');
delete from public.compra_recorrente;
reset role;
select pg_temp.checar((select count(*) = 3 from public.compra_recorrente), 'nem apaga');

-- ---- O mês seguinte, ainda pendente ---------------------------------------------

select pg_temp.checar(pg_temp.rodada('2026-12-28', jsonb_build_array(
  pg_temp.l('jogo01', 'Jogo', 76.90, '2027-01-02', '2026-12-01', true),
  pg_temp.l('bia01', 'Academia Bia', 199.99, '2027-01-06', '2027-01-01', true),
  pg_temp.l('mae01', 'Academia Mae', 199.99, '2027-01-06', '2027-01-01', true),
  pg_temp.l('ana01', 'Academia Ana', 183.30, '2027-01-06', '2027-01-01', true))) = 3, 'as três ensinadas entram, pendentes');
select pg_temp.checar(pg_temp.deve('bia01') = 'b=100' and pg_temp.deve('mae01') = 'b=100' and pg_temp.deve('jogo01') = 'b=100', '100% de quem foi combinado');
select pg_temp.checar((pg_temp.da('bia01')).descricao = 'Academia Bia' and (pg_temp.da('mae01')).descricao = 'Academia Mae'
  and (pg_temp.da('bia01')).pago_por = 'aaaaaaaa-0000-0000-0000-000000000001', 'cada uma com o seu nome, paga pela dona do cartão');
select pg_temp.checar((pg_temp.da('jogo01')).competencia_inicial = '2027-01-01' and (pg_temp.da('bia01')).competencia_inicial = '2027-01-01', 'cada uma no seu mês, e não duas em dezembro');
select pg_temp.checar((select destino is null from public.transacao_bancaria where provider_id = 'ana01'), 'a que ninguém ensinou espera na caixa');
select pg_temp.checar(pg_temp.rodada('2026-12-28', jsonb_build_array(
  pg_temp.l('jogo01', 'Jogo', 76.90, '2027-01-02', '2026-12-01', true),
  pg_temp.l('bia01', 'Academia Bia', 201.50, '2027-01-06', '2027-01-01', false),
  pg_temp.l('mae01', 'Academia Mae', 199.99, '2027-01-06', '2027-01-01', false))) = 0, 'ler de novo não duplica');
select pg_temp.checar((pg_temp.da('bia01')).valor_total = 201.50, 'e o valor acompanha a confirmação');

-- ---- Sumiu, voltou, devolvida ----------------------------------------------------

select pg_temp.rodada('2026-12-28', jsonb_build_array(
  pg_temp.l('bia01', 'Academia Bia', 201.50, '2027-01-06', '2027-01-01', false),
  pg_temp.l('mae01', 'Academia Mae', 199.99, '2027-01-06', '2027-01-01', false)));
select pg_temp.checar(not exists (select 1 from public.compra where data_compra = '2027-01-02') and pg_temp.tx('jogo01') is null
  and (select ultima_data = '2026-12-02' and ultima_competencia = '2026-12-01' from public.compra_recorrente where chave = 'jogo'), 'a pendente que o banco desistiu sai, e a espera volta ao que era');
select pg_temp.checar(pg_temp.rodada('2026-12-28', jsonb_build_array(
  pg_temp.l('jogo01b', 'Jogo', 76.90, '2027-01-03', '2026-12-01', true),
  pg_temp.l('bia01', 'Academia Bia', 201.50, '2027-01-06', '2027-01-01', false),
  pg_temp.l('mae01', 'Academia Mae', 199.99, '2027-01-06', '2027-01-01', false))) = 1, 'e entra de novo se o banco relançar com outro código');

select pg_temp.sou('aaaaaaaa-0000-0000-0000-000000000001');
set local role authenticated;
select public.devolver_para_caixa(pg_temp.tx('jogo01b'));
reset role;
select pg_temp.checar(pg_temp.rodada('2026-12-28', jsonb_build_array(
  pg_temp.l('jogo01b', 'Jogo', 76.90, '2027-01-03', '2026-12-01', true))) = 0, 'a que a pessoa devolveu não volta sozinha');
select pg_temp.checar((select destino is null from public.transacao_bancaria where provider_id = 'jogo01b')
  and not exists (select 1 from public.compra where data_compra = '2027-01-03'), 'continua na caixa, e a compra que nasceu sozinha não sobra');

-- ---- Outro valor, mês acertado, já lançada à mão -----------------------------------

insert into public.acerto_mes (space_id, competencia, pago_por) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', '2027-02-01', 'bbbbbbbb-0000-0000-0000-000000000002'),
  ('5aaaaaaa-0000-0000-0000-00000000000a', '2027-03-01', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.compra (id, space_id, descricao, valor_total, data_compra, competencia_inicial, pago_por, registrado_por) values
  ('60000000-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'Academia Mae', 199.99, '2027-02-05', '2027-02-01',
   'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.checar(pg_temp.rodada('2027-02-01', jsonb_build_array(
  pg_temp.l('jogo02', 'Jogo', 119.90, '2027-02-02', '2027-02-01', true),
  pg_temp.l('bia02', 'Academia Bia', 199.99, '2027-02-06', '2027-02-01', true),
  pg_temp.l('mae02', 'Academia Mae', 199.99, '2027-02-06', '2027-02-01', true))) = 2, 'duas entram; a de outro valor, não');
select pg_temp.checar((select destino is null from public.transacao_bancaria where provider_id = 'jogo02')
  and (select vista_em = '2027-02-02' and valor = 76.90 from public.compra_recorrente where chave = 'jogo'), 'outro valor espera na caixa, e conta como notícia');
select pg_temp.checar((pg_temp.da('bia02')).competencia_inicial = '2027-04-01', 'mês acertado: entra no próximo aberto');
select pg_temp.checar((pg_temp.da('mae02')).id = '60000000-0000-0000-0000-000000000001'
  and not (pg_temp.da('mae02')).lancada_sozinha, 'a lançada à mão é ligada, e não duplicada');
select pg_temp.checar(pg_temp.rodada('2027-02-01', jsonb_build_array(
  pg_temp.l('bia02', 'Academia Bia', 199.99, '2027-02-06', '2027-02-01', true),
  pg_temp.l('bia02b', 'Academia Bia', 199.99, '2027-02-15', '2027-02-01', true),
  pg_temp.l('mae02', 'Academia Mae', 199.99, '2027-02-06', '2027-02-01', true))) = 0, 'a segunda no mesmo mês espera a pessoa');
select pg_temp.rodada('2027-02-01', '[]');
select pg_temp.checar(exists (select 1 from public.compra where id = '60000000-0000-0000-0000-000000000001'), 'a compra feita à mão não some com a pendente');

-- Aceitar o preço novo: classificar e ensinar de novo.
select pg_temp.rodada('2027-02-01', jsonb_build_array(
  pg_temp.l('jogo02', 'Jogo', 119.90, '2027-02-02', '2027-02-01', true),
  pg_temp.l('bia02', 'Academia Bia', 199.99, '2027-02-06', '2027-02-01', true)));
set local role authenticated;
select public.classificar_compra(pg_temp.tx('jogo02'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Jogo', 119.90, '2027-02-02', '2027-02-01', 1,
  '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":60,"informado_como":"valor"},{"user_id":"bbbbbbbb-0000-0000-0000-000000000002","peso":59.90,"informado_como":"valor"}]');
select public.tornar_recorrente(pg_temp.tx('jogo02'), 'jogo', 'Jogo');
reset role;
select pg_temp.checar((select valor = 119.90 and jsonb_array_length(divisao) = 2 from public.compra_recorrente where chave = 'jogo'), 'ensinar de novo troca valor e divisão');

set local role authenticated;
select pg_temp.erro(format('select public.tornar_recorrente(%L, %L, %L)', pg_temp.tx('jogo12'), 'jogo', 'Jogo'), 'uma cobrança antiga não faz o valor voltar');
reset role;

-- ---- Cancelada ---------------------------------------------------------------------

select pg_temp.checar(public.conferir_recorrentes('aaaaaaaa-0000-0000-0000-000000000001', '2027-03-20') = 0, 'banco sem notícia fresca não cancela nada');
update public.conexao_bancaria set atualizada_na_pluggy_em = '2027-03-20 12:00-03', sincronizado_em = '2027-03-20 12:00-03';
update public.conexao_bancaria set status = 'LOGIN_ERROR';
select pg_temp.checar(public.conferir_recorrentes('aaaaaaaa-0000-0000-0000-000000000001', '2027-03-20') = 0, 'nem conexão caída');
update public.conexao_bancaria set status = 'UPDATED';
select pg_temp.checar(public.conferir_recorrentes('aaaaaaaa-0000-0000-0000-000000000001', '2027-03-12') = 0, 'até dez dias de atraso, espera');
select pg_temp.checar(public.conferir_recorrentes('aaaaaaaa-0000-0000-0000-000000000001', '2027-03-20') = 3, 'não veio: cancelada');
select pg_temp.checar((select bool_and(cancelada_em = '2027-03-20') from public.compra_recorrente), 'e marcada com o dia');
select pg_temp.checar(pg_temp.rodada('2027-05-01', jsonb_build_array(pg_temp.l('bia05', 'Academia Bia', 199.99, '2027-05-06', '2027-05-01', true))) = 1, 'voltou a vir: entra');
select pg_temp.checar((select cancelada_em is null from public.compra_recorrente where chave = 'academia bia'), 'e volta a ser esperada');

-- ---- Saiu do espaço, e parar de esperar -----------------------------------------------

delete from public.membership where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and space_id = '5aaaaaaa-0000-0000-0000-00000000000a';
select pg_temp.checar(pg_temp.rodada('2027-06-01', jsonb_build_array(pg_temp.l('bia06', 'Academia Bia', 199.99, '2027-06-06', '2027-06-01', true))) = 0, 'quem deve saiu do espaço: a cobrança espera na caixa');
set local role authenticated;
delete from public.compra_recorrente where chave = 'academia bia';
reset role;
select pg_temp.checar((select count(*) = 2 from public.compra_recorrente) and (pg_temp.da('bia05')).recorrente_id is null, 'parar de esperar deixa as compras que já vieram');

-- ---- O que a revisão encontrou ---------------------------------------------------------
-- Daqui em diante, tudo de novo: outro casal de contas, na mesma pessoa.

insert into public.membership (space_id, user_id, papel) values ('5aaaaaaa-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-000000000002', 'membro');
delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra; delete from public.acerto_mes;
create function pg_temp.ensinar(p_id text, p_nome text, p_quem text default 'bbbbbbbb-0000-0000-0000-000000000002') returns uuid language plpgsql as $$
declare t public.transacao_bancaria%rowtype;
begin
  select * into t from public.transacao_bancaria where provider_id = p_id;
  if t.destino is null then
    perform public.classificar_compra(t.id, '5aaaaaaa-0000-0000-0000-00000000000a', p_nome, t.valor, t.data, t.competencia, 1,
      jsonb_build_array(jsonb_build_object('user_id', p_quem, 'peso', 100, 'informado_como', 'percentual')));
  end if;
  return public.tornar_recorrente(t.id, lower(t.descricao), p_nome);
end $$;

select pg_temp.rodada('2026-12-01', jsonb_build_array(
  pg_temp.l('b12', 'Aca Bia', 199.99, '2026-12-06', '2026-12-01', false),
  pg_temp.l('m12', 'Aca Mae', 199.99, '2026-12-06', '2026-12-01', false),
  pg_temp.l('mus12', 'Apple', 21.90, '2026-12-10', '2026-12-01', false),
  pg_temp.l('nuv12', 'Apple', 3.50, '2026-12-12', '2026-12-01', false)));
select pg_temp.ensinar('b12', 'Aca Bia'), pg_temp.ensinar('m12', 'Aca Mae', 'aaaaaaaa-0000-0000-0000-000000000001'),
  pg_temp.ensinar('mus12', 'Musica'), pg_temp.ensinar('nuv12', 'Nuvem');
select pg_temp.checar((select count(*) = 4 from public.compra_recorrente), 'duas assinaturas na mesma loja são duas');

select pg_temp.checar(pg_temp.rodada('2027-01-01', jsonb_build_array(
  pg_temp.l('b01', 'Aca Bia', 199.99, '2027-01-06', '2027-01-01', true),
  pg_temp.l('m01', 'Aca Mae', 199.99, '2027-01-06', '2027-01-01', true),
  pg_temp.l('mus01', 'Apple', 23.90, '2027-01-10', '2027-01-01', true),
  pg_temp.l('nuv01', 'Apple', 3.50, '2027-01-12', '2027-01-01', true))) = 4, 'e cada cobrança vai para a sua');
select pg_temp.checar((pg_temp.da('mus01')).descricao = 'Musica' and (pg_temp.da('nuv01')).descricao = 'Nuvem', 'pelo valor');

-- A da Bia é cancelada e a da Mãe troca de código, na mesma leitura.
select pg_temp.rodada('2027-01-01', jsonb_build_array(
  pg_temp.l('m01x', 'Aca Mae', 199.99, '2027-01-07', '2027-01-01', true),
  pg_temp.l('mus01', 'Apple', 23.90, '2027-01-10', '2027-01-01', true),
  pg_temp.l('nuv01', 'Apple', 3.50, '2027-01-12', '2027-01-01', true)));
select pg_temp.checar((pg_temp.da('m01x')).descricao = 'Aca Mae' and pg_temp.deve('m01x') = 'a=100'
  and not exists (select 1 from public.compra where descricao = 'Aca Bia' and data_compra >= '2027-01-01'), 'a compra de uma não passa para a cobrança da outra');

-- Muda de dia com o mesmo código, some e volta com outro.
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('m01x', 'Aca Mae', 199.99, '2027-01-08', '2027-01-01', true)));
select pg_temp.rodada('2027-01-01', '[]');
select pg_temp.checar(pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('m01y', 'Aca Mae', 199.99, '2027-01-09', '2027-01-01', true))) = 1, 'mudou de dia, sumiu e voltou: entra de novo');

-- O aviso da Pluggy de que a pendente foi apagada.
select pg_temp.checar(public.desfazer_lancadas_sozinhas(array[pg_temp.tx('m01y')]) = 1, 'apagada pelo aviso do banco');
select pg_temp.checar(pg_temp.tx('m01y') is null and not exists (select 1 from public.compra where descricao = 'Aca Mae' and data_compra >= '2027-01-01'), 'a compra vai junto');

-- Mês acertado na confirmação.
insert into public.acerto_mes (space_id, competencia, pago_por) values ('5aaaaaaa-0000-0000-0000-00000000000a', '2026-12-01', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('m01z', 'Aca Mae', 199.99, '2027-01-06', '2027-01-01', true)));
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('m01z', 'Aca Mae', 199.99, '2027-01-06', '2026-12-01', false)));
select pg_temp.checar((pg_temp.da('m01z')).competencia_inicial = '2027-01-01', 'a confirmação não leva a compra para um mês já acertado');
select pg_temp.rodada('2027-02-01', jsonb_build_array(pg_temp.l('m02', 'Aca Mae', 199.99, '2027-02-06', '2027-02-01', true)));
select pg_temp.rodada('2027-02-01', jsonb_build_array(pg_temp.l('m02', 'Aca Mae', 199.99, '2027-02-06', '2027-03-01', false)));
select pg_temp.checar((select ultima_competencia = '2027-03-01' from public.compra_recorrente where chave = 'aca mae'), 'e a conta de todo mês acompanha o mês confirmado');

-- À mão com o mês no nome, e outra do mesmo valor na vez.
insert into public.compra (space_id, descricao, valor_total, data_compra, competencia_inicial, pago_por, registrado_por) values
  ('5aaaaaaa-0000-0000-0000-00000000000a', 'Aca Mae (março)', 199.99, '2027-03-05', '2027-03-01', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.rodada('2027-03-01', jsonb_build_array(
  pg_temp.l('b03', 'Aca Bia', 199.99, '2027-03-06', '2027-03-01', true),
  pg_temp.l('m03', 'Aca Mae', 199.99, '2027-03-06', '2027-03-01', true)));
select pg_temp.checar((pg_temp.da('m03')).descricao = 'Aca Mae (março)' and (pg_temp.da('b03')).descricao = 'Aca Bia', 'a lançada à mão vai para a de mesmo nome');

-- Apagar a compra que nasceu sozinha devolve a cobrança, sem erro.
delete from public.compra where id = (pg_temp.da('b03')).id;
select pg_temp.checar((select destino is null and compra_id is null from public.transacao_bancaria where provider_id = 'b03'), 'apagar a compra devolve a cobrança para a caixa');

-- Mover a compra de gaveta e a próxima sumir: volta para a de antes, e não para dezembro.
select pg_temp.rodada('2027-04-01', jsonb_build_array(pg_temp.l('m04', 'Aca Mae', 199.99, '2027-04-06', '2027-04-01', true)));
delete from public.compra where descricao = 'Aca Mae (março)';
select pg_temp.rodada('2027-04-01', '[]');
select pg_temp.checar((select ultima_data = '2027-03-06' and vista_em = '2027-03-06' from public.compra_recorrente where chave = 'aca mae'), 'desfazer volta à cobrança anterior');

-- Ensinar por uma antiga, com a nova já no extrato; e as anteriores ganham a marca.
select pg_temp.rodada('2027-04-01', jsonb_build_array(
  pg_temp.l('v04', 'Video', 30, '2027-04-10', '2027-04-01', false), pg_temp.l('v05', 'Video', 30, '2027-05-10', '2027-05-01', false),
  pg_temp.l('v06', 'Video', 30, '2027-06-10', '2027-06-01', false)));
select public.classificar_compra(pg_temp.tx('v04'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Video (abril)', 30, '2027-04-10', '2027-04-01', 1, '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]');
select public.classificar_compra(pg_temp.tx('v05'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Video (maio)', 30, '2027-05-10', '2027-05-01', 1, '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]');
select public.tornar_recorrente(pg_temp.tx('v05'), 'video', 'Video', array[pg_temp.tx('v04')]);
select pg_temp.checar((select vista_em = '2027-06-10' and ultima_data = '2027-05-10' from public.compra_recorrente where chave = 'video'), 'ensinar por uma antiga sabe que a nova já veio');
select pg_temp.checar((pg_temp.da('v04')).recorrente_id is not null, 'as anteriores são reconhecidas');

-- ---- A segunda revisão -----------------------------------------------------------------

delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra; delete from public.acerto_mes; delete from public.notificacao;

select pg_temp.rodada('2026-10-01', jsonb_build_array(
  pg_temp.l('p1', 'Loja', 20, '2026-11-03', '2026-11-01', false), pg_temp.l('p2', 'Loja', 22, '2026-11-12', '2026-11-01', false),
  pg_temp.l('p3', 'Loja', 24, '2026-11-20', '2026-11-01', false), pg_temp.l('mu', 'Loja', 21.90, '2026-12-10', '2026-12-01', false),
  pg_temp.l('nu', 'Loja', 14.90, '2026-12-12', '2026-12-01', false), pg_temp.l('g12', 'Aca Bia', 50, '2026-12-06', '2026-12-01', false)));
select public.classificar_compra(t.id, '5aaaaaaa-0000-0000-0000-00000000000a', 'Pedido', t.valor, t.data, t.competencia, 1,
  '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]') from public.transacao_bancaria t where provider_id in ('p1', 'p2', 'p3');
select pg_temp.ensinar('nu', 'Nuvem'), pg_temp.ensinar('g12', 'Aca Bia');
select pg_temp.checar((select count(*) = 2 from public.compra_recorrente), 'preparo');
select public.classificar_compra(pg_temp.tx('mu'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Musica', 21.90, '2026-12-10', '2026-12-01', 1,
  '[{"user_id":"bbbbbbbb-0000-0000-0000-000000000002","peso":100,"informado_como":"percentual"}]');
select public.tornar_recorrente(pg_temp.tx('mu'), 'loja', 'Musica', array[pg_temp.tx('p1'), pg_temp.tx('p2'), pg_temp.tx('p3')]);
select pg_temp.checar((select count(*) = 2 and count(distinct valor) = 2 from public.compra_recorrente where chave = 'loja'), 'de valor próximo, no mesmo mês, são duas, em qualquer ordem');
select pg_temp.checar((select count(*) = 1 from public.compra where descricao = 'Pedido' and recorrente_id is not null)
  and (pg_temp.da('p2')).recorrente_id is not null, 'das anteriores, uma por mês, a de valor mais próximo');
select public.tornar_recorrente(pg_temp.tx('mu'), 'loja', 'Musica Nova');
select pg_temp.checar((select count(*) = 2 from public.compra_recorrente where chave = 'loja') and exists (select 1 from public.compra_recorrente where descricao = 'Musica Nova'), 'ensinar pela mesma cobrança atualiza');

select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('g01', 'Aca Bia', 50, '2027-01-06', '2027-01-01', true)));
create temp table antes_da_troca on commit drop as select (pg_temp.da('g01')).id as compra, (select count(*) from public.notificacao) as avisos;
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('g01c', 'Aca Bia', 50, '2027-01-07', '2027-01-01', false)));
select pg_temp.checar((pg_temp.da('g01c')).id = (select compra from antes_da_troca)
  and (select count(*) from public.notificacao) = (select avisos from antes_da_troca), 'confirmada com outro código: a mesma compra, sem aviso de novo');

select pg_temp.rodada('2027-02-01', jsonb_build_array(pg_temp.l('g02', 'Aca Bia', 65, '2027-02-06', '2027-02-01', false)));
select pg_temp.rodada('2027-03-01', jsonb_build_array(pg_temp.l('g03', 'Aca Bia', 50, '2027-03-06', '2027-03-01', false)), 'nenhuma');
update public.transacao_bancaria set destino = 'ignorada', classificada_em = now() where provider_id = 'g03';
select pg_temp.checar(pg_temp.rodada('2027-03-01', jsonb_build_array(pg_temp.l('g03', 'Aca Bia', 50, '2027-03-06', '2027-03-01', false))) = 0, 'a ignorada não vira compra');
select pg_temp.checar((select ultima_competencia = '2027-03-01' from public.compra_recorrente where chave = 'aca bia'), 'mas conta como a do mês');

-- ---- A terceira revisão ----------------------------------------------------------------

delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra; delete from public.acerto_mes;
select pg_temp.rodada('2026-12-01', jsonb_build_array(
  pg_temp.l('b12', 'Aca Bia', 199.99, '2026-12-06', '2026-12-01', false), pg_temp.l('mu', 'Loja', 21.90, '2026-12-10', '2026-12-01', false),
  pg_temp.l('nu', 'Loja', 19.90, '2026-12-12', '2026-12-01', false)));
select pg_temp.ensinar('b12', 'Aca Bia'), pg_temp.ensinar('mu', 'Musica');

-- Classificar a segunda, sincronizar, e só então ensinar.
select public.classificar_compra(pg_temp.tx('nu'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Nuvem', 19.90, '2026-12-12', '2026-12-01', 1,
  '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]');
select pg_temp.rodada('2026-12-01', jsonb_build_array(pg_temp.l('mu', 'Loja', 21.90, '2026-12-10', '2026-12-01', false),
  pg_temp.l('nu', 'Loja', 19.90, '2026-12-12', '2026-12-01', false), pg_temp.l('b12', 'Aca Bia', 199.99, '2026-12-06', '2026-12-01', false)));
select pg_temp.checar((pg_temp.da('nu')).recorrente_id is null, 'a do mês já tem dono: a outra compra da loja não é marcada');
select pg_temp.ensinar('nu', 'Nuvem', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.checar((select count(*) = 2 from public.compra_recorrente where chave = 'loja'), 'e a segunda assinatura não apaga a primeira');

-- Entrou sozinha, o banco mudou dia e valor, e a pessoa refaz a divisão pela caixa.
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('b01', 'Aca Bia', 199.99, '2027-01-06', '2027-01-01', true)));
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('b01', 'Aca Bia', 201.50, '2027-01-05', '2027-01-01', false)));
select public.devolver_para_caixa(pg_temp.tx('b01'));
select pg_temp.ensinar('b01', 'Aca Bia', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.checar((select count(*) = 1 and max(valor) = 201.50 and max(divisao -> 0 ->> 'user_id') like 'aaaaaaaa%' and max(antes_data) = '2026-12-06'
  from public.compra_recorrente where chave = 'aca bia'), 'refazer pela caixa corrige a conta, e não cria outra');

-- ---- A véspera do fechamento ----------------------------------------------------------

-- O banco põe a cobrança do dia 2 na fatura que fecha no dia 4, a do mês anterior. A pessoa
-- pôs a de dezembro em dezembro: a de janeiro é de janeiro, e não a segunda de dezembro.
delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra; delete from public.acerto_mes;
select pg_temp.rodada('2026-12-01', jsonb_build_array(pg_temp.l('x12', 'Jogos', 76.90, '2026-12-02', '2026-11-01', false)));
select public.classificar_compra(pg_temp.tx('x12'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Jogos', 76.90, '2026-12-02', '2026-12-01', 1,
  '[{"user_id":"bbbbbbbb-0000-0000-0000-000000000002","peso":100,"informado_como":"percentual"}]');
select public.tornar_recorrente(pg_temp.tx('x12'), 'jogos', 'Jogos');
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('x01', 'Jogos', 76.90, '2027-01-02', '2026-12-01', true)));
select pg_temp.checar((pg_temp.da('x01')).competencia_inicial = '2027-01-01'
  and (select ultima_competencia = '2027-01-01' from public.compra_recorrente where chave = 'jogos'), 'o mês que já tem a dela não recebe outra: vai para o seguinte');
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('x01', 'Jogos', 76.90, '2027-01-03', '2026-12-01', false)));
select pg_temp.rodada('2027-02-01', jsonb_build_array(pg_temp.l('x02', 'Jogos', 76.90, '2027-02-02', '2027-01-01', false)));
select pg_temp.checar((pg_temp.da('x01')).competencia_inicial = '2027-01-01' and (pg_temp.da('x02')).competencia_inicial = '2027-02-01', 'confirmada, fica onde está; e a de fevereiro segue em fevereiro');

-- ---- Devolver a que a pessoa fez --------------------------------------------------------

delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra; delete from public.acerto_mes;
select pg_temp.rodada('2026-12-01', jsonb_build_array(pg_temp.l('d12', 'Aca Bia', 50, '2026-12-06', '2026-12-01', false),
  pg_temp.l('m12', 'Loja', 21.90, '2026-12-10', '2026-12-01', false), pg_temp.l('av', 'Loja', 23, '2026-12-20', '2026-12-01', false)));
select pg_temp.ensinar('d12', 'Aca Bia', 'aaaaaaaa-0000-0000-0000-000000000001'), pg_temp.ensinar('m12', 'Musica');
select public.devolver_para_caixa(pg_temp.tx('d12'));
select pg_temp.ensinar('d12', 'Aca Bia');
select pg_temp.checar((select count(*) = 1 and max(divisao -> 0 ->> 'user_id') like 'bbbbbbbb%' from public.compra_recorrente where chave = 'aca bia'),
  'devolver a classificada à mão e refazer corrige a conta, e não cria outra');
select pg_temp.rodada('2027-01-01', jsonb_build_array(pg_temp.l('d01', 'Aca Bia', 50, '2027-01-06', '2027-01-01', false), pg_temp.l('m01', 'Loja', 22.90, '2027-01-10', '2027-01-01', false)));
select pg_temp.checar(pg_temp.deve('d01') = 'b=100', 'e a seguinte vem com a divisão nova');
update public.compra set descricao = 'Aca Bia editada' where id = (pg_temp.da('d01')).id;
select public.devolver_para_caixa(pg_temp.tx('d01'));
select pg_temp.ensinar('d01', 'Aca Bia', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.checar((select count(*) = 1 from public.compra_recorrente where chave = 'aca bia'), 'nem a que entrou sozinha e foi editada');
select public.classificar_compra(pg_temp.tx('av'), '5aaaaaaa-0000-0000-0000-00000000000a', 'Pedido', 23, '2026-12-20', '2026-12-01', 1,
  '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]');
select public.tornar_recorrente(pg_temp.tx('m01'), 'loja', 'Musica', array[pg_temp.tx('av'), pg_temp.tx('m12')]);
select pg_temp.checar((pg_temp.da('av')).recorrente_id is null and (pg_temp.da('m12')).recorrente_id is not null, 'o avulso do mês que já tem a sua continua avulso');

-- As anteriores, uma a uma: a de 28/11 disputa a vaga com a de 05/12, e a de novembro é a de 05/11.
delete from public.compra_recorrente; delete from public.transacao_bancaria; delete from public.compra;
select pg_temp.rodada('2026-10-01', jsonb_build_array(pg_temp.l('n05', 'Loja', 20, '2026-11-05', '2026-11-01', false), pg_temp.l('n28', 'Loja', 22.90, '2026-11-28', '2026-11-01', false),
  pg_temp.l('d05', 'Loja', 22.90, '2026-12-05', '2026-12-01', false), pg_temp.l('j05', 'Loja', 22.90, '2027-01-05', '2027-01-01', false)));
select public.classificar_compra(t.id, '5aaaaaaa-0000-0000-0000-00000000000a', 'Musica', t.valor, t.data, t.competencia, 1,
  '[{"user_id":"aaaaaaaa-0000-0000-0000-000000000001","peso":100,"informado_como":"percentual"}]') from public.transacao_bancaria t where provider_id in ('n05', 'n28', 'd05', 'j05');
select public.tornar_recorrente(pg_temp.tx('j05'), 'loja', 'Musica', array[pg_temp.tx('n05'), pg_temp.tx('n28'), pg_temp.tx('d05')]);
select pg_temp.checar((pg_temp.da('n05')).recorrente_id is not null and (pg_temp.da('d05')).recorrente_id is not null and (pg_temp.da('n28')).recorrente_id is null, 'das anteriores, nunca duas a menos de 20 dias');

-- Saiu do espaço: a cobrança ainda volta para a caixa.
set local session_replication_role = replica;
delete from public.membership where space_id = '5aaaaaaa-0000-0000-0000-00000000000a' and user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local session_replication_role = origin;
select public.devolver_para_caixa(pg_temp.tx('j05'));
select pg_temp.checar((select compra_id is null from public.transacao_bancaria where provider_id = 'j05'), 'quem saiu do espaço ainda devolve a cobrança');

select pg_temp.sou('bbbbbbbb-0000-0000-0000-000000000002');
set local role authenticated;
delete from public.compra_recorrente;
reset role;
select pg_temp.checar((select count(*) = 0 from public.compra_recorrente) and exists (select 1 from public.compra where descricao = 'Musica'), 'e quem ficou para de esperar a conta, sem perder as compras');
select pg_temp.erro('update public.compra set pago_por = ''cccccccc-0000-0000-0000-000000000003'' where descricao = ''Musica''', 'mas trocar quem pagou por alguém de fora continua recusado');

rollback;
