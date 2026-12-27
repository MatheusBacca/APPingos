/**
 * Do interesse à compra prevista: quanto custa, como se paga e em que dia vale a
 * pena comprar. A conta de "cabe ou não" é de `simularCompra` (`~/lib/conta-do-mes`).
 */
import { paraIso, partesDaData, primeiroDoMes, somarDias, somarMeses, ultimoDiaDoMes } from '@/lib/datas'
import type { Agrupamento } from '~/types/interesse'
import { agrupamentoDoInteresse, precoEfetivo, somaDoAgrupamento, totalParcelado } from '~/types/interesse'

export interface FormaDePagar {
  valor: number
  parcelas: number
}

/**
 * Como a loja vende: à vista e, se todos os produtos parcelam no mesmo número de
 * vezes, parcelado — pelo total das parcelas, que costuma ser maior.
 */
export function formasDePagar(agrupamentos: Agrupamento[]): FormaDePagar[] {
  const g = agrupamentoDoInteresse(agrupamentos)
  const aVista = g ? somaDoAgrupamento(g) : null
  if (!g || !aVista) return []
  const formas: FormaDePagar[] = [{ valor: centavos(aVista), parcelas: 1 }]
  const vezes = g.produtos[0]?.parcelas ?? 0
  if (vezes > 1 && g.produtos.every(p => p.parcelas === vezes && precoEfetivo(p) !== null && totalParcelado(p) !== null)) {
    formas.push({ valor: centavos(g.produtos.reduce((s, p) => s + totalParcelado(p)!, 0)), parcelas: vezes })
  }
  return formas
}

/**
 * O preço de hoje para a forma em que foi previsto, ou `null` se não há com o que
 * comparar: um número de parcelas que a loja não anuncia foi digitado pela pessoa.
 */
export function precoAgora(agrupamentos: Agrupamento[], parcelas: number): number | null {
  return formasDePagar(agrupamentos).find(f => f.parcelas === parcelas)?.valor ?? null
}

export interface MelhorDia {
  data: string
  cartao: string
  vencimento: string | null
}

/**
 * O dia seguinte ao fechamento da fatura: a compra entra na fatura daquele mês e é
 * o maior prazo até pagar. Se ele já passou e a fatura ainda está aberta, é hoje.
 * Entre os cartões, o que dá mais prazo.
 *
 * O mês da fatura é o anterior ao do vencimento, como em todo o módulo.
 */
export function melhorDiaDeCompra(
  competencia: string,
  cartoes: ReadonlyArray<{ nome: string, ciclo: { fechamento: string, vencimento: string | null } }>,
  hoje: string,
): MelhorDia | null {
  const opcoes = cartoes.flatMap(({ nome, ciclo }) => {
    if (!ciclo.vencimento) return []
    const passo = mesesEntre(somarMeses(primeiroDoMes(ciclo.vencimento), -1), competencia)
    const repetir = (iso: string, n: number) => noDia(somarMeses(primeiroDoMes(iso), n), partesDaData(iso).dia)
    const fecha = repetir(ciclo.fechamento, passo)
    const abre = somarDias(repetir(ciclo.fechamento, passo - 1), 1)
    if (fecha < hoje) return []
    const data = abre > hoje ? abre : hoje
    const vencimento = repetir(ciclo.vencimento, passo)
    return [{ data, cartao: nome, vencimento, prazo: Date.parse(vencimento) - Date.parse(data) }]
  })
  const melhor = opcoes.sort((a, b) => b.prazo - a.prazo)[0]
  return melhor ? { data: melhor.data, cartao: melhor.cartao, vencimento: melhor.vencimento } : null
}

const centavos = (v: number) => Math.round(v * 100) / 100

function mesesEntre(de: string, ate: string): number {
  const a = partesDaData(de)
  const b = partesDaData(ate)
  return (b.ano - a.ano) * 12 + b.mes - a.mes
}

function noDia(mes: string, dia: number): string {
  const { ano, mes: m } = partesDaData(mes)
  return paraIso(ano, m, Math.min(dia, partesDaData(ultimoDiaDoMes(mes)).dia))
}
