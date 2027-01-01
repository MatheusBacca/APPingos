/**
 * A conta do mês — a única.
 *
 * "Quanto gastei", "como o mês deve fechar" e "ele vai bem ou mal" aparecem em
 * várias telas (o painel de Orçamentos, o Planejamento, Chico Moedas, o resumo do
 * início) e num aviso que nasce no servidor. Todas leem daqui: um número
 * diferente em duas telas é pior do que nenhum.
 *
 * Mora em `_shared/`, e não em `app/lib/`, pelo mesmo motivo de
 * `importacao-bancaria.ts`: a Edge Function que avisa quando o mês piora faz a
 * mesma conta, e o bundler do Deno só enxerga `supabase/functions/`. O app importa
 * por `~/lib/conta-do-mes`. Regra da pasta: ZERO imports de runtime.
 *
 * Duas visões da mesma lista de itens, que nunca se somam:
 *
 *   MEU    — o que é só meu, mais a MINHA PARTE do que é dividido em todos os
 *            espaços, mais o que ainda espera destino na caixa de entrada (inteiro,
 *            até ser classificado). A contribuição ao casal não entra: a minha parte
 *            real já é o gasto, e somar as duas contaria o dinheiro duas vezes.
 *   CASAL  — as compras do espaço, pelo valor cheio. Só dado do espaço: nem a
 *            caixa, nem a fatura, nem o salário de ninguém. Por isso dá o mesmo
 *            número para os dois.
 *
 * Arredonda só no fim de cada soma, nunca item a item.
 */

const centavos = (v: number) => Math.round(v * 100) / 100

// ---- Datas (AAAA-MM-DD, sem fuso) ---------------------------------------------

const dois = (n: number) => String(n).padStart(2, '0')
const partes = (iso: string) => ({ ano: Number(iso.slice(0, 4)), mes: Number(iso.slice(5, 7)), dia: Number(iso.slice(8, 10)) })
const ancora = (iso: string) => `${iso.slice(0, 7)}-01`

function maisMeses(competencia: string, n: number): string {
  const { ano, mes } = partes(competencia)
  const total = ano * 12 + (mes - 1) + n
  return `${Math.floor(total / 12)}-${dois((total % 12) + 1)}-01`
}

function maisDias(iso: string, n: number): string {
  const { ano, mes, dia } = partes(iso)
  return new Date(Date.UTC(ano, mes - 1, dia + n)).toISOString().slice(0, 10)
}

function diasDoMes(competencia: string): number {
  const { ano, mes } = partes(competencia)
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)
}

/** O dia `dia` dentro da competência, encostando no último dia do mês curto. */
export function diaNaCompetencia(competencia: string, dia: number): string {
  return `${competencia.slice(0, 8)}${dois(Math.min(Math.max(dia, 1), diasDoMes(competencia)))}`
}

// ---- Os itens -----------------------------------------------------------------

/** Um lançamento visto de dentro de um mês: a parcela daquele mês, não o total. */
export interface ItemDaConta {
  /** Única na lista: a compra e a parcela, ou a transação. */
  chave: string
  origem: 'compra' | 'caixa'
  /** O id da compra ou o da transação. */
  id: string
  /** A gaveta. O que está na caixa é da pessoa, e leva o espaço pessoal dela. */
  spaceId: string | null
  descricao: string
  categoria: string | null
  /** A cor da categoria (`CorCategoria` no app). */
  cor: string | null
  /** O valor cheio. Negativo = estorno no cartão, ainda sem destino. */
  valor: number
  /** A minha parte dele, pelo rateio. */
  minhaParte: number
  /** O dia da compra — pode ser de outro mês, numa parcela ou no fim do ciclo do cartão. */
  data: string
  competencia: string
  numero: number
  parcelas: number
  /** O nome sem o que muda de um mês para outro: é por ele que se acha a repetição. */
  assinatura: string
  /** O banco ainda não confirmou: conta no mês, mas não serve para ligar a nada. */
  pendente?: boolean
  /** Mudou de lugar, não foi gasto: não pesa e não pode ser uma compra prevista. */
  aplicacao?: boolean
  /** É uma cobrança desta conta de todo mês (`compra_recorrente`). */
  recorrenteId?: string
  /** O meu cartão em que ela caiu. Ausente: Pix, transferência, conta, ou foi outra pessoa que pagou. */
  cartaoId?: string
  /** Com que nome a cobrança veio no meu extrato, quando a compra foi salva com outro. */
  nomeNoBanco?: string
}

/** "NETFLIX.COM 08/12" e "Netflix com" são a mesma conta. */
export function assinaturaDe(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .replace(/\b(pix|enviado|pagamento|pagto|pgto|compra|debito|credito|automatico|parcela|para|de|do|da)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** O lançamento do MEU extrato que virou a compra: diz o cartão e o nome que o banco deu. */
export interface CobrancaDaCompra {
  conta_id: string
  data: string
  descricao: string
  estabelecimento_nome?: string | null
  contraparte_nome?: string | null
  parcela_numero: number | null
  conta: { tipo: string } | null
}

/** Como as duas pontas as leem, junto da compra. Com a RLS vêm só as minhas; sem ela, filtre pela pessoa. */
export const COBRANCAS_DA_COMPRA
  = 'cobrancas:transacao_bancaria!transacao_bancaria_compra_id_fkey(conta_id, data, descricao, estabelecimento_nome, contraparte_nome, parcela_numero, conta:conta_bancaria(tipo))'

/** O nome que serve para achar a repetição de um lançamento do banco. */
const assinaturaNoBanco = (t: Pick<CobrancaDaCompra, 'descricao' | 'estabelecimento_nome' | 'contraparte_nome'>) =>
  assinaturaDe(t.estabelecimento_nome || t.contraparte_nome || t.descricao)

export interface CompraParaConta {
  id: string
  space_id: string
  descricao: string
  data_compra: string
  parcelas: number
  participantes: ReadonlyArray<{ user_id: string, peso: number }>
  categoria?: { nome: string, cor?: string | null } | null
  /** No banco foi aplicação ou resgate: quem marca é o banco de dados (ver `ehAplicacao`). */
  aplicacao?: boolean
  recorrente_id?: string | null
  cobrancas?: ReadonlyArray<CobrancaDaCompra> | null
}

export interface ParcelaParaConta {
  competencia: string
  numero: number
  valor: number
}

/** A mesma divisão de `parteDe` (`~/types/orcamento`): o peso sobre a soma dos pesos. */
export function fracaoDaPessoa(participantes: ReadonlyArray<{ user_id: string, peso: number }>, eu: string | null): number {
  const soma = participantes.reduce((t, p) => t + Number(p.peso), 0)
  if (soma <= 0 || !eu) return 0
  return Number(participantes.find(p => p.user_id === eu)?.peso ?? 0) / soma
}

/**
 * A compra pessoal que, no banco, foi aplicação ou resgate: quem a classificou na
 * caixa como "Pessoal" não gastou, só mudou o dinheiro de lugar.
 *
 * A marca é `compra.aplicacao`, mantida por gatilho a partir do lançamento da conta
 * corrente (`recalcular_aplicacao`), e não do nome da compra: "Caixinha de som" é
 * gasto. Só no espaço pessoal: no do casal, os dois precisam ver o mesmo número.
 */
export function ehAplicacao(compra: Pick<CompraParaConta, 'space_id' | 'aplicacao'>, espacoPessoalId: string | null): boolean {
  return !!compra.aplicacao && !!espacoPessoalId && compra.space_id === espacoPessoalId
}

/**
 * A cobrança de uma parcela: a dela ou, enquanto o banco não a listou, a mais recente
 * da mesma compra — a parcela que vem cai no cartão das que já vieram.
 */
function cobrancaDaParcela(compra: CompraParaConta, numero: number): CobrancaDaCompra | null {
  const cobrancas = [...compra.cobrancas ?? []].sort((a, b) =>
    Number(b.conta?.tipo === 'cartao') - Number(a.conta?.tipo === 'cartao')
    || Number(b.parcela_numero === numero) - Number(a.parcela_numero === numero)
    || (b.parcela_numero ?? 0) - (a.parcela_numero ?? 0)
    || b.data.localeCompare(a.data))
  return cobrancas[0] ?? null
}

/**
 * Uma parcela de uma compra lançada. No espaço pessoal, é inteira de quem olha —
 * menos a aplicação, que não pesa nada: sem parte minha, ela sai do mês, do ritmo e
 * das contas fixas.
 */
export function itemDaCompra(
  compra: CompraParaConta,
  parcela: ParcelaParaConta,
  eu: string | null,
  espacoPessoalId: string | null,
): ItemDaConta {
  const valor = Number(parcela.valor)
  const pessoal = !!espacoPessoalId && compra.space_id === espacoPessoalId
  const aplicacao = ehAplicacao(compra, espacoPessoalId)
  const assinatura = assinaturaDe(compra.descricao)
  const cobranca = cobrancaDaParcela(compra, parcela.numero)
  const nomeNoBanco = cobranca ? assinaturaNoBanco(cobranca) : ''
  return {
    chave: `${compra.id}:${parcela.numero}`,
    origem: 'compra',
    id: compra.id,
    spaceId: compra.space_id,
    descricao: compra.descricao,
    categoria: compra.categoria?.nome ?? null,
    cor: compra.categoria?.cor ?? null,
    valor,
    minhaParte: aplicacao ? 0 : pessoal ? valor : valor * fracaoDaPessoa(compra.participantes, eu),
    data: compra.data_compra,
    competencia: parcela.competencia,
    numero: parcela.numero,
    parcelas: compra.parcelas,
    assinatura,
    ...(aplicacao ? { aplicacao } : {}),
    ...(compra.recorrente_id ? { recorrenteId: compra.recorrente_id } : {}),
    ...(cobranca?.conta?.tipo === 'cartao' ? { cartaoId: cobranca.conta_id } : {}),
    ...(nomeNoBanco && nomeNoBanco !== assinatura ? { nomeNoBanco } : {}),
  }
}

export interface TransacaoParaConta {
  id: string
  descricao: string
  valor: number
  sentido: string
  data: string
  competencia: string
  destino: string | null
  motivo_exclusao: string | null
  parcela_numero: number | null
  parcelas_total: number | null
  chave_compra: string | null
  categoria_pluggy?: string | null
  estabelecimento_nome?: string | null
  contraparte_nome?: string | null
  pendente?: boolean
  conta_id: string
  conta: { tipo: string } | null
}

/**
 * Se a transação parece aplicação ou resgate — dinheiro que muda de lugar, não gasto.
 * A mesma régua está no banco (`parece_aplicacao`): mudar uma é mudar a outra.
 */
export function pareceAplicacao(t: { descricao: string, categoria_pluggy?: string | null }): boolean {
  if (/^investments?$/i.test(t.categoria_pluggy ?? '')) return true
  return /\b(aplica[cç][aã]o|resgate|rdb|cdb|caixinha|investimento|tesouro|lci|lca)\b/i.test(t.descricao)
}

/**
 * Quanto uma linha da caixa pesa no meu mês, com sinal, ou `null` se não é gasto.
 *
 * Saída sem destino conta inteira até alguém classificá-la: escondê-la deixaria o
 * mês parecer melhor do que está. Entrada só interessa no cartão, onde é estorno;
 * na conta corrente é dinheiro chegando, e isso é renda.
 */
export function pesoNaCaixa(t: TransacaoParaConta): number | null {
  if (t.destino !== null || t.motivo_exclusao) return null
  // No cartão não se aplica nada: "CAIXINHA DE SOM" lá é gasto.
  if (t.conta?.tipo !== 'cartao' && pareceAplicacao(t)) return null
  if (t.sentido === 'saida') return Number(t.valor)
  return t.conta?.tipo === 'cartao' ? -Number(t.valor) : null
}

/**
 * O que está na caixa de entrada, como itens do meu mês — e as parcelas que ainda
 * vêm. O banco lança uma parcela por mês; as seguintes já são compromisso, e sem
 * elas os meses à frente pareceriam folgados até a compra ser classificada.
 */
export function itensDaCaixaNaConta(transacoes: ReadonlyArray<TransacaoParaConta>, espacoPessoalId: string | null): ItemDaConta[] {
  const itens: ItemDaConta[] = []
  const ultima = new Map<string, ItemDaConta>()

  for (const t of transacoes) {
    const valor = pesoNaCaixa(t)
    if (valor === null) continue
    const item: ItemDaConta = {
      chave: t.id,
      origem: 'caixa',
      id: t.id,
      spaceId: espacoPessoalId,
      descricao: t.descricao,
      categoria: null,
      cor: null,
      valor,
      minhaParte: valor,
      data: t.data,
      competencia: t.competencia,
      numero: t.parcela_numero ?? 1,
      parcelas: Math.max(t.parcelas_total ?? 1, 1),
      assinatura: assinaturaNoBanco(t),
      pendente: !!t.pendente,
      ...(t.conta?.tipo === 'cartao' ? { cartaoId: t.conta_id } : {}),
    }
    itens.push(item)
    if (item.parcelas > 1 && t.chave_compra && valor > 0) {
      const anterior = ultima.get(t.chave_compra)
      if (!anterior || item.numero > anterior.numero) ultima.set(t.chave_compra, item)
    }
  }

  for (const [chave, u] of ultima) {
    for (let n = u.numero + 1; n <= u.parcelas; n++) {
      itens.push({ ...u, chave: `${chave}:${n}`, numero: n, competencia: maisMeses(u.competencia, n - u.numero) })
    }
  }
  return itens
}

// ---- As visões ----------------------------------------------------------------

export type Visao = { tipo: 'meu' } | { tipo: 'casal', spaceId: string }

export interface ItemNaVisao extends ItemDaConta {
  /** Quanto ele pesa nesta visão: a minha parte, ou o valor cheio no casal. */
  peso: number
}

export function itensNaVisao(itens: ReadonlyArray<ItemDaConta>, visao: Visao): ItemNaVisao[] {
  if (visao.tipo === 'casal') {
    // Sem o que vem do extrato: só o dono o lê, e o número do casal seria um para cada.
    return itens
      .filter(i => i.origem === 'compra' && i.spaceId === visao.spaceId)
      .map(({ cartaoId: _, nomeNoBanco: __, ...i }) => ({ ...i, peso: i.valor }))
  }
  return itens.filter(i => i.minhaParte !== 0).map(i => ({ ...i, peso: i.minhaParte }))
}

// ---- Contas fixas -------------------------------------------------------------

/** O que a pessoa corrigiu: "isto não é fixo" ou "isto é, e custa tanto". */
export interface AjusteDeFixa {
  space_id: string
  assinatura: string
  descricao: string
  fixa: boolean
  valor: number | null
  dia: number | null
}

export interface ContaFixa {
  spaceId: string | null
  assinatura: string
  descricao: string
  valor: number
  /** Que fração dela é minha. */
  minhaFracao: number
  dia: number
  ajustada: boolean
  /** A conta de todo mês que a pessoa ensinou; ausente na que o app achou pela repetição. */
  recorrenteId?: string
  /** O último mês que ela já cobriu. */
  veioAte?: string
  /** O cartão em que ela veio da última vez. */
  cartaoId?: string
  /** Com que nomes ela veio no banco, para achar a próxima se a compra for salva com outro. */
  nomesNoBanco?: string[]
}

/** O que a pessoa ensinou a esperar (`compra_recorrente`), do ponto de vista de quem olha. */
export interface RecorrenteNaConta {
  id: string
  spaceId: string
  assinatura: string
  descricao: string
  valor: number
  minhaFracao: number
  dia: number
  veioAte: string
  cancelada: boolean
}

const mediana = (ns: number[]) => {
  const o = [...ns].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2
}

const nomesNoBanco = (itens: ReadonlyArray<ItemDaConta>) => [...new Set(itens.map(i => i.nomeNoBanco ?? i.assinatura))]

/** A distância entre dois dias do mês dando a volta: do 30 ao 2 são poucos dias. */
export const distanciaDeDias = (a: number, b: number) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b))

/**
 * As contas que se repetem todo mês, pelos últimos 90 dias.
 *
 * Uma vez por mês, em pelo menos três meses, em dias próximos e com valor parecido
 * (a luz varia; o mercado, que aparece várias vezes, não é conta fixa). A que não
 * veio nem neste mês nem no passado foi cancelada. Pelo mês da DATA, e não da
 * competência: a assinatura que cai perto do fechamento do cartão pula de fatura
 * e apareceria duas vezes num mês e nenhuma no outro.
 *
 * As que a pessoa ensinou (`recorrentes`) valem desde a primeira, sem esperar três
 * meses, e saem quando o banco para de trazer.
 */
export function contasFixas(
  itens: ReadonlyArray<ItemDaConta>,
  ajustes: ReadonlyArray<AjusteDeFixa>,
  hoje: string,
  recorrentes: ReadonlyArray<RecorrenteNaConta> = [],
): ContaFixa[] {
  const mes = ancora(hoje)
  const desde = maisMeses(mes, -3)
  const grupos = new Map<string, ItemDaConta[]>()
  const chaveDe = (spaceId: string | null, assinatura: string) => `${spaceId ?? ''}|${assinatura}`

  for (const i of itens) {
    if (i.recorrenteId || i.parcelas > 1 || i.valor <= 0 || !i.assinatura || i.data < desde || i.data > hoje) continue
    const chave = chaveDe(i.spaceId, i.assinatura)
    grupos.set(chave, [...(grupos.get(chave) ?? []), i])
  }

  const fixas = new Map<string, ContaFixa>()
  for (const [chave, grupo] of grupos) {
    const ordenado = [...grupo].sort((a, b) => a.data.localeCompare(b.data))
    const meses = new Set(ordenado.map(i => ancora(i.data)))
    const ultimo = ordenado.at(-1)!
    if (meses.size < 3 || meses.size !== ordenado.length || ancora(ultimo.data) < maisMeses(mes, -1)) continue

    const valor = mediana(ordenado.map(i => i.valor))
    const dia = Math.round(mediana(ordenado.map(i => partes(i.data).dia)))
    if (ordenado.some(i => Math.abs(i.valor - valor) > valor * 0.35)) continue
    if (ordenado.some(i => distanciaDeDias(partes(i.data).dia, dia) > 6)) continue

    fixas.set(chave, {
      spaceId: ultimo.spaceId,
      assinatura: ultimo.assinatura,
      descricao: ultimo.descricao,
      valor: centavos(valor),
      minhaFracao: ultimo.minhaParte / ultimo.valor,
      dia,
      ajustada: false,
      cartaoId: ultimo.cartaoId,
      nomesNoBanco: nomesNoBanco(ordenado),
    })
  }

  for (const a of ajustes) {
    const chave = chaveDe(a.space_id, a.assinatura)
    if (!a.fixa) {
      fixas.delete(chave)
      continue
    }
    const detectada = fixas.get(chave)
    const referencia = [...itens].filter(i => i.spaceId === a.space_id && i.assinatura === a.assinatura && i.valor > 0)
      .sort((x, y) => x.data.localeCompare(y.data)).at(-1)
    const valor = a.valor ?? detectada?.valor ?? referencia?.valor
    if (!valor) continue
    fixas.set(chave, {
      spaceId: a.space_id,
      assinatura: a.assinatura,
      descricao: a.descricao,
      valor: centavos(Number(valor)),
      minhaFracao: detectada?.minhaFracao ?? (referencia ? referencia.minhaParte / referencia.valor : 1),
      dia: a.dia ?? detectada?.dia ?? (referencia ? partes(referencia.data).dia : 1),
      ajustada: true,
      cartaoId: detectada ? detectada.cartaoId : referencia?.cartaoId,
      nomesNoBanco: detectada?.nomesNoBanco ?? (referencia ? nomesNoBanco([referencia]) : []),
    })
  }

  /*
   * O que a pessoa ensinou vem por último e toma o lugar do que se achou pela repetição
   * com o mesmo nome. Cada uma pelo seu id: duas podem se chamar "Academia".
   */
  for (const r of recorrentes) fixas.delete(chaveDe(r.spaceId, r.assinatura))
  for (const r of recorrentes) {
    if (r.cancelada) continue
    const ultima = itens.filter(i => i.recorrenteId === r.id).sort((a, b) => a.data.localeCompare(b.data)).at(-1)
    fixas.set(`recorrente|${r.id}`, {
      spaceId: r.spaceId,
      assinatura: r.assinatura,
      descricao: r.descricao,
      valor: centavos(r.valor),
      minhaFracao: r.minhaFracao,
      dia: r.dia,
      ajustada: false,
      recorrenteId: r.id,
      veioAte: r.veioAte,
      cartaoId: ultima?.cartaoId,
    })
  }

  return [...fixas.values()].sort((a, b) => a.dia - b.dia || b.valor - a.valor)
}

/**
 * A compra salva com outro nome cuja cobrança é desta conta fixa: o mesmo nome no banco,
 * em valor e dia próximos (a mesma folga de `contasFixas`). A que já é de uma conta de
 * todo mês não paga outra, ainda que as duas venham da mesma loja.
 */
function ehCobrancaDe(i: ItemDaConta, f: ContaFixa): boolean {
  return !!f.nomesNoBanco?.includes(i.nomeNoBanco ?? i.assinatura) && !f.recorrenteId && !i.recorrenteId && i.parcelas === 1
    && Math.abs(i.valor - f.valor) <= f.valor * 0.35
    && distanciaDeDias(partes(i.data).dia, f.dia) <= 6
}

/**
 * As contas fixas que ainda não vieram naquele mês. Vieram pelo nome; pelo nome que o
 * banco deu à cobrança, se a compra foi salva com outro (`ehCobrancaDe`); ou, para o que
 * ainda está na caixa com o nome que o banco deu ("VIVO SP" para a "Internet" de
 * sempre), pelo valor quase igual em dia próximo — senão contariam duas vezes. Cada
 * lançamento paga uma só: a Netflix que veio não faz sumir o Spotify do mesmo preço.
 *
 * `pagaram` são as compras que deram baixa pelo nome no banco: são a conta fixa, e não
 * gasto do dia a dia, embora se chamem de outro jeito.
 */
function conferirFixas(fixas: ReadonlyArray<ContaFixa>, doMes: ReadonlyArray<ItemDaConta>, competencia: string): { faltam: ContaFixa[], pagaram: Set<string> } {
  const nomes = new Set(fixas.map(f => f.assinatura))
  const semNome = doMes.filter(i => i.origem === 'caixa' && i.parcelas === 1 && !i.recorrenteId && !nomes.has(i.assinatura))
  const usados = new Set<string>()
  const pagaram = new Set<string>()
  // As que a pessoa ensinou e já vieram; a lançada à mão, sem a marca, dá baixa em uma só.
  const vieram = new Set(fixas.filter(f => f.recorrenteId
    && (competencia <= (f.veioAte ?? '') || doMes.some(i => i.recorrenteId === f.recorrenteId))).map(f => f.recorrenteId))
  for (const i of doMes) {
    if (i.recorrenteId) continue
    const [dela] = fixas
      .filter(f => f.recorrenteId && !vieram.has(f.recorrenteId) && f.spaceId === i.spaceId && f.assinatura === i.assinatura)
      .sort((a, b) => Math.abs(a.valor - i.valor) - Math.abs(b.valor - i.valor))
    if (dela) vieram.add(dela.recorrenteId)
  }
  const semBaixa = fixas.filter(f => (f.recorrenteId ? !vieram.has(f.recorrenteId) : !doMes.some(i => i.assinatura === f.assinatura)))

  // Duas contas da mesma loja têm o mesmo nome no banco: cada cobrança dá baixa na de valor mais próximo.
  const pagas = new Set<ContaFixa>()
  const pares = semBaixa.flatMap(f => doMes.filter(i => !nomes.has(i.assinatura) && ehCobrancaDe(i, f))
    .map(i => ({ f, i, distancia: Math.abs(i.valor - f.valor) })))
    .sort((a, b) => a.distancia - b.distancia || a.i.chave.localeCompare(b.i.chave))
  for (const { f, i } of pares) {
    if (pagas.has(f) || usados.has(i.chave)) continue
    pagas.add(f)
    usados.add(i.chave)
    pagaram.add(i.chave)
  }

  const faltam = semBaixa.filter((f) => {
    if (pagas.has(f)) return false
    if (f.recorrenteId) return true
    const veio = semNome.find(i => !usados.has(i.chave)
      && Math.abs(i.valor - f.valor) <= f.valor * 0.05
      && distanciaDeDias(partes(i.data).dia, f.dia) <= 5)
    if (veio) usados.add(veio.chave)
    return !veio
  })
  return { faltam, pagaram }
}

// ---- Compras previstas --------------------------------------------------------

/** Uma compra que ainda não aconteceu, marcada para um mês. */
export interface CompraPrevista {
  id: string
  spaceId: string
  descricao: string
  valor: number
  parcelas: number
  /** O mês da primeira parcela. */
  competencia: string
  /** O dia sugerido, quando há. */
  data: string | null
  minhaFracao: number
}

/** Quanto da compra cai numa competência — a mesma divisão da view `parcela_mensal`: o resto na última. */
export function parcelaPrevista(p: Pick<CompraPrevista, 'valor' | 'parcelas' | 'competencia'>, competencia: string): number {
  const a = partes(p.competencia)
  const b = partes(competencia)
  const n = (b.ano - a.ano) * 12 + (b.mes - a.mes) + 1
  if (n < 1 || n > p.parcelas) return 0
  const parcela = Math.trunc((p.valor / p.parcelas) * 100 + 1e-6) / 100
  return n < p.parcelas ? parcela : centavos(p.valor - parcela * (p.parcelas - 1))
}

// ---- A conta ------------------------------------------------------------------

export interface DadosDaConta {
  itens: ReadonlyArray<ItemDaConta>
  ajustes?: ReadonlyArray<AjusteDeFixa>
  recorrentes?: ReadonlyArray<RecorrenteNaConta>
  previstas?: ReadonlyArray<CompraPrevista>
  /**
   * Previsões com uma compra que pode ser elas, ainda sem resposta. A compra já está no
   * gasto; contar a previsão junto seria contar duas vezes.
   */
  talvezChegaram?: ReadonlyArray<{ previstaId: string, item: Pick<ItemDaConta, 'origem'> }>
  /** Compras que foram planejadas: grandes e raras, não dizem nada do dia a dia. */
  foraDoRitmo?: ReadonlySet<string>
  hoje: string
}

export type SituacaoDoMes = 'fechado' | 'aberto' | 'futuro'

export interface FixaNoMes extends ContaFixa {
  peso: number
  data: string
}

export interface PrevistaNoMes extends CompraPrevista {
  /** A parcela que cai no mês, já na visão. */
  peso: number
}

/**
 * O que do meu mês está nos meus cartões: a minha parte nas faturas. O resto do mês é
 * `foraDoCartao`, e os dois somam sempre o gasto — é a mesma lista de itens.
 */
export interface FaturaNaConta {
  /** A minha parte em todas as faturas do mês. */
  gasto: number
  /** Por cartão: a minha parte e o valor cheio do que já se conhece dela. */
  porCartao: Map<string, { minha: number, cheio: number }>
  parcelas: number
  naCaixa: number
  quantosNaCaixa: number
  totalFixas: number
  /** Do dia a dia que falta, a parte que costuma ir no cartão. */
  estimativa: number
  /** Como a minha parte deve fechar. */
  projecao: number
  /** Pix, transferência, conta e o que outra pessoa pagou por mim. */
  foraDoCartao: number
}

export interface ContaDoMes {
  competencia: string
  situacao: SituacaoDoMes
  itens: ItemNaVisao[]
  /** O que já está lançado no mês: é o "gasto até agora". */
  gasto: number
  /** Do gasto, o que são parcelas de compras parceladas. */
  parcelas: number
  /** Do gasto, o que ainda espera destino na caixa (só na minha visão). */
  naCaixa: number
  quantosNaCaixa: number
  fixasQueFaltam: FixaNoMes[]
  totalFixas: number
  previstas: PrevistaNoMes[]
  totalPrevistas: number
  /** O dia a dia que ainda deve acontecer. */
  estimativa: number
  /** Como o mês deve fechar (num mês fechado, como fechou). */
  projecao: number
  /** `null` na visão do casal: fatura é da pessoa, e os dois têm de ver o mesmo. */
  fatura: FaturaNaConta | null
}

const JANELA_DO_RITMO = 90
/** Com poucos dias de história, dividir por eles faria um gasto só virar rotina. */
const MINIMO_DE_DIAS = 30

/**
 * Quantos meses as leituras cobrem, contados de hoje: os de trás dão os 90 dias do
 * ritmo e das contas fixas; os da frente, o "Mês a mês" e o fim de uma compra longa
 * simulada. O app e o aviso do servidor usam a mesma, ou dariam números diferentes.
 */
export const JANELA_DA_CONTA = { antes: 4, depois: 36 }

export function criarConta(dados: DadosDaConta, visao: Visao) {
  const { hoje } = dados
  const corrente = ancora(hoje)
  const itens = itensNaVisao(dados.itens, visao)

  const pesoDaFixa = (f: ContaFixa) => (visao.tipo === 'casal' ? f.valor : f.valor * f.minhaFracao)
  const fixas = contasFixas(dados.itens, dados.ajustes ?? [], hoje, dados.recorrentes)
    .filter(f => (visao.tipo === 'casal' ? f.spaceId === visao.spaceId : f.minhaFracao > 0))
    // O nome no banco só o dono do extrato vê (ver `itensNaVisao`).
    .map(f => (visao.tipo === 'casal' ? { ...f, cartaoId: undefined, nomesNoBanco: [] } : f))
  const assinaturasFixas = new Set(fixas.filter(f => !f.recorrenteId).map(f => `${f.spaceId ?? ''}|${f.assinatura}`))
  // Com o nome de uma conta ensinada, sem a marca: é ela (lançada à mão), a não ser que o
  // valor seja de outra ordem ou a marcada esteja a menos de 20 dias — aí é outra compra na loja.
  const ensinadas = fixas.filter(f => f.recorrenteId)
  const marcadas = itens.filter(i => i.recorrenteId)
  const ehEnsinadaSemMarca = (i: ItemNaVisao) => ensinadas.some(f => f.spaceId === i.spaceId && f.assinatura === i.assinatura
    && i.valor >= f.valor / 2 && i.valor <= f.valor * 2
    && !marcadas.some(m => m.recorrenteId === f.recorrenteId && Math.abs(diasEntre(m.data, i.data)) < 20))

  // No casal, a dúvida sobre o que está na caixa de um não muda o número do outro.
  const chegou = new Set((dados.talvezChegaram ?? [])
    .filter(l => visao.tipo === 'meu' || l.item.origem === 'compra').map(l => l.previstaId))
  // A que passou do mês sem acontecer sai da conta até a pessoa dizer o que houve.
  const previstas = (dados.previstas ?? [])
    .filter(p => p.competencia >= corrente && !chegou.has(p.id) && (visao.tipo === 'casal' ? p.spaceId === visao.spaceId : p.minhaFracao > 0))

  const pagaramFixa = new Set([...new Set(itens.map(i => i.competencia))]
    .flatMap(c => [...conferirFixas(fixas, itens.filter(i => i.competencia === c), c).pagaram]))

  /** O dia a dia: nem conta fixa, nem parcela que vem de trás, nem compra planejada. */
  const variavel = (i: ItemNaVisao) =>
    i.numero === 1 && !i.recorrenteId && !assinaturasFixas.has(`${i.spaceId ?? ''}|${i.assinatura}`)
    && !ehEnsinadaSemMarca(i) && !dados.foraDoRitmo?.has(i.id) && !pagaramFixa.has(i.chave)

  const inicioDaJanela = maisDias(hoje, -JANELA_DO_RITMO)
  const naJanela = itens.filter(i => variavel(i) && i.data >= inicioDaJanela && i.data < hoje)
  const primeiroDia = naJanela.reduce((m, i) => (i.data < m ? i.data : m), hoje)
  const pesoNaJanela = naJanela.reduce((s, i) => s + i.peso, 0)
  const ritmoDiario = Math.max(0, pesoNaJanela) / Math.max(diasEntre(primeiroDia, hoje), MINIMO_DE_DIAS)
  /** Quanto do dia a dia vai no cartão, de 0 a 1. */
  const fracaoNoCartao = pesoNaJanela > 0
    ? Math.min(1, Math.max(0, naJanela.filter(i => i.cartaoId).reduce((s, i) => s + i.peso, 0) / pesoNaJanela))
    : 0

  /** A tela pede o mesmo mês várias vezes (o gráfico, a simulação, a régua). */
  const prontos = new Map<string, ContaDoMes>()
  function mes(competencia: string): ContaDoMes {
    const pronto = prontos.get(competencia) ?? calcular(competencia)
    prontos.set(competencia, pronto)
    return pronto
  }

  function calcular(competencia: string): ContaDoMes {
    const situacao: SituacaoDoMes = competencia < corrente ? 'fechado' : competencia > corrente ? 'futuro' : 'aberto'
    const doMes = itens.filter(i => i.competencia === competencia)
    const soma = (lista: ReadonlyArray<{ peso: number }>) => lista.reduce((s, i) => s + i.peso, 0)
    const caixa = doMes.filter(i => i.origem === 'caixa')

    const fixasQueFaltam = situacao === 'fechado'
      ? []
      : conferirFixas(fixas, doMes, competencia).faltam
          .map(f => ({ ...f, peso: pesoDaFixa(f), data: diaNaCompetencia(competencia, f.dia) }))

    // Mês encerrado não tem previsão: a compra aconteceu (e está nos itens) ou não.
    const previstasDoMes = situacao === 'fechado'
      ? []
      : previstas.flatMap((p) => {
          const parcela = parcelaPrevista(p, competencia)
          return parcela > 0 ? [{ ...p, peso: visao.tipo === 'casal' ? parcela : parcela * p.minhaFracao }] : []
        })

    let estimativa = 0
    if (situacao === 'aberto') estimativa = ritmoDiario * (diasDoMes(competencia) - partes(hoje).dia)
    // Num mês à frente o dia a dia típico é o mês inteiro, menos o que dele já foi
    // lançado (a compra de hoje num cartão que já fechou é do mês que vem).
    else if (situacao === 'futuro') estimativa = Math.max(0, ritmoDiario * diasDoMes(competencia) - soma(doMes.filter(variavel)))

    /*
     * As parcelas da conta são arredondadas antes da soma final: a tela mostra
     * "gasto + o que ainda vem = deve fechar", e a pessoa confere somando.
     */
    const gasto = centavos(soma(doMes))
    const totalFixas = centavos(soma(fixasQueFaltam))
    const totalPrevistas = centavos(soma(previstasDoMes))
    estimativa = centavos(estimativa)

    function faturaNaConta(): FaturaNaConta {
      const noCartao = doMes.filter(i => i.cartaoId)
      const porCartao = new Map<string, { minha: number, cheio: number }>()
      // O cheio vem da lista toda: a compra do meu cartão que é só de outra pessoa também é cobrada nele.
      for (const i of dados.itens) {
        if (!i.cartaoId || i.competencia !== competencia) continue
        const c = porCartao.get(i.cartaoId) ?? { minha: 0, cheio: 0 }
        porCartao.set(i.cartaoId, { minha: c.minha + i.minhaParte, cheio: c.cheio + i.valor })
      }
      for (const [id, c] of porCartao) porCartao.set(id, { minha: centavos(c.minha), cheio: centavos(c.cheio) })
      const foraDoCartao = centavos(soma(doMes.filter(i => !i.cartaoId)))
      const daFatura = centavos(gasto - foraDoCartao)
      // O centavo do arredondamento vai no maior: a lista da tela tem de dar o total dela.
      const maior = [...porCartao.values()].sort((a, b) => b.minha - a.minha)[0]
      if (maior) maior.minha = centavos(maior.minha + daFatura - [...porCartao.values()].reduce((s, c) => s + c.minha, 0))
      const fixasNoCartao = centavos(soma(fixasQueFaltam.filter(f => f.cartaoId)))
      const estimativaNoCartao = centavos(estimativa * fracaoNoCartao)
      return {
        gasto: daFatura,
        porCartao,
        parcelas: centavos(soma(noCartao.filter(i => i.parcelas > 1))),
        naCaixa: centavos(soma(noCartao.filter(i => i.origem === 'caixa'))),
        quantosNaCaixa: noCartao.filter(i => i.origem === 'caixa').length,
        totalFixas: fixasNoCartao,
        estimativa: estimativaNoCartao,
        // A compra prevista não diz como será paga; conta no cartão, que é onde a tela a simula.
        projecao: centavos(daFatura + fixasNoCartao + totalPrevistas + estimativaNoCartao),
        foraDoCartao,
      }
    }

    return {
      competencia,
      situacao,
      itens: doMes,
      gasto,
      parcelas: centavos(soma(doMes.filter(i => i.parcelas > 1))),
      naCaixa: centavos(soma(caixa)),
      quantosNaCaixa: caixa.length,
      fixasQueFaltam,
      totalFixas,
      previstas: previstasDoMes,
      totalPrevistas,
      estimativa,
      projecao: centavos(gasto + totalFixas + totalPrevistas + estimativa),
      fatura: visao.tipo === 'meu' ? faturaNaConta() : null,
    }
  }

  return {
    visao,
    fixas,
    ritmoDiario: centavos(ritmoDiario),
    mes,
    /** A régua de quem não tem planejamento: a média dos três últimos meses fechados. */
    media: () => {
      const gastos = [1, 2, 3].map(n => mes(maisMeses(corrente, -n)).gasto).filter(g => g > 0)
      return gastos.length ? centavos(gastos.reduce((s, g) => s + g, 0) / gastos.length) : null
    },
  }
}

export type Conta = ReturnType<typeof criarConta>

// ---- O selo -------------------------------------------------------------------

export type Selo = 'bem' | 'atencao' | 'mal'

export const SELO_ROTULO: Record<Selo, string> = { bem: 'Bem', atencao: 'Atenção', mal: 'Mal' }

/** Até a referência vai bem; até 10% acima, atenção; daí em diante, mal. Sem referência não há selo. */
export function seloDoMes(projecao: number, referencia: number | null | undefined): Selo | null {
  if (!referencia || referencia <= 0) return null
  if (centavos(projecao) <= centavos(referencia)) return 'bem'
  return centavos(projecao) <= centavos(referencia * 1.1) ? 'atencao' : 'mal'
}

const GRAVIDADE: Record<Selo, number> = { bem: 0, atencao: 1, mal: 2 }

/** O que sobra do salário depois do gasto e do que foi guardado. `null` sem salário: seria inventar a base. */
export function sobraDoMes(salario: number | null | undefined, gasto: number, aportes: number): number | null {
  return salario ? centavos(salario - gasto - aportes) : null
}

// ---- O calendário -------------------------------------------------------------

/**
 * Em que dia do mês o item aparece. O que tem data de antes do mês (a parcela de
 * uma compra antiga, o começo do ciclo do cartão) vai para o primeiro dia; o de
 * depois, para o último. Assim a soma dos dias é sempre o gasto do mês.
 */
export function diaDoItem(item: Pick<ItemDaConta, 'data' | 'competencia'>): string {
  const primeiro = item.competencia
  const ultimo = diaNaCompetencia(item.competencia, 31)
  return item.data < primeiro ? primeiro : item.data > ultimo ? ultimo : item.data
}

// ---- Em que foi ---------------------------------------------------------------

export interface FatiaDaConta {
  chave: string
  nome: string
  cor: string | null
  total: number
  /** Do gasto do mês, de 0 a 1. */
  fracao: number
}

/**
 * O gasto do mês por categoria, na visão — a soma das fatias é o gasto. O que está
 * na caixa não tem categoria ainda, e aparece com esse nome em vez de se misturar
 * ao que alguém lançou sem categoria.
 */
export function fatiasDaConta(itens: ReadonlyArray<ItemNaVisao>): FatiaDaConta[] {
  const fatias = new Map<string, FatiaDaConta>()
  for (const i of itens) {
    const nome = i.categoria?.trim() || (i.origem === 'caixa' ? 'Na caixa de entrada' : 'Sem categoria')
    const chave = nome.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase()
    const f = fatias.get(chave) ?? { chave, nome, cor: i.cor, total: 0, fracao: 0 }
    f.total += i.peso
    fatias.set(chave, f)
  }
  const total = itens.reduce((s, i) => s + i.peso, 0)
  return [...fatias.values()]
    .map(f => ({ ...f, total: centavos(f.total), fracao: total > 0 ? Math.max(0, f.total / total) : 0 }))
    .sort((a, b) => b.total - a.total)
}

// ---- Simular ------------------------------------------------------------------

export interface MesSimulado {
  competencia: string
  cabe: boolean
  /** Quanto passa da referência, no mês mais apertado entre os das parcelas. */
  excesso: number
}

/**
 * Em que meses uma compra cabe: começando em cada um deles, todos os meses que as
 * parcelas tocam ficam dentro da referência.
 */
export function simularCompra(
  conta: Pick<Conta, 'mes'>,
  meses: ReadonlyArray<string>,
  compra: { valor: number, parcelas: number, fracao: number },
  referencia: number | null,
): MesSimulado[] {
  if (!referencia) return []
  const projecoes = new Map<string, number>()
  const projecao = (m: string) => {
    if (!projecoes.has(m)) projecoes.set(m, conta.mes(m).projecao)
    return projecoes.get(m)!
  }
  return meses.map((competencia) => {
    let excesso = 0
    for (let n = 0; n < compra.parcelas; n++) {
      const m = maisMeses(competencia, n)
      const peso = parcelaPrevista({ ...compra, competencia }, m) * compra.fracao
      excesso = Math.max(excesso, projecao(m) + peso - referencia)
    }
    excesso = centavos(excesso)
    return { competencia, cabe: excesso <= 0, excesso }
  })
}
