/**
 * Finanças compartilhadas e planejamentos — o domínio, sem banco.
 *
 * Schema, RLS e o portão de leitura em
 * supabase/migrations/20261128200000_financas_compartilhadas.sql. Em resumo:
 *
 *   - cada pessoa abre, por espaço e por categoria, o que o outro membro pode ver
 *     das finanças DELA (o salário continua em `renda_compartilhamento`);
 *   - o outro lê só pelas funções `financas_*_de(dono)` — as tabelas bancárias
 *     continuam só do dono;
 *   - com "planejar", o outro vê os planejamentos do dono, cria e duplica; edita
 *     só os que escreveu; só o dono escolhe o ativo.
 */
import { normalizarCategoria } from '~/types/orcamento'

export type EscopoFinancas = 'salario' | 'contas' | 'extrato' | 'cartoes' | 'investimentos' | 'gastos' | 'planejar'

export interface DescricaoDoEscopo {
  escopo: EscopoFinancas
  rotulo: string
  /** O que o OUTRO passa a ver — é a frase que a pessoa lê antes de abrir. */
  descricao: string
}

/** Na ordem em que a tela mostra: do mais leve ao que dá escrita. */
export const ESCOPOS: readonly DescricaoDoEscopo[] = [
  { escopo: 'salario', rotulo: 'Salário e faixas', descricao: 'O valor líquido, o dia em que cai e as faixas de alerta.' },
  { escopo: 'gastos', rotulo: 'Gastos do Pessoal', descricao: 'As compras do seu espaço Pessoal no mês, por categoria, e o que você guardou nas metas pessoais.' },
  { escopo: 'contas', rotulo: 'Contas e saldos', descricao: 'As contas e cartões conectados pelo Open Finance, com saldo e limite.' },
  { escopo: 'extrato', rotulo: 'Extrato do banco', descricao: 'As entradas e saídas que o Open Finance trouxe.' },
  { escopo: 'cartoes', rotulo: 'Faturas dos cartões', descricao: 'As faturas dos últimos seis meses: vencimento, total e mínimo.' },
  { escopo: 'investimentos', rotulo: 'Investimentos e empréstimos', descricao: 'Saldo e rendimento dos investimentos, e os empréstimos contratados.' },
  { escopo: 'planejar', rotulo: 'Planejar por mim', descricao: 'Ver os seus planejamentos e criar ou duplicar planos para você. Só você escolhe qual fica ativo.' },
]

export function rotuloDoEscopo(escopo: string): string {
  return ESCOPOS.find(e => e.escopo === escopo)?.rotulo ?? escopo
}

// ---- Planejamentos --------------------------------------------------------------

export type TipoDaLinha = 'entra' | 'sai' | 'guardar'

export const TIPO_DA_LINHA_ROTULO: Record<TipoDaLinha, string> = {
  entra: 'Entra',
  sai: 'Sai',
  guardar: 'Guardar',
}

export interface LinhaDoPlano {
  id?: string
  tipo: TipoDaLinha
  rotulo: string
  valor: number
  categoria: string | null
  ordem?: number
}

export interface Plano {
  id: string
  user_id: string
  criado_por: string | null
  nome: string
  ativo: boolean
  duplicado_de: string | null
  created_at: string
  updated_at: string
  linhas: LinhaDoPlano[]
}

const centavos = (v: number) => Math.round(v * 100) / 100

/** O problema de uma linha, em português, ou `null` se ela pode ser gravada. Espelha os CHECKs. */
export function problemaNaLinha(l: Pick<LinhaDoPlano, 'rotulo' | 'valor'>): string | null {
  if (!l.rotulo.trim()) return 'Dê um nome à linha.'
  if (l.rotulo.trim().length > 80) return 'Nome com até 80 letras.'
  if (!Number.isFinite(l.valor) || l.valor <= 0) return 'O valor tem de ser maior que zero.'
  return null
}

/** Os totais do que o plano prevê. A sobra é o que fica sem destino — negativa, o plano não fecha. */
export function totaisDoPlano(linhas: ReadonlyArray<Pick<LinhaDoPlano, 'tipo' | 'valor'>>) {
  const soma = (t: TipoDaLinha) => centavos(linhas.filter(l => l.tipo === t).reduce((s, l) => s + l.valor, 0))
  const entra = soma('entra')
  const sai = soma('sai')
  const guardar = soma('guardar')
  return { entra, sai, guardar, sobra: centavos(entra - sai - guardar) }
}

/**
 * O que aconteceu no mês, do lado de quem o plano é. Cada parte é `null` quando
 * não se sabe — o próprio mês sem salário cadastrado, ou o outro que não abriu
 * aquela categoria. `null` não é zero: a tela diz "não compartilhado", e não
 * "você não gastou nada".
 */
export interface RealizadoDoMes {
  salario: number | null
  /**
   * O que saiu do salário para os espaços compartilhados (a contribuição), como
   * o "Meu mês" desconta. Entra no "Sai" realizado. Do outro, `null`: a
   * contribuição dele não passa pelo portão.
   */
  contribuicoes?: number | null
  gastos: ReadonlyArray<{ categoria: string | null, valor: number }> | null
  aportes: number | null
}

export interface LinhaComparada extends LinhaDoPlano {
  /** Quanto daquela linha já aconteceu; `null` quando a linha não tem como ser medida. */
  realizado: number | null
}

export interface PlanoComparado {
  linhas: LinhaComparada[]
  previsto: ReturnType<typeof totaisDoPlano>
  realizado: { entra: number | null, sai: number | null, guardar: number | null, sobra: number | null }
  /** Os gastos que nenhuma linha com categoria cobre — o que escapou do plano. */
  foraDoPlano: number | null
}

/**
 * Previsto × realizado.
 *
 * Só a linha de SAÍDA com categoria se mede sozinha: o gasto do mês naquela
 * categoria (pelo nome, sem caixa nem espaços — a categoria mora por espaço, o
 * plano é da pessoa). Duas linhas da mesma categoria: a primeira leva o gasto,
 * a segunda fica sem medida — dividir inventaria uma regra que ninguém pediu.
 *
 * As entradas e o guardado se medem no total: o salário do mês e o que foi para
 * as metas. Linha a linha eles não têm de onde vir.
 */
export function compararPlano(linhas: readonly LinhaDoPlano[], real: RealizadoDoMes): PlanoComparado {
  const porCategoria = new Map<string, number>()
  for (const g of real.gastos ?? []) {
    if (!g.categoria) continue
    const chave = normalizarCategoria(g.categoria)
    porCategoria.set(chave, (porCategoria.get(chave) ?? 0) + g.valor)
  }

  const jaMedidas = new Set<string>()
  let coberto = 0

  const comparadas = linhas.map((l): LinhaComparada => {
    if (l.tipo !== 'sai' || !l.categoria || real.gastos === null) return { ...l, realizado: null }

    const chave = normalizarCategoria(l.categoria)
    if (jaMedidas.has(chave)) return { ...l, realizado: null }
    jaMedidas.add(chave)

    const valor = centavos(porCategoria.get(chave) ?? 0)
    coberto += valor
    return { ...l, realizado: valor }
  })

  const gastosTotal = real.gastos === null ? null : centavos(real.gastos.reduce((s, g) => s + g.valor, 0))
  const saiTotal = gastosTotal === null ? null : centavos(gastosTotal + (real.contribuicoes ?? 0))
  const sobra = real.salario === null || saiTotal === null || real.aportes === null
    ? null
    : centavos(real.salario - saiTotal - real.aportes)

  return {
    linhas: comparadas,
    previsto: totaisDoPlano(linhas),
    realizado: {
      entra: real.salario === null ? null : centavos(real.salario),
      sai: saiTotal,
      guardar: real.aportes === null ? null : centavos(real.aportes),
      sobra,
    },
    foraDoPlano: gastosTotal === null ? null : centavos(gastosTotal - coberto),
  }
}

/** Um plano vazio para começar: o salário, se já se sabe, como primeira linha. */
export function linhasIniciais(salario: number | null | undefined): LinhaDoPlano[] {
  return salario ? [{ tipo: 'entra', rotulo: 'Salário', valor: salario, categoria: null }] : []
}

/** O nome sugerido para a cópia — "Plano (cópia)", "Plano (cópia 2)"... sem repetir um nome que já existe. */
export function nomeDaCopia(nome: string, existentes: readonly string[]): string {
  const base = nome.replace(/ \(cópia(?: \d+)?\)$/, '')
  const usados = new Set(existentes.map(n => n.trim().toLowerCase()))
  let candidato = `${base} (cópia)`
  for (let i = 2; usados.has(candidato.toLowerCase()); i++) candidato = `${base} (cópia ${i})`
  return candidato.slice(0, 80)
}
