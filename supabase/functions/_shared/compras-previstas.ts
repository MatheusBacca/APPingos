/**
 * "Esta compra é aquela que eu tinha previsto?"
 *
 * Usado dos dois lados: a leitura diária liga sozinha o que é certo, e a tela pergunta
 * o que é só parecido. Ligar errado encerra o interesse, então na dúvida não se liga.
 *
 *   CERTA  — valor quase igual (5%) E a loja ou o nome do interesse no lançamento, e só
 *            uma compra serve para a previsão, e só uma previsão para a compra.
 *   DÚVIDA — o nome bate com valor mais distante, o valor bate sem o nome, ou há mais
 *            de uma possível.
 *
 * Regra da pasta: ZERO imports de runtime.
 */
import type { ItemDaConta } from './conta-do-mes.ts'

export interface PrevistaParaLigar {
  id: string
  spaceId: string
  descricao: string
  valor: number
  /** O dia em que foi prevista: compra de antes disso não é ela. */
  criadaEm: string
  /** As lojas dos produtos do interesse. */
  lojas: string[]
  recusadas: string[]
}

/** A linha de `compra_prevista` com as lojas do interesse, como as duas pontas a leem. */
export interface PrevistaLida {
  id: string
  space_id: string
  descricao: string
  valor: number
  created_at: string
  recusadas: string[]
  interesse: { agrupamentos: ReadonlyArray<{ produtos: ReadonlyArray<{ loja: string | null }> }> } | null
}

/** `created_at` é UTC e o extrato tem a data de Brasília: às 22h, o dia já seria o seguinte. */
export function paraLigar(p: PrevistaLida): PrevistaParaLigar {
  return {
    id: p.id,
    spaceId: p.space_id,
    descricao: p.descricao,
    valor: Number(p.valor),
    criadaEm: new Date(Date.parse(p.created_at) - 3 * 60 * 60 * 1000).toISOString().slice(0, 10),
    lojas: (p.interesse?.agrupamentos ?? []).flatMap(g => g.produtos.flatMap(x => x.loja ?? [])),
    recusadas: p.recusadas,
  }
}

export interface Ligacao {
  previstaId: string
  item: ItemDaConta
  /** O valor inteiro da compra, não o da parcela. */
  total: number
}

const PERTO = 0.05
const PARECIDO = 0.15
/** Valor igual sem nome nenhum: só vale perguntar quando não é um valor qualquer. */
const IGUAL = 0.02
const MINIMO_SEM_NOME = 100

/** Palavras que qualquer loja tem. */
const GENERICAS = new Set([
  'loja', 'lojas', 'store', 'shop', 'comercio', 'comercial', 'online', 'brasil', 'ltda', 'casa', 'mercado', 'compra',
  'compras', 'pagamentos', 'novo', 'nova', 'para', 'com', 'paulo', 'lugares',
])

function palavras(texto: string): Set<string> {
  return new Set(
    texto.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase()
      .split(/[^a-z]+/).filter(p => p.length >= 4 && !GENERICAS.has(p)),
  )
}

const batem = (a: Set<string>, b: Set<string>) => [...a].some(p => b.has(p))

/** O que ainda dá para ligar e o que perguntar. `usadas`: compras já ligadas a outra previsão. */
export function ligacoesPossiveis(
  previstas: ReadonlyArray<PrevistaParaLigar>,
  itens: ReadonlyArray<ItemDaConta>,
  usadas: ReadonlySet<string> = new Set(),
): { certas: Ligacao[], duvidas: Ligacao[] } {
  const fortes: Ligacao[] = []
  const fracas: Ligacao[] = []

  for (const p of previstas) {
    const nomes = palavras([p.descricao, ...p.lojas].join(' '))
    for (const item of itens) {
      if (item.numero !== 1 || item.valor <= 0 || item.data < p.criadaEm || item.pendente || item.aplicacao) continue
      // A assinatura do mês não é a compra planejada, e a que entrou sozinha ainda pode sumir.
      if (item.recorrenteId) continue
      if (item.origem === 'compra' && (item.spaceId !== p.spaceId || usadas.has(item.id))) continue
      if (p.recusadas.includes(item.id)) continue

      const total = Math.round(item.valor * item.parcelas * 100) / 100
      const distancia = Math.abs(total - p.valor) / p.valor
      const nome = batem(nomes, palavras(`${item.assinatura} ${item.descricao}`))
      const ligacao = { previstaId: p.id, item, total }
      if (nome && distancia <= PERTO) fortes.push(ligacao)
      else if ((nome && distancia <= PARECIDO) || (distancia <= IGUAL && p.valor >= MINIMO_SEM_NOME)) fracas.push(ligacao)
    }
  }

  const unica = (l: Ligacao) =>
    fortes.filter(o => o.previstaId === l.previstaId).length === 1 && fortes.filter(o => o.item.id === l.item.id).length === 1
  const certas = fortes.filter(unica)
  const resolvidas = new Set(certas.flatMap(l => [l.previstaId, l.item.id]))
  const duvidas = [...fortes, ...fracas].filter(l => !resolvidas.has(l.previstaId) && !resolvidas.has(l.item.id))
  return { certas, duvidas }
}
