/**
 * Finanças compartilhadas: o que cada um abriu no espaço, e a leitura do que o
 * outro abriu para mim.
 *
 * Duas fontes para "está aberto?": `financas_compartilhamento` (as categorias
 * novas) e `renda_compartilhamento` (o salário, que já existia). As duas são
 * legíveis por quem está no espaço, e esta camada as junta num mapa só.
 *
 * Os DADOS do outro vêm só pelas funções `financas_*_de(dono)` — as tabelas
 * bancárias continuam fechadas para quem não é o dono. Ver
 * supabase/migrations/20261128200000_financas_compartilhadas.sql.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import type { EscopoFinancas } from '~/lib/financas-compartilhadas'
import { rendaDaCompetencia } from '~/types/planejamento'
import type { RecebimentoTipo } from '~/types/planejamento'
import { useEspacoQuery } from '~/composables/useSpaceQuery'
import { useMembros } from '~/composables/useMembros'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useSpaceStore } from '~/stores/space'

type Ref<T> = MaybeRefOrGetter<T>

/** O espaço compartilhado ativo, ou `null` no pessoal — onde não há com quem compartilhar. */
export function useEspacoCompartilhadoAtivo() {
  const store = useSpaceStore()
  return computed(() => (store.espacoAtivo && store.espacoAtivo.tipo !== 'pessoal' ? store.espacoAtivo.id : null))
}

/** Os outros membros do espaço ativo — no casal, a outra pessoa. */
export function useOutrosMembros() {
  const usuarioId = useUsuarioId()
  const { data: membros } = useMembros()
  return computed(() => (membros.value ?? []).filter(m => m.user_id !== usuarioId.value))
}

/**
 * Quem abriu o quê no espaço: `Map<user_id, Set<escopo>>`, com todo mundo — eu
 * incluído. A tela de escolher lê a minha linha; o Planejamento, a do outro.
 */
export function useConcessoesDoEspaco(espaco: Ref<string | null | undefined>) {
  const supabase = useSupabaseClient()

  return useEspacoQuery(espaco, ['financas', 'concessoes'], async (spaceId) => {
    const [categorias, salario] = await Promise.all([
      supabase.from('financas_compartilhamento').select('user_id, escopo').eq('space_id', spaceId),
      supabase.from('renda_compartilhamento').select('user_id').eq('space_id', spaceId),
    ])
    if (categorias.error) throw categorias.error
    if (salario.error) throw salario.error

    const mapa = new Map<string, Set<EscopoFinancas>>()
    const abrir = (user: string, escopo: EscopoFinancas) => {
      if (!mapa.has(user)) mapa.set(user, new Set())
      mapa.get(user)!.add(escopo)
    }
    for (const c of categorias.data ?? []) abrir(c.user_id, c.escopo as EscopoFinancas)
    for (const s of salario.data ?? []) abrir(s.user_id, 'salario')
    return mapa
  })
}

/** Tudo o que depende do que está aberto: as concessões, os dados do outro, os planos dele e o salário. */
export function invalidarFinancas(queryClient: QueryClient) {
  queryClient.invalidateQueries({
    predicate: q => q.queryKey.includes('financas') || q.queryKey[0] === 'planejamentos' || q.queryKey[0] === 'renda'
      || q.queryKey.includes('planejamento'),
  })
}

/**
 * Abrir ou fechar uma categoria das MINHAS finanças no espaço. O salário vai para
 * a tabela dele; o resto, para `financas_compartilhamento`. A presença da linha é
 * o consentimento — inserir abre, apagar fecha.
 */
export function useAlternarConcessao(espaco: Ref<string | null | undefined>) {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()
  const usuarioId = useUsuarioId()

  return useMutation({
    mutationFn: async ({ escopo, abrir }: { escopo: EscopoFinancas, abrir: boolean }) => {
      const spaceId = toValue(espaco)
      const eu = usuarioId.value
      if (!spaceId || !eu) throw new Error('Nenhum espaço compartilhado ativo')

      if (escopo === 'salario') {
        const { error } = abrir
          ? await supabase.from('renda_compartilhamento').insert({ user_id: eu, space_id: spaceId })
          : await supabase.from('renda_compartilhamento').delete().eq('user_id', eu).eq('space_id', spaceId)
        if (error) throw error
        return
      }

      const { error } = abrir
        ? await supabase.from('financas_compartilhamento').insert({ user_id: eu, space_id: spaceId, escopo })
        : await supabase.from('financas_compartilhamento').delete().eq('user_id', eu).eq('space_id', spaceId).eq('escopo', escopo)
      if (error) throw error
    },
    onSuccess: () => invalidarFinancas(queryClient),
  })
}

export interface EventoDeCompartilhamento {
  id: string
  user_id: string
  escopo: string
  acao: 'concedeu' | 'revogou'
  ator_id: string | null
  created_at: string
}

/** O registro do espaço: quem abriu ou fechou o quê, do mais recente para trás. */
export function useRegistroDoEspaco(espaco: Ref<string | null | undefined>) {
  const supabase = useSupabaseClient()

  return useEspacoQuery(espaco, ['financas', 'registro'], async (spaceId): Promise<EventoDeCompartilhamento[]> => {
    const { data, error } = await supabase
      .from('financas_compartilhamento_evento')
      .select('id, user_id, escopo, acao, ator_id, created_at')
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) throw error
    return (data ?? []).map(e => ({ ...e, acao: e.acao as EventoDeCompartilhamento['acao'] }))
  })
}

// ---- A leitura do que o outro abriu -------------------------------------------

function useLeituraDe<T>(
  dono: Ref<string | null | undefined>,
  chave: Ref<unknown[]>,
  habilitado: Ref<boolean>,
  fn: (dono: string) => Promise<T>,
) {
  return useQuery({
    queryKey: computed(() => ['financas', 'de', toValue(dono), ...toValue(chave)]),
    enabled: computed(() => !!toValue(dono) && toValue(habilitado)),
    queryFn: () => fn(toValue(dono)!),
  })
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/**
 * O salário do outro, na versão que valia na competência — a mesma regra do
 * "meu mês". A RLS de `renda` já devolve vazio quando ele não abriu.
 */
export function useSalarioDe(dono: Ref<string | null | undefined>, competencia: Ref<string>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, computed(() => ['salario', toValue(competencia)]), habilitado, async (d) => {
    const [atual, historico] = await Promise.all([
      supabase.from('renda').select('valor_liquido, recebimento_tipo, recebimento_dia').eq('user_id', d).maybeSingle(),
      supabase.from('renda_historico').select('valor_liquido, recebimento_tipo, recebimento_dia, vigente_ate').eq('user_id', d),
    ])
    if (atual.error) throw atual.error
    if (historico.error) throw historico.error
    if (!atual.data) return null

    const renda = rendaDaCompetencia(
      { ...atual.data, valor_liquido: Number(atual.data.valor_liquido), recebimento_tipo: atual.data.recebimento_tipo as RecebimentoTipo },
      (historico.data ?? []).map(h => ({ ...h, valor_liquido: Number(h.valor_liquido), recebimento_tipo: h.recebimento_tipo as RecebimentoTipo })),
      toValue(competencia),
    )
    return renda?.valor_liquido ?? null
  })
}

export function useGastosDoMesDe(dono: Ref<string | null | undefined>, competencia: Ref<string>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, computed(() => ['gastos', toValue(competencia)]), habilitado, async (d) => {
    const [gastos, aportes] = await Promise.all([
      supabase.rpc('financas_gastos_do_mes_de', { p_dono: d, p_competencia: toValue(competencia) }),
      supabase.rpc('financas_aportes_do_mes_de', { p_dono: d, p_competencia: toValue(competencia) }),
    ])
    if (gastos.error) throw gastos.error
    if (aportes.error) throw aportes.error
    return {
      gastos: (gastos.data ?? []).map(g => ({ ...g, categoria: g.categoria ?? null, valor: Number(g.valor) })),
      aportes: Number(aportes.data ?? 0),
    }
  })
}

export function useContasDe(dono: Ref<string | null | undefined>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, ['contas'], habilitado, async (d) => {
    const { data, error } = await supabase.rpc('financas_contas_de', { p_dono: d })
    if (error) throw error
    return (data ?? []).map(c => ({ ...c, saldo: num(c.saldo), limite: num(c.limite), limite_disponivel: num(c.limite_disponivel) }))
  })
}

export function useExtratoDe(dono: Ref<string | null | undefined>, desde: Ref<string>, ate: Ref<string>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, computed(() => ['extrato', toValue(desde), toValue(ate)]), habilitado, async (d) => {
    const { data, error } = await supabase.rpc('financas_extrato_de', { p_dono: d, p_desde: toValue(desde), p_ate: toValue(ate) })
    if (error) throw error
    return (data ?? []).map(t => ({ ...t, valor: Number(t.valor) }))
  })
}

export function useFaturasDe(dono: Ref<string | null | undefined>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, ['faturas'], habilitado, async (d) => {
    const { data, error } = await supabase.rpc('financas_faturas_de', { p_dono: d })
    if (error) throw error
    return (data ?? []).map(f => ({ ...f, total: Number(f.total), minimo: num(f.minimo), limite: num(f.limite), limite_disponivel: num(f.limite_disponivel) }))
  })
}

export function useInvestimentosDe(dono: Ref<string | null | undefined>, habilitado: Ref<boolean>) {
  const supabase = useSupabaseClient()

  return useLeituraDe(dono, ['investimentos'], habilitado, async (d) => {
    const { data, error } = await supabase.rpc('financas_investimentos_de', { p_dono: d })
    if (error) throw error
    return (data ?? []).map(i => ({ ...i, saldo: num(i.saldo), rendimento: num(i.rendimento) }))
  })
}
