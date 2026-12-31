/**
 * Quem deve a quem no espaço do casal: o mês da tela e o anterior, enquanto não
 * for marcado como acertado. A conta é a de Chico Moedas (`saldosNosAcertos`,
 * sobre `saldoDoMes`); aqui só se juntam as consultas, para qualquer espaço, e não
 * só para o ativo.
 */
import type { MaybeRefOrGetter } from 'vue'
import { nomeDoMes, somarMeses } from '@/lib/datas'
import { saldosNosAcertos, somarAcertos } from '~/lib/painel-orcamentos'
import { nomeDaPessoa, useMembrosDosEspacos, usePessoas } from '~/composables/useMembros'
import { useAcertadosNoMes, useComprasDosEspacos } from '~/composables/useOrcamento'
import { useUsuarioId } from '~/composables/useUsuarioId'

export function useAcertoDoCasal(
  competencia: MaybeRefOrGetter<string>,
  espaco: MaybeRefOrGetter<{ id: string, tipo: string } | null>,
) {
  const eu = useUsuarioId()
  const { data: pessoas } = usePessoas()

  const ids = computed(() => {
    const e = toValue(espaco)
    return e ? [e.id] : []
  })
  const anterior = computed(() => somarMeses(toValue(competencia), -1))

  const membros = useMembrosDosEspacos(ids)
  const compras = useComprasDosEspacos(competencia, ids)
  const comprasAntes = useComprasDosEspacos(anterior, ids)
  const acertados = useAcertadosNoMes(competencia, ids)
  const acertadosAntes = useAcertadosNoMes(anterior, ids)

  const acerto = computed(() => {
    const e = toValue(espaco)
    const quem = e ? membros.data.value?.get(e.id) ?? [] : []
    if (!e || !eu.value || quem.length !== 2 || !quem.includes(eu.value)) return null

    const comum = { espacos: [e], membros: membros.data.value ?? new Map(), eu: eu.value }
    const doMes = saldosNosAcertos({ ...comum, compras: compras.value.porEspaco, acertados: acertados.data.value ?? new Set() })
    const antes = saldosNosAcertos({ ...comum, compras: comprasAntes.value.porEspaco, acertados: acertadosAntes.data.value ?? new Set() })
    const saldo = somarAcertos(doMes, antes).total
    const outro = quem.find(p => p !== eu.value)!
    const jaAcertado = acertados.data.value?.has(e.id) ?? false
    return {
      valor: Math.abs(saldo),
      devedor: nomeDaPessoa(pessoas.value, saldo >= 0 ? outro : eu.value)!,
      credor: nomeDaPessoa(pessoas.value, saldo >= 0 ? eu.value : outro)!,
      acertado: jaAcertado && antes.total === 0,
      meses: [
        ...(jaAcertado ? [] : [nomeDoMes(toValue(competencia)).toLowerCase()]),
        ...(antes.total !== 0 ? [nomeDoMes(anterior.value).toLowerCase()] : []),
      ].join(' e '),
    }
  })

  return {
    acerto,
    erro: computed(() => membros.isError.value || compras.value.erro || comprasAntes.value.erro
      || acertados.isError.value || acertadosAntes.isError.value),
    carregando: computed(() => ids.value.length > 0 && (
      membros.isPending.value || compras.value.carregando || comprasAntes.value.carregando
      || acertados.isPending.value || acertadosAntes.isPending.value)),
  }
}
