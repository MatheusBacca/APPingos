import { useQuery } from '@tanstack/vue-query'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { nomeDoBanco } from '~/lib/instituicoes'
import { agruparEmRodadas } from '~/lib/novidades-open-finance'
import type { LinhaDeNovidade, Rodada } from '~/lib/novidades-open-finance'

/** Quanto para trás a tela olha. Um mês de rodadas diárias é o histórico útil. */
const DIAS = 30

/** O teto de linhas por resposta do PostgREST. */
const PAGINA_DO_BANCO = 1000

export interface NovidadesOpenFinance {
  /** Tem alguma conexão? Sem ela, a tela convida a conectar. */
  conectado: boolean
  /** A sincronização mais recente entre as conexões da pessoa (ISO). */
  ultimaSincronizacao: string | null
  rodadas: Rodada[]
}

/**
 * O extrato importado nos últimos 30 dias, em rodadas de sincronização.
 *
 * Da PESSOA, como todo o Open Finance (RLS `user_id = auth.uid()`): quem divide o
 * espaço não vê. Por isso a chave é o usuário, e não o espaço ativo.
 */
export function useNovidadesOpenFinance() {
  const supabase = useSupabaseClient()
  const usuarioId = useUsuarioId()

  return useQuery({
    queryKey: ['open-finance-novidades', usuarioId],
    enabled: computed(() => !!usuarioId.value),
    queryFn: async (): Promise<NovidadesOpenFinance> => {
      const desde = new Date(Date.now() - DIAS * 24 * 60 * 60 * 1000).toISOString()

      /*
        Página por página: a primeira sincronização de um banco traz 90 dias de
        uma vez, e o PostgREST corta em 1000 linhas. Cortado, o número da rodada
        na tela ficaria menor que o do aviso que trouxe a pessoa até aqui.
      */
      const lerTransacoes = async () => {
        const todas = []
        for (let inicio = 0; ; inicio += PAGINA_DO_BANCO) {
          const { data: pagina, error } = await supabase
            .from('transacao_bancaria')
            .select(`
              id, conta_id, cartao_final, descricao, valor, sentido, data, pendente, destino,
              motivo_exclusao, parcela_numero, parcelas_total, importada_em,
              conta:conta_bancaria(nome, apelido, tipo, conexao:conexao_bancaria(banco, instituicao))
            `)
            .gte('importada_em', desde)
            .order('importada_em', { ascending: false })
            .order('id')
            .range(inicio, inicio + PAGINA_DO_BANCO - 1)
          if (error) throw error
          todas.push(...(pagina ?? []))
          if ((pagina ?? []).length < PAGINA_DO_BANCO) return todas
        }
      }

      const [conexoes, transacoesLidas] = await Promise.all([
        supabase
          .from('conexao_bancaria')
          .select('sincronizado_em')
          .neq('status', 'DELETED'),
        lerTransacoes(),
      ])

      if (conexoes.error) throw conexoes.error
      const transacoes = { data: transacoesLidas }

      const sincronizacoes = (conexoes.data ?? [])
        .map(c => c.sincronizado_em as string | null)
        .filter((s): s is string => !!s)
        .sort()

      const linhas: LinhaDeNovidade[] = (transacoes.data ?? []).map((t) => {
        const conta = t.conta as unknown as {
          nome: string
          apelido: string | null
          tipo: 'conta' | 'cartao'
          conexao: { banco: string, instituicao: string | null } | null
        } | null
        return {
          id: t.id,
          conta_id: t.conta_id,
          banco: nomeDoBanco(conta?.conexao ?? null, conta?.nome ?? ''),
          conta: conta?.apelido?.trim() || conta?.nome || 'Conta',
          tipo: conta?.tipo ?? 'conta',
          cartao_final: t.cartao_final,
          descricao: t.descricao,
          valor: Number(t.valor),
          sentido: t.sentido as 'saida' | 'entrada',
          data: t.data,
          pendente: t.pendente,
          destino: t.destino,
          motivo_exclusao: t.motivo_exclusao,
          parcela_numero: t.parcela_numero,
          parcelas_total: t.parcelas_total,
          importada_em: t.importada_em,
        }
      })

      return {
        conectado: (conexoes.data ?? []).length > 0,
        ultimaSincronizacao: sincronizacoes.at(-1) ?? null,
        rodadas: agruparEmRodadas(linhas),
      }
    },
  })
}
