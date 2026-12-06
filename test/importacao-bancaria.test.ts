/**
 * As regras da importação bancária (fase 1 do plano de Open Finance).
 *
 * Cada `describe` é uma pegadinha do plano, e cada uma é uma forma de errar em
 * silêncio: o saldo do mês fica errado sem ninguém saber. Os invariantes 2, 3 e
 * 5 do plano têm teste próprio aqui.
 */
import { describe, expect, it } from 'vitest'
import {
  agruparParcelas,
  camposDeCreditoDaConta,
  chaveDaCompra,
  creditoParaAtualizar,
  faturaParaLinha,
  competenciaDaTransacao,
  contextoDasContas,
  dataLocal,
  descricaoDaCompra,
  janelaComPendentes,
  janelaDeSincronizacao,
  linhasDaConta,
  deduplicar,
  normalizarDescricao,
  normalizarTransacao,
  normalizarValor,
  planoDaCompra,
  somarMesesCompetencia,
  tipoDaConta,
  ciclosDasFaturasPorCartao,
  vencimentosDasFaturas,
} from '~/lib/importacao-bancaria'
import type { ContextoImportacao, TransacaoNormalizada } from '~/lib/importacao-bancaria'
import {
  CARTAO,
  CONTA_CORRENTE,
  FATURA_OUTUBRO,
  PAGAMENTO_FATURA_NA_CONTA,
  PAGAMENTO_RECEBIDO_NO_CARTAO,
  PIX_PARA_ELA,
  PIX_PARA_MIM,
  SALARIO,
  parcela,
  transacao,
} from './fixtures/pluggy'

const contexto: ContextoImportacao = contextoDasContas([CONTA_CORRENTE, CARTAO])
const NO_CARTAO = { pluggyId: CARTAO.id, tipo: 'cartao' as const }
const NA_CONTA = { pluggyId: CONTA_CORRENTE.id, tipo: 'conta' as const }

/** A expansão da view `parcela_mensal`: N−1 truncadas no centavo, a última com o resto. */
function expandirComoAView(valorTotal: number, parcelas: number): number[] {
  const base = Math.trunc((valorTotal / parcelas) * 100) / 100
  return Array.from({ length: parcelas }, (_, i) =>
    i < parcelas - 1 ? base : Math.round((valorTotal - base * (parcelas - 1)) * 100) / 100)
}

describe('fuso horário (pegadinha 6)', () => {
  it('22h de 31/08 em Brasília é 01/09 em UTC, e fica em 31/08', () => {
    expect(dataLocal('2026-09-01T01:00:00.000Z')).toBe('2026-08-31')
  })

  it('a mesma compra cai em agosto, não em setembro', () => {
    expect(competenciaDaTransacao(dataLocal('2026-09-01T01:00:00.000Z'))).toBe('2026-08-01')
  })

  it('meia-noite UTC exata é carimbo de "só a data", e não recua um dia', () => {
    expect(dataLocal('2026-09-01T00:00:00.000Z')).toBe('2026-09-01')
    expect(dataLocal('2026-09-01T00:00:00Z')).toBe('2026-09-01')
  })

  it('data sem hora passa como veio', () => {
    expect(dataLocal('2026-09-01')).toBe('2026-09-01')
  })

  it('horário com offset explícito também converte', () => {
    expect(dataLocal('2026-09-01T00:30:00-03:00')).toBe('2026-09-01')
    expect(dataLocal('2026-09-01T02:59:00+00:00')).toBe('2026-08-31')
  })

  it('recusa data que não é data, em vez de gravar lixo', () => {
    expect(() => dataLocal('ontem')).toThrow(/data inválida/)
  })
})

describe('competência', () => {
  it('anda meses atravessando a virada do ano, nos dois sentidos', () => {
    expect(somarMesesCompetencia('2026-11-01', 2)).toBe('2027-01-01')
    expect(somarMesesCompetencia('2026-01-01', -1)).toBe('2025-12-01')
    expect(somarMesesCompetencia('2026-03-01', -14)).toBe('2025-01-01')
  })

  it('com a fatura conhecida, é o mês anterior ao vencimento — o ciclo (pegadinha 7)', () => {
    // fatura que fecha em 04/12 e vence em 11/12: é o Pix de novembro
    expect(competenciaDaTransacao('2026-11-07', '2026-12-11T00:00:00.000Z')).toBe('2026-11-01')
    // a compra de 02/12 ainda entrou nessa fatura: também é novembro
    expect(competenciaDaTransacao('2026-12-02', '2026-12-11T00:00:00.000Z')).toBe('2026-11-01')
  })

  it('atravessa a virada do ano', () => {
    expect(competenciaDaTransacao('2026-12-20', '2027-01-11T00:00:00.000Z')).toBe('2026-12-01')
  })

  it('sem nada, é o mês da data', () => {
    expect(competenciaDaTransacao('2026-07-28', null)).toBe('2026-07-01')
  })

  describe('sem a fatura da transação, pelas faturas do cartão', () => {
    const novembro = { fechamento: '2026-11-04', vencimento: '2026-11-11' }
    const dezembro = { fechamento: '2026-12-04', vencimento: '2026-12-11' }

    it('depois do último fechamento é o ciclo seguinte (o mês do vencimento dela)', () => {
      expect(competenciaDaTransacao('2026-12-05', null, [novembro, dezembro])).toBe('2026-12-01')
      expect(competenciaDaTransacao('2027-01-03', null, [dezembro])).toBe('2026-12-01')
    })

    it('antes do fechamento é a própria fatura (o mês anterior ao vencimento)', () => {
      expect(competenciaDaTransacao('2026-12-02', null, [novembro, dezembro])).toBe('2026-11-01')
      expect(competenciaDaTransacao('2026-12-03', null, [dezembro])).toBe('2026-11-01')
      expect(competenciaDaTransacao('2026-11-03', null, [dezembro, novembro])).toBe('2026-10-01')
    })

    it('a compra do dia do fechamento já é da fatura seguinte (como nos dados do Nubank)', () => {
      expect(competenciaDaTransacao('2026-12-04', null, [novembro, dezembro])).toBe('2026-12-01')
      expect(competenciaDaTransacao('2026-11-04', null, [novembro, dezembro])).toBe('2026-11-01')
    })

    it('a fatura em aberto, se vier, não desloca a compra de antes do fechamento', () => {
      const janeiro = { fechamento: '2027-01-04', vencimento: '2027-01-11' }
      expect(competenciaDaTransacao('2026-12-02', null, [dezembro, janeiro])).toBe('2026-11-01')
      expect(competenciaDaTransacao('2026-12-20', null, [dezembro, janeiro])).toBe('2026-12-01')
    })

    it('fecha no fim do mês e vence no outro: a compra do dia 30 já é do mês seguinte', () => {
      const fimDoMes = { fechamento: '2026-11-28', vencimento: '2026-12-08' }
      expect(competenciaDaTransacao('2026-11-30', null, [fimDoMes])).toBe('2026-12-01')
      expect(competenciaDaTransacao('2026-11-20', null, [fimDoMes])).toBe('2026-11-01')
    })

    it('longe de qualquer fatura, volta para o mês da data', () => {
      expect(competenciaDaTransacao('2027-02-10', null, [dezembro])).toBe('2027-02-01')
      expect(competenciaDaTransacao('2026-09-15', null, [dezembro])).toBe('2026-09-01')
    })
  })
})

describe('as faturas de cada cartão', () => {
  it('guarda fechamento e vencimento em data de Brasília e ignora fatura sem fechamento', () => {
    expect(ciclosDasFaturasPorCartao([
      {
        cartao: { id: 'nubank' },
        faturas: [
          { dueDate: '2026-11-11T00:00:00.000Z', billClosingDate: '2026-11-04T00:00:00.000Z' },
          { dueDate: '2026-12-11T00:00:00.000Z', billClosingDate: '2026-12-04T00:00:00.000Z' },
          { dueDate: '2027-01-11T00:00:00.000Z', billClosingDate: null },
        ],
      },
      { cartao: { id: 'sem-fechamento' }, faturas: [{ dueDate: '2026-12-10T00:00:00.000Z' }] },
    ])).toEqual({
      nubank: [
        { fechamento: '2026-11-04', vencimento: '2026-11-11' },
        { fechamento: '2026-12-04', vencimento: '2026-12-11' },
      ],
    })
  })
})

describe('sinal do valor (pegadinha 5)', () => {
  it('no cartão, positivo é gasto e negativo é pagamento ou estorno', () => {
    expect(normalizarValor(89.9, 'DEBIT', 'cartao')).toEqual({ valor: 89.9, sentido: 'saida' })
    expect(normalizarValor(-89.9, 'CREDIT', 'cartao')).toEqual({ valor: 89.9, sentido: 'entrada' })
  })

  it('na conta, quem manda é o type', () => {
    expect(normalizarValor(-120, 'DEBIT', 'conta')).toEqual({ valor: 120, sentido: 'saida' })
    expect(normalizarValor(6500, 'CREDIT', 'conta')).toEqual({ valor: 6500, sentido: 'entrada' })
    // type manda mesmo contra o sinal
    expect(normalizarValor(120, 'DEBIT', 'conta').sentido).toBe('saida')
  })

  it('na conta sem type, negativo sai', () => {
    expect(normalizarValor(-10, undefined, 'conta').sentido).toBe('saida')
    expect(normalizarValor(10, undefined, 'conta').sentido).toBe('entrada')
  })

  it('o valor sai sempre positivo e no centavo', () => {
    expect(normalizarValor(-0.1 - 0.2, 'DEBIT', 'conta').valor).toBe(0.3)
  })

  it('o tipo da conta vem do type da Pluggy', () => {
    expect(tipoDaConta(CARTAO)).toBe('cartao')
    expect(tipoDaConta(CONTA_CORRENTE)).toBe('conta')
  })
})

describe('deduplicação por providerId (pegadinha 4, invariante 3)', () => {
  it('a chave é o providerId, não o id que muda', () => {
    const a = normalizarTransacao(transacao({ id: 'id-velho', providerId: 'P1' }), NO_CARTAO, contexto)
    const b = normalizarTransacao(transacao({ id: 'id-novo', providerId: 'P1' }), NO_CARTAO, contexto)
    expect(a.provider_id).toBe(b.provider_id)
    expect(deduplicar([a, b])).toHaveLength(1)
    expect(deduplicar([a, b])[0]!.pluggy_id).toBe('id-novo')
  })

  it('sem providerId, cai no id com prefixo — nunca em null', () => {
    const t = normalizarTransacao(transacao({ id: 'abc', providerId: null }), NO_CARTAO, contexto)
    expect(t.provider_id).toBe('pluggy:abc')
  })

  it('a lançada vence a pendente, venha na ordem que vier', () => {
    const pendente = normalizarTransacao(transacao({ providerId: 'P2', status: 'PENDING' }), NO_CARTAO, contexto)
    const lancada = normalizarTransacao(transacao({ providerId: 'P2', status: 'POSTED' }), NO_CARTAO, contexto)
    expect(deduplicar([pendente, lancada])[0]!.pendente).toBe(false)
    expect(deduplicar([lancada, pendente])[0]!.pendente).toBe(false)
  })

  it('reimportar o mesmo lote não muda nada', () => {
    const lote = [transacao(), transacao(), parcela(1, 3)].map(t => normalizarTransacao(t, NO_CARTAO, contexto))
    expect(deduplicar([...lote, ...lote])).toEqual(deduplicar(lote))
  })
})

describe('contagem dupla (pegadinha 3, invariante 5)', () => {
  it('pagamento de fatura na conta é ignorado pela categoria do trial', () => {
    expect(normalizarTransacao(PAGAMENTO_FATURA_NA_CONTA, NA_CONTA, contexto).motivo_exclusao)
      .toBe('pagamento_fatura')
  })

  it('e pela descrição, depois que a categoria deixa de vir', () => {
    const semCategoria = { ...PAGAMENTO_FATURA_NA_CONTA, category: null }
    expect(normalizarTransacao(semCategoria, NA_CONTA, contexto).motivo_exclusao).toBe('pagamento_fatura')

    for (const descricao of ['PGTO FATURA NUBANK', 'Pagto Cartão de Crédito', 'PAG FATURA']) {
      const t = { ...semCategoria, description: descricao }
      expect(normalizarTransacao(t, NA_CONTA, contexto).motivo_exclusao, descricao).toBe('pagamento_fatura')
    }
  })

  it('compra no débito NÃO some, mesmo que o banco a categorize como pagamento de cartão (C6)', () => {
    for (const descricao of ['DEBITO DE CARTAO 1234 PADARIA', 'Compra no débito MERCADO', 'DEB CARTAO FARMACIA']) {
      const t = { ...PAGAMENTO_FATURA_NA_CONTA, description: descricao, category: 'Credit card payment' }
      expect(normalizarTransacao(t, NA_CONTA, contexto).motivo_exclusao, descricao).toBeNull()
    }
  })

  it('o operationType PAGAMENTO_FATURA do Open Finance basta, sem categoria nem descrição', () => {
    const t = { ...PAGAMENTO_FATURA_NA_CONTA, description: 'TED 000123', category: null, operationType: 'PAGAMENTO_FATURA' }
    expect(normalizarTransacao(t, NA_CONTA, contexto).motivo_exclusao).toBe('pagamento_fatura')
  })

  it('o crédito do pagamento na conta do cartão também', () => {
    expect(normalizarTransacao(PAGAMENTO_RECEBIDO_NO_CARTAO, NO_CARTAO, contexto).motivo_exclusao)
      .toBe('pagamento_fatura')
  })

  it('estorno no cartão NÃO é pagamento — fica para a pessoa decidir', () => {
    const estorno = transacao({ description: 'ESTORNO LOJA X', amount: -59.9 })
    const t = normalizarTransacao(estorno, NO_CARTAO, contexto)
    expect(t.sentido).toBe('entrada')
    expect(t.motivo_exclusao).toBeNull()
  })

  it('Pix para conta própria é reconhecido pelo CPF do titular, mesmo formatado', () => {
    expect(normalizarTransacao(PIX_PARA_MIM, NA_CONTA, contexto).motivo_exclusao).toBe('transferencia_propria')
  })

  it('e pelo nome, quando o documento vem mascarado', () => {
    const mascarado = {
      ...PIX_PARA_MIM,
      paymentData: {
        ...PIX_PARA_MIM.paymentData,
        receiver: { name: 'Matheus Exemplo', documentNumber: { type: 'CPF', value: '***.456.789-**' } },
      },
    }
    expect(normalizarTransacao(mascarado, NA_CONTA, contexto).motivo_exclusao).toBe('transferencia_propria')
  })

  it('Pix para a outra pessoa do casal NÃO é transferência própria — é o acerto', () => {
    const t = normalizarTransacao(PIX_PARA_ELA, NA_CONTA, contexto)
    expect(t.motivo_exclusao).toBeNull()
    expect(t.contraparte_documento).toBe('98765432100')
    expect(t.metodo).toBe('PIX')
  })

  it('salário entra na caixa de entrada', () => {
    const t = normalizarTransacao(SALARIO, NA_CONTA, contexto)
    expect(t.sentido).toBe('entrada')
    expect(t.motivo_exclusao).toBeNull()
  })

  it('compra comum não é excluída', () => {
    expect(normalizarTransacao(transacao({ description: 'PADARIA DO ZE' }), NO_CARTAO, contexto).motivo_exclusao)
      .toBeNull()
  })

  it('transação de valor zero é ignorada (compra exige valor > 0)', () => {
    expect(normalizarTransacao(transacao({ amount: 0 }), NO_CARTAO, contexto).motivo_exclusao).toBe('valor_zero')
  })
})

describe('parcelas (pegadinha 2, invariante 2)', () => {
  const vencimentos = {
    'bill-1': '2026-09-10T00:00:00.000Z',
    'bill-2': '2026-10-10T00:00:00.000Z',
    'bill-3': '2026-11-10T00:00:00.000Z',
  }
  const comFaturas: ContextoImportacao = { ...contexto, vencimentoDasFaturas: vencimentos }
  const norm = (n: number, total = 10) => normalizarTransacao(parcela(n, total), NO_CARTAO, comFaturas)

  it('a descrição sem o marcador de parcela é a mesma em todas', () => {
    expect(normalizarDescricao('MAGAZINE EXEMPLO PARC 02/10')).toBe('magazine exemplo')
    expect(normalizarDescricao('Magazine Exemplo - Parcela 3 de 10')).toBe('magazine exemplo')
    expect(normalizarDescricao('MAGAZINE ÉXEMPLO 10/10')).toBe('magazine exemplo')
  })

  it('a compra recebe a descrição sem o marcador do fim, na caixa original', () => {
    expect(descricaoDaCompra('MAGAZINE EXEMPLO PARC 02/10')).toBe('MAGAZINE EXEMPLO')
    expect(descricaoDaCompra('Loja Tal - Parcela 3 de 10')).toBe('Loja Tal')
    expect(descricaoDaCompra('Loja 3/10')).toBe('Loja')
    expect(descricaoDaCompra('10/10')).toBe('10/10')
  })

  it('as parcelas de uma compra têm a mesma chave', () => {
    expect(norm(1).chave_compra).not.toBeNull()
    expect(norm(1).chave_compra).toBe(norm(2).chave_compra)
    expect(norm(2).chave_compra).toBe(norm(3).chave_compra)
  })

  it('compras diferentes não se misturam', () => {
    const outra = normalizarTransacao(
      parcela(1, 10, { creditCardMetadata: { installmentNumber: 1, totalInstallments: 10, totalAmount: 999, purchaseDate: '2026-08-20' } }),
      NO_CARTAO,
      comFaturas,
    )
    expect(outra.chave_compra).not.toBe(norm(1).chave_compra)
    // a mesma compra em outro cartão também é outra
    expect(normalizarTransacao(parcela(1, 10), { pluggyId: 'outro-cartao', tipo: 'cartao' }, comFaturas).chave_compra)
      .not.toBe(norm(1).chave_compra)
  })

  it('compra à vista não tem chave', () => {
    expect(normalizarTransacao(transacao(), NO_CARTAO, contexto).chave_compra).toBeNull()
    expect(normalizarTransacao(parcela(1, 1), NO_CARTAO, contexto).chave_compra).toBeNull()
  })

  it('a primeira parcela vista cria a compra inteira, com o total do banco', () => {
    const plano = planoDaCompra(norm(1))
    expect(plano).toMatchObject({
      valor_total: 1000,
      parcelas: 10,
      data_compra: '2026-08-20',
      competencia_inicial: '2026-08-01',
      recuo_meses: 0,
    })
  })

  it('vista na parcela 3 de 10, a competência recua 2 meses', () => {
    const plano = planoDaCompra(norm(3))
    expect(plano.competencia_inicial).toBe('2026-08-01')
    expect(plano.recuo_meses).toBe(2)
    // e é a mesma compra que a parcela 1 criaria
    const { recuo_meses: _a, ...resto3 } = plano
    const { recuo_meses: _b, ...resto1 } = planoDaCompra(norm(1))
    expect(resto3).toEqual(resto1)
    expect(plano.descricao).toBe('MAGAZINE EXEMPLO')
  })

  it('a soma das parcelas na parcela_mensal bate com o totalAmount do banco', () => {
    for (const [total, n] of [[1000, 10], [100, 3], [1234.56, 7], [99.99, 12]] as const) {
      const t = normalizarTransacao(
        parcela(1, n, { creditCardMetadata: { installmentNumber: 1, totalInstallments: n, totalAmount: total, purchaseDate: '2026-08-20' } }),
        NO_CARTAO,
        contexto,
      )
      const parcelas = expandirComoAView(planoDaCompra(t).valor_total, planoDaCompra(t).parcelas)
      expect(Math.round(parcelas.reduce((s, v) => s + v, 0) * 100) / 100, `${total} em ${n}x`).toBe(total)
    }
  })

  it('sem totalAmount, o total é a parcela vezes N', () => {
    const t = normalizarTransacao(
      parcela(2, 4, { amount: 25.5, creditCardMetadata: { installmentNumber: 2, totalInstallments: 4 } }),
      NO_CARTAO,
      contexto,
    )
    expect(planoDaCompra(t).valor_total).toBe(102)
    expect(t.chave_compra).not.toBeNull()
  })

  it('sem purchaseDate, o mês da compra sai do recuo e as parcelas ainda se juntam', () => {
    const sem = (n: number) => normalizarTransacao(
      parcela(n, 10, { creditCardMetadata: { installmentNumber: n, totalInstallments: 10, totalAmount: 1000, billId: `bill-${n}` } }),
      NO_CARTAO,
      comFaturas,
    )
    expect(sem(1).chave_compra).toBe(sem(3).chave_compra)
  })

  it('agrupar devolve UMA compra para N parcelas, a partir da menor vista', () => {
    const lote = [norm(3), transacao({ description: 'PADARIA' }), norm(2)]
      .map(t => ('pluggy_id' in t ? t : normalizarTransacao(t, NO_CARTAO, contexto))) as TransacaoNormalizada[]

    const { compras, avulsas } = agruparParcelas(lote)
    expect(compras).toHaveLength(1)
    expect(avulsas).toHaveLength(1)
    expect(compras[0]!.transacoes.map(t => t.parcela_numero)).toEqual([2, 3])
    expect(compras[0]!.plano.recuo_meses).toBe(1)
    expect(compras[0]!.plano.competencia_inicial).toBe('2026-08-01')
  })

  it('chave só existe em gasto, e só com mais de uma parcela', () => {
    expect(chaveDaCompra({
      conta_pluggy_id: 'c',
      parcela_numero: 1,
      parcelas_total: 1,
      valor_total_compra: 10,
      data_compra: '2026-01-01',
      descricao: 'x',
      competencia: '2026-01-01',
    })).toBeNull()
  })
})

describe('contexto da pessoa', () => {
  it('junta documentos e nomes dos titulares, sem repetir', () => {
    expect(contexto.documentosProprios).toEqual(['12345678901'])
    expect(contexto.nomesProprios).toEqual(['matheus exemplo'])
  })

  it('documento mascarado não entra (casaria por acidente)', () => {
    expect(contextoDasContas([{ owner: null, taxNumber: '***.456.789-**' }]).documentosProprios).toEqual([])
  })
})

describe('janela de sincronização', () => {
  it('na primeira vez, busca 90 dias para trás', () => {
    expect(janelaDeSincronizacao(null, '2026-11-12')).toEqual({ de: '2026-08-14', ate: '2026-11-12' })
  })

  it('depois, sobrepõe 10 dias à última sincronização — em data de Brasília', () => {
    // 01h UTC de 05/11 é 22h de 04/11 em Brasília
    expect(janelaDeSincronizacao('2026-11-05T01:00:00.000Z', '2026-11-12')).toEqual({ de: '2026-10-25', ate: '2026-11-12' })
  })

  it('atravessa a virada do ano', () => {
    expect(janelaDeSincronizacao('2027-01-03T15:00:00Z', '2027-01-04').de).toBe('2026-12-24')
  })
})

describe('janela com pendentes presas', () => {
  const janela = { de: '2026-11-26', ate: '2026-12-06' }

  it('sem pendente, a janela fica como está', () => {
    expect(janelaComPendentes(janela, [])).toEqual(janela)
  })

  it('recua até um dia antes da pendente mais antiga que já saiu da janela', () => {
    // O caso de 06/12/2026: compras de 03/11 ainda pendentes, janela começando em 26/11.
    // Um dia antes: o dateFrom da Pluggy é 03h UTC, e a do banco que só manda o dia vem às 00h UTC.
    expect(janelaComPendentes(janela, ['2026-11-20', '2026-11-03', '2026-11-15']))
      .toEqual({ de: '2026-11-02', ate: '2026-12-06' })
  })

  it('o recuo de um dia atravessa a virada do mês', () => {
    expect(janelaComPendentes(janela, ['2026-11-01']).de).toBe('2026-10-31')
  })

  it('pendente dentro da janela não muda nada', () => {
    expect(janelaComPendentes(janela, ['2026-11-30'])).toEqual(janela)
  })

  it('pendente mais velha que a janela inicial não conta, e não prende a releitura em 90 dias', () => {
    expect(janelaComPendentes(janela, ['2026-01-10'])).toEqual(janela)
    expect(janelaComPendentes(janela, ['2026-01-10', '2026-11-03']).de).toBe('2026-11-02')
  })

  it('não encurta a janela inicial', () => {
    const inicial = janelaDeSincronizacao(null, '2026-12-06')
    expect(janelaComPendentes(inicial, ['2026-11-03'])).toEqual(inicial)
  })
})

describe('o lote de uma conta', () => {
  it('normaliza, deduplica e leva a competência da fatura', () => {
    const vencimentos = vencimentosDasFaturas([{ id: 'bill-2', dueDate: '2026-10-10T00:00:00.000Z' }])
    const lote = linhasDaConta(
      [parcela(2, 10), parcela(2, 10), transacao({ providerId: 'X', status: 'PENDING' }), transacao({ providerId: 'X' })],
      NO_CARTAO,
      { ...contexto, vencimentoDasFaturas: vencimentos },
    )
    expect(lote).toHaveLength(2)
    expect(lote.find(t => t.parcela_numero === 2)!.competencia).toBe('2026-09-01')
    expect(lote.find(t => t.provider_id === 'X')!.pendente).toBe(false)
  })
})

describe('estabelecimento e categoria da Pluggy', () => {
  const comMerchant = (merchant: Parameters<typeof transacao>[0]['merchant']) =>
    normalizarTransacao(transacao({ merchant }), NO_CARTAO, contexto)

  it('o nome fantasia vence a razão social', () => {
    const t = comMerchant({ name: ' iFood ', businessName: 'IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.', cnpj: '14.380.200/0001-21' })
    expect(t.estabelecimento_nome).toBe('iFood')
    expect(t.estabelecimento_cnpj).toBe('14380200000121')
  })

  it('sem nome fantasia, cai na razão social', () => {
    expect(comMerchant({ name: '  ', businessName: 'PADARIA EXEMPLO LTDA' }).estabelecimento_nome).toBe('PADARIA EXEMPLO LTDA')
    expect(comMerchant({ name: null, businessName: 'PADARIA EXEMPLO LTDA' }).estabelecimento_nome).toBe('PADARIA EXEMPLO LTDA')
  })

  it('sem merchant (ou vazio), tudo null — e a ingestão mantém o que já havia', () => {
    expect(comMerchant(null)).toMatchObject({ estabelecimento_nome: null, estabelecimento_cnpj: null })
    expect(comMerchant({ name: '', businessName: '', cnpj: '--' }))
      .toMatchObject({ estabelecimento_nome: null, estabelecimento_cnpj: null })
  })

  it('o categoryId passa como veio', () => {
    expect(normalizarTransacao(transacao({ category: 'Food delivery', categoryId: '11020000' }), NO_CARTAO, contexto))
      .toMatchObject({ categoria_pluggy: 'Food delivery', categoria_pluggy_id: '11020000' })
    expect(normalizarTransacao(transacao(), NO_CARTAO, contexto).categoria_pluggy_id).toBeNull()
  })
})

describe('limite e ciclo do cartão', () => {
  it('lê o creditData', () => {
    expect(camposDeCreditoDaConta(CARTAO)).toEqual({
      limite: 8000,
      limite_disponivel: 5649.6,
      fecha_em: '2026-11-03',
      vence_em: '2026-11-10',
      pagamento_minimo: 352.56,
    })
  })

  it('sem creditData (conta corrente), tudo null', () => {
    const nulos = { limite: null, limite_disponivel: null, fecha_em: null, vence_em: null, pagamento_minimo: null }
    expect(camposDeCreditoDaConta(CONTA_CORRENTE)).toEqual(nulos)
    expect(camposDeCreditoDaConta({ creditData: null })).toEqual(nulos)
    expect(camposDeCreditoDaConta({ creditData: {} })).toEqual(nulos)
  })

  it('datas em UTC viram o dia de Brasília', () => {
    const c = camposDeCreditoDaConta({
      creditData: {
        // 22h UTC ainda é o mesmo dia aqui (19h)...
        balanceCloseDate: '2026-11-03T22:00:00.000Z',
        // ...e 02h UTC é a noite do dia anterior (23h).
        balanceDueDate: '2026-11-11T02:00:00.000Z',
      },
    })
    expect(c.fecha_em).toBe('2026-11-03')
    expect(c.vence_em).toBe('2026-11-10')
    // Meia-noite UTC exata é "só a data", como nas transações.
    expect(camposDeCreditoDaConta({ creditData: { balanceDueDate: '2026-11-10T00:00:00.000Z' } }).vence_em).toBe('2026-11-10')
  })

  it('limite negativo e data ilegível viram null, sem derrubar o resto', () => {
    const c = camposDeCreditoDaConta({ creditData: { creditLimit: -1, balanceCloseDate: 'amanhã', availableCreditLimit: -120.456 } })
    expect(c).toMatchObject({ limite: null, fecha_em: null, limite_disponivel: -120.46 })
  })

  it('para o update, só o que veio — o que sumiu mantém o último valor', () => {
    expect(creditoParaAtualizar({ creditData: { creditLimit: 5000, balanceDueDate: '2026-12-10' } }))
      .toEqual({ limite: 5000, vence_em: '2026-12-10' })
    expect(creditoParaAtualizar(CONTA_CORRENTE)).toEqual({})
  })
})

describe('faturas fechadas', () => {
  it('vira a linha de fatura_cartao', () => {
    expect(faturaParaLinha(FATURA_OUTUBRO, 'conta-1', 'user-1')).toEqual({
      user_id: 'user-1',
      conta_id: 'conta-1',
      pluggy_bill_id: 'bill-outubro',
      vencimento: '2026-10-10',
      total: 2350.4,
      minimo: 352.56,
      fechamento: null,
      encargos: [],
      total_encargos: 0,
      permite_parcelar: true,
      pagamentos: [],
    })
  })

  it('guarda o fechamento oficial, os encargos somados e os pagamentos', () => {
    const linha = faturaParaLinha({
      ...FATURA_OUTUBRO,
      billClosingDate: '2026-10-03T03:00:00.000Z',
      financeCharges: [
        { type: 'IOF', amount: 4.38 },
        { type: 'LATE_PAYMENT_FEE', amount: -12.5, additionalInfo: 'multa' },
        { type: 'OTHER', amount: 0 },
      ],
      payments: [{ id: 'p1', valueType: 'FULL_PAYMENT', paymentDate: '2026-10-10T12:00:00.000Z', paymentMode: 'PIX', amount: 2350.4 }],
    }, 'conta-1', 'user-1')
    expect(linha).toMatchObject({
      fechamento: '2026-10-03',
      encargos: [{ tipo: 'IOF', valor: 4.38, info: null }, { tipo: 'LATE_PAYMENT_FEE', valor: 12.5, info: 'multa' }],
      total_encargos: 16.88,
      pagamentos: [{ data: '2026-10-10', valor: 2350.4, tipo: 'FULL_PAYMENT', forma: 'PIX' }],
    })
  })

  it('vencimento em UTC vira o dia de Brasília; mínimo ausente é null', () => {
    const linha = faturaParaLinha(
      { id: 'b', dueDate: '2026-10-11T02:30:00.000Z', totalAmount: 99.999 },
      'conta-1',
      'user-1',
    )
    expect(linha).toMatchObject({ vencimento: '2026-10-10', total: 100, minimo: null })
  })

  it('sem o que a tabela exige, fica de fora', () => {
    expect(faturaParaLinha({ ...FATURA_OUTUBRO, dueDate: '' }, 'c', 'u')).toBeNull()
    expect(faturaParaLinha({ ...FATURA_OUTUBRO, totalAmount: Number.NaN }, 'c', 'u')).toBeNull()
  })
})
