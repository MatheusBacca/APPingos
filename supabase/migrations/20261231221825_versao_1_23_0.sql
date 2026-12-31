-- APPingos 1.23.0 — Veja o mês antes de ele chegar
--
-- Gerada por `npm run release`. O anúncio acontece no `supabase db push`: uma
-- notificação para cada usuário, com este texto gravado como snapshot. Reaplicar
-- é inócuo — ver o índice em 20260813024604_notificacoes_versao.sql.
select public.anunciar_versao(
  '1.23.0',
  'Veja o mês antes de ele chegar',
  'A tela de Orçamentos mostra quanto o mês deve fechar, seu e do casal, com calendário e os próximos meses. E as contas de todo mês, como assinaturas, entram sozinhas quando o banco traz.'
);
