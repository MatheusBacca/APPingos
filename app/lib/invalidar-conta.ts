/**
 * Tudo o que muda quando uma compra ou um lançamento muda: as gavetas, a caixa de
 * entrada, as faturas, as compras previstas e os interesses que elas encerram.
 *
 * Uma função só porque cada tela lembrava de uma parte, e a que faltava deixava o mês
 * com o número antigo até um F5.
 */
import type { QueryClient } from '@tanstack/vue-query'

const CHAVES = [
  'space', 'caixa-de-entrada', 'caixa-de-entrada-contagem', 'cartoes', 'compras-previstas', 'compras-recorrentes', 'interesses', 'open-finance-novidades',
]

export function invalidarContaDoMes(queryClient: QueryClient) {
  return Promise.all(CHAVES.map(chave => queryClient.invalidateQueries({ queryKey: [chave] })))
}
