-- APPingos 1.22.0 — Confirme a compra antes do banco
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.22.0',
  'Confirme a compra antes do banco',
  'As compras pendentes do cartão já podem ser divididas na Caixa de entrada. Quando o banco confirmar, o app liga sozinho, sem duplicar.'
);
