/** A fatura de um mês: o total é o do banco, e a minha parte é a da conta do mês. */
import { describe, expect, it } from 'vitest'
import { competenciaDaFatura, faturaDoMes, minhaFaturaDoMes } from '~/lib/cartoes'
import type { LancamentoComParcela } from '~/lib/cartoes'
import { fatiasDaConta } from '~/lib/conta-do-mes'
import type { ItemNaVisao } from '~/lib/conta-do-mes'

const HOJE = '2026-12-16'
const ciclo = { inicio: '2026-12-05', fechamento: '2027-01-04', vencimento: '2027-01-11', fonte: 'banco' as const }

const lanc = (d: Partial<LancamentoComParcela> & { valor: number }): LancamentoComParcela => ({
  conta_id: 'nu', sentido: 'saida', data: '2026-12-10', motivo_exclusao: null, fatura_id: null, fatura_prevista: null,
  parcela_numero: null, parcelas_total: null, destino: null, ...d,
})
const dados = (competencia: string, lancamentos: LancamentoComParcela[], fechadas = [] as Parameters<typeof faturaDoMes>[0]['fechadas']) =>
  ({ competencia, contaId: 'nu', ciclo, fechadas, lancamentos, hoje: HOJE })
const novembro = { pluggy_bill_id: 'b1', vencimento: '2026-12-11', fechamento: '2026-12-04', total: 999.9 }

describe('faturaDoMes', () => {
  it('o mês da fatura é o anterior ao do vencimento', () => {
    expect(competenciaDaFatura({ fechamento: '2027-01-04', vencimento: '2027-01-11' })).toBe('2026-12-01')
    expect(competenciaDaFatura({ fechamento: '2026-12-31', vencimento: null })).toBe('2026-12-01')
  })

  it('a aberta traz o valor cheio e como deve fechar', () => {
    const f = faturaDoMes(dados('2026-12-01', [lanc({ valor: 200 }), lanc({ valor: 100 }), lanc({ valor: 40, sentido: 'entrada' })]))
    // 260 em 30 dias (o mínimo) = 8,67 por dia, por 19 dias até fechar.
    expect(f).toMatchObject({ estado: 'aberta', total: 260, projecao: 424.67 })
  })

  it('a fechada usa o total do banco, mesmo que falte lançamento no extrato', () => {
    expect(faturaDoMes(dados('2026-11-01', [lanc({ valor: 200, fatura_id: 'b1' })], [novembro])))
      .toMatchObject({ estado: 'fechada', total: 999.9, projecao: null })
  })

  it('à frente, só as parcelas que ainda faltam, com as datas do ciclo', () => {
    const itens = [lanc({ valor: 100, parcela_numero: 2, parcelas_total: 3 }), lanc({ valor: 50 })]
    expect(faturaDoMes(dados('2027-01-01', itens))).toMatchObject({ estado: 'futura', total: 100, vencimento: '2027-02-11' })
    expect(faturaDoMes(dados('2027-02-01', itens))).toBeNull()
  })

  it('antes da primeira fatura conhecida não inventa', () => {
    expect(faturaDoMes(dados('2026-10-01', []))).toBeNull()
  })
})

describe('minhaFaturaDoMes', () => {
  const naConta = { minha: 300, cheio: 400 }

  it('recém-fechada, com os lançamentos ligados, em parte ou nenhum: a minha parte é a mesma', () => {
    const [a, b] = [lanc({ valor: 200, data: '2026-11-20' }), lanc({ valor: 200, data: '2026-11-21' })]
    const ligado = (l: LancamentoComParcela) => ({ ...l, fatura_id: 'b1' })
    for (const ls of [[a, b], [ligado(a), b], [ligado(a), ligado(b)]]) {
      expect(minhaFaturaDoMes(dados('2026-11-01', ls, [novembro]), naConta)).toMatchObject({ minha: 300, fatura: { total: 999.9 } })
    }
  })

  it('fechou e o banco ainda não mandou a fatura: mostra a minha parte, com as datas do ciclo que passou', () => {
    expect(minhaFaturaDoMes(dados('2026-11-01', []), naConta)).toEqual({
      minha: 300,
      fatura: { estado: 'fechada', total: null, projecao: null, fechamento: '2026-12-04', vencimento: '2026-12-11' },
    })
  })

  it('sem os lançamentos lidos, não diz que a minha parte é zero', () => {
    const antiga = { pluggy_bill_id: 'b0', vencimento: '2026-08-11', fechamento: '2026-08-04', total: 500 }
    expect(minhaFaturaDoMes(dados('2026-07-01', [], [antiga]), undefined)).toMatchObject({ minha: null, fatura: { total: 500 } })
    // O pagamento da fatura ligado a ela não diz nada sobre as compras.
    const pagamento = lanc({ valor: 500, sentido: 'entrada', fatura_id: 'b0', destino: 'ignorada', motivo_exclusao: 'pagamento_fatura' })
    expect(minhaFaturaDoMes(dados('2026-07-01', [pagamento], [antiga]), undefined)).toMatchObject({ minha: null })
    // Lida e toda ignorada: aí é zero mesmo.
    expect(minhaFaturaDoMes(dados('2026-07-01', [lanc({ valor: 500, fatura_id: 'b0', destino: 'ignorada' })], [antiga]), undefined)).toMatchObject({ minha: 0 })
  })

  it('à frente, conta também a parcela que o banco não listou', () => {
    const itens = [lanc({ valor: 100, parcela_numero: 2, parcelas_total: 3 })]
    expect(minhaFaturaDoMes(dados('2027-01-01', itens), naConta)).toMatchObject({ minha: 300, fatura: { estado: 'futura', total: 400 } })
    expect(minhaFaturaDoMes(dados('2027-01-01', []), naConta)).toMatchObject({ minha: 300, fatura: { estado: 'futura', total: 400, vencimento: '2027-02-11' } })
  })

  it('na aberta, a inteira é só o que o banco cobra: nem estorno já tratado nem compra de outra fatura a mudam', () => {
    const itens = [lanc({ valor: 300, destino: 'compra' }), lanc({ valor: 100, sentido: 'entrada', destino: 'ignorada' })]
    expect(minhaFaturaDoMes(dados('2026-12-01', itens), { minha: 150, cheio: 300 })).toMatchObject({ minha: 150, fatura: { estado: 'aberta', total: 200 } })
  })

  it('cartão só com lançamentos ignorados: a minha parte é zero, na aberta e nas parcelas à frente', () => {
    const itens = [lanc({ valor: 90, parcela_numero: 1, parcelas_total: 10, destino: 'ignorada' })]
    for (const m of ['2026-12-01', '2027-01-01']) expect(minhaFaturaDoMes(dados(m, itens), undefined)).toMatchObject({ minha: 0, fatura: { total: 90 } })
  })

  it('aberta com compras que a conta ainda põe em outro mês: não afirma que a minha parte é zero', () => {
    expect(minhaFaturaDoMes(dados('2026-12-01', [lanc({ valor: 500 })]), undefined)).toMatchObject({ minha: null, fatura: { total: 500 } })
    expect(minhaFaturaDoMes(dados('2026-12-01', []), undefined)).toMatchObject({ minha: 0, fatura: { total: 0 } })
  })

  it('cartão sem nada no mês não aparece', () => {
    expect(minhaFaturaDoMes(dados('2027-05-01', []), undefined)).toBeNull()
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
