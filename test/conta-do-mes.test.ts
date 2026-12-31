/**
 * A conta única do mês. Tudo o que a tela, o Planejamento, Chico Moedas e o aviso
 * do servidor dizem sobre "quanto" e "como fecha" sai daqui — por isso os casos
 * que mais enganam (rateio, parcela, estorno, virada de fatura) têm teste próprio.
 */
import { describe, expect, it } from 'vitest'
import { assinaturaDe, contasFixas, criarConta, diaDoItem, itemDaCompra, itensDaCaixaNaConta, parcelaPrevista, pesoNaCaixa, seloDoMes, simularCompra, sobraDoMes } from '~/lib/conta-do-mes'
import type { CompraPrevista, ItemDaConta, TransacaoParaConta, Visao } from '~/lib/conta-do-mes'
import { marcarRecorrentes, recorrenteNaConta } from '~/lib/recorrentes'
import type { RecorrenteLida } from '~/lib/recorrentes'
import { ligacoesPossiveis } from '~/lib/ligar-previstas'
import { competenciaDaTransacao, normalizarTransacao } from '~/lib/importacao-bancaria'

const EU = 'eu'
const ELA = 'ela'
const CASAL = 'casal'
const PESSOAL = 'pessoal'
const HOJE = '2026-12-16'
const DEZ = '2026-12-01'

let n = 0
function compra(d: {
  valor: number, data: string, competencia?: string, espaco?: string, nome?: string,
  pesos?: Record<string, number>, numero?: number, parcelas?: number, eu?: string
  aplicacao?: boolean
}): ItemDaConta {
  const espaco = d.espaco ?? CASAL
  const pesos = d.pesos ?? (espaco === PESSOAL ? { [EU]: 1 } : { [EU]: 1, [ELA]: 1 })
  return itemDaCompra(
    {
      id: `c${++n}`,
      space_id: espaco,
      descricao: d.nome ?? `Compra ${n}`,
      data_compra: d.data,
      parcelas: d.parcelas ?? 1,
      aplicacao: d.aplicacao,
      participantes: Object.entries(pesos).map(([user_id, peso]) => ({ user_id, peso })),
    },
    { competencia: d.competencia ?? `${d.data.slice(0, 7)}-01`, numero: d.numero ?? 1, valor: d.valor },
    d.eu ?? EU,
    PESSOAL,
  )
}

function transacao(d: Partial<TransacaoParaConta> & { valor: number, data?: string }): TransacaoParaConta {
  const data = d.data ?? '2026-12-10'
  return {
    id: `t${++n}`,
    descricao: 'LOJA QUALQUER',
    sentido: 'saida',
    competencia: `${data.slice(0, 7)}-01`,
    destino: null,
    motivo_exclusao: null,
    parcela_numero: null,
    parcelas_total: null,
    chave_compra: null,
    conta: { tipo: 'cartao' },
    ...d,
    data,
  }
}

const meu = (itens: ItemDaConta[], extra = {}) => criarConta({ itens, hoje: HOJE, ...extra }, { tipo: 'meu' })
const casal = (itens: ItemDaConta[], extra = {}) => criarConta({ itens, hoje: HOJE, ...extra }, { tipo: 'casal', spaceId: CASAL })

describe('o que entra em cada visão', () => {
  it('compra dividida: a minha parte no meu mês, o valor cheio no casal', () => {
    const itens = [compra({ valor: 300, data: '2026-12-05', pesos: { [EU]: 1, [ELA]: 2 } })]
    expect(meu(itens).mes(DEZ).gasto).toBe(100)
    expect(casal(itens).mes(DEZ).gasto).toBe(300)
  })

  it('o pessoal é inteiro meu e nunca aparece no casal', () => {
    const itens = [compra({ valor: 80, data: '2026-12-05', espaco: PESSOAL })]
    expect(meu(itens).mes(DEZ).gasto).toBe(80)
    expect(casal(itens).mes(DEZ).gasto).toBe(0)
  })

  it('compra do casal em que não participo não pesa no meu mês', () => {
    const itens = [compra({ valor: 80, data: '2026-12-05', pesos: { [ELA]: 1 } })]
    expect(meu(itens).mes(DEZ)).toMatchObject({ gasto: 0, itens: [] })
  })

  it('soma a minha parte em todos os espaços, e não só no do casal', () => {
    const itens = [
      compra({ valor: 100, data: '2026-12-05' }),
      compra({ valor: 90, data: '2026-12-05', espaco: 'familia', pesos: { [EU]: 1, a: 1, b: 1 } }),
    ]
    expect(meu(itens).mes(DEZ).gasto).toBe(80)
    expect(casal(itens).mes(DEZ).gasto).toBe(100)
  })

  it('o casal dá o mesmo número para os dois, e as minhas partes somam o total', () => {
    const compras = [{ valor: 99.99, pesos: { [EU]: 1, [ELA]: 2 } }, { valor: 1500, pesos: { [EU]: 500, [ELA]: 1000 } }]
    const de = (eu: string) => compras.map(c => compra({ ...c, data: '2026-12-05', eu }))
    expect(casal(de(EU)).mes(DEZ).projecao).toBe(casal(de(ELA)).mes(DEZ).projecao)
    expect(meu(de(EU)).mes(DEZ).gasto + meu(de(ELA)).mes(DEZ).gasto).toBeCloseTo(1599.99, 2)
  })
})

describe('a caixa de entrada', () => {
  const caixa = (ts: TransacaoParaConta[]) => itensDaCaixaNaConta(ts, PESSOAL)

  it('a saída sem destino conta inteira no meu mês, com aviso, e não no casal', () => {
    const itens = caixa([transacao({ valor: 200 })])
    expect(meu(itens).mes(DEZ)).toMatchObject({ gasto: 200, naCaixa: 200, quantosNaCaixa: 1 })
    expect(casal(itens).mes(DEZ).gasto).toBe(0)
  })

  it('classificada, deixa de contar por aqui — quem conta é a compra', () => {
    expect(caixa([transacao({ valor: 200, destino: 'compra' })])).toEqual([])
  })

  it('não é gasto: pagamento de fatura, transferência própria, Pix do acerto, ignorada, aplicação', () => {
    for (const motivo_exclusao of ['pagamento_fatura', 'transferencia_propria', 'acerto', 'valor_zero']) {
      expect(pesoNaCaixa(transacao({ valor: 10, motivo_exclusao }))).toBeNull()
    }
    expect(pesoNaCaixa(transacao({ valor: 10, destino: 'ignorada' }))).toBeNull()
    const conta = { tipo: 'conta' }
    expect(pesoNaCaixa(transacao({ valor: 10, descricao: 'APLICACAO RDB', conta }))).toBeNull()
    expect(pesoNaCaixa(transacao({ valor: 10, descricao: 'Resgate CDB', sentido: 'entrada', conta }))).toBeNull()
    expect(pesoNaCaixa(transacao({ valor: 10, categoria_pluggy: 'Investments', conta }))).toBeNull()
  })

  it('no cartão, "caixinha" é uma loja, não uma aplicação', () => {
    expect(pesoNaCaixa(transacao({ valor: 90, descricao: 'CAIXINHA DE SOM JBL' }))).toBe(90)
  })

  describe('aplicação classificada como compra pessoal', () => {
    it('não pesa no mês, no ritmo nem nas contas fixas', () => {
      const itens = ['2026-10-10', '2026-11-10', '2026-12-10'].map(data =>
        compra({ valor: 500, data, espaco: PESSOAL, nome: 'Aplicação RDB', aplicacao: true }))
      const minha = meu([...itens, compra({ valor: 40, data: '2026-12-10', espaco: PESSOAL })])
      expect(minha.mes(DEZ).gasto).toBe(40)
      expect(minha.fixas).toEqual([])
      expect(minha.ritmoDiario).toBeLessThan(2)
    })

    it('vale a marca do banco, e não o nome', () => {
      expect(compra({ valor: 500, data: '2026-12-10', espaco: PESSOAL, nome: 'Reserva', aplicacao: true }).minhaParte).toBe(0)
      expect(compra({ valor: 90, data: '2026-12-10', espaco: PESSOAL, nome: 'Caixinha de som' }).minhaParte).toBe(90)
    })

    it('não é confundida com uma compra prevista do mesmo valor', () => {
      const prevista = { id: 'p', spaceId: PESSOAL, descricao: 'Reserva', valor: 3000, criadaEm: '2026-12-01', lojas: [], recusadas: [] }
      const item = compra({ valor: 3000, data: '2026-12-10', espaco: PESSOAL, nome: 'Reserva', aplicacao: true })
      expect(ligacoesPossiveis([prevista], [item])).toEqual({ certas: [], duvidas: [] })
    })

    it('no espaço do casal não muda nada: os dois veem o mesmo número', () => {
      const itens = [compra({ valor: 100, data: '2026-12-10', aplicacao: true })]
      expect(meu(itens).mes(DEZ).gasto).toBe(50)
      expect(casal(itens).mes(DEZ).gasto).toBe(100)
    })
  })

  it('estorno no cartão desconta; dinheiro que entra na conta corrente é renda, não desconto', () => {
    expect(pesoNaCaixa(transacao({ valor: 50, sentido: 'entrada' }))).toBe(-50)
    expect(pesoNaCaixa(transacao({ valor: 50, sentido: 'entrada', conta: { tipo: 'conta' } }))).toBeNull()
    const itens = caixa([transacao({ valor: 200 }), transacao({ valor: 50, sentido: 'entrada' })])
    expect(meu(itens).mes(DEZ).gasto).toBe(150)
  })

  it('as parcelas que o banco ainda não lançou já pesam nos meses à frente', () => {
    const itens = caixa([
      transacao({ valor: 100, data: '2026-11-10', parcela_numero: 1, parcelas_total: 4, chave_compra: 'tv' }),
      transacao({ valor: 100, data: '2026-11-10', competencia: DEZ, parcela_numero: 2, parcelas_total: 4, chave_compra: 'tv' }),
    ])
    const porMes = ['2026-11-01', DEZ, '2027-01-01', '2027-02-01', '2027-03-01'].map(m => meu(itens).mes(m).parcelas)
    expect(porMes).toEqual([100, 100, 100, 100, 0])
  })
})

describe('compra em dólar e virada de fatura', () => {
  it('a compra em dólar pesa em reais, pelo valor que o banco converteu', () => {
    const t = normalizarTransacao(
      { id: 'p1', description: 'STEAM', amount: 10, amountInAccountCurrency: 54.32, currencyCode: 'USD', date: '2026-12-10T15:00:00.000Z', type: 'DEBIT' } as never,
      { id: 'conta', type: 'CREDIT' } as never,
    )
    expect(pesoNaCaixa(transacao({ valor: t.valor }))).toBe(54.32)
  })

  it('a compra depois do fechamento é do mês seguinte, e o dia dela cai no primeiro dia', () => {
    // Fatura que fecha em 20/12 e vence em 05/01 é dezembro; a compra de 21/12 já é janeiro.
    const faturas = [{ fechamento: '2026-12-20', vencimento: '2027-01-05' }]
    expect(competenciaDaTransacao('2026-12-15', null, faturas)).toBe(DEZ)
    expect(competenciaDaTransacao('2026-12-21', null, faturas)).toBe('2027-01-01')

    const item = compra({ valor: 40, data: '2026-12-21', competencia: '2027-01-01' })
    expect(casal([item]).mes(DEZ).gasto).toBe(0)
    expect(casal([item]).mes('2027-01-01').gasto).toBe(40)
    expect(diaDoItem(item)).toBe('2027-01-01')
  })
})

describe('contas fixas', () => {
  const internet = (meses: string[], valor = 120, dia = '08') =>
    meses.map(m => compra({ valor, data: `${m}-${dia}`, espaco: PESSOAL, nome: 'Vivo Fibra 12/26' }))

  it('o nome ignora números, acentos e o jeito de pagar', () => {
    expect(assinaturaDe('PAGTO NETFLIX.COM 08/12')).toBe(assinaturaDe('Netflix com'))
    expect(assinaturaDe('Condomínio')).toBe('condominio')
  })

  it('três meses seguidos, uma vez por mês, em dia e valor parecidos', () => {
    const [fixa] = contasFixas(internet(['2026-09', '2026-10', '2026-11']), [], HOJE)
    expect(fixa).toMatchObject({ valor: 120, dia: 8, minhaFracao: 1, ajustada: false })
  })

  it('duas vezes só não bastam, mercado toda semana não é fixo, e a cancelada sai', () => {
    expect(contasFixas(internet(['2026-10', '2026-11']), [], HOJE)).toEqual([])
    expect(contasFixas([...internet(['2026-09', '2026-10', '2026-11']), ...internet(['2026-10'], 120, '10')], [], HOJE)).toEqual([])
    // Só até setembro (com a janela de hoje em março): não veio nem neste mês nem no passado.
    expect(contasFixas(internet(['2026-12', '2027-01']), [], '2027-03-10')).toEqual([])
  })

  it('perto do fechamento do cartão, repete pela data e não pela competência', () => {
    const itens = [
      compra({ valor: 40, data: '2026-09-28', competencia: '2026-10-01', espaco: PESSOAL, nome: 'Spotify' }),
      compra({ valor: 40, data: '2026-10-28', competencia: '2026-10-01', espaco: PESSOAL, nome: 'Spotify' }),
      compra({ valor: 40, data: '2026-11-28', competencia: DEZ, espaco: PESSOAL, nome: 'Spotify' }),
    ]
    expect(contasFixas(itens, [], HOJE)).toHaveLength(1)
    // A de 28/11 já é a de dezembro: não falta.
    expect(meu(itens).mes(DEZ).fixasQueFaltam).toEqual([])
  })

  it('a que falta soma na projeção, e deixa de somar quando chega', () => {
    const antes = internet(['2026-09', '2026-10', '2026-11'])
    expect(meu(antes).mes(DEZ)).toMatchObject({ gasto: 0, totalFixas: 120, estimativa: 0, projecao: 120 })
    const depois = [...antes, ...internet(['2026-12'])]
    expect(meu(depois).mes(DEZ)).toMatchObject({ gasto: 120, totalFixas: 0, projecao: 120 })
  })

  it('chegou na caixa com o nome do banco: reconhece pelo valor e pelo dia, sem contar duas vezes', () => {
    const itens = [
      ...internet(['2026-09', '2026-10', '2026-11']),
      ...itensDaCaixaNaConta([transacao({ valor: 121.5, data: '2026-12-09', descricao: 'TELEFONICA BRASIL SA' })], PESSOAL),
    ]
    expect(meu(itens).mes(DEZ)).toMatchObject({ gasto: 121.5, totalFixas: 0 })
  })

  it('no casal pesa inteira; no meu mês, a minha parte', () => {
    const itens = ['2026-09', '2026-10', '2026-11'].map(m => compra({ valor: 200, data: `${m}-05`, nome: 'Luz' }))
    expect(casal(itens).mes(DEZ).totalFixas).toBe(200)
    expect(meu(itens).mes(DEZ).totalFixas).toBe(100)
  })

  it('a pessoa corrige: tira uma detectada, ou declara a que ainda não se repetiu', () => {
    const itens = internet(['2026-09', '2026-10', '2026-11'])
    const base = { space_id: PESSOAL, assinatura: 'vivo fibra', descricao: 'Vivo Fibra', valor: null, dia: null }
    expect(contasFixas(itens, [{ ...base, fixa: false }], HOJE)).toEqual([])
    const [nova] = contasFixas([], [{ ...base, assinatura: 'academia', descricao: 'Academia', fixa: true, valor: 99.9, dia: 5 }], HOJE)
    expect(nova).toMatchObject({ valor: 99.9, dia: 5, minhaFracao: 1, ajustada: true })
  })
})

describe('um lançamento na caixa paga uma conta fixa só', () => {
  it('a Netflix que veio não faz sumir o Spotify de preço parecido', () => {
    const fixa = (nome: string, valor: number, dia: string) => ['2026-09', '2026-10', '2026-11'].map(m =>
      compra({ valor, data: `${m}-${dia}`, espaco: PESSOAL, nome }))
    const itens = [...fixa('Netflix', 50, '20'), ...fixa('Spotify', 51, '22')]
    const veio = itensDaCaixaNaConta([transacao({ valor: 50, data: '2026-12-15', descricao: 'NETFLIX.COM' })], PESSOAL)
    expect(meu([...itens, ...veio]).mes(DEZ).fixasQueFaltam.map(f => f.descricao)).toEqual(['Spotify'])
    const semNome = itensDaCaixaNaConta([transacao({ valor: 50, data: '2026-12-18', descricao: 'EBANX' })], PESSOAL)
    expect(meu([...itens, ...semNome]).mes(DEZ).fixasQueFaltam).toHaveLength(1)
  })
})

describe('a projeção', () => {
  // R$ 30 por dia durante 90 dias, pessoal: ritmo de R$ 30.
  const rotina = Array.from({ length: 90 }, (_, i) => {
    const data = new Date(Date.UTC(2026, 11, 15 - i)).toISOString().slice(0, 10)
    return compra({ valor: 30, data, espaco: PESSOAL, nome: `Dia ${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}` })
  })

  it('mês aberto: já gasto + ritmo dos últimos 90 dias × dias que faltam', () => {
    const c = meu(rotina)
    expect(c.ritmoDiario).toBe(30)
    expect(c.mes(DEZ)).toMatchObject({ situacao: 'aberto', gasto: 450, estimativa: 450, projecao: 900 })
  })

  it('mês à frente: um mês típico inteiro, descontado o que já foi lançado nele', () => {
    const jan = '2027-01-01'
    expect(meu(rotina).mes(jan)).toMatchObject({ situacao: 'futuro', gasto: 0, estimativa: 930, projecao: 930 })
    const adiantada = compra({ valor: 100, data: HOJE, competencia: jan, espaco: PESSOAL })
    expect(meu([...rotina, adiantada]).mes(jan)).toMatchObject({ gasto: 100, estimativa: 830, projecao: 930 })
  })

  it('mês fechado: só o que aconteceu', () => {
    expect(meu(rotina).mes('2026-11-01')).toMatchObject({ situacao: 'fechado', gasto: 900, estimativa: 0, projecao: 900 })
  })

  it('a parcela que vira o mês pesa em cada um, e não infla o ritmo', () => {
    const tv = [1, 2, 3].map(numero => ({
      ...compra({ valor: 500, data: '2026-10-20', espaco: PESSOAL, nome: 'TV', numero, parcelas: 3, competencia: `2026-${10 + numero - 1}-01` }),
      id: 'tv',
    }))
    const c = meu(tv)
    expect(c.mes(DEZ).parcelas).toBe(500)
    expect(c.mes('2027-01-01').parcelas).toBe(0)
    // Só a primeira parcela é decisão recente; as outras são compromisso.
    expect(c.ritmoDiario).toBe(Math.round((500 / 57) * 100) / 100)
  })

  it('poucos dias de história não viram rotina', () => {
    expect(meu([compra({ valor: 900, data: '2026-12-14', espaco: PESSOAL })]).ritmoDiario).toBe(30)
  })

  it('o que a tela mostra soma o que ela promete', () => {
    const m = meu([...rotina, ...['09', '10', '11'].map(x => compra({ valor: 33.335, data: `2026-${x}-28`, espaco: PESSOAL, nome: 'Seguro' }))]).mes(DEZ)
    expect(Math.round((m.gasto + m.totalFixas + m.totalPrevistas + m.estimativa) * 100) / 100).toBe(m.projecao)
  })

  it('sem planejamento, a régua é a média dos meses fechados que tiveram gasto', () => {
    const itens = [compra({ valor: 100, data: '2026-10-05', espaco: PESSOAL }), compra({ valor: 300, data: '2026-11-05', espaco: PESSOAL })]
    expect(meu(itens).media()).toBe(200)
    expect(meu([]).media()).toBeNull()
  })
})

describe('compras previstas', () => {
  const sofa: CompraPrevista = { id: 'p1', spaceId: CASAL, descricao: 'Sofá', valor: 1000, parcelas: 3, competencia: '2027-01-01', data: null, minhaFracao: 0.5 }

  it('divide as parcelas como o banco: o resto vai na última', () => {
    expect(['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'].map(m => parcelaPrevista(sofa, m)))
      .toEqual([0, 333.33, 333.33, 333.34, 0])
  })

  it('pesa inteira no casal e só a minha parte no meu mês', () => {
    expect(casal([], { previstas: [sofa] }).mes('2027-01-01').totalPrevistas).toBe(333.33)
    expect(meu([], { previstas: [sofa] }).mes('2027-01-01').totalPrevistas).toBe(166.67)
  })

  it('não é gasto realizado, e some do mês que fechou', () => {
    expect(casal([], { previstas: [sofa] }).mes('2027-01-01').gasto).toBe(0)
    const depois = criarConta({ itens: [], previstas: [sofa], hoje: '2027-02-10' }, { tipo: 'casal', spaceId: CASAL })
    expect(depois.mes('2027-01-01').projecao).toBe(0)
  })

  it('a compra planejada que aconteceu não vira ritmo do dia a dia', () => {
    const tv = compra({ valor: 3000, data: '2026-12-10', espaco: PESSOAL })
    expect(meu([tv]).ritmoDiario).toBe(100)
    expect(meu([tv], { foraDoRitmo: new Set([tv.id]) }).ritmoDiario).toBe(0)
  })
})

describe('simular', () => {
  const itens = [compra({ valor: 800, data: '2026-11-05', competencia: '2027-01-01', espaco: PESSOAL, numero: 3, parcelas: 3 })]
  const meses = ['2027-01-01', '2027-02-01']

  it('diz em que mês cabe e quanto passa onde não cabe', () => {
    expect(simularCompra(meu(itens), meses, { valor: 500, parcelas: 1, fracao: 1 }, 1000)).toEqual([
      { competencia: '2027-01-01', cabe: false, excesso: 300 },
      { competencia: '2027-02-01', cabe: true, excesso: 0 },
    ])
  })

  it('parcelada, vale o mês mais apertado que ela toca; do casal, só a minha parte', () => {
    expect(simularCompra(meu(itens), ['2026-12-01'], { valor: 500, parcelas: 2, fracao: 1 }, 1000)[0]).toMatchObject({ cabe: false, excesso: 50 })
    expect(simularCompra(meu(itens), ['2026-12-01'], { valor: 500, parcelas: 2, fracao: 0.5 }, 1000)[0]?.cabe).toBe(true)
  })

  it('sem régua não inventa resposta', () => {
    expect(simularCompra(meu(itens), meses, { valor: 1, parcelas: 1, fracao: 1 }, null)).toEqual([])
  })
})

describe('selo e sobra', () => {
  it('bem até a referência, atenção até 10% acima, mal depois', () => {
    expect([1000, 1000.01, 1100, 1100.01].map(v => seloDoMes(v, 1000))).toEqual(['bem', 'atencao', 'atencao', 'mal'])
    expect(seloDoMes(10, null)).toBeNull()
    expect(seloDoMes(10, 0)).toBeNull()
  })

  it('a sobra desconta os aportes; sem salário não se inventa', () => {
    expect(sobraDoMes(5000, 3000, 500)).toBe(1500)
    expect(sobraDoMes(null, 3000, 500)).toBeNull()
  })
})

describe('contas de todo mês que a pessoa ensinou', () => {
  const academia = (d: Partial<RecorrenteLida> = {}): RecorrenteLida => ({
    id: 'r1', space_id: CASAL, user_id: EU, chave: 'academia bia', descricao: 'Academia Bia', valor: 199.99,
    divisao: [{ user_id: ELA, peso: 100 }], ultima_data: '2026-12-06', ultima_competencia: DEZ, vista_em: '2026-12-06',
    cancelada_em: null, ...d,
  })
  const conta = (r: RecorrenteLida, itens: ItemDaConta[], visao: Visao, quem = EU) =>
    criarConta({ itens, recorrentes: [recorrenteNaConta(r, quem)], hoje: HOJE }, visao)
  const casal: Visao = { tipo: 'casal', spaceId: CASAL }

  it('é prevista desde a primeira, nos próximos meses, e pesa só para quem deve', () => {
    const noCasal = conta(academia(), [], casal)
    expect(noCasal.mes(DEZ).fixasQueFaltam).toEqual([])
    expect(noCasal.mes('2027-01-01')).toMatchObject({ totalFixas: 199.99 })
    expect(noCasal.mes('2027-05-01')).toMatchObject({ totalFixas: 199.99 })
    expect(conta(academia(), [], { tipo: 'meu' }).mes('2027-01-01').totalFixas).toBe(0)
    expect(conta(academia(), [], { tipo: 'meu' }, ELA).mes('2027-01-01').totalFixas).toBe(199.99)
  })

  it('a que chegou deixa de faltar, mesmo com outro nome', () => {
    const veio = { ...compra({ valor: 199.99, data: '2027-01-06', nome: 'Academia (janeiro)' }), recorrenteId: 'r1' }
    const c = conta(academia(), [veio], casal)
    expect(c.mes('2027-01-01')).toMatchObject({ gasto: 199.99, totalFixas: 0 })
    expect(c.mes('2027-02-01').totalFixas).toBe(199.99)
  })

  it('a do mês lançada à mão, ainda sem a marca, não conta duas vezes', () => {
    const aMao = compra({ valor: 260, data: '2027-01-06', nome: 'Academia Bia' })
    expect(conta(academia(), [aMao], casal).mes('2027-01-01')).toMatchObject({ gasto: 260, totalFixas: 0 })
  })

  it('duas com o mesmo nome são duas, e a cancelada não apaga a ativa', () => {
    const outra = academia({ id: 'r2', valor: 300 })
    const mes = (rs: RecorrenteLida[]) =>
      criarConta({ itens: [], recorrentes: rs.map(r => recorrenteNaConta(r, EU)), hoje: HOJE }, casal).mes('2027-01-01').totalFixas
    expect(mes([academia(), outra])).toBeCloseTo(499.99)
    const cancelada = academia({ id: 'r3', cancelada_em: '2026-12-16' })
    expect(mes([academia(), cancelada])).toBe(199.99)
    expect(mes([cancelada, academia()])).toBe(199.99)
  })

  it('outra compra na mesma loja continua gasto do dia a dia, e a previsão fica', () => {
    const avulsas = [90, 90, 90].map((valor, i) => ({
      id: `a${i}`, descricao: 'Academia Bia', valor, sentido: 'saida', data: `2026-12-1${i}`, competencia: '2027-01-01', destino: null,
      motivo_exclusao: null, parcela_numero: null, parcelas_total: null, chave_compra: null, conta: { tipo: 'cartao' },
    }))
    const r = academia({ divisao: [{ user_id: EU, peso: 100 }] })
    const itens = marcarRecorrentes(itensDaCaixaNaConta(avulsas, PESSOAL), avulsas, [r], EU)
    expect(itens.some(i => i.recorrenteId)).toBe(false)
    expect(conta(r, itens, { tipo: 'meu' }).mes('2027-01-01').totalFixas).toBe(199.99)
    expect(conta(r, itens, { tipo: 'meu' }).ritmoDiario).toBeGreaterThan(0)
  })

  it('a lançada à mão dá baixa em uma só das duas de mesmo nome', () => {
    const rs = [academia({ valor: 183 }), academia({ id: 'r2', valor: 200 })]
    const aMao = compra({ valor: 200, data: '2027-01-06', nome: 'Academia Bia' })
    const c = criarConta({ itens: [aMao], recorrentes: rs.map(r => recorrenteNaConta(r, EU)), hoje: HOJE }, casal)
    expect(c.mes('2027-01-01').totalFixas).toBe(183)
  })

  it('outra compra na loja da conta ensinada é dia a dia, se a do mês já veio', () => {
    const r = academia({ space_id: PESSOAL, divisao: [{ user_id: EU, peso: 100 }] })
    const daConta = { ...compra({ valor: 199.99, data: '2026-12-06', nome: 'Academia Bia', espaco: PESSOAL }), recorrenteId: 'r1' }
    const avulsa = compra({ valor: 150, data: '2026-12-12', nome: 'Academia Bia', espaco: PESSOAL })
    expect(conta(r, [daConta, avulsa], { tipo: 'meu' }).ritmoDiario).toBeGreaterThan(0)
    expect(conta(r, [avulsa], { tipo: 'meu' }).ritmoDiario).toBe(0)
    // Valor de outra ordem também é outra compra, mesmo longe da marcada.
    expect(conta(r, [compra({ valor: 30, data: '2026-12-12', nome: 'Academia Bia', espaco: PESSOAL })], { tipo: 'meu' }).ritmoDiario).toBeGreaterThan(0)
    // Paga em 1º e em 31 de dezembro: a segunda é a de janeiro, e não outra compra.
    const [dia1, dia31] = [{ ...daConta, data: '2026-12-01' }, compra({ valor: 250, data: '2026-12-31', competencia: '2027-01-01', nome: 'Academia Bia', espaco: PESSOAL })]
    expect(criarConta({ itens: [dia1, dia31], recorrentes: [recorrenteNaConta(r, EU)], hoje: '2027-01-10' }, { tipo: 'meu' }).ritmoDiario).toBe(0)
  })

  it('na caixa: o preço novo perto do dia é ela; longe do dia, ou no mês em que já veio, não', () => {
    const naCaixa = (valor: number, data: string) => [{
      id: 'x', descricao: 'Academia Bia', valor, sentido: 'saida', data, competencia: `${data.slice(0, 7)}-01`, destino: null,
      motivo_exclusao: null, parcela_numero: null, parcelas_total: null, chave_compra: null, conta: { tipo: 'cartao' },
    }]
    const marcada = (valor: number, data: string, outros: ItemDaConta[] = []) =>
      marcarRecorrentes([...outros, ...itensDaCaixaNaConta(naCaixa(valor, data), PESSOAL)], naCaixa(valor, data), [academia()], EU)
        .some(i => i.origem === 'caixa' && !!i.recorrenteId)
    expect(marcada(260, '2027-01-07')).toBe(true)
    expect(marcada(260, '2027-01-20')).toBe(false)
    const dezembro = { ...compra({ valor: 199.99, data: '2026-12-06' }), recorrenteId: 'r1' }
    expect(marcada(199.99, '2026-12-20', [dezembro])).toBe(false)
  })

  it('a cobrança do mês nunca é a compra planejada', () => {
    const veio = { ...compra({ valor: 200, data: '2026-12-10', nome: 'Academia Bia' }), recorrenteId: 'r1' }
    const prevista = { id: 'p', spaceId: CASAL, descricao: 'Academia Bia', valor: 200, criadaEm: '2026-12-01', lojas: [], recusadas: [] }
    expect(ligacoesPossiveis([prevista], [veio]).certas).toEqual([])
  })

  it('a cancelada sai da previsão, mesmo com três meses de história', () => {
    const antes = ['2026-10', '2026-11', '2026-12'].map(m => compra({ valor: 199.99, data: `${m}-06`, nome: 'Academia Bia' }))
    expect(conta(academia({ cancelada_em: '2026-12-16' }), antes, casal).mes('2027-01-01').totalFixas).toBe(0)
  })

  it('as cobranças antigas da caixa não viram outra conta fixa nem gasto do dia a dia', () => {
    const caixa = ['2026-09', '2026-10', '2026-11'].map((m, i) => ({
      id: `t${i}`, descricao: 'Academia Bia', valor: 199.99, sentido: 'saida', data: `${m}-06`, competencia: `${m}-01`, destino: null,
      motivo_exclusao: null, parcela_numero: null, parcelas_total: null, chave_compra: null, conta: { tipo: 'cartao' },
    }))
    const itens = marcarRecorrentes(itensDaCaixaNaConta(caixa, PESSOAL), caixa, [academia()], EU)
    const minha = conta(academia(), itens, { tipo: 'meu' })
    expect(minha.fixas).toEqual([])
    expect(minha.ritmoDiario).toBe(0)
    expect(minha.mes('2026-11-01').gasto).toBe(199.99)
    // Da outra pessoa do casal: o que está na caixa dela não é minha cobrança.
    expect(marcarRecorrentes(itens.map(i => ({ ...i, recorrenteId: undefined })), caixa, [academia()], ELA).some(i => i.recorrenteId)).toBe(false)
  })
})
