/**
 * As compras que vêm todo mês, de todos os espaços da pessoa (a RLS entrega só os dela).
 *
 * Quem as lança é a sincronização; daqui sai o ensinar, o parar de esperar e o que a
 * conta do mês soma como "ainda vem".
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { assinaturaDe } from '~/lib/conta-do-mes'
import { invalidarContaDoMes } from '~/lib/invalidar-conta'
import { COLUNAS_DA_RECORRENTE } from '~/lib/recorrentes'
import type { RecorrenteLida } from '~/lib/recorrentes'
import { useUsuarioId } from '~/composables/useUsuarioId'

export function useComprasRecorrentes() {
  const supabase = useSupabaseClient()
  const eu = useUsuarioId()

  return useQuery({
    queryKey: ['compras-recorrentes', eu],
    enabled: computed(() => !!eu.value),
    queryFn: async (): Promise<RecorrenteLida[]> => {
      const { data, error } = await supabase.from('compra_recorrente').select(COLUNAS_DA_RECORRENTE).order('descricao')
      if (error) throw error
      return (data ?? []) as unknown as RecorrenteLida[]
    },
  })
}

/** "Vem todo mês": a partir de uma cobrança que já é compra. De novo na mesma, atualiza. */
export function useTornarRecorrente() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (r: { transacao: string, chave: string, descricao: string, spaceId: string }) => {
      const { error } = await supabase.rpc('tornar_recorrente', {
        p_transacao: r.transacao, p_chave: r.chave, p_descricao: r.descricao,
      })
      if (error) throw new Error(error.message)
      // Um "não é fixa" antigo do mesmo nome esconderia a previsão que acabou de ser pedida.
      const { error: erroAjuste } = await supabase.from('conta_fixa_ajuste').delete()
        .eq('space_id', r.spaceId).eq('assinatura', assinaturaDe(r.descricao)).eq('fixa', false)
      if (erroAjuste) throw new Error(erroAjuste.message)
    },
    onSettled: () => Promise.all([
      invalidarContaDoMes(queryClient),
      queryClient.invalidateQueries({ queryKey: ['ajustes-de-fixa'] }),
    ]),
  })
}

export function usePararDeEsperar() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('compra_recorrente').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: () => invalidarContaDoMes(queryClient),
  })
}
