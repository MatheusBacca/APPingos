/**
 * As compras que vêm todo mês (`compra_recorrente`): o que a pessoa ensinou a esperar.
 *
 * Quem lança, desfaz e dá por cancelada é o banco de dados (20261231200000); aqui fica
 * o que o app e a sincronização calculam igual: como cada uma pesa na conta do mês e
 * que lançamentos da caixa são dela.
 */
import { agruparPorRegra } from './estabelecimentos.ts'
import { assinaturaDe, fracaoDaPessoa } from './conta-do-mes.ts'
import type { ItemDaConta, RecorrenteNaConta, TransacaoParaConta } from './conta-do-mes.ts'

/** A linha de `compra_recorrente`, como as duas pontas a leem. */
export interface RecorrenteLida {
  id: string
  space_id: string
  user_id: string
  chave: string
  descricao: string
  valor: number
  divisao: Array<{ user_id: string, peso: number }>
  ultima_data: string
  ultima_competencia: string
  vista_em: string
  cancelada_em: string | null
}

export const COLUNAS_DA_RECORRENTE
  = 'id, space_id, user_id, chave, descricao, valor, divisao, ultima_data, ultima_competencia, vista_em, cancelada_em'

export function recorrenteNaConta(r: RecorrenteLida, eu: string | null): RecorrenteNaConta {
  return {
    id: r.id,
    spaceId: r.space_id,
    assinatura: assinaturaDe(r.descricao),
    descricao: r.descricao,
    valor: Number(r.valor),
    minhaFracao: fracaoDaPessoa(r.divisao, eu),
    dia: Number(r.ultima_data.slice(8, 10)),
    veioAte: r.ultima_competencia,
    cancelada: !!r.cancelada_em,
  }
}

/**
 * Marca o que está na caixa e é cobrança de uma conta de todo mês (as antigas, de antes
 * de ensinar). Continuam no gasto do mês em que estão, mas não viram outra conta fixa
 * com o nome do banco nem gasto do dia a dia. Só as minhas: a caixa é da pessoa.
 */
export function marcarRecorrentes(
  itens: ReadonlyArray<ItemDaConta>,
  caixa: ReadonlyArray<Pick<TransacaoParaConta, 'id' | 'descricao' | 'estabelecimento_nome' | 'sentido'>>,
  recorrentes: ReadonlyArray<RecorrenteLida>,
  eu: string | null,
): ItemDaConta[] {
  const minhas = recorrentes.filter(r => r.user_id === eu)
  const deQuem = new Map<string, string>()
  for (const [id, linhas] of agruparPorRegra([...caixa], minhas)) {
    for (const l of linhas) deQuem.set(l.id, id)
  }
  return itens.map(i => (i.origem === 'caixa' && deQuem.has(i.id) ? { ...i, recorrenteId: deQuem.get(i.id)! } : i))
}
