/**
 * O calendário de Orçamentos: o que põe cor e marca em cada dia do mês.
 *
 * O gasto do dia vem dos itens da conta única, e a soma dos dias é o gasto do mês
 * (`diaDoItem` traz para dentro o que tem data de fora). As marcas são o que ainda
 * vem ou o que tem data certa: conta fixa, compra prevista, fatura, salário.
 */
import { partesDaData, primeiroDoMes, ultimoDiaDoMes, paraIso } from '@/lib/datas'
import { diaDoItem, diaNaCompetencia } from '~/lib/conta-do-mes'
import type { ContaDoMes, ItemNaVisao } from '~/lib/conta-do-mes'

export type TipoDeMarca = 'fixa' | 'prevista' | 'simulando' | 'fecha' | 'vence' | 'salario'

export interface MarcaDoDia {
  chave: string
  tipo: TipoDeMarca
  data: string
  titulo: string
  valor: number | null
  /** Para corrigir uma conta fixa detectada errado. Com `recorrenteId`, foi a pessoa que ensinou. */
  fixa?: { spaceId: string | null, assinatura: string, descricao: string, recorrenteId?: string }
}

export interface DiaDoCalendario {
  data: string
  dia: number
  gasto: number
  /** De 0 a 1, contra o dia mais caro do mês: é a força da cor. */
  intensidade: number
  itens: ItemNaVisao[]
  marcas: MarcaDoDia[]
}

/**
 * Os dias de uma competência. A intensidade usa a raiz do valor: um aluguel no dia
 * 10 não pode apagar a diferença entre um dia de R$ 50 e um de R$ 300.
 */
export function diasDoMes(competencia: string, itens: ReadonlyArray<ItemNaVisao>, marcas: ReadonlyArray<MarcaDoDia>): DiaDoCalendario[] {
  const { ano, mes } = partesDaData(competencia)
  const quantos = partesDaData(ultimoDiaDoMes(competencia)).dia
  const dias = Array.from({ length: quantos }, (_, i): DiaDoCalendario => ({
    data: paraIso(ano, mes, i + 1), dia: i + 1, gasto: 0, intensidade: 0, itens: [], marcas: [],
  }))
  for (const i of itens) dias[partesDaData(diaDoItem(i)).dia - 1]!.itens.push(i)
  for (const m of marcas) {
    if (primeiroDoMes(m.data) === competencia) dias[partesDaData(m.data).dia - 1]!.marcas.push(m)
  }
  for (const d of dias) {
    d.gasto = Math.round(d.itens.reduce((s, i) => s + i.peso, 0) * 100) / 100
    d.itens.sort((a, b) => b.peso - a.peso)
  }
  const maior = Math.max(...dias.map(d => d.gasto), 0)
  for (const d of dias) d.intensidade = maior > 0 && d.gasto > 0 ? Math.sqrt(d.gasto / maior) : 0
  return dias
}

/**
 * Onde a compra prevista aparece no mês: no dia sugerido, que pode cair antes do dia 1
 * (a fatura do mês abre no fim do anterior); nas parcelas seguintes, no mesmo dia. Nunca
 * num dia que já passou: ela ainda não aconteceu.
 */
export function diaDaPrevista(p: { competencia: string, data: string | null }, competencia: string, hoje: string): string {
  const dia = !p.data
    ? competencia
    : p.competencia === competencia
      ? diaDoItem({ data: p.data, competencia })
      : diaNaCompetencia(competencia, partesDaData(p.data).dia)
  return primeiroDoMes(hoje) === competencia && dia < hoje ? hoje : dia
}

/** As marcas que saem da própria conta: as fixas que faltam e as compras previstas. */
export function marcasDaConta(conta: Pick<ContaDoMes, 'competencia' | 'fixasQueFaltam' | 'previstas'>, hoje: string): MarcaDoDia[] {
  return [
    ...conta.fixasQueFaltam.map((f): MarcaDoDia => ({
      chave: `fixa:${f.recorrenteId ?? `${f.spaceId}:${f.assinatura}`}`,
      tipo: 'fixa',
      data: f.data,
      titulo: f.descricao,
      valor: f.peso,
      fixa: { spaceId: f.spaceId, assinatura: f.assinatura, descricao: f.descricao, recorrenteId: f.recorrenteId },
    })),
    ...conta.previstas.map((p): MarcaDoDia => ({
      chave: `prevista:${p.id}`,
      tipo: 'prevista',
      data: diaDaPrevista(p, conta.competencia, hoje),
      titulo: p.descricao,
      valor: p.peso,
    })),
  ]
}

export interface CartaoNoCalendario {
  id: string
  nome: string
  ciclo: { fechamento: string, vencimento: string | null }
  faturaAberta: number
  faturas: ReadonlyArray<{ vencimento: string, fechamento: string | null, total: number }>
}

/**
 * Quando cada fatura fecha e vence naquele mês do calendário. A que o banco já
 * fechou tem a data dela; as outras repetem o dia do ciclo.
 */
export function marcasDasFaturas(competencia: string, cartoes: ReadonlyArray<CartaoNoCalendario>): MarcaDoDia[] {
  const noMes = (d: string | null) => !!d && primeiroDoMes(d) === competencia
  return cartoes.flatMap((c) => {
    const fechou = c.faturas.find(f => noMes(f.fechamento))
    const venceu = c.faturas.find(f => noMes(f.vencimento))
    const fecha = fechou?.fechamento ?? diaNaCompetencia(competencia, partesDaData(c.ciclo.fechamento).dia)
    const vence = venceu?.vencimento
      ?? (c.ciclo.vencimento ? diaNaCompetencia(competencia, partesDaData(c.ciclo.vencimento).dia) : null)
    const marcas: MarcaDoDia[] = [{ chave: `fecha:${c.id}`, tipo: 'fecha', data: fecha, titulo: `${c.nome} fecha`, valor: null }]
    if (vence) {
      const valor = venceu?.total ?? (noMes(c.ciclo.vencimento) ? c.faturaAberta : null)
      marcas.push({ chave: `vence:${c.id}`, tipo: 'vence', data: vence, titulo: `${c.nome} vence`, valor })
    }
    return marcas
  })
}
