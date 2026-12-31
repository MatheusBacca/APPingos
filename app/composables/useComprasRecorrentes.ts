/**
 * As compras que vêm todo mês, de todos os espaços da pessoa (a RLS entrega só os dela).
 *
 * Quem as lança é a sincronização; daqui sai o ensinar, o parar de esperar e o que a
 * conta do mês soma como "ainda vem".
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { hojeIso, somarDias } from '@/lib/datas'
import { assinaturaDe } from '~/lib/conta-do-mes'
import { invalidarContaDoMes } from '~/lib/invalidar-conta'
import { COLUNAS_DA_RECORRENTE, recorrenteDaLinha } from '~/lib/recorrentes'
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

  /*
   * As cobranças dela que já eram compra, na janela da conta do mês: sem a marca, com
   * outro nome ("Academia (outubro)") pesariam como gasto do dia a dia nos próximos meses.
   */
  async function anteriores(chave: string, valor: number): Promise<string[]> {
    const { data, error } = await supabase
      .from('transacao_bancaria')
      .select('id, descricao, estabelecimento_nome, sentido, valor, parcelas_total')
      .eq('destino', 'compra').eq('sentido', 'saida').gte('data', somarDias(hojeIso(), -150))
      .order('data', { ascending: false }).limit(1000)
    if (error) throw new Error(error.message)
    return (data ?? []).filter(t => recorrenteDaLinha(t, [{ id: 'esta', chave, valor }])).map(t => t.id)
  }

  return useMutation({
    mutationFn: async (r: { transacao: string, chave: string, descricao: string, valor: number }) => {
      const { error } = await supabase.rpc('tornar_recorrente', {
        p_transacao: r.transacao, p_chave: r.chave, p_descricao: r.descricao, p_anteriores: await anteriores(r.chave, r.valor),
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => invalidarContaDoMes(queryClient),
  })
}

export function usePararDeEsperar() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()
  const eu = useUsuarioId()

  return useMutation({
    mutationFn: async (r: Pick<RecorrenteLida, 'id' | 'space_id' | 'descricao'>) => {
      // Primeiro o "não é fixa": a história dela a faria voltar pela repetição.
      const { error: erroAjuste } = await supabase.from('conta_fixa_ajuste').upsert({
        space_id: r.space_id, assinatura: assinaturaDe(r.descricao) || r.descricao, descricao: r.descricao, fixa: false, autor_id: eu.value!,
      })
      if (erroAjuste) throw erroAjuste
      const { error } = await supabase.from('compra_recorrente').delete().eq('id', r.id)
      if (error) throw error
    },
    onSettled: () => Promise.all([
      invalidarContaDoMes(queryClient),
      queryClient.invalidateQueries({ queryKey: ['ajustes-de-fixa'] }),
    ]),
  })
}
