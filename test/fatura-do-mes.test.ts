/** A fatura de um mês: o total é o do banco, e a minha parte segue o destino de cada compra. */
import { describe, expect, it } from 'vitest'
import { competenciaDaFatura, faturaDoMes, minhaFracaoNaFatura } from '~/lib/cartoes'
import type { LancamentoComParte } from '~/lib/cartoes'
import { fatiasDaConta } from '~/lib/conta-do-mes'
import type { ItemNaVisao } from '~/lib/conta-do-mes'

const HOJE = '2026-12-16'
const ciclo = { inicio: '2026-12-05', fechamento: '2027-01-04', vencimento: '2027-01-11', fonte: 'banco' as const }
const meio = { participantes: [{ user_id: 'eu', peso: 1 }, { user_id: 'ela', peso: 1 }] }

const lanc = (d: Partial<LancamentoComParte> & { valor: number }): LancamentoComParte => ({
  conta_id: 'nu', sentido: 'saida', data: '2026-12-10', motivo_exclusao: null, fatura_id: null, fatura_prevista: null,
  parcela_numero: null, parcelas_total: null, destino: null, compra: null, ...d,
})
const fatura = (competencia: string, lancamentos: LancamentoComParte[], fechadas = [] as Parameters<typeof faturaDoMes>[0]['fechadas']) =>
  faturaDoMes({ competencia, contaId: 'nu', ciclo, fechadas, lancamentos, eu: 'eu', hoje: HOJE })

describe('minhaFracaoNaFatura', () => {
  it('segue o destino: rateio, inteira na caixa, nada quando ignorada', () => {
    expect(minhaFracaoNaFatura({ destino: 'compra', compra: meio }, 'eu')).toBe(0.5)
    expect(minhaFracaoNaFatura({ destino: null, compra: null }, 'eu')).toBe(1)
    expect(minhaFracaoNaFatura({ destino: 'ignorada', compra: null }, 'eu')).toBe(0)
  })
})

describe('faturaDoMes', () => {
  it('o mês da fatura é o anterior ao do vencimento', () => {
    expect(competenciaDaFatura({ fechamento: '2027-01-04', vencimento: '2027-01-11' })).toBe('2026-12-01')
    expect(competenciaDaFatura({ fechamento: '2026-12-31', vencimento: null })).toBe('2026-12-01')
  })

  it('a aberta traz o valor cheio, a minha parte e como deve fechar', () => {
    const f = fatura('2026-12-01', [lanc({ valor: 200, destino: 'compra', compra: meio }), lanc({ valor: 100 }), lanc({ valor: 40, sentido: 'entrada' })])
    // 260 em 30 dias (o mínimo) = 8,67 por dia, por 19 dias até fechar.
    expect(f).toMatchObject({ estado: 'aberta', total: 260, minhaParte: 160, projecao: 424.67 })
  })

  it('a fechada usa o total do banco, mesmo que falte lançamento no extrato', () => {
    const fechadas = [{ pluggy_bill_id: 'b1', vencimento: '2026-12-11', fechamento: '2026-12-04', total: 999.9 }]
    const f = fatura('2026-11-01', [lanc({ valor: 200, fatura_id: 'b1', destino: 'compra', compra: meio })], fechadas)
    expect(f).toMatchObject({ estado: 'fechada', total: 999.9, minhaParte: 100, projecao: null })
  })

  it('sem os lançamentos lidos, não diz que a minha parte é zero', () => {
    const fechadas = [{ pluggy_bill_id: 'b0', vencimento: '2026-08-11', fechamento: '2026-08-04', total: 500 }]
    const dados = { contaId: 'nu', ciclo, fechadas, lancamentos: [], eu: 'eu', hoje: HOJE, competencia: '2026-07-01' }
    expect(faturaDoMes({ ...dados, completoDesde: '2026-08-01' })).toMatchObject({ total: 500, minhaParte: null })
    expect(faturaDoMes({ ...dados, completoDesde: '2026-07-01' })).toMatchObject({ total: 500, minhaParte: 0 })
  })

  it('à frente, só as parcelas que ainda faltam, com as datas do ciclo', () => {
    const itens = [lanc({ valor: 100, parcela_numero: 2, parcelas_total: 3 }), lanc({ valor: 50 })]
    expect(fatura('2027-01-01', itens)).toMatchObject({ estado: 'futura', total: 100, vencimento: '2027-02-11' })
    expect(fatura('2027-02-01', itens)).toBeNull()
  })

  it('antes da primeira fatura conhecida não inventa', () => {
    expect(fatura('2026-10-01', [])).toBeNull()
  })
})

describe('fatiasDaConta', () => {
  const item = (peso: number, categoria: string | null, origem: 'compra' | 'caixa' = 'compra') =>
    ({ peso, categoria, origem, cor: null }) as ItemNaVisao

  it('soma o gasto do mês, junta grafias e separa o que está na caixa', () => {
    const fatias = fatiasDaConta([item(60, 'Mercado'), item(20, 'mercado '), item(15, null), item(5, null, 'caixa')])
    expect(fatias.map(f => [f.nome, f.total])).toEqual([['Mercado', 80], ['Sem categoria', 15], ['Na caixa de entrada', 5]])
    expect(fatias.reduce((s, f) => s + f.fracao, 0)).toBeCloseTo(1)
  })
})
