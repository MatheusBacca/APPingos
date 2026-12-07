-- APPingos 1.21.0 — Cada lugar com o nome que você der
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.21.0',
  'Cada lugar com o nome que você der',
  'Em Orçamentos, as regras aprendidas guardam um nome seu para o estabelecimento: digite na descrição ao classificar, ou toque no lápis em Regras aprendidas, e as próximas compras de lá já chegam com esse nome — o açougue do extrato vira o Frigo Life.'
);
