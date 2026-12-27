/**
 * As compras previstas e as correções de conta fixa, de todos os espaços da pessoa.
 *
 * Sem recorte por espaço, como os interesses: a visão "Meu mês" junta as gavetas, e
 * a RLS já entrega só as dela. Prever e corrigir mudam a projeção em todas as telas
 * porque `useContaDoMes` lê daqui.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { QueryClient } from '@tanstack/vue-query'
import type { AjusteDeFixa, ItemDaConta } from '~/lib/conta-do-mes'
import { useUsuarioId } from '~/composables/useUsuarioId'

export interface CompraPrevistaDoBanco {
  id: string
  space_id: string
  interesse_id: string
  descricao: string
  valor: number
  parcelas: number
  competencia: string
  dia_sugerido: string | null
  estado: string
  created_at: string
  recusadas: string[]
  compra_id: string | null
  compra_criada: boolean
  ligada_por: string | null
  ligada_em: string | null
  ligada_sozinha: boolean
  interesse: { agrupamentos: Array<{ produtos: Array<{ loja: string | null }> }> } | null
}

/** Todas, inclusive as que já viraram compra: elas dizem o que tirar do ritmo do dia a dia. */
export function useComprasPrevistas() {
  const supabase = useSupabaseClient()
  const eu = useUsuarioId()

  return useQuery({
    queryKey: ['compras-previstas', eu],
    enabled: computed(() => !!eu.value),
    queryFn: async (): Promise<CompraPrevistaDoBanco[]> => {
      const { data, error } = await supabase
        .from('compra_prevista')
        .select(`
          id, space_id, interesse_id, descricao, valor, parcelas, competencia, dia_sugerido, estado, created_at,
          recusadas, compra_id, compra_criada, ligada_por, ligada_em, ligada_sozinha,
          interesse:interesse(agrupamentos:interesse_agrupamento(produtos:interesse_produto(loja)))
        `)
        .order('competencia')
      if (error) throw error
      return (data ?? []) as unknown as CompraPrevistaDoBanco[]
    },
  })
}

/** Ligar e desfazer mexem no extrato, nas compras, no acerto e no interesse. */
function invalidarTudoDaCompra(queryClient: QueryClient) {
  return Promise.all([
    ['compras-previstas'], ['interesses'], ['caixa-de-entrada'], ['cartoes'], ['open-finance-novidades'], ['space'],
  ].map(queryKey => queryClient.invalidateQueries({ queryKey })))
}

/** "É esta": a transação da caixa vira a compra, ou a compra que já existe é ligada. */
export function useLigarPrevista() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ previstaId, item }: { previstaId: string, item: Pick<ItemDaConta, 'origem' | 'id'> }) => {
      const { error } = await supabase.rpc('ligar_compra_prevista', {
        p_prevista: previstaId,
        ...(item.origem === 'caixa' ? { p_transacao: item.id } : { p_compra: item.id }),
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => invalidarTudoDaCompra(queryClient),
  })
}

/** "Não é esta": não pergunta de novo sobre esse par. */
export function useRecusarLigacao() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ prevista, itemId }: { prevista: Pick<CompraPrevistaDoBanco, 'id' | 'recusadas'>, itemId: string }) => {
      const { error } = await supabase.from('compra_prevista')
        .update({ recusadas: [...prevista.recusadas, itemId] }).eq('id', prevista.id)
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['compras-previstas'] }),
  })
}

export function useDesfazerLigacao() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (previstaId: string) => {
      const { error } = await supabase.rpc('desfazer_compra_prevista', { p_prevista: previstaId })
      if (error) throw new Error(error.message)
    },
    onSettled: () => invalidarTudoDaCompra(queryClient),
  })
}

export function useAjustesDeFixa() {
  const supabase = useSupabaseClient()
  const eu = useUsuarioId()

  return useQuery({
    queryKey: ['ajustes-de-fixa', eu],
    enabled: computed(() => !!eu.value),
    queryFn: async (): Promise<AjusteDeFixa[]> => {
      const { data, error } = await supabase
        .from('conta_fixa_ajuste')
        .select('space_id, assinatura, descricao, fixa, valor, dia')
      if (error) throw error
      return data ?? []
    },
  })
}

export interface PrevisaoParaSalvar {
  /** Com id, muda a que existe. */
  id: string | null
  spaceId: string
  interesseId: string
  descricao: string
  valor: number
  parcelas: number
  competencia: string
  diaSugerido: string | null
}

export function usePreverCompra() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (p: PrevisaoParaSalvar) => {
      const campos = { valor: p.valor, parcelas: p.parcelas, competencia: p.competencia, dia_sugerido: p.diaSugerido }
      if (p.id) {
        const { data, error } = await supabase.from('compra_prevista').update(campos).eq('id', p.id).select('id')
        if (error) throw error
        // A RLS não acusa: a outra pessoa removeu, e o update só não acha a linha.
        if (!data?.length) throw new Error('Essa previsão não existe mais. Recarregue a página.')
        return
      }
      const { error } = await supabase.from('compra_prevista')
        .insert({ ...campos, space_id: p.spaceId, interesse_id: p.interesseId, descricao: p.descricao.trim().slice(0, 200) })
      if (error) throw new Error(error.code === '23505' ? 'Esse interesse já está previsto para um mês.' : error.message)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['compras-previstas'] }),
  })
}

export function useRemoverPrevisao() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('compra_prevista').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['compras-previstas'] }),
  })
}

/** "Não é fixa", e o caminho de volta. Vale para todos do espaço. */
export function useCorrigirFixa() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()
  const eu = useUsuarioId()

  return useMutation({
    mutationFn: async (f: { spaceId: string, assinatura: string, descricao: string, desfazer?: boolean }) => {
      const { error } = f.desfazer
        ? await supabase.from('conta_fixa_ajuste').delete().eq('space_id', f.spaceId).eq('assinatura', f.assinatura)
        : await supabase.from('conta_fixa_ajuste').upsert({
            space_id: f.spaceId,
            assinatura: f.assinatura,
            descricao: f.descricao.slice(0, 200),
            fixa: false,
            autor_id: eu.value!,
          })
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['ajustes-de-fixa'] }),
  })
}
