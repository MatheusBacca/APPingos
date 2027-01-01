/**
 * "Minha fatura", "Mês a mês" e "Faturas" têm de mostrar o mesmo valor, em qualquer
 * virada, e a visão do casal não pode mudar por causa do extrato de um dos dois.
 */
import { computed, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { criarConta, itemDaCompra, itensDaCaixaNaConta } from '~/lib/conta-do-mes'
import type { CobrancaDaCompra, DadosDaConta, ItemDaConta, TransacaoParaConta } from '~/lib/conta-do-mes'
import { minhaFaturaDoMes } from '~/lib/cartoes'
import FaturasDoMes from '~/components/FaturasDoMes.vue'
import MesAMes from '~/components/MesAMes.vue'
import ResumoDoMes from '~/components/ResumoDoMes.vue'

// O Nuxt importa estes sozinho; fora dele os componentes os procuram no global.
Object.assign(globalThis, { computed, ref })

const HOJE = '2026-12-16'
const [NOV, DEZ, JAN, FEV] = ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01'] as const
const MEIO = [{ user_id: 'ana', peso: 1 }, { user_id: 'bia', peso: 1 }]

const cobranca = (d: Partial<CobrancaDaCompra> = {}): CobrancaDaCompra => ({
  conta_id: 'roxo', data: '2026-12-10', descricao: 'LOJA', parcela_numero: null, conta: { tipo: 'cartao' }, ...d,
})
const PIX = cobranca({ conta_id: 'corrente', conta: { tipo: 'conta' } })

let n = 0
function compra(d: {
  valor: number, competencia?: string, data?: string, nome?: string, espaco?: string, cobrancas?: CobrancaDaCompra[]
  numero?: number, parcelas?: number, eu?: string, id?: string, recorrente?: string, pesos?: typeof MEIO
}): ItemDaConta {
  const espaco = d.espaco ?? 'pessoal'
  return itemDaCompra({
    id: d.id ?? `c${++n}`, space_id: espaco, descricao: d.nome ?? `Compra ${'abcdefghijklmnopqrstuvwxyz'[n % 26]}`,
    data_compra: d.data ?? '2026-12-10', parcelas: d.parcelas ?? 1, recorrente_id: d.recorrente,
    participantes: d.pesos ?? (espaco === 'pessoal' ? [{ user_id: 'ana', peso: 1 }] : MEIO), cobrancas: d.cobrancas,
  }, { competencia: d.competencia ?? DEZ, numero: d.numero ?? 1, valor: d.valor }, d.eu ?? 'ana', 'pessoal')
}
const transacao = (d: Partial<TransacaoParaConta> & { valor: number }): TransacaoParaConta => ({
  id: `t${++n}`, descricao: 'LOJA QUALQUER', sentido: 'saida', data: '2026-12-10', competencia: DEZ, destino: null, motivo_exclusao: null,
  parcela_numero: null, parcelas_total: null, chave_compra: null, conta_id: 'roxo', conta: { tipo: 'cartao' }, ...d,
})
const caixa = (...ts: TransacaoParaConta[]) => itensDaCaixaNaConta(ts, 'pessoal')
const meu = (itens: ItemDaConta[], extra: Partial<DadosDaConta> = {}) => criarConta({ itens, hoje: HOJE, ...extra }, { tipo: 'meu' })
const casal = (itens: ItemDaConta[]) => criarConta({ itens, hoje: HOJE }, { tipo: 'casal', spaceId: 'casal' })

describe('a minha parte nas faturas, dentro da conta do mês', () => {
  it('separa o cartão do que é fora dele, e os dois somam o gasto', () => {
    const m = meu([
      compra({ valor: 300, espaco: 'casal', cobrancas: [cobranca()] }),
      compra({ valor: 80, cobrancas: [cobranca({ conta_id: 'azul' })] }),
      compra({ valor: 50, cobrancas: [PIX] }),
      compra({ valor: 40, espaco: 'casal' }), // quem pagou foi a Bia: não está em fatura minha
      ...caixa(transacao({ valor: 100 }), transacao({ valor: 30, conta_id: 'corrente', conta: { tipo: 'conta' } })),
    ]).mes(DEZ)
    expect(m.fatura).toMatchObject({ gasto: 330, foraDoCartao: 100, naCaixa: 100, quantosNaCaixa: 1 })
    expect(m.gasto).toBe(430)
    expect([...m.fatura!.porCartao]).toEqual([['roxo', { minha: 250, cheio: 400 }], ['azul', { minha: 80, cheio: 80 }]])
  })

  it('a compra do meu cartão que é só da outra pessoa entra na inteira, não na minha', () => {
    const m = meu([compra({ valor: 90, espaco: 'casal', pesos: [{ user_id: 'bia', peso: 1 }], cobrancas: [cobranca()] })]).mes(DEZ)
    expect(m.fatura).toMatchObject({ gasto: 0, foraDoCartao: 0 })
    expect(m.fatura!.porCartao.get('roxo')).toEqual({ minha: 0, cheio: 90 })
  })

  it('a parcela que o banco ainda não listou cai no cartão das que já vieram', () => {
    const daCompra = (numero: number, competencia: string) =>
      compra({ id: 'tv', valor: 100, numero, parcelas: 3, competencia, cobrancas: [cobranca({ parcela_numero: 1, data: '2026-11-10' })] })
    const itens = [daCompra(1, NOV), daCompra(2, DEZ), daCompra(3, JAN),
      ...caixa(transacao({ valor: 60, competencia: NOV, data: '2026-11-10', parcela_numero: 1, parcelas_total: 2, chave_compra: 'x' }))]
    expect(meu(itens).mes(DEZ).fatura).toMatchObject({ gasto: 160, parcelas: 160, naCaixa: 60 })
    expect(meu(itens).mes(JAN).fatura).toMatchObject({ gasto: 100 })
    expect(meu(itens).mes(FEV).fatura).toMatchObject({ gasto: 0 })
  })

  it('estorno na caixa desconta da fatura', () => {
    expect(meu(caixa(transacao({ valor: 100 }), transacao({ valor: 30, sentido: 'entrada' }))).mes(DEZ).fatura!.gasto).toBe(70)
  })

  it('a soma dos cartões, já arredondados, é o total, e o resto fecha com o gasto', () => {
    const itens = ['roxo', 'azul', 'verde'].map(c => compra({ valor: 10.01, espaco: 'casal', cobrancas: [cobranca({ conta_id: c })] }))
    const { fatura, gasto } = meu(itens).mes(DEZ)
    expect(Math.round([...fatura!.porCartao.values()].reduce((s, c) => s + c.minha, 0) * 100) / 100).toBe(fatura!.gasto)
    expect(Math.round((fatura!.gasto + fatura!.foraDoCartao) * 100) / 100).toBe(gasto)
  })

  it('sem nada fora do cartão, o arredondamento não inventa um centavo lá', () => {
    for (const cartoes of [['roxo', 'azul'], ['roxo', 'azul', 'verde']]) {
      const { fatura, gasto } = meu(cartoes.map(c => compra({ valor: 10.01, espaco: 'casal', cobrancas: [cobranca({ conta_id: c })] }))).mes(DEZ)
      expect(fatura).toMatchObject({ gasto, foraDoCartao: 0 })
    }
  })

  it('deve fechar: só a conta fixa e o dia a dia que vão no cartão', () => {
    const fixa = (nome: string, valor: number, cobrancas: CobrancaDaCompra[]) => ['2026-09', '2026-10', '2026-11'].map(m =>
      compra({ nome, valor, data: `${m}-20`, competencia: `${m}-01`, cobrancas }))
    const itens = [...fixa('Streaming', 40, [cobranca()]), ...fixa('Luz', 90, [PIX]),
      compra({ valor: 300, cobrancas: [cobranca()] }), compra({ valor: 100, cobrancas: [PIX] })]
    const m = meu(itens).mes(DEZ)
    expect(m).toMatchObject({ gasto: 400, totalFixas: 130, estimativa: 200, projecao: 730 })
    expect(m.fatura).toMatchObject({ gasto: 300, totalFixas: 40, estimativa: 150, projecao: 490 })
  })

  it('sem cartão nenhum, tudo é fora do cartão', () => {
    expect(meu([compra({ valor: 50, cobrancas: [PIX] })]).mes(DEZ).fatura).toMatchObject({ gasto: 0, foraDoCartao: 50 })
  })
})

describe('a visão do casal', () => {
  it('não tem fatura, e dá o mesmo número para quem vê e para quem não vê o extrato', () => {
    const itens = (eu: string, cobrancas?: CobrancaDaCompra[]) => [
      ...['2026-09', '2026-10', '2026-11'].map(m => compra({ nome: 'Netflix', valor: 50, data: `${m}-10`, competencia: `${m}-01`, espaco: 'casal', eu })),
      compra({ nome: 'Streaming', valor: 50, espaco: 'casal', eu, cobrancas }),
    ]
    const daAna = casal(itens('ana', [cobranca({ descricao: 'NETFLIX.' })]))
    const daBia = casal(itens('bia'))
    expect(daAna.mes(DEZ).fatura).toBeNull()
    expect(daAna.ritmoDiario).toBe(daBia.ritmoDiario)
    expect(daAna.mes(DEZ).projecao).toBe(daBia.mes(DEZ).projecao)
  })
})

describe('conta fixa que já veio com outro nome', () => {
  const academia = (valor = 183.3, descricao = 'ACADEMIA *CAIO', dia = '06') => ['2026-09', '2026-10', '2026-11'].map(m =>
    transacao({ valor, descricao, data: `${m}-${dia}`, competencia: `${m}-01` }))
  const veio = (d: Partial<Parameters<typeof compra>[0]> = {}, descricao = 'ACADEMIA *CAIO') =>
    compra({ nome: 'Academia', valor: 183.3, data: '2026-12-06', cobrancas: [cobranca({ descricao })], ...d })

  it('a compra salva com outro nome dá baixa pela cobrança do banco', () => {
    expect(meu(caixa(...academia())).mes(DEZ).totalFixas).toBe(183.3)
    expect(meu([...caixa(...academia()), veio()]).mes(DEZ)).toMatchObject({ gasto: 183.3, totalFixas: 0 })
  })

  it('e não entra também no dia a dia', () => {
    expect(meu([...caixa(...academia()), veio()]).ritmoDiario).toBe(0)
  })

  it('no outro sentido também: salva com apelido por meses, e com o nome do banco agora', () => {
    const antes = ['2026-09', '2026-10', '2026-11'].map(m => compra({
      nome: 'Treino', valor: 183.3, data: `${m}-06`, competencia: `${m}-01`, cobrancas: [cobranca({ descricao: 'ACADEMIA *CAIO' })],
    }))
    expect(meu(antes).mes(DEZ).totalFixas).toBe(183.3)
    for (const nome of ['Academia *Caio', 'Academia do centro']) {
      expect(meu([...antes, veio({ nome })]).mes(DEZ)).toMatchObject({ gasto: 183.3, totalFixas: 0 })
    }
  })

  it('outra compra na mesma loja, com a conta já paga, continua sendo dia a dia', () => {
    const contas = caixa(...academia(), transacao({ valor: 183.3, descricao: 'ACADEMIA *CAIO', data: '2026-12-06' }))
    const jogo = veio({ nome: 'Camiseta', valor: 190, data: '2026-12-08' })
    expect(meu([...contas, jogo]).ritmoDiario).toBe(meu([jogo]).ritmoDiario)
  })

  it('duas contas de mesmo valor no mesmo dia são duas: a que veio não dá baixa na outra', () => {
    const itens = caixa(...academia(199.99, 'ACADEMIA *ANA'), ...academia(199.99, 'ACADEMIA *BIA'))
    const uma = veio({ valor: 199.99 }, 'ACADEMIA *ANA')
    expect(meu([...itens, uma]).mes(DEZ).fixasQueFaltam.map(f => f.descricao)).toEqual(['ACADEMIA *BIA'])
  })

  it('outra compra na mesma loja, de valor ou dia bem diferente, não dá baixa', () => {
    expect(meu([...caixa(...academia()), veio({ valor: 20 })]).mes(DEZ).totalFixas).toBe(183.3)
    expect(meu([...caixa(...academia()), veio({ data: '2026-12-15' })]).mes(DEZ).totalFixas).toBe(183.3)
  })

  it('duas contas na mesma loja: cada cobrança dá baixa na de valor mais próximo, em qualquer ordem', () => {
    const conta = (nome: string, valor: number) => ['2026-09', '2026-10', '2026-11'].map(m => compra({
      nome, valor, data: `${m}-10`, competencia: `${m}-01`, cobrancas: [cobranca({ descricao: 'LOJA DE APPS' })],
    }))
    const contas = [...conta('Musica', 21.9), ...conta('Nuvem', 14.9)]
    const chegou = (valor: number) => transacao({ valor, descricao: 'LOJA DE APPS', data: '2026-12-10' })
    for (const ordem of [[14.9, 21.9], [21.9, 14.9]]) {
      expect(meu([...contas, ...caixa(...ordem.map(chegou))]).mes(DEZ).fixasQueFaltam).toEqual([])
    }
    expect(meu([...contas, ...caixa(chegou(14.9))]).mes(DEZ).fixasQueFaltam.map(f => f.descricao)).toEqual(['Musica'])
  })

  it('a cobrança de uma conta de todo mês não paga outra', () => {
    expect(meu([...caixa(...academia()), veio({ recorrente: 'r1' })]).mes(DEZ).totalFixas).toBe(183.3)
  })
})

describe('os três lugares da tela mostram o mesmo valor', () => {
  const ciclo = { inicio: '2026-12-05', fechamento: '2027-01-04', vencimento: '2027-01-11', fonte: 'banco' as const }
  const itens = [
    compra({ valor: 300.01, espaco: 'casal', cobrancas: [cobranca()] }),
    compra({ valor: 80, cobrancas: [cobranca({ conta_id: 'azul' })] }),
    compra({ valor: 50, cobrancas: [PIX] }),
    compra({ valor: 70, competencia: NOV, data: '2026-11-10', cobrancas: [cobranca()] }),
    ...caixa(transacao({ valor: 100, parcela_numero: 1, parcelas_total: 3, chave_compra: 'k' })),
  ]
  const conta = meu(itens)
  const global = { stubs: { NuxtLink: { template: '<a><slot /></a>' }, SeloDoBanco: true, Button: { template: '<button><slot /></button>' } } }
  const texto = (w: { find: (s: string) => { text: () => string } }, id: string) => w.find(`[data-testid="${id}"]`).text()

  for (const [nome, competencia, valor] of [['fechado', NOV, '70,00'], ['aberto', DEZ, '330,01'], ['à frente, só parcelas', JAN, '100,00'], ['à frente, vazio', '2027-06-01', '0,00']] as const) {
    it(`mês ${nome}`, () => {
      const mes = conta.mes(competencia)
      const faturas = ['roxo', 'azul'].flatMap((contaId) => {
        const f = minhaFaturaDoMes({ competencia, contaId, ciclo, fechadas: [], lancamentos: [], hoje: HOJE }, mes.fatura!.porCartao.get(contaId))
        return f ? [{ id: contaId, nome: contaId, banco: contaId, ...f }] : []
      })
      const regua = { valor: 1000, origem: 'plano' as const }
      const resumo = mount(ResumoDoMes, { global, props: {
        conta: mes, selo: null, regua, sobra: { rotulo: 'Sobra', valor: 1, detalhe: '' },
        fatura: { fechaEm: competencia === DEZ ? ciclo.fechamento : null, vencimentos: [] },
      } })
      const mesAMes = mount(MesAMes, { global, props: { meses: [mes], simulando: new Map(), regua: 1000, selecionado: competencia, aberto: mes, comFatura: true } })
      const lista = mount(FaturasDoMes, { global, props: { competencia, faturas, minha: mes.fatura!.gasto, carregando: false, erro: false, temCartao: true } })

      expect(texto(resumo, 'gasto')).toContain(valor)
      if (mes.fatura!.gasto) {
        expect(texto(mesAMes, 'legenda-fatura')).toContain(valor)
        expect(texto(lista, 'minhas-faturas')).toContain(valor)
        const partes = faturas.reduce((s, f) => s + (f.minha ?? 0), 0)
        expect(Math.round(partes * 100) / 100).toBe(mes.fatura!.gasto)
      }
      // "Deve fechar em" só com fatura aberta; o total continua sendo o do mês inteiro.
      expect(resumo.find('[data-testid="fatura-projecao"]').exists()).toBe(competencia === DEZ)
      expect(resumo.find('[data-testid="projecao"]').exists()).toBe(true)
    })
  }

  it('quando o banco listou menos que a minha parte, a lista não chama aquilo de fatura inteira', () => {
    const f = { estado: 'aberta' as const, total: 0, projecao: 87, fechamento: '2027-01-04', vencimento: '2027-01-11' }
    const w = mount(FaturasDoMes, { global, props: { competencia: DEZ, faturas: [{ id: 'roxo', nome: 'Roxo', banco: 'Roxo', minha: 100, fatura: f }], minha: 100, carregando: false, erro: false, temCartao: true } })
    expect(w.text()).toMatch(/o banco listou R\$\s0,00 até agora/)
    // Nem diz que a inteira fecharia abaixo da minha parte.
    expect(w.text()).not.toContain('A inteira deve fechar em')
  })

  it('no casal o resumo continua com o gasto do mês e sem fatura', () => {
    const mes = casal(itens).mes(DEZ)
    const w = mount(ResumoDoMes, { global, props: { conta: mes, selo: null, regua: { valor: null, origem: null }, sobra: { rotulo: 'Sobra', valor: null, detalhe: '' } } })
    expect(texto(w, 'gasto')).toContain('300,01')
    expect(w.text()).toContain('Gasto até agora em dezembro')
    expect(w.text()).not.toContain('Fora do cartão')
  })
})
