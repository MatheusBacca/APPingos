/**
 * A conta do mês com os dados do app — as duas visões, "Meu mês" e o casal.
 *
 * A regra está em `~/lib/conta-do-mes`; aqui só se juntam as consultas. Qualquer
 * tela que mostre "quanto gastei" ou "como o mês fecha" passa por este composable:
 * é isso que garante o mesmo número em todas.
 */
import { useQueries } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import { hojeIso, primeiroDoMes, somarMeses } from '@/lib/datas'
import { criarConta, itemDaCompra, itensDaCaixaNaConta, JANELA_DA_CONTA } from '~/lib/conta-do-mes'
import type { CompraParaConta, CompraPrevista, DadosDaConta, ItemDaConta } from '~/lib/conta-do-mes'
import { marcarRecorrentes, recorrenteNaConta } from '~/lib/recorrentes'
import { ligacoesPossiveis, paraLigar } from '~/lib/ligar-previstas'
import { useTransacoesDaCaixa } from '~/composables/useCaixaDeEntrada'
import { useAjustesDeFixa, useComprasPrevistas } from '~/composables/useComprasPrevistas'
import { useComprasRecorrentes } from '~/composables/useComprasRecorrentes'
import { useMembrosDosEspacos } from '~/composables/useMembros'
import { buscarParcelas } from '~/composables/useOrcamento'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useSpaceStore } from '~/stores/space'

export function useContaDoMes(competencia: MaybeRefOrGetter<string>) {
  const supabase = useSupabaseClient()
  const store = useSpaceStore()
  const eu = useUsuarioId()

  // Presa a HOJE, e não ao mês da tela: navegar não refaz a busca nem muda o ritmo.
  const hoje = hojeIso()
  const corrente = primeiroDoMes(hoje)
  const inicio = somarMeses(corrente, -JANELA_DA_CONTA.antes)
  const fim = somarMeses(corrente, JANELA_DA_CONTA.depois)

  const espacoPessoalId = computed(() => store.espacos.find(e => e.tipo === 'pessoal')?.id ?? null)
  const compartilhados = computed(() => store.espacos.filter(e => e.tipo !== 'pessoal'))

  /**
   * O espaço da visão Casal: o que está aberto, se é compartilhado; senão o do
   * casal. Estar no espaço pessoal não esconde o mês do casal.
   */
  const espacoDoCasal = computed(() =>
    compartilhados.value.find(e => e.id === store.espacoAtivoId)
    ?? compartilhados.value.find(e => e.tipo === 'casal')
    ?? compartilhados.value[0]
    ?? null,
  )

  /** A janela fixa e, se a tela foi para fora dela, o mês pedido à parte. */
  const recortes = computed(() => {
    const mes = toValue(competencia)
    const janela = { de: inicio, ate: fim }
    return mes < inicio || mes > fim ? [janela, { de: mes, ate: mes }] : [janela]
  })

  const lidas = useQueries({
    queries: computed(() => store.espacos.flatMap(e => recortes.value.map(r => ({
      // Sob o espaço, para lançar ou editar uma compra refazer a conta.
      queryKey: ['space', e.id, 'orcamento', 'conta', r.de, r.ate],
      queryFn: () => buscarParcelas(supabase, e.id, r.de, r.ate),
    })))),
    combine: resultados => ({
      linhas: resultados.flatMap(r => r.data ?? []),
      carregando: resultados.some(r => r.isPending),
      erro: resultados.some(r => r.isError),
    }),
  })

  const caixa = useTransacoesDaCaixa()

  const recorrentes = useComprasRecorrentes()

  const itens = computed<ItemDaConta[]>(() => [
    ...lidas.value.linhas.map(l => itemDaCompra(l.compra as CompraParaConta, l, eu.value, espacoPessoalId.value)),
    ...marcarRecorrentes(
      itensDaCaixaNaConta(caixa.data.value ?? [], espacoPessoalId.value),
      caixa.data.value ?? [], recorrentes.data.value ?? [], eu.value,
    ),
  ])

  // ---- O que ainda não aconteceu ------------------------------------------------

  const previsoes = useComprasPrevistas()
  const ajustes = useAjustesDeFixa()
  const membros = useMembrosDosEspacos(() => compartilhados.value.map(e => e.id))

  /** A compra prevista ainda não tem divisão combinada: conta em partes iguais. */
  const fracaoNoEspaco = (spaceId: string) =>
    spaceId === espacoPessoalId.value ? 1 : 1 / Math.max(membros.data.value?.get(spaceId)?.length ?? 2, 1)

  const previsoesAbertas = computed(() => (previsoes.data.value ?? []).filter(p => p.estado === 'prevista'))
  /** A compra que foi planejada é rara: contá-la no ritmo faria o mês parecer pior por 90 dias. */
  const foraDoRitmo = computed(() => new Set((previsoes.data.value ?? []).flatMap(p => p.compra_id ?? [])))

  const previstas = computed<CompraPrevista[]>(() => previsoesAbertas.value.map(p => ({
    id: p.id,
    spaceId: p.space_id,
    descricao: p.descricao,
    valor: Number(p.valor),
    parcelas: p.parcelas,
    competencia: p.competencia,
    data: p.dia_sugerido,
    minhaFracao: fracaoNoEspaco(p.space_id),
  })))

  /** Compras que podem ser uma previsão: a tela pergunta, e enquanto isso só a compra conta. */
  const ligacoes = computed(() => {
    const { certas, duvidas } = ligacoesPossiveis(previsoesAbertas.value.map(paraLigar), itens.value, foraDoRitmo.value)
    return [...certas, ...duvidas]
  })

  const dados = computed<DadosDaConta>(() => ({
    itens: itens.value,
    ajustes: ajustes.data.value ?? [],
    recorrentes: (recorrentes.data.value ?? []).map(r => recorrenteNaConta(r, eu.value)),
    previstas: previstas.value,
    foraDoRitmo: foraDoRitmo.value,
    talvezChegaram: ligacoes.value,
    hoje,
  }))

  const contaMinha = computed(() => criarConta(dados.value, { tipo: 'meu' }))
  const contaDoCasal = computed(() =>
    espacoDoCasal.value ? criarConta(dados.value, { tipo: 'casal', spaceId: espacoDoCasal.value.id }) : null,
  )

  const meuGasto = computed(() => contaMinha.value.mes(toValue(competencia)))
  const gastoDoCasal = computed(() => contaDoCasal.value?.mes(toValue(competencia)) ?? null)

  return {
    hoje,
    corrente,
    dados,
    previsoes: previsoesAbertas,
    ligacoes,
    fracaoNoEspaco,
    espacoPessoalId,
    espacoDoCasal,
    contaMinha,
    contaDoCasal,
    meuGasto,
    gastoDoCasal,
    carregando: computed(() => !store.espacos.length || lidas.value.carregando || caixa.isPending.value
      || previsoes.isPending.value || ajustes.isPending.value || recorrentes.isPending.value || (compartilhados.value.length > 0 && membros.isPending.value)),
    erro: computed(() => lidas.value.erro || caixa.isError.value || previsoes.isError.value || ajustes.isError.value || recorrentes.isError.value),
  }
}
