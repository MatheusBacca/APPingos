/**
 * As novidades do Open Finance: o que cada sincronização trouxe.
 *
 * A sincronização não deixa um registro próprio de cada rodada — e não precisa:
 * toda transação guarda `importada_em`, o instante em que entrou no app (o
 * upsert de um reimport não o reescreve). Uma rodada é então um punhado de
 * importações próximas no tempo; entre a rodada de hoje e a de ontem há um dia
 * inteiro de silêncio.
 *
 * O aviso do sino (`avisar_novidades_open_finance`) conta pela mesma coluna, e
 * por isso o número dele é o número desta tela.
 */

export type SituacaoDaNovidade =
  | 'na_caixa'
  | 'pendente'
  | 'compra'
  | 'ignorada'
  | 'renda'
  | 'aporte'
  | 'pagamento_fatura'
  | 'transferencia_propria'
  | 'valor_zero'

export interface LinhaDeNovidade {
  id: string
  conta_id: string
  /** "Nubank", "C6"… — já resolvido por `nomeDoBanco`. */
  banco: string
  /** O nome da conta como o banco a chama, ou o apelido que a pessoa deu. */
  conta: string
  tipo: 'conta' | 'cartao'
  cartao_final: string | null
  descricao: string
  valor: number
  sentido: 'saida' | 'entrada'
  data: string
  pendente: boolean
  destino: string | null
  motivo_exclusao: string | null
  parcela_numero: number | null
  parcelas_total: number | null
  importada_em: string
}

export interface ResumoDaRodada {
  /** O que conta para o aviso: tudo menos o que nasceu ignorado. */
  novas: number
  saidas: number
  entradas: number
  naCaixa: number
}

export interface GrupoDaConta {
  chave: string
  banco: string
  conta: string
  tipo: 'conta' | 'cartao'
  cartao_final: string | null
  linhas: LinhaDeNovidade[]
}

export interface Rodada {
  /** A primeira importação da rodada (ISO). */
  inicio: string
  /** A última importação da rodada (ISO). */
  fim: string
  resumo: ResumoDaRodada
  grupos: GrupoDaConta[]
}

/**
 * Duas importações a mais de 30 minutos uma da outra são rodadas diferentes.
 * A rodada do cron leva segundos; o botão "sincronizar agora" no mesmo dia
 * vira uma rodada à parte, que é o que ele é.
 */
export const INTERVALO_ENTRE_RODADAS_MS = 30 * 60 * 1000

/** Sem destino e já lançada pelo banco: é o que a caixa de entrada pede. */
export function situacaoDaNovidade(l: Pick<LinhaDeNovidade, 'destino' | 'motivo_exclusao' | 'pendente'>): SituacaoDaNovidade {
  if (l.motivo_exclusao === 'pagamento_fatura' || l.motivo_exclusao === 'transferencia_propria' || l.motivo_exclusao === 'valor_zero') {
    return l.motivo_exclusao
  }
  if (l.destino === 'compra' || l.destino === 'ignorada' || l.destino === 'renda' || l.destino === 'aporte') {
    return l.destino
  }
  return l.pendente ? 'pendente' : 'na_caixa'
}

export const ROTULO_DA_SITUACAO: Record<SituacaoDaNovidade, string> = {
  na_caixa: 'Na caixa',
  pendente: 'Pendente no banco',
  compra: 'Lançada',
  ignorada: 'Ignorada',
  renda: 'Renda',
  aporte: 'Aporte',
  pagamento_fatura: 'Pagamento de fatura',
  transferencia_propria: 'Entre suas contas',
  valor_zero: 'Valor zero',
}

/** O que nasceu ignorado na entrada não é novidade para ninguém — não conta. */
function contaComoNovidade(l: LinhaDeNovidade): boolean {
  return !l.motivo_exclusao
}

export function resumoDe(linhas: LinhaDeNovidade[]): ResumoDaRodada {
  const contadas = linhas.filter(contaComoNovidade)
  const soma = (sentido: 'saida' | 'entrada') =>
    Math.round(contadas.filter(l => l.sentido === sentido).reduce((t, l) => t + l.valor, 0) * 100) / 100
  return {
    novas: contadas.length,
    saidas: soma('saida'),
    entradas: soma('entrada'),
    naCaixa: contadas.filter(l => !l.destino).length,
  }
}

/**
 * Uma conta por grupo, e um cartão por final dentro dela: no Nubank o físico e
 * os virtuais vêm misturados na mesma conta, e é pelo final que a pessoa sabe
 * de qual cartão veio. Ordem: contas pelo nome, lançamentos do mais recente.
 */
export function agruparPorConta(linhas: LinhaDeNovidade[]): GrupoDaConta[] {
  const grupos = new Map<string, GrupoDaConta>()
  for (const l of linhas) {
    const chave = `${l.conta_id}:${l.cartao_final ?? ''}`
    let g = grupos.get(chave)
    if (!g) {
      g = { chave, banco: l.banco, conta: l.conta, tipo: l.tipo, cartao_final: l.cartao_final, linhas: [] }
      grupos.set(chave, g)
    }
    g.linhas.push(l)
  }
  const lista = [...grupos.values()]
  for (const g of lista) {
    g.linhas.sort((a, b) => b.data.localeCompare(a.data) || a.descricao.localeCompare(b.descricao))
  }
  return lista.sort((a, b) =>
    `${a.banco} ${a.conta}`.localeCompare(`${b.banco} ${b.conta}`)
    || (a.cartao_final ?? '').localeCompare(b.cartao_final ?? ''),
  )
}

/** As rodadas, da mais recente para a mais antiga. */
export function agruparEmRodadas(
  linhas: LinhaDeNovidade[],
  intervaloMs: number = INTERVALO_ENTRE_RODADAS_MS,
): Rodada[] {
  const ordenadas = [...linhas].sort((a, b) => Date.parse(a.importada_em) - Date.parse(b.importada_em))
  const lotes: LinhaDeNovidade[][] = []
  let anterior = Number.NEGATIVE_INFINITY

  for (const l of ordenadas) {
    const t = Date.parse(l.importada_em)
    if (!lotes.length || t - anterior > intervaloMs) lotes.push([])
    lotes[lotes.length - 1]!.push(l)
    anterior = t
  }

  return lotes.reverse().map(lote => ({
    inicio: lote[0]!.importada_em,
    fim: lote[lote.length - 1]!.importada_em,
    resumo: resumoDe(lote),
    grupos: agruparPorConta(lote),
  }))
}

/**
 * A rodada que o aviso do sino aponta. O aviso guarda o instante em que a rodada
 * COMEÇOU (antes das chamadas à Pluggy), e a primeira importação vem segundos
 * depois: vale a primeira rodada que começa a partir dali, dentro do intervalo.
 * Uma folga de um minuto para trás cobre relógio da função e do banco fora de
 * passo.
 */
export function rodadaDoAviso(
  rodadas: Rodada[],
  desde: string | null | undefined,
  intervaloMs: number = INTERVALO_ENTRE_RODADAS_MS,
): Rodada | null {
  if (!desde) return null
  const t = Date.parse(desde)
  if (!Number.isFinite(t)) return null
  const candidatas = rodadas
    .filter((r) => {
      const inicio = Date.parse(r.inicio)
      return inicio >= t - 60_000 && inicio - t <= intervaloMs
    })
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))
  return candidatas[0] ?? null
}

/**
 * A última sincronização trouxe algo? Responde a pergunta "chegou o que eu
 * esperava?" no topo da tela: se a conexão sincronizou DEPOIS da última
 * importação, a rodada mais recente não trouxe nada — o banco ainda não mandou.
 */
export function ultimaSemNovidade(
  ultimaSincronizacao: string | null,
  rodadas: Rodada[],
  intervaloMs: number = INTERVALO_ENTRE_RODADAS_MS,
): boolean {
  if (!ultimaSincronizacao) return false
  const sinc = Date.parse(ultimaSincronizacao)
  if (!Number.isFinite(sinc)) return false
  // Rodada só com o que nasceu ignorado (um pagamento de fatura) não é novidade.
  const ultima = rodadas.find(r => r.resumo.novas > 0)
  if (!ultima) return true
  return sinc - Date.parse(ultima.fim) > intervaloMs
}
