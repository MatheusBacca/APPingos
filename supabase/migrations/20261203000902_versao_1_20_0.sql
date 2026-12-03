-- APPingos 1.20.0 — Quanto do mês foi seu
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.20.0',
  'Quanto do mês foi seu',
  'Em Orçamentos, o mês escolhido vale para todas as telas do módulo. No Chico Moedas, gráficos e tabelas mostram a sua parte na cor do tema e a dos outros em cinza, e a tabela por mês acompanha o ano do filtro.'
);
