import { describe, expect, it } from 'vitest'
import {
  agruparEmRodadas,
  agruparPorConta,
  horariosDoBanco,
  quandoFoi,
  resumoDe,
  rodadaDoAviso,
  situacaoDaNovidade,
  ultimaSemNovidade,
} from '~/lib/novidades-open-finance'
import type { LinhaDeNovidade } from '~/lib/novidades-open-finance'
import { CATEGORIAS, TIPOS_DA_CATEGORIA, textoDaNotificacao } from '~/lib/notificacoes'

let seq = 0
function linha(parcial: Partial<LinhaDeNovidade>): LinhaDeNovidade {
  seq += 1
  return {
    id: `t${seq}`,
    conta_id: 'cartao-nu',
    banco: 'Nubank',
    conta: 'platinum',
    tipo: 'cartao',
    cartao_final: '1111',
    descricao: `Compra ${seq}`,
    valor: 10,
    sentido: 'saida',
    data: '2026-11-24',
    pendente: false,
    destino: null,
    motivo_exclusao: null,
    parcela_numero: null,
    parcelas_total: null,
    importada_em: '2026-11-25T10:00:10Z',
    ...parcial,
  }
}

describe('situacaoDaNovidade', () => {
  it('o motivo de exclusão vence o destino ignorada que ele mesmo gravou', () => {
    expect(situacaoDaNovidade({ destino: 'ignorada', motivo_exclusao: 'pagamento_fatura', pendente: false })).toBe('pagamento_fatura')
  })

  it('sem destino, separa o que espera na caixa do que o banco ainda não lançou', () => {
    expect(situacaoDaNovidade({ destino: null, motivo_exclusao: null, pendente: false })).toBe('na_caixa')
    expect(situacaoDaNovidade({ destino: null, motivo_exclusao: null, pendente: true })).toBe('pendente')
  })

  it('o que já tem destino mostra o destino', () => {
    expect(situacaoDaNovidade({ destino: 'compra', motivo_exclusao: null, pendente: true })).toBe('compra')
  })
})

describe('resumoDe', () => {
  it('não conta o que nasceu ignorado, e soma saídas e entradas à parte', () => {
    const r = resumoDe([
      linha({ valor: 10.1 }),
      linha({ valor: 20.2, destino: 'compra' }),
      linha({ valor: 5, sentido: 'entrada' }),
      linha({ valor: 999, motivo_exclusao: 'pagamento_fatura', destino: 'ignorada' }),
    ])
    expect(r).toEqual({ novas: 3, saidas: 30.3, entradas: 5, naCaixa: 2 })
  })
})

describe('agruparEmRodadas', () => {
  it('separa as rodadas pelo silêncio entre elas, da mais recente para a mais antiga', () => {
    const rodadas = agruparEmRodadas([
      linha({ importada_em: '2026-11-24T10:00:05Z' }),
      linha({ importada_em: '2026-11-25T10:00:40Z' }),
      linha({ importada_em: '2026-11-24T10:00:09Z' }),
      linha({ importada_em: '2026-11-25T10:00:10Z' }),
      linha({ importada_em: '2026-11-25T10:00:11Z' }),
    ])
    expect(rodadas.map(r => [r.inicio, r.fim, r.resumo.novas])).toEqual([
      ['2026-11-25T10:00:10Z', '2026-11-25T10:00:40Z', 3],
      ['2026-11-24T10:00:05Z', '2026-11-24T10:00:09Z', 2],
    ])
  })

  it('sem nada importado, não inventa rodada', () => {
    expect(agruparEmRodadas([])).toEqual([])
  })
})

describe('agruparPorConta', () => {
  it('um grupo por final de cartão na mesma conta, e a conta corrente sem final à parte', () => {
    const grupos = agruparPorConta([
      linha({ cartao_final: '2222', data: '2026-11-20' }),
      linha({ cartao_final: '1111' }),
      linha({ cartao_final: '2222', data: '2026-11-23' }),
      linha({ conta_id: 'cc-c6', banco: 'C6', conta: 'C6 BANK', tipo: 'conta', cartao_final: null }),
    ])
    expect(grupos.map(g => [g.banco, g.cartao_final, g.linhas.length])).toEqual([
      ['C6', null, 1],
      ['Nubank', '1111', 1],
      ['Nubank', '2222', 2],
    ])
    // Dentro do grupo, do lançamento mais recente para o mais antigo.
    expect(grupos[2]!.linhas.map(l => l.data)).toEqual(['2026-11-23', '2026-11-20'])
  })
})

describe('rodadaDoAviso', () => {
  const rodadas = agruparEmRodadas([
    linha({ importada_em: '2026-11-24T10:00:30Z' }),
    linha({ importada_em: '2026-11-25T10:00:30Z' }),
  ])

  it('acha a rodada que começou logo depois do instante do aviso', () => {
    expect(rodadaDoAviso(rodadas, '2026-11-24T10:00:00Z')?.inicio).toBe('2026-11-24T10:00:30Z')
  })

  it('tolera o relógio da função um pouco à frente do banco', () => {
    expect(rodadaDoAviso(rodadas, '2026-11-25T10:01:00Z')?.inicio).toBe('2026-11-25T10:00:30Z')
  })

  it('sem parâmetro, ou com um que não casa, devolve nada — a tela cai na mais recente', () => {
    expect(rodadaDoAviso(rodadas, null)).toBeNull()
    expect(rodadaDoAviso(rodadas, 'lixo')).toBeNull()
    expect(rodadaDoAviso(rodadas, '2026-11-20T10:00:00Z')).toBeNull()
  })
})

describe('ultimaSemNovidade', () => {
  const rodadas = agruparEmRodadas([linha({ importada_em: '2026-11-25T10:00:30Z' })])

  it('a sincronização de hoje sem importação nenhuma não trouxe nada', () => {
    expect(ultimaSemNovidade('2026-11-26T10:00:40Z', rodadas)).toBe(true)
  })

  it('a sincronização que terminou logo depois da última importação trouxe', () => {
    expect(ultimaSemNovidade('2026-11-25T10:00:45Z', rodadas)).toBe(false)
  })

  it('a rodada que só trouxe o pagamento da fatura não conta como novidade', () => {
    const comPagamento = agruparEmRodadas([
      linha({ importada_em: '2026-11-25T10:00:30Z' }),
      linha({ importada_em: '2026-11-26T10:00:30Z', motivo_exclusao: 'pagamento_fatura', destino: 'ignorada' }),
    ])
    expect(ultimaSemNovidade('2026-11-26T10:00:40Z', comPagamento)).toBe(true)
  })

  it('sem sincronização, não afirma nada', () => {
    expect(ultimaSemNovidade(null, rodadas)).toBe(false)
  })
})

describe('o aviso no sino', () => {
  const aviso = (dados: Record<string, unknown>, rota: string | null = '/orcamentos/open-finance/novidades?desde=2026-11-26T10:00:00Z') =>
    textoDaNotificacao({ id: 'n', space_id: null, tipo: 'open_finance_novidades', dados, rota, created_at: '2026-11-26T10:01:00Z', lida_em: null })

  it('conta os lançamentos no título e leva à rodada', () => {
    const t = aviso({ novas: 12, na_caixa: 3, saidas: 1234.5, entradas: 0 })
    expect(t.titulo).toBe('12 lançamentos novos do banco')
    expect(t.corpo).toBe('3 esperam destino na caixa de entrada')
    // Sem valores: o texto também vai por e-mail, e o sino não segue o olho.
    expect(`${t.titulo} ${t.corpo}`).not.toContain('R$')
    expect(t.rota).toBe('/orcamentos/open-finance/novidades?desde=2026-11-26T10:00:00Z')
    expect(t.icone).toBe('LandmarkIcon')
  })

  it('concorda no singular, e sem rota cai na tela de novidades', () => {
    const t = aviso({ novas: 1, na_caixa: 1, saidas: 10, entradas: 0 }, null)
    expect(t.titulo).toBe('1 lançamento novo do banco')
    expect(t.corpo).toBe('1 espera destino na caixa de entrada')
    expect(t.rota).toBe('/orcamentos/open-finance/novidades')
  })

  it('sem nada na caixa, diz que está tudo resolvido', () => {
    expect(aviso({ novas: 4, na_caixa: 0 }).corpo).toBe('Todos já têm destino')
  })

  it('tem interruptor próprio nas preferências', () => {
    expect(CATEGORIAS).toContain('open_finance')
    expect(TIPOS_DA_CATEGORIA.open_finance).toEqual(['open_finance_novidades'])
  })
})

describe('horariosDoBanco', () => {
  const hoje = '2026-11-27'

  it('mostra os três horários em Brasília, com hoje e ontem por nome', () => {
    const linhas = horariosDoBanco({
      atualizada_na_pluggy_em: '2026-11-27T00:52:43Z', // 26/11 às 21:52 em Brasília
      sincronizado_em: '2026-11-27T10:00:43Z',
      ultimo_lancamento: '2026-11-24',
    }, hoje)
    expect(linhas.map(l => [l.rotulo, l.valor])).toEqual([
      ['Banco atualizou', 'ontem às 21:52'],
      ['APPingos sincronizou', 'hoje às 07:00'],
      ['Último lançamento', '24 de novembro'],
    ])
  })

  it('diz o que ainda não aconteceu, em vez de deixar vazio', () => {
    const linhas = horariosDoBanco({ atualizada_na_pluggy_em: null, sincronizado_em: null, ultimo_lancamento: null }, hoje)
    expect(linhas.map(l => l.valor)).toEqual(['ainda não informou', 'ainda não', 'nenhum ainda'])
  })

  it('põe o ano quando não é o deste ano, e atravessa a virada do mês', () => {
    expect(quandoFoi('2025-12-31T15:00:00Z', '2026-01-01')).toBe('ontem às 12:00')
    expect(quandoFoi('2025-11-20T15:00:00Z', '2026-01-10')).toBe('20 de novembro de 2025 às 12:00')
  })
})
