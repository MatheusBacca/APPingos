-- ============================================================================
-- Verificação dos planejamentos versionados e das sugestões, com três pessoas.
--
-- Não é migration e não roda sozinho: é o roteiro de "dois usuários no Studio"
-- que o README pede para toda policy nova, escrito para rodar de uma vez contra o
-- banco LOCAL. Tudo acontece numa transação que termina em ROLLBACK — nada fica.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/planejamentos_versionados_rls.sql
--
-- Cada verificação imprime "ok — ..."; qualquer falha para no ponto com
-- "FALHOU: ...". Ana (A) é a dona dos planos, Bia (B) divide o casal com ela e
-- recebe "Planejar por mim", Caio (C) divide espaço só com B. A regra:
--
--   Só o dono muda a versão vigente de um plano. O que o outro escreve é uma
--   versão de sugestão, que o dono aceita (vira a vigente) ou recusa (a vigente
--   permanece).
-- ============================================================================

begin;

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

create function pg_temp.checar(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok — %', msg;
end $$;

-- Linhas da versão vigente de um plano, em texto, para comparar de uma vez.
create function pg_temp.vigente(p_plano uuid) returns text language sql as $$
  select v.numero || ':' || v.nome || ':' || coalesce(string_agg(l.rotulo || '=' || l.valor, ',' order by l.ordem), '')
  from public.planejamento_versao v left join public.planejamento_linha l on l.versao_id = v.id
  where v.planejamento_id = p_plano and v.estado = 'vigente'
  group by v.numero, v.nome
$$;

create function pg_temp.erro(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALHOU: %', p_msg;
exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok — % (%)', p_msg, sqlerrm;
end $$;

-- ---------- A cria o plano e versiona ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana',
  '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":1200,"categoria":"Mercado"}]') as v1 \gset
select planejamento_id as plano from public.planejamento_versao where id = :'v1' \gset
select pg_temp.checar(pg_temp.vigente(:'plano') = '1:Plano da Ana:Salário=5000.00,Mercado=1200.00', 'plano novo do dono nasce com a v1 vigente');

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana',
  '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":1000,"categoria":"Mercado"}]', :'plano') as v2 \gset
select pg_temp.checar(pg_temp.vigente(:'plano') = '2:Plano da Ana:Salário=5000.00,Mercado=1000.00', 'editar vira a v2 vigente');
select pg_temp.checar((select estado from public.planejamento_versao where id = :'v1') = 'anterior'
  and (select count(*) from public.planejamento_linha where versao_id = :'v1') = 2, 'a v1 fica no histórico, com as linhas dela');

-- ---------- B, sem "Planejar por mim" ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento) = 0, 'sem a permissão, B não vê os planos de A');
select pg_temp.erro($$select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'x', '[]', null, null)$$, 'sem a permissão, B não sugere');

-- ---------- A concede "Planejar por mim" ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.financas_compartilhamento (user_id, space_id, escopo)
values ('aaaaaaaa-0000-0000-0000-000000000001', '5aaaaaaa-0000-0000-0000-00000000000a', 'planejar');

-- ---------- B lê e sugere ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento) = 1 and (select count(*) from public.planejamento_versao) = 2, 'B vê o plano de A e as duas versões');

select pg_temp.erro($$insert into public.planejamento (user_id, criado_por, nome) values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Direto')$$, 'B não insere plano direto na tabela');
select pg_temp.erro(format($$insert into public.planejamento_versao (planejamento_id, estado, numero, nome) values (%L, 'vigente', 9, 'Golpe')$$, :'plano'), 'B não insere versão direto na tabela');
update public.planejamento_versao set nome = 'mexido' where id = :'v2';
update public.planejamento_linha set valor = 1 where versao_id = :'v2';
select pg_temp.checar(pg_temp.vigente(:'plano') = '2:Plano da Ana:Salário=5000.00,Mercado=1000.00', 'B não altera a versão vigente nem as linhas');

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana',
  '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":800,"categoria":"Mercado"}]', :'plano', 'Dá para apertar o mercado') as s1 \gset
select pg_temp.checar((select estado || ':' || coalesce(numero::text, '-') || ':' || nota from public.planejamento_versao where id = :'s1') = 'sugerida:-:Dá para apertar o mercado'
  and (select base_versao_id from public.planejamento_versao where id = :'s1') = :'v2', 'a sugestão de B nasce "sugerida", sem número, em cima da v2');
select pg_temp.checar(pg_temp.vigente(:'plano') = '2:Plano da Ana:Salário=5000.00,Mercado=1000.00', 'sugerir não muda a vigente');

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana',
  '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":850,"categoria":"Mercado"}]', :'plano', 'Melhor 850') as s1b \gset
select pg_temp.checar(:'s1b' <> :'s1' and (select count(*) from public.planejamento_versao where estado = 'sugerida') = 1, 'sugerir de novo SUBSTITUI a pendente por uma versão nova (id novo), sem acumular');

select pg_temp.erro(format($$select public.decidir_sugestao(%L, true)$$, :'s1b'), 'B não aceita a própria sugestão');
select pg_temp.erro(format($$select public.ativar_planejamento(%L)$$, :'plano'), 'B não ativa plano de A');

-- ---------- C ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento) = 0 and (select count(*) from public.planejamento_versao) = 0, 'C não vê nada dos planos de A');

-- ---------- A recusa ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.notificacao where tipo = 'planejamento_sugerido') = 1, 'A recebeu UM aviso da sugestão (a atualização não repete)');
select pg_temp.erro(format($$select public.decidir_sugestao(%L, true)$$, :'s1'), 'A não aceita a versão antiga de uma sugestão que foi substituída');
select pg_temp.checar((select nota from public.planejamento_versao where id = :'s1b') = 'Melhor 850', 'A lê a sugestão e o recado de B');
select public.decidir_sugestao(:'s1b', false);
select pg_temp.checar((select estado from public.planejamento_versao where id = :'s1b') = 'recusada'
  and pg_temp.vigente(:'plano') = '2:Plano da Ana:Salário=5000.00,Mercado=1000.00', 'recusada: a v2 permanece');
select pg_temp.erro(format($$select public.decidir_sugestao(%L, true)$$, :'s1b'), 'uma sugestão decidida não é decidida de novo');

-- ---------- B sugere de novo, A aceita ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select (dados ->> 'aceita')::boolean from public.notificacao where tipo = 'planejamento_sugestao_decidida') = false, 'B foi avisado da recusa');
select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Plano da Ana — ajustado',
  '[{"tipo":"entra","rotulo":"Salário","valor":5000},{"tipo":"sai","rotulo":"Mercado","valor":900,"categoria":"Mercado"},{"tipo":"guardar","rotulo":"Reserva","valor":300}]', :'plano') as s2 \gset
select pg_temp.checar(:'s2' <> :'s1', 'depois da recusa, sugerir abre uma versão nova');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.decidir_sugestao(:'s2', true);
select pg_temp.checar(pg_temp.vigente(:'plano') = '3:Plano da Ana — ajustado:Salário=5000.00,Mercado=900.00,Reserva=300.00', 'aceita: a sugestão vira a v3 vigente');
select pg_temp.checar((select estado from public.planejamento_versao where id = :'v2') = 'anterior'
  and (select nome from public.planejamento where id = :'plano') = 'Plano da Ana — ajustado', 'a v2 vai para o histórico e o plano toma o nome novo');
select pg_temp.checar((select autor_id from public.planejamento_versao where id = :'s2') = 'bbbbbbbb-0000-0000-0000-000000000002'
  and (select decidida_por from public.planejamento_versao where id = :'s2') = 'aaaaaaaa-0000-0000-0000-000000000001', 'a v3 guarda quem escreveu e quem aceitou');

-- ---------- Restaurar ----------
select public.restaurar_versao(:'v1') as v4 \gset
select pg_temp.checar(pg_temp.vigente(:'plano') = '4:Plano da Ana:Salário=5000.00,Mercado=1200.00', 'restaurar a v1 vira a v4, com o conteúdo da v1');
select pg_temp.checar((select count(*) from public.planejamento_versao where planejamento_id = :'plano' and estado in ('vigente', 'anterior')) = 4, 'o histórico continua com as quatro versões');
select pg_temp.erro(format($$select public.restaurar_versao(%L)$$, :'s1b'), 'uma sugestão recusada não se restaura');

-- ---------- Proposta: plano novo escrito por B ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select (dados ->> 'aceita')::boolean from public.notificacao where tipo = 'planejamento_sugestao_decidida' order by created_at desc, id limit 1) is not null, 'B foi avisado da decisão');
select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Proposta da Bia',
  '[{"tipo":"sai","rotulo":"Lazer","valor":200,"categoria":"Lazer"}]', null, 'Um plano só para dezembro') as q1 \gset
select planejamento_id as proposta from public.planejamento_versao where id = :'q1' \gset
select pg_temp.checar((select user_id from public.planejamento where id = :'proposta') = 'aaaaaaaa-0000-0000-0000-000000000001'
  and pg_temp.vigente(:'proposta') is null, 'a proposta é um plano de A sem versão vigente');
select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Proposta da Bia — dezembro',
  '[{"tipo":"sai","rotulo":"Lazer","valor":250,"categoria":"Lazer"}]', :'proposta') as q1 \gset
select pg_temp.checar((select nome from public.planejamento where id = :'proposta') = 'Proposta da Bia — dezembro', 'atualizar a proposta renomeia o plano junto');
select public.retirar_sugestao(:'q1');
select pg_temp.checar((select count(*) from public.planejamento where id = :'proposta') = 0, 'retirar a única versão da proposta leva o plano junto');

select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Proposta da Bia',
  '[{"tipo":"sai","rotulo":"Lazer","valor":200,"categoria":"Lazer"}]') as q2 \gset
select planejamento_id as proposta from public.planejamento_versao where id = :'q2' \gset

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select pg_temp.erro(format($$select public.ativar_planejamento(%L)$$, :'proposta'), 'proposta não aceita não pode ser o ativo');
select pg_temp.erro(format($$select public.retirar_sugestao(%L)$$, :'q2'), 'A não "retira" a sugestão de B (decide)');
select public.decidir_sugestao(:'q2', true);
select public.ativar_planejamento(:'proposta');
select pg_temp.checar(pg_temp.vigente(:'proposta') = '1:Proposta da Bia:Lazer=200.00'
  and (select ativo from public.planejamento where id = :'proposta'), 'aceita, a proposta vira a v1 e pode ser ativada');
select public.ativar_planejamento(:'plano');
select pg_temp.checar((select count(*) from public.planejamento where ativo) = 1 and (select ativo from public.planejamento where id = :'plano'), 'só um ativo: trocar desliga o outro');

-- ---------- Proposta recusada é descartada ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'Proposta descartável', '[{"tipo":"sai","rotulo":"X","valor":1}]') as q3 \gset
select planejamento_id as descartavel from public.planejamento_versao where id = :'q3' \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.decidir_sugestao(:'q3', false);
select pg_temp.checar((select count(*) from public.planejamento where id = :'descartavel') = 0, 'proposta recusada: o plano é descartado, sem ficar órfão');

-- ---------- B duplica: vira proposta ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select public.duplicar_planejamento(:'plano', 'Cópia da Bia') as copia \gset
select pg_temp.checar(pg_temp.vigente(:'copia') is null
  and (select count(*) from public.planejamento_versao v join public.planejamento_linha l on l.versao_id = v.id where v.planejamento_id = :'copia' and v.estado = 'sugerida') = 2, 'a cópia de B é uma proposta com as linhas da vigente');

-- ---------- A revoga a permissão: a sugestão pendente continua para A ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
delete from public.financas_compartilhamento where escopo = 'planejar';

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento) = 0 and (select count(*) from public.planejamento_versao) = 0, 'revogado, B não vê mais nada');
select pg_temp.erro(format($$select public.salvar_planejamento('aaaaaaaa-0000-0000-0000-000000000001', 'x', '[]', %L, null)$$, :'plano'), 'revogado, B não sugere mais');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select pg_temp.checar((select count(*) from public.planejamento_versao where planejamento_id = :'copia' and estado = 'sugerida') = 1, 'A ainda vê e pode decidir a sugestão pendente');

-- ---------- Apagar a conta de B e o plano ----------
reset role;
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.checar((select autor_id from public.planejamento_versao where id = :'s2') is null
  and pg_temp.vigente(:'plano') like '4:%', 'apagar a conta de B passa; as versões ficam, sem autor');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
delete from public.planejamento where id = :'plano';
select pg_temp.checar((select count(*) from public.planejamento_versao where planejamento_id = :'plano') = 0, 'o dono apaga o plano e as versões vão junto');

select 'planejamentos_versionados_rls: tudo certo' as resultado;

rollback;
