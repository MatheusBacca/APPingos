-- APPingos 1.20.1 — As compras do cartão no mês certo
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.20.1',
  'As compras do cartão no mês certo',
  'O que entra pelo cartão agora cai no mês do ciclo da fatura — a que fecha no começo de dezembro é o acerto de novembro — e as compras que ficavam presas como pendentes voltam a aparecer na caixa de entrada.'
);
