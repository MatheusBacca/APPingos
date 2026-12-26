<script setup lang="ts">
/**
 * Mês a mês: o que cada um custou ou deve custar, contra a régua.
 *
 * Uma medida, um eixo, empilhada do mais certo para o menos certo: o que já é
 * gasto, as parcelas, as compras previstas, a que se está simulando e, em cinza,
 * a estimativa do dia a dia. Clicar num mês o abre na tela.
 */
import { BarChart3Icon, TableIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatarMes, mesAbreviado } from '@/lib/datas'
import { seloDoMes, SELO_ROTULO } from '~/lib/conta-do-mes'
import type { ContaDoMes } from '~/lib/conta-do-mes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  meses: ContaDoMes[]
  /** Quanto a compra simulada pesa em cada competência. */
  simulando: ReadonlyMap<string, number>
  regua: number | null
  selecionado: string
}>()

const emit = defineEmits<{ selecionar: [competencia: string] }>()

const { dinheiro, ocultos } = useValoresOcultos()

const SERIES = [
  { chave: 'gasto', rotulo: 'Gasto ou conta fixa', classe: 'bg-[var(--serie-gasto)]' },
  { chave: 'parcelas', rotulo: 'Parcelas', classe: 'bg-[var(--serie-parcela)]' },
  { chave: 'previstas', rotulo: 'Compras previstas', classe: 'bg-[var(--serie-prevista)]' },
  { chave: 'simulando', rotulo: 'Simulando', classe: 'serie-simulando' },
  { chave: 'estimativa', rotulo: 'Estimativa', classe: 'bg-[var(--serie-estimativa)]' },
] as const

const linhas = computed(() => props.meses.map((m) => {
  const simulando = props.simulando.get(m.competencia) ?? 0
  const valores = {
    gasto: m.gasto - m.parcelas + m.totalFixas,
    parcelas: m.parcelas,
    previstas: m.totalPrevistas,
    simulando,
    estimativa: m.estimativa,
  }
  const total = Math.round((m.projecao + simulando) * 100) / 100
  return { competencia: m.competencia, situacao: m.situacao, valores, total, selo: seloDoMes(total, props.regua) }
}))

const series = computed(() => SERIES.filter(s => linhas.value.some(l => l.valores[s.chave] > 0)))

/** O topo do eixo num número redondo, com folga para a linha da régua. */
const topo = computed(() => {
  const maior = Math.max(...linhas.value.map(l => l.total), props.regua ?? 0, 1)
  const base = 10 ** Math.floor(Math.log10(maior))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(k => k * base).find(v => v >= maior * 1.03) ?? maior * 1.1
})
const altura = (v: number) => `${(Math.max(v, 0) / topo.value) * 100}%`
const eixo = (v: number) => (ocultos.value ? '••' : v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR'))

const emFoco = ref<string | null>(null)
const foco = computed(() => linhas.value.find(l => l.competencia === emFoco.value)
  ?? linhas.value.find(l => l.competencia === props.selecionado) ?? null)
const tabela = ref(false)
</script>

<template>
  <section class="rounded-lg border bg-card p-4" data-testid="mes-a-mes">
    <div class="flex items-start justify-between gap-2">
      <div>
        <h2 class="text-sm font-medium">Mês a mês</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">Clique em um mês para abrir.</p>
      </div>
      <Button variant="ghost" size="sm" class="gap-1.5 text-muted-foreground" :aria-pressed="tabela" @click="tabela = !tabela">
        <component :is="tabela ? BarChart3Icon : TableIcon" class="size-4" />
        {{ tabela ? 'Gráfico' : 'Tabela' }}
      </Button>
    </div>

    <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li v-for="s in series" :key="s.chave" class="flex items-center gap-1.5">
        <span class="size-2.5 rounded-sm" :class="s.classe" aria-hidden="true" />{{ s.rotulo }}
      </li>
      <li v-if="regua" class="flex items-center gap-1.5">
        <span class="w-4 border-t-2 border-dashed border-foreground/70" aria-hidden="true" />Referência: {{ dinheiro(regua) }}
      </li>
    </ul>

    <div v-if="tabela" class="mt-3 overflow-x-auto">
      <table class="w-full text-sm">
        <thead>
          <tr class="text-xs text-muted-foreground">
            <th class="py-1 pr-3 text-left font-normal">Mês</th>
            <th v-for="s in series" :key="s.chave" class="px-2 py-1 text-right font-normal">{{ s.rotulo }}</th>
            <th class="px-2 py-1 text-right font-normal">Total</th>
            <th class="py-1 pl-2 text-left font-normal">Situação</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in linhas" :key="l.competencia" class="border-t" :class="l.competencia === selecionado ? 'bg-muted/60 font-medium' : ''">
            <td class="whitespace-nowrap py-1.5 pr-3">
              <button type="button" class="underline-offset-2 hover:underline" @click="emit('selecionar', l.competencia)">{{ formatarMes(l.competencia) }}</button>
            </td>
            <td v-for="s in series" :key="s.chave" class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{{ dinheiro(l.valores[s.chave]) }}</td>
            <td class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{{ dinheiro(l.total) }}</td>
            <td class="py-1.5 pl-2">{{ l.selo ? SELO_ROTULO[l.selo] : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <template v-else>
      <div class="mt-4 grid grid-cols-[2.75rem_minmax(0,1fr)]" @pointerleave="emFoco = null">
        <div class="relative h-52 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden="true">
          <span v-for="k in [0, 0.5, 1]" :key="k" class="absolute right-2 translate-y-1/2" :style="{ bottom: `${k * 100}%` }">{{ eixo(topo * k) }}</span>
        </div>
        <div class="relative h-52">
          <span v-for="k in [0, 0.5, 1]" :key="k" class="absolute inset-x-0 border-t" :style="{ bottom: `${k * 100}%` }" aria-hidden="true" />
          <div class="absolute inset-0 flex">
            <button
              v-for="l in linhas"
              :key="l.competencia"
              type="button"
              class="group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-sm outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              :class="l.competencia === selecionado ? 'bg-muted/60' : ''"
              :aria-label="`${formatarMes(l.competencia)}: ${dinheiro(l.total)}${l.selo ? `, ${SELO_ROTULO[l.selo]}` : ''}`"
              :aria-pressed="l.competencia === selecionado"
              @pointerenter="emFoco = l.competencia"
              @focus="emFoco = l.competencia"
              @blur="emFoco = null"
              @click="emit('selecionar', l.competencia)"
            >
              <span class="mx-auto flex h-full w-3/5 max-w-7 flex-col-reverse gap-0.5">
                <span
                  v-for="s in series.filter(x => l.valores[x.chave] > 0)"
                  :key="s.chave"
                  class="w-full rounded-[2px] last:rounded-t"
                  :class="s.classe"
                  :style="{ height: altura(l.valores[s.chave]) }"
                />
              </span>
            </button>
          </div>
          <span v-if="regua" class="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-foreground/70" :style="{ bottom: altura(regua) }" aria-hidden="true" />
        </div>
        <span />
        <div class="mt-1.5 flex text-center text-xs text-muted-foreground" aria-hidden="true">
          <span v-for="l in linhas" :key="l.competencia" class="min-w-0 flex-1 truncate" :class="l.competencia === selecionado ? 'font-semibold text-foreground' : ''">{{ mesAbreviado(l.competencia) }}</span>
        </div>
      </div>

      <!-- O detalhe do mês apontado fica num lugar fixo: um balão taparia as barras no celular. -->
      <div v-if="foco" class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-muted/60 px-3 py-2 text-xs">
        <strong class="text-sm">{{ formatarMes(foco.competencia) }}</strong>
        <SeloDoMes v-if="foco.selo" :selo="foco.selo" />
        <span v-for="s in series.filter(x => foco!.valores[x.chave] > 0)" :key="s.chave" class="flex items-center gap-1.5">
          <span class="size-2 rounded-sm" :class="s.classe" aria-hidden="true" />{{ s.rotulo }} <span class="tabular-nums">{{ dinheiro(foco.valores[s.chave]) }}</span>
        </span>
        <span class="ml-auto font-semibold tabular-nums">{{ dinheiro(foco.total) }}</span>
      </div>
    </template>
  </section>
</template>
