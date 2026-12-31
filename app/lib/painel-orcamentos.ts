/**
 * O que as telas de Orçamentos dividem e não é da conta do mês: o mês na URL, o
 * acerto de vários espaços e as faixas do salário.
 *
 * Quanto se gastou e como o mês fecha é de `~/lib/conta-do-mes`, e de mais ninguém.
 */
import { somarDias } from '@/lib/datas'
import { saldoDoMes } from '~/types/orcamento'
import type { CompraDoMes } from '~/types/orcamento'

/**
 * Variação percentual ante o período anterior (0,25 = +25%).
 *
 * `null` sem anterior ou com anterior zero: "quanto por cento a mais que nada"
 * não tem resposta, e a tela mostra "—" em vez de "Infinity%".
 */
export function variacaoEntre(atual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined || anterior === 0) return null
  return (atual - anterior) / anterior
}

/**
 * A cor do banco servindo de cor de dado (barra, fatia), ou `null` quando ela
 * sumiria contra o cartão num dos temas: o preto do C6 no escuro, um branco no
 * claro. Com `null`, quem desenha usa `currentColor` — o texto atenuado, que
 * tem contraste nos dois temas.
 */
export function corDeDado(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = Number.parseInt(m[1]!, 16)
  const canal = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminancia = 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255)
  return luminancia < 0.02 || luminancia > 0.85 ? null : hex
}

const redondo = (n: number) => Math.round(n * 100) / 100

export interface SaldoNoEspaco {
  spaceId: string
  /** Positivo = te devem; negativo = você deve. */
  saldo: number
}

/**
 * O seu saldo no acerto do mês de cada espaço compartilhado — a mesma conta do
 * cartão "Acerto do mês" (`saldoDoMes` com os membros do espaço), só que em
 * todos os espaços de uma vez: é dinheiro que volta para você (ou sai de você)
 * junto com as faturas.
 *
 * A mesma régua do cartão: só espaço de DUAS pessoas (é onde existe "fulano
 * deve a beltrano"), com os membros de verdade (`membership`), não os que
 * aparecem nas compras. Fica de fora o pessoal e o espaço cujo mês já foi
 * marcado como acertado — aquele dinheiro já trocou de mãos.
 */
export function saldosNosAcertos(dados: {
  espacos: ReadonlyArray<{ id: string, tipo: string }>
  compras: ReadonlyMap<string, CompraDoMes[]>
  acertados: ReadonlySet<string>
  membros: ReadonlyMap<string, string[]>
  eu: string | null
}): { total: number, porEspaco: SaldoNoEspaco[] } {
  if (!dados.eu) return { total: 0, porEspaco: [] }
  const porEspaco: SaldoNoEspaco[] = []
  for (const e of dados.espacos) {
    if (e.tipo === 'pessoal' || dados.acertados.has(e.id)) continue
    const membros = dados.membros.get(e.id) ?? []
    if (membros.length !== 2 || !membros.includes(dados.eu)) continue
    const compras = dados.compras.get(e.id) ?? []
    if (!compras.length) continue
    const meu = saldoDoMes(compras, membros).find(s => s.user_id === dados.eu)
    if (meu && meu.saldo !== 0) porEspaco.push({ spaceId: e.id, saldo: meu.saldo })
  }
  return { total: redondo(porEspaco.reduce((s, p) => s + p.saldo, 0)), porEspaco }
}

/**
 * Junta os acertos de mais de um mês (o aberto e o anterior ainda não pago — o
 * mesmo "Pendente" da lateral): por espaço, somando, e o total.
 */
export function somarAcertos(...meses: ReadonlyArray<{ total: number, porEspaco: SaldoNoEspaco[] }>): { total: number, porEspaco: SaldoNoEspaco[] } {
  const porEspaco = new Map<string, number>()
  for (const m of meses) {
    for (const p of m.porEspaco) porEspaco.set(p.spaceId, redondo((porEspaco.get(p.spaceId) ?? 0) + p.saldo))
  }
  const lista = [...porEspaco].filter(([, saldo]) => saldo !== 0).map(([spaceId, saldo]) => ({ spaceId, saldo }))
  return { total: redondo(lista.reduce((s, p) => s + p.saldo, 0)), porEspaco: lista }
}

/** "Hoje", "Ontem" ou "21/11" — a coluna estreita da data. */
export function quandoFoi(dia: string, hoje: string): string {
  if (dia === hoje) return 'Hoje'
  if (dia === somarDias(hoje, -1)) return 'Ontem'
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

/** "AAAA-MM" — o formato do `?mes=` que as telas de detalhe leem. */
export function mesNaUrl(competencia: string): string {
  return competencia.slice(0, 7)
}

/**
 * A competência que veio no `?mes=AAAA-MM`, ou `null` se não veio ou não é um mês.
 * É o que deixa o atalho do painel abrir a tela de detalhe no mesmo mês.
 */
export function competenciaDaUrl(valor: unknown): string | null {
  if (typeof valor !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(valor)) return null
  return `${valor}-01`
}

// ---- A barra "A pagar do salário" --------------------------------------------

/** As duas faixas da barra, como fração do salário (0,7 = 70%). */
export interface FaixasDoSalario {
  atencao: number
  alerta: number
}

/** O que vale enquanto a pessoa não ajusta nada — espelha o default da migration. */
export const FAIXAS_PADRAO: FaixasDoSalario = { atencao: 0.7, alerta: 1 }

/**
 * Confere as faixas digitadas em percentual (70, 100) e devolve a mensagem do
 * problema, ou `null` se servem. Espelha o CHECK `renda_faixas_validas`.
 */
export function problemaNasFaixas(atencaoPct: number, alertaPct: number): string | null {
  if (!Number.isFinite(atencaoPct) || !Number.isFinite(alertaPct)) return 'Preencha as duas faixas.'
  if (atencaoPct <= 0) return 'A faixa de atenção precisa ser maior que 0%.'
  if (alertaPct > 300) return 'A faixa de alerta vai até 300%.'
  if (atencaoPct >= alertaPct) return 'A faixa de atenção precisa ficar abaixo da de alerta.'
  return null
}
