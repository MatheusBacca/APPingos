import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { invalidarContaDoMes } from '~/lib/invalidar-conta'
import type { CartaoDoFinal, DestinoCartao, DestinoConta } from '~/lib/contas-bancarias'

export interface ContaBancaria {
  id: string
  tipo: 'conta' | 'cartao'
  nome: string
  numero: string | null
  /** O nome que a pessoa deu à conta (ou ao cartão principal). */
  apelido: string | null
  destino: DestinoConta
  space_id: string | null
  /** Conta: o saldo. Cartão: a fatura aberta segundo o banco. */
  saldo: number | null
  saldo_atualizado_em: string | null
  /** Cartão: bandeira e nível ("MASTERCARD", "PLATINUM"), para o desenho do cartão. */
  bandeira: string | null
  nivel: string | null
  /** Os cartões por final (físico, virtual, adicional) desta conta de cartão. */
  cartoes: CartaoDoFinal[]
}

export interface ConexaoBancaria {
  id: string
  item_id: string
  banco: string
  /** O código do banco de verdade (`~/lib/instituicoes`); pelo MeuPluggy, `banco` é "MeuPluggy". */
  instituicao: string | null
  banco_logo_url: string | null
  status: string
  consentimento_expira_em: string | null
  sincronizado_em: string | null
  /** Quando o banco atualizou os dados na Pluggy (`item.lastUpdatedAt`). */
  atualizada_na_pluggy_em: string | null
  /** A data do lançamento mais recente desta conexão (YYYY-MM-DD). */
  ultimo_lancamento: string | null
  erro_sincronizacao: string | null
  conectado_em: string
  contas: ContaBancaria[]
}

const CHAVE = 'conexoes-bancarias'

/**
 * As conexões de quem está logado, com as contas de cada uma.
 *
 * Não é `useSpaceQuery`: a conexão é da pessoa, não do espaço (mesmo caso do
 * perfil e do Spotify). E a RLS devolve só as suas — a do par nunca vem.
 */
export function useConexoesBancarias() {
  const supabase = useSupabaseClient()
  const usuarioId = useUsuarioId()

  return useQuery({
    queryKey: [CHAVE, usuarioId],
    enabled: computed(() => !!usuarioId.value),
    queryFn: async (): Promise<ConexaoBancaria[]> => {
      const { data, error } = await supabase
        .from('conexao_bancaria')
        .select(`
          id, item_id, banco, instituicao, banco_logo_url, status, consentimento_expira_em,
          sincronizado_em, atualizada_na_pluggy_em, erro_sincronizacao, conectado_em,
          contas:conta_bancaria(
            id, tipo, nome, numero, apelido, destino, space_id, saldo, saldo_atualizado_em, bandeira, nivel,
            cartoes:cartao_bancario(id, final, apelido, destino, space_id)
          )
        `)
        .order('conectado_em', { ascending: true })

      if (error) throw error

      const conexoes = (data ?? []) as unknown as Omit<ConexaoBancaria, 'ultimo_lancamento'>[]

      /*
        O lançamento mais recente de cada conexão: uma consulta por banco, que
        são poucos, cada uma devolvendo uma linha. Um agregado por conexão
        pediria uma view ou RPC só para isto.
      */
      const ultimos = await Promise.all(conexoes.map(async (c) => {
        const { data: ultimo, error: erroUltimo } = await supabase
          .from('transacao_bancaria')
          .select('data')
          .eq('conexao_id', c.id)
          .order('data', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (erroUltimo) throw erroUltimo
        return (ultimo?.data as string | undefined) ?? null
      }))

      return conexoes.map((c, i) => ({
        ...c,
        ultimo_lancamento: ultimos[i] ?? null,
        // Cartões primeiro: são eles que a pessoa vem aqui designar.
        contas: [...c.contas]
          .sort((a, b) => a.tipo === b.tipo ? a.nome.localeCompare(b.nome, 'pt-BR') : a.tipo === 'cartao' ? -1 : 1)
          .map(conta => ({ ...conta, cartoes: [...(conta.cartoes ?? [])].sort((a, b) => a.final.localeCompare(b.final)) })),
      }))
    },
  })
}

/** Se o servidor tem as chaves da Pluggy — sem elas a tela explica em vez de oferecer. */
export function usePluggyConfigurada() {
  return useQuery({
    queryKey: ['pluggy-configurada'],
    staleTime: Infinity,
    queryFn: () => $fetch<{ configurada: boolean }>('/api/pluggy/status').then(r => r.configurada),
  })
}

/**
 * Designar a conta: para onde vão as compras dela.
 *
 * UPDATE direto: a policy limita à própria conta, e o trigger
 * `validar_conta_bancaria` recusa um espaço que não é de casal ou do qual a
 * pessoa não é membro.
 */
export function useDesignarConta() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (v: { id: string, destino: DestinoConta, space_id: string | null }) => {
      const { error } = await supabase
        .from('conta_bancaria')
        .update({ destino: v.destino, space_id: v.space_id })
        .eq('id', v.id)

      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE] }),
  })
}

/**
 * Designar um cartão por final (o virtual do casal dentro da conta pessoal, por
 * exemplo). Como a conta: só vale para o que for importado depois, e o trigger
 * `validar_cartao_bancario` recusa espaço que não é de casal da pessoa.
 */
export function useDesignarCartao() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (v: { id: string, destino: DestinoCartao, space_id: string | null }) => {
      const { error } = await supabase
        .from('cartao_bancario')
        .update({ destino: v.destino, space_id: v.space_id })
        .eq('id', v.id)

      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE] }),
  })
}

/**
 * O apelido de uma conta (ou do cartão principal dela) ou de um cartão por final.
 * Vazio volta ao nome do banco. A sincronização nunca toca no apelido.
 */
export function useApelidar() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (v: { tabela: 'conta_bancaria' | 'cartao_bancario', id: string, apelido: string }) => {
      const apelido = v.apelido.trim().slice(0, 40) || null
      const { error } = await supabase.from(v.tabela).update({ apelido }).eq('id', v.id)
      if (error) throw error
    },
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE] }),
      queryClient.invalidateQueries({ queryKey: ['caixa-de-entrada'] }),
      queryClient.invalidateQueries({ queryKey: ['cartoes'] }),
    ]),
  })
}

/**
 * Desconectar apaga a conexão e, em cascata, as contas e o extrato importado.
 * As compras que já nasceram dele ficam: elas são do espaço, não do extrato.
 *
 * O item continua existindo na Pluggy/MeuPluggy — quem revoga o consentimento
 * de verdade é o MeuPluggy ou o app do banco. O APPingos só para de ler.
 */
export function useDesconectarBanco() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('conexao_bancaria').delete().eq('id', id)
      if (error) throw error
    },
    // O extrato vai junto: a caixa, as faturas e o mês mudam.
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE] }),
      invalidarContaDoMes(queryClient),
    ]),
  })
}

/** Cadastra (ou atualiza) um item pelo id — o que o widget devolve, ou um colado à mão. */
export function useRegistrarConexao() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (itemId: string) =>
      $fetch<{ id: string, contas: number }>('/api/pluggy/conexoes', { method: 'POST', body: { itemId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CHAVE] }),
  })
}

/**
 * Dispara a sincronização inicial (os últimos 90 dias) das conexões de quem está
 * logado que ainda não sincronizaram — sem esperar o cron das 7h.
 *
 * Quem grava o extrato é a Edge Function `sincronizar-pluggy`, com o JWT da
 * sessão: ela confere a pessoa e só toca as conexões dela com
 * `sincronizado_em` nulo. Responde quando acaba, então aqui se espera.
 */
export function useSincronizacaoInicial() {
  const supabase = useSupabaseClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{
        conexoes?: number
        resultado?: Record<string, number | string>
        erro?: string
      }>('sincronizar-pluggy', { body: {} })

      if (error) {
        // O corpo de erro da função traz `erro`; o FunctionsHttpError só diz o status.
        const corpo = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(corpo?.erro ?? error.message)
      }
      if (data?.erro) throw new Error(data.erro)

      const resultados = Object.values(data?.resultado ?? {})
      const falha = resultados.find(r => typeof r === 'string')
      if (falha) throw new Error(String(falha))
      return resultados.reduce<number>((soma, r) => soma + Number(r), 0)
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: [CHAVE] }),
      invalidarContaDoMes(queryClient),
    ]),
  })
}

/**
 * Abre o widget da Pluggy. Com `itemId`, em modo de atualização daquele item.
 *
 * O SDK é carregado só aqui (import dinâmico): ele traz um iframe e um bocado
 * de JS que ninguém precisa até clicar em "Conectar".
 *
 * Resolve com o id do item conectado, ou `null` se a pessoa fechou o widget.
 */
export async function abrirWidgetPluggy(itemId?: string): Promise<string | null> {
  const { accessToken } = await $fetch<{ accessToken: string }>('/api/pluggy/connect-token', {
    method: 'POST',
    body: itemId ? { itemId } : {},
  })
  const { PluggyConnect } = await import('pluggy-connect-sdk')

  return await new Promise<string | null>((resolve, reject) => {
    let concluido = false
    const widget = new PluggyConnect({
      connectToken: accessToken,
      updateItem: itemId,
      language: 'pt',
      countries: ['BR'],
      onSuccess: ({ item }) => {
        concluido = true
        resolve((item as { id: string }).id)
      },
      onError: (erro) => {
        concluido = true
        reject(new Error(erro.message || 'A Pluggy não conseguiu concluir a conexão.'))
      },
      onClose: () => {
        if (!concluido) resolve(null)
      },
    })
    widget.init().catch(reject)
  })
}
