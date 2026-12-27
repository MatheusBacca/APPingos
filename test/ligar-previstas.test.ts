/** A compra que chegou é a que estava prevista? Na dúvida, pergunta em vez de ligar. */
import { describe, expect, it } from 'vitest'
import { criarConta, itensDaCaixaNaConta } from '~/lib/conta-do-mes'
import type { ItemDaConta } from '~/lib/conta-do-mes'
import { ligacoesPossiveis, paraLigar } from '~/lib/ligar-previstas'
import type { PrevistaParaLigar } from '~/lib/ligar-previstas'

const sofa: PrevistaParaLigar = { id: 'sofa', spaceId: 'casal', descricao: 'Sofá de 2 lugares', valor: 2399, criadaEm: '2026-12-10', lojas: ['Tok&Stok'], recusadas: [] }
const item = (d: Partial<ItemDaConta> = {}): ItemDaConta => ({
  chave: 'a', origem: 'caixa', id: 't1', spaceId: 'eu', descricao: 'TOK STOK SP', categoria: null, cor: null,
  valor: 2399, minhaParte: 2399, data: '2027-01-05', competencia: '2027-01-01', numero: 1, parcelas: 1, assinatura: 'tok stok sp', ...d,
})
const ver = (itens: ItemDaConta[], previstas = [sofa], usadas?: Set<string>) => {
  const { certas, duvidas } = ligacoesPossiveis(previstas, itens, usadas)
  return [certas.map(l => l.item.id), duvidas.map(l => l.item.id)]
}

describe('ligacoesPossiveis', () => {
  it('valor quase igual e a loja: é ela', () => {
    expect(ver([item({ valor: 2450 })])).toEqual([['t1'], []])
  })

  it('soma as parcelas antes de comparar', () => {
    expect(ver([item({ valor: 239.9, parcelas: 10 })])).toEqual([['t1'], []])
    expect(ver([item({ valor: 239.9, parcelas: 10, numero: 2 })])).toEqual([[], []])
  })

  it('o nome do interesse numa compra lançada à mão também serve, só no mesmo espaço', () => {
    const lancada = { origem: 'compra' as const, descricao: 'Sofá novo', assinatura: 'sofa novo' }
    expect(ver([item({ ...lancada, spaceId: 'casal' })])).toEqual([['t1'], []])
    expect(ver([item({ ...lancada, spaceId: 'outro' })])).toEqual([[], []])
    expect(ver([item({ ...lancada, spaceId: 'casal' })], [sofa], new Set(['t1']))).toEqual([[], []])
  })

  it('só o valor, ou o nome com valor mais longe: pergunta', () => {
    expect(ver([item({ descricao: 'PAG X', assinatura: 'x' })])).toEqual([[], ['t1']])
    expect(ver([item({ valor: 2700 })])).toEqual([[], ['t1']])
    expect(ver([item({ valor: 3500 })])).toEqual([[], []])
  })

  it('valor pequeno igual sem o nome não é indício de nada', () => {
    const barato = { ...sofa, valor: 40 }
    expect(ver([item({ valor: 40, descricao: 'PADARIA', assinatura: 'padaria' })], [barato])).toEqual([[], []])
  })

  it('palavra que toda loja tem não conta como nome', () => {
    expect(ver([item({ valor: 2500, descricao: 'LOJA ONLINE', assinatura: 'loja online' })], [{ ...sofa, lojas: ['Loja Online Brasil'] }])).toEqual([[], []])
  })

  it('duas compras para uma previsão, ou duas previsões para uma compra: pergunta', () => {
    expect(ver([item(), item({ id: 't2' })])).toEqual([[], ['t1', 't2']])
    const [certas, duvidas] = ver([item()], [sofa, { ...sofa, id: 'outro' }])
    expect([certas, duvidas]).toEqual([[], ['t1', 't1']])
  })

  it('não liga o que é de antes, está pendente, foi recusado ou é estorno', () => {
    expect(ver([item({ data: '2026-12-09' })])).toEqual([[], []])
    expect(ver([item({ pendente: true })])).toEqual([[], []])
    expect(ver([item()], [{ ...sofa, recusadas: ['t1'] }])).toEqual([[], []])
    expect(ver([item({ valor: -2399 })])).toEqual([[], []])
  })
})

it('prevista às 22h de Brasília vale desde aquele dia', () => {
  const linha = { id: 'a', space_id: 's', descricao: 'x', valor: 1, recusadas: [], interesse: null }
  expect(paraLigar({ ...linha, created_at: '2026-12-11T01:00:00+00:00' }).criadaEm).toBe('2026-12-10')
})

describe('enquanto a pergunta espera resposta', () => {
  const previstas = [{ id: 'sofa', spaceId: 'casal', descricao: 'Sofá', valor: 2400, parcelas: 1, competencia: '2027-01-01', data: null, minhaFracao: 0.5 }]
  const conta = (i: ItemDaConta, visao: Parameters<typeof criarConta>[1]) =>
    criarConta({ itens: [i], previstas, talvezChegaram: [{ previstaId: 'sofa', item: i }], hoje: '2027-01-10' }, visao).mes('2027-01-01')

  it('a compra não conta duas vezes no meu mês', () => {
    expect(conta(item(), { tipo: 'meu' })).toMatchObject({ gasto: 2399, totalPrevistas: 0 })
  })

  it('o que está na minha caixa não muda o número do casal', () => {
    expect(conta(item(), { tipo: 'casal', spaceId: 'casal' })).toMatchObject({ gasto: 0, totalPrevistas: 2400 })
    expect(conta(item({ origem: 'compra', spaceId: 'casal' }), { tipo: 'casal', spaceId: 'casal' })).toMatchObject({ gasto: 2399, totalPrevistas: 0 })
  })
})

describe('a compra planejada e o ritmo', () => {
  it('não vira dia a dia depois de ligada', () => {
    const itens = [item({ origem: 'compra', id: 'c', data: '2026-12-12', competencia: '2026-12-01', valor: 3000, minhaParte: 3000 })]
    const conta = (fora?: Set<string>) => criarConta({ itens, foraDoRitmo: fora, hoje: '2026-12-16' }, { tipo: 'meu' })
    expect(conta().ritmoDiario).toBe(100)
    expect(conta(new Set(['c'])).ritmoDiario).toBe(0)
    expect(conta(new Set(['c'])).mes('2026-12-01').gasto).toBe(3000)
  })
})

it('a caixa leva adiante o que ainda está pendente', () => {
  const [i] = itensDaCaixaNaConta([{
    id: 'p', descricao: 'X', valor: 10, sentido: 'saida', data: '2026-12-01', competencia: '2026-12-01', destino: null, motivo_exclusao: null,
    parcela_numero: null, parcelas_total: null, chave_compra: null, pendente: true, conta: { tipo: 'cartao' },
  }], null)
  expect(i!.pendente).toBe(true)
})
