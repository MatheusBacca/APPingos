/**
 * As compras que vêm todo mês (`compra_recorrente`): o que a pessoa ensinou a esperar.
 *
 * Quem lança, desfaz e dá por cancelada é o banco de dados (20261231200000); aqui fica
 * o que o app e a sincronização calculam igual: como cada uma pesa na conta do mês e
 * que lançamentos da caixa são dela.
 */
import { chaveDoEstabelecimento } from './estabelecimentos.ts'
import { assinaturaDe, distanciaDeDias, fracaoDaPessoa } from './conta-do-mes.ts'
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

type Linha = Pick<TransacaoParaConta, 'descricao' | 'estabelecimento_nome' | 'sentido' | 'valor' | 'parcelas_total'>
type Ensinada = Pick<RecorrenteLida, 'id' | 'chave' | 'valor'>

/**
 * De qual conta de todo mês é esta linha do extrato: a mesma loja e um valor da mesma
 * ordem (entre a metade e o dobro — acima disso é outra compra, ou outra assinatura).
 * Com duas na mesma loja ("APPLE.COM/BILL"), a de valor mais próximo.
 */
export function recorrenteDaLinha<R extends Ensinada>(linha: Linha, minhas: ReadonlyArray<R>): R | null {
  if (linha.sentido !== 'saida' || (linha.parcelas_total ?? 1) > 1) return null
  const daLoja = (texto: string) => {
    const chave = chaveDoEstabelecimento(texto)
    return minhas.filter(r => r.chave === chave)
  }
  let candidatas = daLoja(linha.descricao)
  if (!candidatas.length && linha.estabelecimento_nome) candidatas = daLoja(linha.estabelecimento_nome)
  const valor = Number(linha.valor)
  const distancia = (r: R) => Math.abs(Number(r.valor) - valor)
  return candidatas
    .filter(r => valor >= Number(r.valor) / 2 && valor <= Number(r.valor) * 2)
    .sort((a, b) => distancia(a) - distancia(b) || a.id.localeCompare(b.id))[0] ?? null
}

export function agruparPorRecorrente<T extends Linha>(linhas: ReadonlyArray<T>, minhas: ReadonlyArray<Ensinada>): Map<string, T[]> {
  const grupos = new Map<string, T[]>()
  if (!minhas.length) return grupos
  for (const linha of linhas) {
    const r = recorrenteDaLinha(linha, minhas)
    if (r) grupos.set(r.id, [...(grupos.get(r.id) ?? []), linha])
  }
  return grupos
}

/**
 * Marca o que está na caixa e é cobrança de uma conta de todo mês (as antigas, de antes
 * de ensinar, e a que mudou de preço). Continuam no gasto do mês em que estão, mas não
 * viram outra conta fixa com o nome do banco nem gasto do dia a dia. Uma por mês, a de
 * valor mais próximo, e nenhuma no mês em que ela já veio: outra compra na mesma loja é
 * gasto comum. Com preço bem diferente (mais de 20%), só perto do dia dela. Só as minhas:
 * a caixa é da pessoa. `itens` leva também as compras, que dizem em que mês ela já veio.
 */
export function marcarRecorrentes(
  itens: ReadonlyArray<ItemDaConta>,
  caixa: ReadonlyArray<Linha & { id: string }>,
  recorrentes: ReadonlyArray<RecorrenteLida>,
  eu: string | null,
): ItemDaConta[] {
  const minhas = new Map(recorrentes.filter(r => r.user_id === eu).map(r => [r.id, r]))
  const daLinha = new Map<string, RecorrenteLida>()
  for (const [id, linhas] of agruparPorRecorrente(caixa, [...minhas.values()])) {
    for (const l of linhas) daLinha.set(l.id, minhas.get(id)!)
  }

  const jaVeio = new Set(itens.filter(i => i.origem === 'compra' && i.recorrenteId).map(i => `${i.recorrenteId}|${i.data.slice(0, 7)}`))
  const melhor = new Map<string, { chave: string, distancia: number }>()
  for (const i of itens) {
    const r = i.origem === 'caixa' && i.parcelas === 1 ? daLinha.get(i.id) : undefined
    if (!r) continue
    const mes = `${r.id}|${i.data.slice(0, 7)}`
    const distancia = Math.abs(i.valor - Number(r.valor))
    const longeDoDia = distanciaDeDias(Number(i.data.slice(8, 10)), Number(r.ultima_data.slice(8, 10))) > 6
    if (jaVeio.has(mes) || (distancia > Number(r.valor) * 0.2 && longeDoDia)) continue
    const atual = melhor.get(mes)
    if (!atual || distancia < atual.distancia) melhor.set(mes, { chave: i.chave, distancia })
  }
  const marcadas = new Map([...melhor].map(([mes, m]) => [m.chave, mes.split('|')[0]!]))
  return itens.map(i => (marcadas.has(i.chave) ? { ...i, recorrenteId: marcadas.get(i.chave)! } : i))
}
