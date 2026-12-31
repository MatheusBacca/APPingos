import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import { partesDaData, somarMeses, ultimoDiaDoMes } from '@/lib/datas'
import { parteDe } from '~/types/orcamento'
import { COBRANCAS_DA_COMPRA } from '~/lib/conta-do-mes'
import type { CobrancaDaCompra } from '~/lib/conta-do-mes'
import { invalidarContaDoMes } from '~/lib/invalidar-conta'
import type { CorCategoria, Database } from '~/types/database.types'
import type { Json } from '~/types/database.generated'
import type { Categoria, CompraDoMes, NovaCompra, Participante } from '~/types/orcamento'
import { useEspacoQuery, useEspacoMutation, useSpaceQuery, useSpaceMutation } from '~/composables/useSpaceQuery'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useSpaceStore } from '~/stores/space'

const SELECT_COMPRA = `
  id, space_id, descricao, valor_total, data_compra, competencia_inicial, parcelas,
  pago_por, registrado_por, created_at, aplicacao, recorrente_id,
  categoria:categoria(id, nome, cor),
  participantes:compra_participante(user_id, peso, informado_como)
`

/**
 * Qual espaço uma consulta do módulo usa.
 *
 * Ausente = o espaço ativo, que é o caso de todo mundo. As consultas de
 * Orçamentos ganham este parâmetro porque a tela pode pedir a MESMA consulta
 * duas vezes — uma para o espaço compartilhado, outra para o pessoal — e as
 * duas precisam de entradas de cache separadas, o que `useEspacoQuery` já
 * garante ao pôr o espaço na chave.
 *
 * `null` é uma resposta legítima: significa "não consulte agora" (o alternador
 * de gastos pessoais está desligado), e desliga a query em vez de buscar nada.
 */
type Espaco = MaybeRefOrGetter<string | null | undefined>

/** O espaço pedido, ou o ativo quando o chamador não pediu nenhum. */
function alvoOuAtivo(espaco: Espaco | undefined) {
  const store = useSpaceStore()
  return computed(() => (espaco === undefined ? store.espacoAtivoId : toValue(espaco)))
}

/**
 * As compras que caem numa competência, já com a parcela daquele mês.
 *
 * São duas consultas de propósito. A view `parcela_mensal` sabe qual parcela e
 * quanto — é lá que vive o arredondamento —, mas o PostgREST não expõe embed
 * confiável de uma view para a tabela de origem. Buscar as parcelas do mês e
 * depois as compras daqueles ids mantém a matemática só no SQL, sem duplicar a
 * regra de arredondamento aqui em TypeScript.
 */
export function useComprasDoMes(competencia: MaybeRefOrGetter<string>, espaco?: Espaco) {
  const supabase = useSupabaseClient()

  return useEspacoQuery(
    alvoOuAtivo(espaco),
    computed(() => ['orcamento', 'mes', toValue(competencia)]),
    spaceId => buscarComprasDoMes(supabase, spaceId, toValue(competencia)),
  )
}

/**
 * `useComprasDoMes` para vários espaços ao mesmo tempo — o painel mostra quanto
 * cada espaço em que a pessoa está consome do mês dela. Mesma chave de cache:
 * abrir um desses espaços depois não refaz a busca.
 */
export function useComprasDosEspacos(competencia: MaybeRefOrGetter<string>, espacos: MaybeRefOrGetter<string[]>) {
  const supabase = useSupabaseClient()

  return useQueries({
    queries: computed(() => toValue(espacos).map(spaceId => ({
      queryKey: ['space', spaceId, 'orcamento', 'mes', toValue(competencia)],
      queryFn: () => buscarComprasDoMes(supabase, spaceId, toValue(competencia)),
    }))),
    combine: resultados => ({
      porEspaco: new Map(toValue(espacos).map((id, i) => [id, resultados[i]?.data ?? []])),
      carregando: resultados.some(r => r.isPending),
      erro: resultados.some(r => r.isError),
    }),
  })
}

/**
 * Em quais espaços o mês já foi marcado como acertado — de vários espaços numa
 * consulta só (`acerto_mes`, que a RLS já limita aos espaços da pessoa). É o que
 * tira do "Salário do mês" o acerto que já trocou de mãos.
 */
export function useAcertadosNoMes(competencia: MaybeRefOrGetter<string>, espacos: MaybeRefOrGetter<string[]>) {
  const supabase = useSupabaseClient()

  return useQuery({
    // Sob 'space' de propósito: a caixa de entrada, ao conciliar um Pix de acerto, invalida tudo
    // que começa com 'space' — e um acerto quitado ali tem de sair do Salário do mês na hora.
    queryKey: computed(() => ['space', '*', 'orcamento', 'acertados', toValue(competencia), [...toValue(espacos)].sort()]),
    enabled: computed(() => toValue(espacos).length > 0),
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from('acerto_mes')
        .select('space_id')
        .in('space_id', toValue(espacos))
        .eq('competencia', toValue(competencia))

      if (error) throw error
      return new Set((data ?? []).map(a => a.space_id as string))
    },
  })
}

/**
 * A busca de `useComprasDoMes` sem o cache — para quem precisa de vários meses
 * de uma vez (a conciliação do Pix confere o saldo de mais de um mês).
 */
export async function buscarComprasDoMes(
  supabase: ReturnType<typeof useSupabaseClient<Database>>,
  spaceId: string,
  mes: string,
): Promise<CompraDoMes[]> {
  const { data: parcelas, error: erroParcelas } = await supabase
    .from('parcela_mensal')
    .select('compra_id, numero, total, valor')
    .eq('space_id', spaceId)
    .eq('competencia', mes)

  if (erroParcelas) throw erroParcelas
  if (!parcelas?.length) return []

  const porCompra = new Map(
    parcelas
      .filter(p => p.compra_id)
      .map(p => [p.compra_id as string, { numero: p.numero ?? 1, valor: Number(p.valor ?? 0) }]),
  )

  const { data: compras, error: erroCompras } = await supabase
    .from('compra')
    .select(SELECT_COMPRA)
    .in('id', [...porCompra.keys()])

  if (erroCompras) throw erroCompras

  return ((compras ?? []) as unknown as Array<Omit<CompraDoMes, 'numero' | 'valor'> & {
    categoria: Categoria | null
    participantes: Participante[]
  }>)
    .map(c => ({
      ...c,
      valor_total: Number(c.valor_total),
      numero: porCompra.get(c.id)?.numero ?? 1,
      valor: porCompra.get(c.id)?.valor ?? 0,
    }))
    // A data da compra é a ordem que faz sentido para conferir com o extrato.
    .sort((a, b) => b.data_compra.localeCompare(a.data_compra))
}

export interface ParcelaLida {
  competencia: string
  numero: number
  valor: number
  compra: Pick<CompraDoMes, 'id' | 'space_id' | 'descricao' | 'data_compra' | 'parcelas' | 'participantes' | 'categoria' | 'aplicacao'> & { cobrancas?: CobrancaDaCompra[] }
}

/** O teto de linhas por resposta do PostgREST. */
const PAGINA_DO_BANCO = 1000
/** Ids por consulta: centenas de uuids num `in` passam do tamanho que a URL aceita. */
const IDS_POR_VEZ = 100

/**
 * As parcelas de um espaço num intervalo de competências, com a compra de cada
 * uma. É a leitura da conta do mês (`useContaDoMes`), que precisa de vários meses
 * de uma vez — e por isso em páginas: cortada em 1000 linhas, a soma sairia menor
 * sem avisar.
 */
export async function buscarParcelas(
  supabase: ReturnType<typeof useSupabaseClient<Database>>,
  spaceId: string,
  de: string,
  ate: string,
): Promise<ParcelaLida[]> {
  const parcelas: Array<{ compra_id: string, competencia: string, numero: number, valor: number }> = []
  for (let inicio = 0; ; inicio += PAGINA_DO_BANCO) {
    const { data, error } = await supabase
      .from('parcela_mensal')
      .select('compra_id, competencia, numero, valor')
      .eq('space_id', spaceId)
      .gte('competencia', de)
      .lte('competencia', ate)
      .order('compra_id')
      .order('numero')
      .range(inicio, inicio + PAGINA_DO_BANCO - 1)
    if (error) throw error
    parcelas.push(...(data ?? []).map(p => ({
      compra_id: p.compra_id as string,
      competencia: p.competencia as string,
      numero: p.numero ?? 1,
      valor: Number(p.valor ?? 0),
    })))
    if ((data ?? []).length < PAGINA_DO_BANCO) break
  }

  const ids = [...new Set(parcelas.map(p => p.compra_id))]
  const lotes = Array.from({ length: Math.ceil(ids.length / IDS_POR_VEZ) }, (_, i) =>
    ids.slice(i * IDS_POR_VEZ, (i + 1) * IDS_POR_VEZ))
  const respostas = await Promise.all(lotes.map(lote => supabase.from('compra').select(`${SELECT_COMPRA}, ${COBRANCAS_DA_COMPRA}`).in('id', lote)))

  const compras = new Map<string, ParcelaLida['compra']>()
  for (const { data, error } of respostas) {
    if (error) throw error
    for (const c of (data ?? []) as unknown as Array<ParcelaLida['compra']>) compras.set(c.id, c)
  }

  return parcelas.flatMap((p) => {
    const compra = compras.get(p.compra_id)
    return compra ? [{ competencia: p.competencia, numero: p.numero, valor: p.valor, compra }] : []
  })
}

export interface PontoMensal {
  competencia: string
  total: number
  /** Sua fatia daquele mês, pelo rateio. */
  minhaParte: number
}

/**
 * Série por competência, numa janela em torno do mês visível.
 *
 * A janela é limitada de propósito: sem ela, uma compra em 120x arrastaria dez
 * anos de barras para dentro do gráfico. Os meses futuros só têm o que já está
 * comprometido por parcelas em andamento — é essa a leitura da faixa clara.
 */
export function useSerieMensal(
  competencia: MaybeRefOrGetter<string>,
  janela: { antes: number, depois: number } = { antes: 5, depois: 6 },
  espaco?: Espaco,
) {
  const supabase = useSupabaseClient()
  const usuarioId = useUsuarioId()

  return useEspacoQuery(
    alvoOuAtivo(espaco),
    // A janela entra na chave: o painel pede um ano para trás, Chico Moedas meio.
    // O usuário entra na chave: a 'minhaParte' é dele, e calculada sem ele seria zero.
    computed(() => ['orcamento', 'serie', toValue(competencia), janela.antes, janela.depois, usuarioId.value]),
    async (spaceId): Promise<PontoMensal[]> => {
      const centro = toValue(competencia)
      const inicio = somarMeses(centro, -janela.antes)
      const fim = somarMeses(centro, janela.depois)

      const { data: parcelas, error } = await supabase
        .from('parcela_mensal')
        .select('compra_id, competencia, valor')
        .eq('space_id', spaceId)
        .gte('competencia', inicio)
        .lte('competencia', fim)

      if (error) throw error

      // O rateio não está na view — só as compras envolvidas trazem os pesos.
      const ids = [...new Set((parcelas ?? []).map(p => p.compra_id).filter(Boolean))] as string[]
      const pesos = new Map<string, Participante[]>()
      // Aplicação não é gasto (`ehAplicacao`): não entra nas barras.
      const aplicacoes = new Set<string>()

      if (ids.length) {
        const { data: compras, error: erroCompras } = await supabase
          .from('compra')
          .select('id, aplicacao, participantes:compra_participante(user_id, peso, informado_como)')
          .in('id', ids)

        if (erroCompras) throw erroCompras

        for (const c of (compras ?? []) as unknown as Array<{ id: string, aplicacao: boolean, participantes: Participante[] }>) {
            if (c.aplicacao) aplicacoes.add(c.id)
          pesos.set(c.id, c.participantes ?? [])
        }
      }

      const acumulado = new Map<string, PontoMensal>()
      for (let i = -janela.antes; i <= janela.depois; i++) {
        const mes = somarMeses(centro, i)
        acumulado.set(mes, { competencia: mes, total: 0, minhaParte: 0 })
      }

      for (const parcela of parcelas ?? []) {
        const ponto = acumulado.get(parcela.competencia as string)
        if (!ponto || aplicacoes.has(parcela.compra_id as string)) continue
        const valor = Number(parcela.valor ?? 0)
        ponto.total += valor
        ponto.minhaParte += parteDe(pesos.get(parcela.compra_id as string) ?? [], usuarioId.value ?? '', valor)
      }

      return [...acumulado.values()]
    },
  )
}

export interface PontoSemanal {
  chave: string
  inicio: string
  fim: string
  total: number
  /** Sua fatia das compras da semana, pelo rateio — também pelo valor cheio. */
  minhaParte: number
}

/**
 * Gasto por semana do mês, pela DATA DA COMPRA — não pela competência.
 *
 * A distinção é o ponto do gráfico: uma compra de 28/07 em 6x aparece inteira na
 * semana de 28/07 aqui, e espalhada por seis meses no gráfico de competência.
 * Um responde "quanto compramos nesta semana", o outro "quanto vai pesar em
 * cada mês".
 *
 * Blocos por dia do mês (1–7, 8–14, …) em vez de semana ISO: uma semana ISO
 * atravessa a virada do mês e traria gasto de fora do recorte visível.
 */
export function useSerieSemanal(competencia: MaybeRefOrGetter<string>, espaco?: Espaco) {
  const supabase = useSupabaseClient()
  const usuarioId = useUsuarioId()

  return useEspacoQuery(
    alvoOuAtivo(espaco),
    computed(() => ['orcamento', 'semanal', toValue(competencia), usuarioId.value]),
    async (spaceId): Promise<PontoSemanal[]> => {
      const mes = toValue(competencia)
      const fimDoMes = ultimoDiaDoMes(mes)

      const { data, error } = await supabase
        .from('compra')
        .select('valor_total, data_compra, participantes:compra_participante(user_id, peso, informado_como)')
        .eq('space_id', spaceId)
        .eq('aplicacao', false)
        .gte('data_compra', mes)
        .lte('data_compra', fimDoMes)

      if (error) throw error

      const ultimoDia = partesDaData(fimDoMes).dia
      const blocos: PontoSemanal[] = []
      for (let inicio = 1; inicio <= ultimoDia; inicio += 7) {
        const fim = Math.min(inicio + 6, ultimoDia)
        blocos.push({
          chave: `${mes}-s${inicio}`,
          inicio: `${mes.slice(0, 8)}${String(inicio).padStart(2, '0')}`,
          fim: `${mes.slice(0, 8)}${String(fim).padStart(2, '0')}`,
          total: 0,
          minhaParte: 0,
        })
      }

      const linhas = (data ?? []) as unknown as Array<{ valor_total: number, data_compra: string, participantes: Participante[] | null }>
      for (const compra of linhas) {
        const dia = partesDaData(compra.data_compra).dia
        const bloco = blocos[Math.floor((dia - 1) / 7)]
        if (!bloco) continue
        const valor = Number(compra.valor_total)
        bloco.total += valor
        bloco.minhaParte += parteDe(compra.participantes ?? [], usuarioId.value ?? '', valor)
      }

      return blocos
    },
  )
}

export interface AcertoDoMes {
  /** Âncora do mês, YYYY-MM-01. */
  competencia: string
  pago_em: string
  pago_por: string
}

/**
 * Os meses já acertados no espaço — presença da linha é o "pago".
 *
 * Uma consulta só, sem filtro de competência: são doze linhas por ano, e uma
 * entrada de cache única serve tanto à tela de Orçamentos (que navega meses)
 * quanto ao painel de resumos. Filtrar por mês criaria uma chave por mês
 * visitado, e o painel refaria a consulta a cada navegação.
 */
export function useAcertos() {
  const supabase = useSupabaseClient()

  return useSpaceQuery(['orcamento', 'acertos'], async (spaceId): Promise<AcertoDoMes[]> => {
    const { data, error } = await supabase
      .from('acerto_mes')
      .select('competencia, pago_em, pago_por')
      .eq('space_id', spaceId)

    if (error) throw error
    return (data ?? []) as unknown as AcertoDoMes[]
  })
}

/**
 * Marcar ou desmarcar o acerto de um mês.
 *
 * Marcar é inserir, desmarcar é apagar — não há update, porque a única coisa
 * que um update poderia mudar é quem marcou e quando, e reescrever a autoria de
 * um fato já registrado não é uma operação que a tela deva oferecer.
 */
export function useMarcarAcerto() {
  const supabase = useSupabaseClient()
  const usuarioId = useUsuarioId()
  const queryClient = useQueryClient()
  // Os acertos de vários espaços (`useAcertadosNoMes`) moram fora da chave do espaço.
  const invalidarAcertados = () => queryClient.invalidateQueries({ queryKey: ['space', '*', 'orcamento', 'acertados'] })

  return useSpaceMutation<{ competencia: string, pago: boolean }, void>(
    async (spaceId, { competencia, pago }) => {
      if (pago) {
        const { error } = await supabase
          .from('acerto_mes')
          .insert({ space_id: spaceId, competencia, pago_por: usuarioId.value! })
        if (error) throw error
        await invalidarAcertados()
        return
      }

      const { error } = await supabase
        .from('acerto_mes')
        .delete()
        .eq('space_id', spaceId)
        .eq('competencia', competencia)
      if (error) throw error
      await invalidarAcertados()
    },
    [['orcamento', 'acertos']],
  )
}

/**
 * Categorias já usadas no espaço — a lista que o campo oferece ao digitar.
 *
 * Cada espaço tem a sua: "Presentes" no seu pessoal não precisa (nem deve)
 * aparecer no autocomplete do espaço do casal.
 */
export function useCategorias(espaco?: Espaco) {
  const supabase = useSupabaseClient()

  return useEspacoQuery(alvoOuAtivo(espaco), ['orcamento', 'categorias'], async (spaceId): Promise<Categoria[]> => {
    const { data, error } = await supabase
      .from('categoria')
      .select('id, nome, cor')
      .eq('space_id', spaceId)
      .order('nome')

    if (error) throw error
    return (data ?? []) as unknown as Categoria[]
  })
}

/**
 * Compra + rateio + categoria numa transação só.
 *
 * Via RPC, e não por três inserts: uma compra que gravasse sem participantes
 * dividiria por zero no rateio, em silêncio. A categoria é resolvida pelo nome
 * dentro da mesma chamada — é o que faz "Mercado" e "mercado" caírem na mesma
 * linha, independentemente de a pessoa ter escolhido da lista ou só digitado.
 *
 * `espaco` é o destino da gravação, e não precisa ser o espaço ativo: é assim
 * que uma "compra pessoal" lançada de dentro do espaço do casal cai no espaço
 * pessoal. Do lado do banco não muda nada — `registrar_compra` já recebe o
 * espaço como parâmetro, e a policy de insert exige que você seja membro dele.
 */
export function useRegistrarCompra(espaco?: Espaco) {
  const supabase = useSupabaseClient()

  return useEspacoMutation<NovaCompra, string>(
    alvoOuAtivo(espaco),
    async (spaceId, compra) => {
      const { data, error } = await supabase.rpc('registrar_compra', {
        p_space: spaceId,
        p_descricao: compra.descricao,
        p_valor_total: compra.valor_total,
        p_data_compra: compra.data_compra,
        p_competencia_inicial: compra.competencia_inicial,
        p_parcelas: compra.parcelas,
        p_pago_por: compra.pago_por,
        p_participantes: compra.participantes as unknown as Json,
        p_categoria_nome: compra.categoria_nome ?? undefined,
        p_categoria_cor: compra.categoria_cor ?? undefined,
      })
      if (error) throw error
      return data as unknown as string
    },
    [['orcamento']],
  )
}

/**
 * Editar uma compra, também numa transação só.
 *
 * Mudar `competencia_inicial` não exige nada além disto: as parcelas são
 * derivadas na view, então reexpandem sozinhas. Não há linha antiga para
 * consertar — foi para isso que o modelo evitou materializar parcela.
 *
 * `espaco` aqui não é destino — a RPC deriva o espaço da própria linha, e mover
 * uma compra entre espaços não é operação suportada. Serve só para invalidar o
 * cache certo quando a compra editada é pessoal e o espaço ativo é outro.
 */
export function useAtualizarCompra(espaco?: Espaco) {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useEspacoMutation<NovaCompra & { id: string }, void>(
    alvoOuAtivo(espaco),
    async (_spaceId, compra) => {
      const { error } = await supabase.rpc('atualizar_compra', {
        p_compra: compra.id,
        p_descricao: compra.descricao,
        p_valor_total: compra.valor_total,
        p_data_compra: compra.data_compra,
        p_competencia_inicial: compra.competencia_inicial,
        p_parcelas: compra.parcelas,
        p_pago_por: compra.pago_por,
        p_participantes: compra.participantes as unknown as Json,
        p_categoria_nome: compra.categoria_nome ?? undefined,
        p_categoria_cor: compra.categoria_cor ?? undefined,
      })
      if (error) throw error
      // O rateio muda a minha parte na fatura; o valor e a data, a compra prevista.
      void invalidarContaDoMes(queryClient)
    },
    [['orcamento']],
  )
}

/**
 * Remover recebe a compra inteira, e não o id: quem chama a mostra na confirmação.
 */
export function useRemoverCompra() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (compra: CompraDoMes) => {
      const { error } = await supabase.from('compra').delete().eq('id', compra.id)
      if (error) throw error
    },
    // Veio do extrato? O lançamento volta para a caixa, e a fatura e a previsão mudam junto.
    onSuccess: () => invalidarContaDoMes(queryClient),
  })
}

/** Trocar a cor de uma categoria que já existe. */
export function useDefinirCorCategoria() {
  const supabase = useSupabaseClient()

  return useSpaceMutation<{ id: string, cor: CorCategoria }, void>(
    async (_spaceId, { id, cor }) => {
      const { error } = await supabase.from('categoria').update({ cor }).eq('id', id)
      if (error) throw error
    },
    [['orcamento']],
  )
}

/**
 * Mover uma compra entre o pessoal e o compartilhado (`reclassificar_compra`).
 *
 * A RPC apaga e recria — o id muda, e por isso a mutation devolve o novo. É a que
 * leva junto o lançamento do banco: com `mover_compra` ele voltaria para a caixa, e
 * o mesmo gasto contaria duas vezes em "Meu mês".
 *
 * `participantes` aponta para membros do DESTINO: `rateioIgual()` para o espaço,
 * você com peso 1 para o pessoal.
 */
export function useMoverCompra() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ compra, destino, participantes }: {
      compra: Pick<CompraDoMes, 'id' | 'space_id'>
      destino: string
      participantes: Participante[]
    }) => {
      const { data, error } = await supabase.rpc('reclassificar_compra', {
        p_compra: compra.id,
        p_space_destino: destino,
        p_participantes: participantes as unknown as Json,
      })
      if (error) throw error
      return data as unknown as string
    },
    onSuccess: () => invalidarContaDoMes(queryClient),
  })
}
