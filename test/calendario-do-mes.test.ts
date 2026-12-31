/** O calendário de Orçamentos: a soma dos dias é o gasto do mês, e cada marca cai no dia certo. */
import { describe, expect, it } from 'vitest'
import { diasDoMes, marcasDaConta, marcasDasFaturas } from '~/lib/calendario-do-mes'
import type { ItemNaVisao } from '~/lib/conta-do-mes'

const DEZ = '2026-12-01'
const item = (peso: number, data: string): ItemNaVisao => ({
  chave: `${data}${peso}`, origem: 'compra', id: 'x', spaceId: 's', descricao: 'x', categoria: null, cor: null,
  valor: peso, minhaParte: peso, peso, data, competencia: DEZ, numero: 1, parcelas: 1, assinatura: 'x',
})

describe('diasDoMes', () => {
  const dias = diasDoMes(DEZ, [item(100, '2026-12-10'), item(25, '2026-12-10'), item(40, '2026-09-03'), item(-10, '2027-01-02')], [])

  it('tem todos os dias, e a soma deles é o gasto do mês', () => {
    expect(dias).toHaveLength(31)
    expect(dias.reduce((s, d) => s + d.gasto, 0)).toBe(155)
  })

  it('o que tem data de fora vai para a ponta mais perto', () => {
    expect(dias[0]!.gasto).toBe(40)
    expect(dias[30]!.gasto).toBe(-10)
  })

  it('a cor mais forte é a do dia mais caro; dia com estorno não ganha cor', () => {
    expect(dias[9]!.intensidade).toBe(1)
    expect(dias[0]!.intensidade).toBeCloseTo(Math.sqrt(40 / 125))
    expect(dias[30]!.intensidade).toBe(0)
  })

  it('marca de outro mês fica de fora', () => {
    const marca = { chave: 'a', tipo: 'vence' as const, titulo: 'x', valor: null }
    const comMarcas = diasDoMes(DEZ, [], [{ ...marca, data: '2026-12-31' }, { ...marca, data: '2027-01-01' }])
    expect(comMarcas.flatMap(d => d.marcas)).toHaveLength(1)
  })
})

describe('marcasDaConta', () => {
  it('prevista sem dia fica no primeiro; com dia, nele, encostando no mês curto', () => {
    const p = { id: '1', spaceId: 's', descricao: 'Sofá', valor: 10, parcelas: 2, minhaFracao: 1, peso: 5, competencia: '2027-01-01' }
    const fev = { competencia: '2027-02-01', fixasQueFaltam: [] }
    expect(marcasDaConta({ ...fev, previstas: [{ ...p, data: null }] }, '2026-12-16')[0]).toMatchObject({ data: '2027-02-01', valor: 5 })
    expect(marcasDaConta({ ...fev, previstas: [{ ...p, data: '2027-01-31' }] }, '2026-12-16')[0]!.data).toBe('2027-02-28')
  })
})

describe('marcasDasFaturas', () => {
  const cartao = {
    id: 'nu', nome: 'Nubank', faturaAberta: 900,
    ciclo: { fechamento: '2027-01-04', vencimento: '2027-01-11' },
    faturas: [{ vencimento: '2026-12-10', fechamento: '2026-12-03', total: 700 }],
  }

  it('usa as datas do banco quando a fatura já fechou', () => {
    expect(marcasDasFaturas(DEZ, [cartao])).toMatchObject([
      { tipo: 'fecha', data: '2026-12-03', valor: null },
      { tipo: 'vence', data: '2026-12-10', valor: 700 },
    ])
  })

  it('a aberta vence com o valor de agora; as seguintes, só com a data', () => {
    expect(marcasDasFaturas('2027-01-01', [cartao])[1]).toMatchObject({ data: '2027-01-11', valor: 900 })
    expect(marcasDasFaturas('2027-02-01', [cartao])[1]).toMatchObject({ data: '2027-02-11', valor: null })
  })
})
