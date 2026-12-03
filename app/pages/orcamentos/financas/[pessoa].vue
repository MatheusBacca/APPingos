<script setup lang="ts">
/**
 * Orçamentos › Finanças de <outro> — só leitura.
 *
 * Mostra o que a outra pessoa do espaço abriu para mim, categoria por categoria,
 * e diz o que ela não abriu. Os dados vêm das funções `financas_*_de(dono)`: as
 * tabelas bancárias dela continuam fechadas para mim (invariante 1 do Open
 * Finance), e cada função devolve vazio se o compartilhamento cair no meio.
 *
 * Planejar por ela não mora aqui: é no Planejamento, ao lado do "Meu mês".
 */
import { ChevronLeftIcon, ChevronRightIcon, LockIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatarDia, formatarDiaCurto, formatarMes, hojeIso, primeiroDoMes, somarMeses, ultimoDiaDoMes } from '@/lib/datas'
import { ESCOPOS, rotuloDoEscopo, type EscopoFinancas } from '~/lib/financas-compartilhadas'
import {
  useConcessoesDoEspaco,
  useContasDe,
  useEspacoCompartilhadoAtivo,
  useExtratoDe,
  useFaturasDe,
  useGastosDoMesDe,
  useInvestimentosDe,
  useOutrosMembros,
  useSalarioDe,
} from '~/composables/useFinancasCompartilhadas'
import { useMesDeOrcamentos } from '~/composables/useMesDeOrcamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

definePageMeta({ larguraAmpla: true })

const route = useRoute()
const pessoa = computed(() => String(route.params.pessoa))

const espaco = useEspacoCompartilhadoAtivo()
const outros = useOutrosMembros()
const membro = computed(() => outros.value.find(m => m.user_id === pessoa.value) ?? null)
const nome = computed(() => membro.value?.exibicao ?? 'Outro membro')

useHead({ title: () => `Finanças de ${nome.value} · Orçamentos · APPingos` })

const { dinheiro } = useValoresOcultos()

const concessoes = useConcessoesDoEspaco(espaco)
const abertos = computed(() => concessoes.data.value?.get(pessoa.value) ?? new Set<EscopoFinancas>())
const abriu = (e: EscopoFinancas) => !!membro.value && abertos.value.has(e)
const fechados = computed(() => ESCOPOS.filter(e => e.escopo !== 'planejar' && !abriu(e.escopo)).map(e => e.rotulo))

// O mês do módulo (`useMesDeOrcamentos`): abre no mês em que o Planejamento estava.
const competencia = useMesDeOrcamentos()
const desde = computed(() => competencia.value)
const ate = computed(() => ultimoDiaDoMes(competencia.value))

const salario = useSalarioDe(pessoa, competencia, () => abriu('salario'))
const gastos = useGastosDoMesDe(pessoa, competencia, () => abriu('gastos'))
const contas = useContasDe(pessoa, () => abriu('contas'))
const extrato = useExtratoDe(pessoa, desde, ate, () => abriu('extrato'))
const faturas = useFaturasDe(pessoa, () => abriu('cartoes'))
const investimentos = useInvestimentosDe(pessoa, () => abriu('investimentos'))

const totaisDoExtrato = computed(() => {
  const linhas = (extrato.data.value ?? []).filter(t => !t.ignorada)
  const soma = (s: string) => linhas.filter(t => t.sentido === s).reduce((t, l) => t + l.valor, 0)
  return { entradas: soma('entrada'), saidas: soma('saida') }
})

const totalDosGastos = computed(() => (gastos.data.value?.gastos ?? []).reduce((t, g) => t + g.valor, 0))
</script>

<template>
  <div class="space-y-6">
    <OrcamentosCabecalho
      :titulo="`Finanças de ${nome}`"
      subtitulo="Só leitura: o que foi aberto para você planejar junto."
      voltar-para="/orcamentos/planejamento"
    />

    <section v-if="!espaco || (!concessoes.isPending.value && !membro)" class="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground">
      Esta pessoa não está no espaço aberto agora. Troque para o espaço que vocês dividem.
    </section>

    <template v-else>
      <section class="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <div class="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Mês anterior" @click="competencia = somarMeses(competencia, -1)">
            <ChevronLeftIcon class="size-4" />
          </Button>
          <span class="min-w-40 text-center text-sm font-medium">{{ formatarMes(competencia) }}</span>
          <Button variant="ghost" size="icon" aria-label="Próximo mês" @click="competencia = somarMeses(competencia, 1)">
            <ChevronRightIcon class="size-4" />
          </Button>
        </div>
        <p v-if="fechados.length" class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LockIcon class="size-3.5" />
          Não aberto: {{ fechados.join(', ') }}.
        </p>
      </section>

      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <!-- Salário -->
        <section v-if="abriu('salario')" class="space-y-1 rounded-lg border bg-card p-4">
          <h2 class="text-sm font-medium">{{ rotuloDoEscopo('salario') }}</h2>
          <Skeleton v-if="salario.isPending.value" class="h-6 w-32" />
          <p v-else-if="salario.data.value" class="text-2xl font-semibold tabular-nums">{{ dinheiro(salario.data.value) }}</p>
          <p v-else class="text-sm text-muted-foreground">Sem salário cadastrado.</p>
          <p class="text-xs text-muted-foreground">Líquido, no valor que valia em {{ formatarMes(competencia).toLowerCase() }}.</p>
        </section>

        <!-- Gastos do Pessoal -->
        <section v-if="abriu('gastos')" class="space-y-2 rounded-lg border bg-card p-4">
          <div class="flex items-baseline justify-between gap-2">
            <h2 class="text-sm font-medium">{{ rotuloDoEscopo('gastos') }}</h2>
            <span class="text-sm tabular-nums">{{ dinheiro(totalDosGastos) }}</span>
          </div>
          <Skeleton v-if="gastos.isPending.value" class="h-16 w-full" />
          <template v-else>
            <ul class="divide-y text-sm">
              <li v-for="g in gastos.data.value?.gastos" :key="g.compra_id" class="flex gap-2 py-1.5">
                <span class="min-w-0 flex-1 truncate">{{ g.descricao }}</span>
                <span class="text-xs text-muted-foreground">{{ g.categoria ?? 'Sem categoria' }}</span>
                <span class="tabular-nums">{{ dinheiro(g.valor) }}</span>
              </li>
            </ul>
            <p v-if="!gastos.data.value?.gastos.length" class="text-sm text-muted-foreground">Nenhum gasto no mês.</p>
            <p class="text-xs text-muted-foreground">Guardado nas metas pessoais: {{ dinheiro(gastos.data.value?.aportes ?? 0) }}</p>
          </template>
        </section>

        <!-- Contas e saldos -->
        <section v-if="abriu('contas')" class="space-y-2 rounded-lg border bg-card p-4">
          <h2 class="text-sm font-medium">{{ rotuloDoEscopo('contas') }}</h2>
          <Skeleton v-if="contas.isPending.value" class="h-16 w-full" />
          <ul v-else-if="contas.data.value?.length" class="divide-y text-sm">
            <li v-for="c in contas.data.value" :key="c.id" class="flex items-baseline gap-2 py-1.5">
              <span class="min-w-0 flex-1 truncate">
                {{ c.apelido || c.nome }}
                <span class="block text-xs text-muted-foreground">{{ c.banco }} · {{ c.tipo === 'cartao' ? 'Cartão' : 'Conta' }}</span>
              </span>
              <span v-if="c.tipo === 'cartao'" class="text-right text-xs text-muted-foreground">
                Limite disponível<br><span class="text-sm text-foreground tabular-nums">{{ c.limite_disponivel === null ? '—' : dinheiro(c.limite_disponivel) }}</span>
              </span>
              <span v-else class="tabular-nums">{{ c.saldo === null ? '—' : dinheiro(c.saldo) }}</span>
            </li>
          </ul>
          <p v-else class="text-sm text-muted-foreground">Nenhuma conta conectada.</p>
        </section>

        <!-- Faturas -->
        <section v-if="abriu('cartoes')" class="space-y-2 rounded-lg border bg-card p-4">
          <h2 class="text-sm font-medium">{{ rotuloDoEscopo('cartoes') }}</h2>
          <Skeleton v-if="faturas.isPending.value" class="h-16 w-full" />
          <ul v-else-if="faturas.data.value?.length" class="divide-y text-sm">
            <li v-for="f in faturas.data.value" :key="f.id" class="flex items-baseline gap-2 py-1.5">
              <span class="min-w-0 flex-1 truncate">
                {{ f.conta_nome }}
                <span class="block text-xs text-muted-foreground">vence {{ formatarDia(f.vencimento) }}</span>
              </span>
              <span class="tabular-nums">{{ dinheiro(f.total) }}</span>
            </li>
          </ul>
          <p v-else class="text-sm text-muted-foreground">Nenhuma fatura nos últimos seis meses.</p>
        </section>

        <!-- Investimentos -->
        <section v-if="abriu('investimentos')" class="space-y-2 rounded-lg border bg-card p-4">
          <h2 class="text-sm font-medium">{{ rotuloDoEscopo('investimentos') }}</h2>
          <Skeleton v-if="investimentos.isPending.value" class="h-16 w-full" />
          <ul v-else-if="investimentos.data.value?.length" class="divide-y text-sm">
            <li v-for="i in investimentos.data.value" :key="i.id" class="flex items-baseline gap-2 py-1.5">
              <span class="min-w-0 flex-1 truncate">
                {{ i.nome }}
                <span class="block text-xs text-muted-foreground">
                  {{ i.classe === 'emprestimo' ? 'Empréstimo' : (i.tipo ?? 'Investimento') }} · {{ i.banco }}
                </span>
              </span>
              <span class="tabular-nums" :class="i.classe === 'emprestimo' ? 'text-muted-foreground' : ''">
                {{ i.saldo === null ? '—' : dinheiro(i.saldo) }}
              </span>
            </li>
          </ul>
          <p v-else class="text-sm text-muted-foreground">Nenhum investimento ou empréstimo.</p>
        </section>

        <!-- Extrato -->
        <section v-if="abriu('extrato')" class="space-y-2 rounded-lg border bg-card p-4 lg:col-span-2">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-sm font-medium">{{ rotuloDoEscopo('extrato') }}</h2>
            <span class="text-xs text-muted-foreground">
              Entradas <span class="text-sm text-foreground tabular-nums">{{ dinheiro(totaisDoExtrato.entradas) }}</span>
              · Saídas <span class="text-sm text-foreground tabular-nums">{{ dinheiro(totaisDoExtrato.saidas) }}</span>
            </span>
          </div>
          <Skeleton v-if="extrato.isPending.value" class="h-24 w-full" />
          <ul v-else-if="extrato.data.value?.length" class="divide-y text-sm">
            <li v-for="t in extrato.data.value" :key="t.id" class="flex items-baseline gap-2 py-1.5" :class="t.ignorada ? 'opacity-60' : ''">
              <span class="w-20 shrink-0 whitespace-nowrap text-xs text-muted-foreground">{{ formatarDiaCurto(t.data) }}</span>
              <span class="min-w-0 flex-1 truncate">
                {{ t.descricao }}
                <span class="block text-xs text-muted-foreground">
                  {{ t.conta_nome }}<template v-if="t.cartao_final"> · final {{ t.cartao_final }}</template><template v-if="t.categoria_pluggy"> · {{ t.categoria_pluggy }}</template>
                </span>
              </span>
              <span class="tabular-nums" :class="t.sentido === 'entrada' ? 'text-emerald-600 dark:text-emerald-400' : ''">
                {{ t.sentido === 'entrada' ? '+' : '−' }} {{ dinheiro(t.valor) }}
              </span>
            </li>
          </ul>
          <p v-else class="text-sm text-muted-foreground">Nenhum lançamento em {{ formatarMes(competencia) }}.</p>
        </section>
      </div>

      <p v-if="!concessoes.isPending.value && !abertos.size" class="text-sm text-muted-foreground">
        {{ nome }} ainda não abriu nada para você.
      </p>
    </template>
  </div>
</template>
