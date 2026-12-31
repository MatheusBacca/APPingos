/** Do interesse à compra prevista: formas de pagar, melhor dia e o que pesa em cada mês. */
import { describe, expect, it } from 'vitest'
import { diaDaPrevista } from '~/lib/calendario-do-mes'
import { formasDePagar, melhorDiaDeCompra, precoAgora } from '~/lib/compra-prevista'
import { criarConta, simularCompra } from '~/lib/conta-do-mes'
import type { CompraPrevista } from '~/lib/conta-do-mes'
import type { Agrupamento } from '~/types/interesse'

const HOJE = '2026-12-16'
const produto = (d: object) => ({ id: 'p', nome: 'p', preco: null, preco_pix: null, parcelas: null, valor_parcela: null, ...d })
const grupo = (...produtos: object[]) => [{ id: 'g', escolhido: true, nome: null, produtos: produtos.map(produto) }] as unknown as Agrupamento[]

describe('formasDePagar', () => {
  it('à vista pelo Pix e parcelado pelo total das parcelas', () => {
    expect(formasDePagar(grupo({ preco: 2100, preco_pix: 1950, parcelas: 12, valor_parcela: 175 })))
      .toEqual([{ valor: 1950, parcelas: 1 }, { valor: 2100, parcelas: 12 }])
  })

  it('soma os produtos; parcelas diferentes ficam só à vista; sem preço, nada', () => {
    const a = { preco: 100, parcelas: 10, valor_parcela: 10 }
    expect(formasDePagar(grupo(a, a))).toEqual([{ valor: 200, parcelas: 1 }, { valor: 200, parcelas: 10 }])
    expect(formasDePagar(grupo(a, { preco: 50, parcelas: 2, valor_parcela: 25 }))).toEqual([{ valor: 150, parcelas: 1 }])
    expect(formasDePagar(grupo(a, {}))).toEqual([])
  })

  it('compara o preço na mesma forma, e só nela', () => {
    const g = grupo({ preco: 2100, preco_pix: 1950, parcelas: 12, valor_parcela: 175 })
    expect(precoAgora(g, 1)).toBe(1950)
    expect(precoAgora(g, 12)).toBe(2100)
    expect(precoAgora(g, 5)).toBeNull()
  })
})

describe('melhorDiaDeCompra', () => {
  const nu = { nome: 'Nubank', ciclo: { fechamento: '2027-01-04', vencimento: '2027-01-11' } }

  it('é o dia seguinte ao fechamento, para cair na fatura daquele mês', () => {
    // A de março fecha em 04/04 e vence em 11/04; a anterior fecha em 04/03.
    expect(melhorDiaDeCompra('2027-03-01', [nu], HOJE)).toEqual({ data: '2027-03-05', cartao: 'Nubank', vencimento: '2027-04-11' })
  })

  it('no mês corrente, com a fatura já aberta, é hoje', () => {
    expect(melhorDiaDeCompra('2026-12-01', [nu], HOJE)!.data).toBe(HOJE)
  })

  it('fecha no fim de um mês e vence no outro: o dia bom é do mês anterior', () => {
    const c = { nome: 'C', ciclo: { fechamento: '2026-12-28', vencimento: '2027-01-05' } }
    expect(melhorDiaDeCompra('2027-02-01', [c], HOJE)!.data).toBe('2027-01-29')
  })

  it('entre dois cartões, o de maior prazo; sem vencimento conhecido, nada', () => {
    const outro = { nome: 'Outro', ciclo: { fechamento: '2027-01-08', vencimento: '2027-01-11' } }
    expect(melhorDiaDeCompra('2027-03-01', [outro, nu], HOJE)!.cartao).toBe('Nubank')
    expect(melhorDiaDeCompra('2027-03-01', [{ nome: 'X', ciclo: { fechamento: '2027-01-04', vencimento: null } }], HOJE)).toBeNull()
  })
})

describe('diaDaPrevista', () => {
  it('antes do dia 1, aparece no dia 1; nas parcelas seguintes, no mesmo dia', () => {
    const p = { competencia: '2027-02-01', data: '2027-01-29' }
    expect(diaDaPrevista(p, '2027-02-01', HOJE)).toBe('2027-02-01')
    expect(diaDaPrevista(p, '2027-03-01', HOJE)).toBe('2027-03-29')
  })

  it('no mês corrente, nunca num dia que já passou', () => {
    expect(diaDaPrevista({ competencia: '2026-12-01', data: null }, '2026-12-01', HOJE)).toBe(HOJE)
    expect(diaDaPrevista({ competencia: '2026-12-01', data: '2026-12-20' }, '2026-12-01', HOJE)).toBe('2026-12-20')
  })
})

describe('a previsão na conta', () => {
  const p: CompraPrevista = { id: 'v', spaceId: 'casal', descricao: 'Sofá', valor: 1000, parcelas: 3, competencia: '2027-01-01', data: null, minhaFracao: 0.5 }
  const meu = (previstas: CompraPrevista[], hoje = HOJE) => criarConta({ itens: [], previstas, hoje }, { tipo: 'meu' })

  it('simular e prever dão o mesmo número, mês a mês', () => {
    const [r] = simularCompra(meu([]), ['2027-01-01'], { valor: 1000, parcelas: 3, fracao: 0.5 }, 100)
    const meses = ['2027-01-01', '2027-02-01', '2027-03-01'].map(m => meu([p]).mes(m).projecao)
    expect(Math.max(...meses) - 100).toBeCloseTo(r!.excesso)
    expect(meses.reduce((s, v) => s + v, 0)).toBeCloseTo(500, 1)
    expect(meu([p]).mes('2027-04-01').projecao).toBe(0)
  })

  it('no casal pesa inteira; a do meu espaço pessoal não aparece lá', () => {
    const casal = criarConta({ itens: [], previstas: [p, { ...p, id: 'x', spaceId: 'eu' }], hoje: HOJE }, { tipo: 'casal', spaceId: 'casal' })
    expect(casal.mes('2027-01-01').totalPrevistas).toBe(333.33)
  })

  it('vencida sai de todos os meses, inclusive dos das parcelas que faltariam', () => {
    expect(meu([p], '2027-02-10').mes('2027-02-01').totalPrevistas).toBe(0)
  })
})
