/**
 * Os planejamentos de uma pessoa — os meus, ou os do outro membro quando ele me
 * deu "Planejar por mim" — com as versões e as sugestões.
 *
 * Toda escrita passa pelas funções da migration
 * 20261128210000_planejamentos_versionados.sql, que decidem o que acontece pelo
 * papel de quem chama: o dono versiona (edita = nova versão vigente); o outro
 * sugere (vira uma versão de sugestão que o dono aceita ou recusa). A tela usa
 * `souDono` só para não oferecer o botão que o banco recusaria.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import { montarPlano, type EstadoDaVersao, type LinhaDoPlano, type Plano, type TipoDaLinha } from '~/lib/financas-compartilhadas'
import { useUsuarioId } from '~/composables/useUsuarioId'

type Ref<T> = MaybeRefOrGetter<T>

const SELECT_PLANO = `
  id, user_id, criado_por, nome, ativo, duplicado_de, created_at, updated_at,
  versoes:planejamento_versao(
    id, numero, estado, autor_id, base_versao_id, nome, nota, created_at, decidida_em, decidida_por,
    linhas:planejamento_linha(id, tipo, rotulo, valor, categoria, ordem)
  )
`

/**
 * Os planos de `dono`: o ativo primeiro, depois do mais novo para o mais antigo.
 * Uma proposta que o dono recusou (nenhuma vigente, nenhuma pendente) não entra
 * na lista — fica só como registro no banco.
 */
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
        .map(p => montarPlano({
          ...p,
          versoes: (p.versoes ?? []).map(v => ({
            ...v,
            estado: v.estado as EstadoDaVersao,
            linhas: (v.linhas ?? []).map(l => ({ ...l, tipo: l.tipo as TipoDaLinha, valor: Number(l.valor) })),
          })),
        }))
        .filter(p => p.vigente || p.sugestoes.length)
        .sort((a, b) => Number(b.ativo) - Number(a.ativo))
    },
  })
}

/** Regras de botão, as mesmas das funções do banco. */
export function usePermissoesDoPlano() {
  const usuarioId = useUsuarioId()
  return {
    souDono: (p: Pick<Plano, 'user_id'>) => p.user_id === usuarioId.value,
    /** A minha sugestão pendente neste plano, se houver — sugerir de novo a atualiza. */
    minhaSugestao: (p: Pick<Plano, 'sugestoes'>) => p.sugestoes.find(s => s.autor_id === usuarioId.value) ?? null,
  }
}

function useInvalidarPlanos() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['planejamentos'] })
}

/**
 * Salvar o que escrevi: o dono cria o plano (v1) ou a versão seguinte; o outro
 * cria uma proposta ou uma sugestão (ou atualiza a pendente dele). A nota é o
 * recado de quem sugere.
 */
export function useSalvarPlano() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (v: { planoId?: string, dono: string, nome: string, linhas: LinhaDoPlano[], nota?: string | null }) => {
      const { data, error } = await supabase.rpc('salvar_planejamento', {
        p_dono: v.dono,
        p_nome: v.nome,
        p_linhas: v.linhas.map(l => ({ tipo: l.tipo, rotulo: l.rotulo, valor: l.valor, categoria: l.categoria })),
        ...(v.planoId ? { p_planejamento: v.planoId } : {}),
        ...(v.nota ? { p_nota: v.nota } : {}),
      })
      if (error) throw error
      return data
    },
    onSuccess: invalidar,
  })
}

/** O dono aceita (vira a nova vigente) ou recusa (a vigente permanece) uma sugestão. */
export function useDecidirSugestao() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (v: { versaoId: string, aceitar: boolean }) => {
      const { error } = await supabase.rpc('decidir_sugestao', { p_versao: v.versaoId, p_aceitar: v.aceitar })
      if (error) throw error
    },
    onSuccess: invalidar,
    // Falhou porque a sugestão mudou ou sumiu: recarregar faz o diálogo fechar e avisar.
    onError: invalidar,
  })
}

/** Quem sugeriu retira a própria sugestão pendente (uma proposta de plano novo vai junto). */
export function useRetirarSugestao() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (versaoId: string) => {
      const { error } = await supabase.rpc('retirar_sugestao', { p_versao: versaoId })
      if (error) throw error
    },
    onSuccess: invalidar,
  })
}

/** O dono volta a uma versão anterior — ela vira a versão seguinte. */
export function useRestaurarVersao() {
  const supabase = useSupabaseClient()
  const invalidar = useInvalidarPlanos()

  return useMutation({
    mutationFn: async (versaoId: string) => {
      const { error } = await supabase.rpc('restaurar_versao', { p_versao: versaoId })
      if (error) throw error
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
      if (!data?.length) throw new Error('Só o dono apaga um planejamento.')
    },
    onSuccess: invalidar,
  })
}
