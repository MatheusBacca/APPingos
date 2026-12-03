import type { LocationQueryRaw } from 'vue-router'
import { hojeIso, primeiroDoMes } from '@/lib/datas'
import { competenciaDaUrl, mesNaUrl } from '~/lib/painel-orcamentos'

/**
 * O mês que o módulo de Orçamentos está olhando — um só para todas as telas.
 *
 * O painel, Chico Moedas, Planejamento, a Caixa de entrada e as finanças do
 * outro membro navegam meses, e cada uma guardava o seu: abrir o detalhe de
 * outubro e voltar ao painel caía no mês de hoje, e mudar o mês dentro de uma
 * tela não chegava à seguinte. Agora é um estado do app (`useState`), que
 * sobrevive à troca de tela e se perde no recarregar — aí vale o `?mes=` da URL.
 *
 * A URL manda quando traz o mês: é o atalho que aponta um mês específico (a
 * pendência de setembro abrindo a Caixa em setembro). Sem ela, vale o mês em que
 * o módulo já estava.
 *
 * `sincronizarUrl` grava o mês na URL a cada troca, para recarregar ou voltar de
 * outra tela cair na mesma página; `descartarDaUrl` são os parâmetros que só
 * valem na chegada (o `?compra=` da Caixa) e saem na primeira troca de mês.
 */
export function useMesDeOrcamentos(opcoes: { sincronizarUrl?: boolean, descartarDaUrl?: string[] } = {}) {
  const { sincronizarUrl = true, descartarDaUrl = [] } = opcoes
  const route = useRoute()
  const router = useRouter()

  const mes = useState<string>('orcamentos:mes', () => primeiroDoMes(hojeIso()))

  const daUrl = competenciaDaUrl(route.query.mes)
  if (daUrl) mes.value = daUrl

  if (sincronizarUrl) {
    // Cada tela só reescreve a própria URL: durante
    // a troca de página, a anterior ainda está montada e não pode mexer na nova.
    const caminho = route.path
    watch(mes, (m) => {
      const atual = router.currentRoute.value
      if (atual.path !== caminho || atual.query.mes === mesNaUrl(m)) return
      const query: LocationQueryRaw = { ...atual.query, mes: mesNaUrl(m) }
      for (const chave of descartarDaUrl) delete query[chave]
      router.replace({ path: caminho, query })
    })
  }

  return mes
}
