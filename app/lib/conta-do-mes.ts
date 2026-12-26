/**
 * A conta do mês, do ponto de vista do app.
 *
 * O conteúdo está em `supabase/functions/_shared/conta-do-mes.ts`, fora de `app/`
 * porque o aviso "o mês piorou" nasce numa Edge Function e faz a mesma conta.
 * Mesmo arranjo de `~/lib/importacao-bancaria`.
 */
export * from '../../supabase/functions/_shared/conta-do-mes'
