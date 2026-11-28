-- APPingos 1.18.0 — O banco avisa o que chegou
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.18.0',
  'O banco avisa o que chegou',
  'Um aviso no sino quando a sincronização com o Open Finance traz lançamentos novos, uma tela com o que cada sincronização trouxe e, em cada banco, quando ele atualizou, quando o APPingos sincronizou e o último lançamento.'
);
