-- ============================================================================
-- Verificação do aviso de que o mês piorou. Transação com ROLLBACK.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -v ON_ERROR_STOP=1 -f supabase/verificacoes/aviso_do_selo.sql
-- ============================================================================

begin;
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@t.test', '{"nome":"Ana"}', 'authenticated', 'authenticated');

create function pg_temp.selo(p_selo text, p_avisa boolean, p_msg text) returns void language plpgsql as $$
begin
  if public.avisar_selo_piorou('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', p_selo) is distinct from p_avisa then
    raise exception 'FALHOU: %', p_msg;
  end if;
  raise notice 'ok — %', p_msg;
end $$;

select pg_temp.selo('bem', false, 'a primeira leitura do mês não avisa');
select pg_temp.selo('bem', false, 'igual não avisa');
select pg_temp.selo('atencao', true, 'de Bem para Atenção avisa');
select pg_temp.selo('bem', false, 'melhorar não avisa');
select pg_temp.selo('atencao', false, 'voltar ao que já foi avisado não repete');
select pg_temp.selo('mal', true, 'piorar de novo avisa');
insert into public.notificacao_preferencia (user_id, tipo, ativo) values ('aaaaaaaa-0000-0000-0000-000000000001', 'mes_piorou', false);
update public.selo_do_mes set selo = 'bem' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.selo('mal', false, 'quem desligou não recebe');

do $$
begin
  if (select count(*) from public.notificacao where tipo = 'mes_piorou' and user_id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 2 then
    raise exception 'FALHOU: eram dois avisos';
  end if;
  raise notice 'ok — dois avisos gravados, um por piora';
end $$;

set local role authenticated;
do $$
begin
  perform public.avisar_selo_piorou('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', 'mal');
  raise exception 'FALHOU: logado chamou';
exception when insufficient_privilege then raise notice 'ok — ninguém logado fabrica o aviso';
end $$;
rollback;
