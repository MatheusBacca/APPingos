-- APPingos 1.19.0 — Finanças a dois
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.19.0',
  'Finanças a dois',
  'No espaço do casal, cada um escolhe o que mostra ao outro (contas, extrato, cartões, investimentos, gastos e salário) e pode deixá-lo montar planejamentos por você. As sugestões dele viram versões que você aceita ou recusa, e o Planejamento mostra lado a lado o seu mês, o do espaço e o dele.'
);
