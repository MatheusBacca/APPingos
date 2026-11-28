/**
 * Os planejamentos de uma pessoa — os meus, ou os do outro membro quando ele me
 * deu "planejar".
 *
 * Quem pode o quê está na RLS (supabase/migrations/20261128200000_financas_compartilhadas.sql):
 * o dono faz tudo; quem tem "planejar" cria, duplica e edita só o que escreveu;
 * só o dono troca o ativo. A tela usa `podeEditar`/`podeAtivar` só para não
 * oferecer o botão que o banco recusaria.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import type { LinhaDoPlano, Plano, TipoDaLinha } from '~/lib/financas-compartilhadas'
import { useUsuarioId } from '~/composables/useUsuarioId'

type Ref<T> = MaybeRefOrGetter<T>

const SELECT_PLANO = 'id, user_id, criado_por, nome, ativo, duplicado_de, created_at, updated_at, linhas:planejamento_linha(id, tipo, rotulo, valor, categoria, ordem)'

/** Os planos de `dono`, o ativo primeiro e depois do mais novo para o mais antigo. */
export function usePlanejamentosDe(dono: Ref<string | null | undefined>, habilitado: Ref<boolean> = true) {
  const supabase = useSupabaseClient()

  return useQuery({
    queryKey: computed(() => ['planejamentos', toValue(dono)]),
    enabled: computed(() => !!toValue(dono) && toValue(habilitado)),
    queryFn: async (): Promise<Plano[]> => {
      const { data, error } = await supabase
        .from('planejamento')
        .select(SELECT_PLANO)
        .eq('user_id', toValue(dono)!)
        .order('created_at', { ascending: false })
      if (error) throw error

      return (data ?? [])
        .map(p => ({
          ...p,
          linhas: [...(p.linhas ?? [])]
            .sort((a, b) => a.ordem - b.ordem)
            .map(l => ({ ...l, tipo: l.tipo as TipoDaLinha, valor: Number(l.valor) })),
        }))
        .sort((a, b) => Number(b.ativo) - Number(a.ativo))
    },
  })
}

/** Regras de botão, as mesmas da RLS. */
export function usePermissoesDoPlano() {
  const usuarioId = useUsuarioId()
  return {
    podeEditar: (p: Pick<Plano, 'user_id' | 'criado_por'>) => p.user_id === usuarioId.value || p.criado_por === usuarioId.value,
    podeAtivar: (p: Pick<Plano, 'user_id'>) => p.user_id === usuarioId.value,
  }
}

function useInvalidarPlanos() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['planejamentos'] })
}

/** Criar (sem `id`) ou salvar um plano, com as linhas, numa transação só (`salvar_planejamento`). */
export function useSalvarPlano() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (v: { id?: string, dono: string, nome: string, linhas: LinhaDoPlano[] }) => {
      const { data, error } = await supabase.rpc('salvar_planejamento', {
        p_dono: v.dono,
        p_nome: v.nome,
        p_linhas: v.linhas.map(l => ({ tipo: l.tipo, rotulo: l.rotulo, valor: l.valor, categoria: l.categoria })),
        ...(v.id ? { p_planejamento: v.id } : {}),
      })
      if (error) throw error
      return data
    },
    onSuccess: invalidar,
  })
}

export function useDuplicarPlano() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (v: { id: string, nome: string }) => {
      const { data, error } = await supabase.rpc('duplicar_planejamento', { p_planejamento: v.id, p_nome: v.nome })
      if (error) throw error
      return data
    },
    onSuccess: invalidar,
  })
}

export function useAtivarPlano() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (v: { id: string, ativo: boolean }) => {
      const { error } = await supabase.rpc('ativar_planejamento', { p_planejamento: v.id, p_ativo: v.ativo })
      if (error) throw error
    },
    onSuccess: invalidar,
  })
}

export function useApagarPlano() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (id: string) => {
      // `select` para saber se a RLS deixou apagar: sem ele, "não era seu" pareceria sucesso.
      const { data, error } = await supabase.from('planejamento').delete().eq('id', id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('Este planejamento não pode ser apagado por você.')
    },
    onSuccess: invalidar,
  })
}
