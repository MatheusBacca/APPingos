-- APPingos 1.24.0 — Sua fatura do mês em destaque
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.24.0',
  'Sua fatura do mês em destaque',
  'Em Orçamentos, "Meu mês" abre com a sua parte nas faturas do mês, igual no gráfico e na lista de cartões. Pix e transferências ficam à parte, e o total continua comparado com o planejamento.'
);
