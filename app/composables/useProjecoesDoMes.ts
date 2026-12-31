/**
 * As duas projeções do mês — "Meu mês" e o mês do casal — com tudo o que as
 * compõe.
 *
 * Mora aqui, e não dentro da página do Planejamento, porque o painel de
 * Orçamentos mostra os mesmos números num cartão: duas cópias da conta seriam
 * duas chances de o painel e a tela a que ele leva discordarem por um centavo.
 * As regras de cada projeção continuam em `~/types/planejamento`; isto só junta
 * as consultas de que elas precisam.
 *
 * O gasto das duas vem da conta única (`useContaDoMes`); aqui entram o salário,
 * os aportes, o plano e as contribuições, que dizem se ele cabe. As duas não se
 * somam: a minha parte já está dentro do mês do casal.
 */
import type { MaybeRefOrGetter } from 'vue'
import { useQueries } from '@tanstack/vue-query'
import { somaDosAportes } from '~/types/meta'
import { seloDoMes, sobraDoMes } from '~/lib/conta-do-mes'
import type { Conta } from '~/lib/conta-do-mes'
import { totaisDoPlano } from '~/lib/financas-compartilhadas'
import { projecaoDoCasal, projecaoPessoal, rendaDaCompetencia, valorCentral, valorDaContribuicao } from '~/types/planejamento'
import { useContaDoMes } from '~/composables/useContaDoMes'
import { buscarAportesDoMes, useAportesDoMes } from '~/composables/useMetas'
import { useComprasDoMes } from '~/composables/useOrcamento'
import { useContribuicoesDoEspaco, useMinhasContribuicoes } from '~/composables/usePlanejamento'
import { usePlanejamentosDe } from '~/composables/usePlanejamentos'
import { useHistoricoDaRenda, useMinhaRenda } from '~/composables/useRenda'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useSpaceStore } from '~/stores/space'

export function useProjecoesDoMes(competencia: MaybeRefOrGetter<string>) {
  const store = useSpaceStore()
  const supabase = useSupabaseClient()
  const eu = useUsuarioId()
  const conta = useContaDoMes(competencia)
  const { espacoPessoalId, espacoDoCasal, contaMinha, contaDoCasal, meuGasto, gastoDoCasal } = conta

  /** O espaço do casal, quando o ativo é compartilhado; `null` desliga as consultas dele. */
  const espacoCasal = computed(() =>
    store.espacoAtivo && store.espacoAtivo.tipo !== 'pessoal' ? store.espacoAtivo.id : null,
  )

  // ---- A pessoa -----------------------------------------------------------------

  const rendaAtual = useMinhaRenda()
  const historicoDaRenda = useHistoricoDaRenda()
  const minhasContribuicoes = useMinhasContribuicoes()

  /**
   * Os MEUS aportes, nas metas de todos os espaços: guardar na meta do casal tira
   * do meu mês do mesmo jeito que guardar na minha.
   */
  const meusAportes = useQueries({
    queries: computed(() => store.espacos.map(e => ({
      queryKey: ['space', e.id, 'metas', 'aportes-do-mes', toValue(competencia)],
      queryFn: () => buscarAportesDoMes(supabase, e.id, toValue(competencia)),
    }))),
    combine: resultados => somaDosAportes(resultados.flatMap(r => r.data ?? []).filter(a => a.user_id === eu.value)),
  })

  /*
   * O salário que valia no mês: ajustar vale dali em diante, então um mês que já
   * passou usa a versão de antes do ajuste (`renda_historico`).
   */
  const rendaDoMes = computed(() =>
    rendaDaCompetencia(rendaAtual.data.value ?? null, historicoDaRenda.data.value ?? [], toValue(competencia)),
  )

  const salario = computed(() => rendaDoMes.value?.valor_liquido ?? null)

  /**
   * O que sai do salário para os espaços compartilhados — todos eles, e não só o
   * ativo: quem contribui com o casal e com a família tem as duas saídas no mês,
   * qualquer que seja o espaço aberto na tela.
   */
  const contribuicoesEmReais = computed(() =>
    (minhasContribuicoes.data.value ?? []).map(c => ({
      space_id: c.space_id,
      valor: valorDaContribuicao(c, salario.value),
    })),
  )

  const meuMes = computed(() => projecaoPessoal({
    salario: salario.value,
    gasto: meuGasto.value.gasto,
    aportes: meusAportes.value,
  }))

  const carregandoMeuMes = computed(() => rendaAtual.isPending.value || conta.carregando.value)

  // ---- O casal ------------------------------------------------------------------

  const { data: comprasDoCasal } = useComprasDoMes(competencia, espacoCasal)
  const { data: aportesDoCasal } = useAportesDoMes(espacoCasal, competencia)
  // As contribuições do espaço da visão Casal, que pode não ser o aberto (ver `useContaDoMes`).
  const { data: contribuicoes, isPending: carregandoContribuicoes, isError: erroContribuicoes } = useContribuicoesDoEspaco(
    computed(() => espacoDoCasal.value?.id ?? null),
  )

  const mesDoCasal = computed(() => projecaoDoCasal({
    valorCentral: valorCentral(contribuicoes.value ?? []),
    parcelas: gastoDoCasal.value?.gasto ?? 0,
    aportes: somaDosAportes(aportesDoCasal.value),
  }))

  // ---- O selo: a projeção contra a régua de cada visão ----------------------------

  const { data: meusPlanos, isPending: carregandoPlanos, isError: erroPlanos } = usePlanejamentosDe(eu)
  const planoAtivo = computed(() => meusPlanos.value?.find(p => p.ativo) ?? null)

  /** Sem a régua escolhida, vale a média dos últimos três meses — e a tela diz qual é. */
  function reguaDe(escolhida: number, origem: 'plano' | 'contribuicoes', c: Conta | null) {
    if (escolhida > 0) return { valor: escolhida, origem }
    const media = c?.media() ?? null
    return { valor: media, origem: media === null ? null : 'media' as const }
  }

  const minhaRegua = computed(() =>
    reguaDe(planoAtivo.value ? totaisDoPlano(planoAtivo.value.linhas).sai : 0, 'plano', contaMinha.value))
  const reguaDoCasal = computed(() =>
    reguaDe(valorCentral(contribuicoes.value ?? []), 'contribuicoes', contaDoCasal.value))

  const meuSelo = computed(() => seloDoMes(meuGasto.value.projecao, minhaRegua.value.valor))
  const seloDoCasal = computed(() => (gastoDoCasal.value ? seloDoMes(gastoDoCasal.value.projecao, reguaDoCasal.value.valor) : null))

  /** O que deve sobrar no fim do mês — a sobra de agora está em `meuMes.sobra`. */
  const sobraPrevista = computed(() => sobraDoMes(salario.value, meuGasto.value.projecao, meusAportes.value))

  /** Falhou alguma leitura que diz se o mês cabe: a tela não pode afirmar "você não tem". */
  const erro = computed(() => rendaAtual.isError.value || erroPlanos.value || (!!espacoDoCasal.value && erroContribuicoes.value))

  return {
    conta,
    erro,
    planoAtivo,
    carregandoPlanos,
    minhaRegua,
    reguaDoCasal,
    meuSelo,
    seloDoCasal,
    sobraPrevista,
    meusAportes,
    espacoPessoalId,
    espacoCasal,
    rendaAtual,
    minhasContribuicoes,
    rendaDoMes,
    salario,
    contribuicoesEmReais,
    meuMes,
    carregandoMeuMes,
    contribuicoes,
    carregandoContribuicoes,
    mesDoCasal,
    /** Os aportes do mês nas metas do casal, de todo mundo. */
    aportesDoCasal,
    comprasDoCasal,
  }
}
