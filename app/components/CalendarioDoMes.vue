<script setup lang="ts">
/**
 * O mês em dias: a cor diz quanto foi gasto, as marcas dizem o que tem data.
 *
 * No computador cada dia escreve o valor e o nome das marcas; no celular cabem só
 * os marcadores, e a lista de baixo diz o resto. Sem dia escolhido, a lista é o que
 * ainda vem — ou, num mês fechado, o que mais pesou.
 *
 * É a metade de baixo do cartão do `MesAMes`, que escolhe o mês. A moldura é da página.
 */
import { hojeIso, formatarDiaCurto, formatarMes, partesDaData } from '@/lib/datas'
import { diasDoMes } from '~/lib/calendario-do-mes'
import type { MarcaDoDia, TipoDeMarca } from '~/lib/calendario-do-mes'
import type { ContaDoMes, ItemNaVisao } from '~/lib/conta-do-mes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  conta: ContaDoMes
  marcas: MarcaDoDia[]
}>()

const emit = defineEmits<{ naoEhFixa: [fixa: NonNullable<MarcaDoDia['fixa']>] }>()

const { dinheiro, ocultos } = useValoresOcultos()

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const hoje = hojeIso()

const dias = computed(() => diasDoMes(props.conta.competencia, props.conta.itens, props.marcas))
const vazios = computed(() => {
  const { ano, mes } = partesDaData(props.conta.competencia)
  return new Date(ano, mes - 1, 1).getDay()
})

const escolhido = ref<string | null>(null)
watch(() => props.conta.competencia, () => { escolhido.value = null })
const doDia = computed(() => dias.value.find(d => d.data === escolhido.value) ?? null)

const COR_DA_MARCA: Record<TipoDeMarca, string> = {
  fixa: 'bg-[var(--serie-gasto)]',
  prevista: 'bg-[var(--serie-prevista)]',
  simulando: 'serie-simulando',
  fecha: 'border border-foreground/60 bg-transparent',
  vence: 'bg-foreground/70',
  salario: 'rounded-full bg-[var(--serie-salario)]',
}
const NOTA_DA_MARCA: Record<TipoDeMarca, string> = {
  fixa: 'conta fixa esperada',
  prevista: 'compra prevista',
  simulando: 'simulando',
  fecha: 'fechamento da fatura',
  vence: 'vencimento da fatura',
  salario: 'salário',
}
const LEGENDA: Array<[TipoDeMarca, string]> = [
  ['fixa', 'Conta fixa'], ['prevista', 'Prevista'], ['simulando', 'Simulando'], ['fecha', 'Fatura fecha'], ['vence', 'Fatura vence'], ['salario', 'Salário'],
]
const legenda = computed(() => LEGENDA.filter(([t]) => props.marcas.some(m => m.tipo === t)))

/** Valor curto para caber no quadrado: "1.234". */
const curto = (v: number) => (ocultos.value ? '••' : Math.round(v).toLocaleString('pt-BR'))

function rotuloDoDia(d: (typeof dias.value)[number]): string {
  return [
    `Dia ${d.dia}`,
    d.gasto ? dinheiro(d.gasto) : 'sem gasto',
    ...d.marcas.map(m => m.titulo),
  ].join(', ')
}

function notaDoItem(i: ItemNaVisao): string {
  return [
    i.data.slice(0, 7) !== props.conta.competencia.slice(0, 7) ? `compra de ${formatarDiaCurto(i.data)}` : null,
    i.parcelas > 1 ? `parcela ${i.numero} de ${i.parcelas}` : null,
    i.origem === 'caixa' ? 'na caixa de entrada' : null,
    i.origem === 'compra' && Math.abs(i.peso - i.valor) >= 0.005 ? `sua parte de ${dinheiro(i.valor)}` : null,
  ].filter(Boolean).join(' · ')
}

const queVem = computed(() =>
  props.marcas
    .filter(m => props.conta.situacao !== 'aberto' || m.tipo === 'fixa' || m.tipo === 'prevista' || m.data >= hoje)
    .sort((a, b) => a.data.localeCompare(b.data)))
const maiores = computed(() => [...props.conta.itens].sort((a, b) => b.peso - a.peso).slice(0, 5))
</script>

<template>
  <div data-testid="calendario">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 class="text-sm font-medium">Dias de {{ formatarMes(conta.competencia).toLowerCase() }}</h2>
      <ul class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <li v-for="[tipo, rotulo] in legenda" :key="tipo" class="flex items-center gap-1.5">
          <span class="size-2 rounded-sm" :class="COR_DA_MARCA[tipo]" aria-hidden="true" />
          {{ rotulo }}
        </li>
      </ul>
    </div>

    <div class="mt-2 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground" aria-hidden="true">
      <span v-for="d in DIAS_DA_SEMANA" :key="d">{{ d }}</span>
    </div>
    <div class="mt-1 grid grid-cols-7 gap-1">
      <div v-for="i in vazios" :key="`v${i}`" />
      <button
        v-for="d in dias"
        :key="d.data"
        type="button"
        class="relative flex min-h-12 min-w-0 flex-col rounded-md border p-1 text-left text-xs transition-colors hover:border-primary/60 @xl:min-h-16 @xl:p-1.5"
        :class="[
          d.data === hoje ? 'border-2 border-primary' : '',
          d.data === escolhido ? 'ring-2 ring-primary' : '',
        ]"
        :style="d.intensidade ? { backgroundColor: `color-mix(in oklch, var(--serie-gasto) ${Math.round(8 + d.intensidade * 34)}%, transparent)` } : undefined"
        :aria-label="rotuloDoDia(d)"
        :aria-pressed="d.data === escolhido"
        :aria-current="d.data === hoje ? 'date' : undefined"
        @click="escolhido = escolhido === d.data ? null : d.data"
      >
        <span class="flex justify-between gap-1">
          <span :class="d.data === hoje ? 'font-semibold' : ''">{{ d.dia }}</span>
          <span v-if="d.gasto" class="hidden truncate tabular-nums @xl:inline">{{ curto(d.gasto) }}</span>
        </span>
        <span class="mt-1 flex flex-wrap gap-0.5 @xl:hidden">
          <span v-for="m in d.marcas.slice(0, 4)" :key="m.chave" class="size-1.5 rounded-sm" :class="COR_DA_MARCA[m.tipo]" />
        </span>
        <span class="mt-0.5 hidden min-w-0 flex-col gap-0.5 @xl:flex">
          <span v-for="m in d.marcas.slice(0, 2)" :key="m.chave" class="flex min-w-0 items-center gap-1 text-[11px] leading-tight">
            <span class="size-2 shrink-0 rounded-sm" :class="COR_DA_MARCA[m.tipo]" />
            <span class="truncate">{{ m.titulo }}</span>
          </span>
          <span v-if="d.marcas.length > 2" class="text-[11px] text-muted-foreground">+{{ d.marcas.length - 2 }}</span>
        </span>
      </button>
    </div>

    <div class="mt-4 border-t pt-3">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="text-sm font-medium">
          {{ doDia ? `Dia ${doDia.dia}` : conta.situacao === 'fechado' ? 'O que mais pesou' : conta.situacao === 'aberto' ? 'O que ainda vem' : 'O que já se sabe do mês' }}
        </h3>
        <span v-if="doDia?.gasto" class="text-sm tabular-nums">{{ dinheiro(doDia.gasto) }}</span>
      </div>

      <ul class="mt-1 divide-y text-sm">
        <li v-for="m in doDia ? doDia.marcas : conta.situacao === 'fechado' ? [] : queVem" :key="m.chave" class="flex items-center gap-3 py-2">
          <span class="size-2.5 shrink-0 rounded-sm" :class="COR_DA_MARCA[m.tipo]" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ m.titulo }}</span>
            <span class="block text-xs text-muted-foreground">{{ formatarDiaCurto(m.data) }} · {{ NOTA_DA_MARCA[m.tipo] }}</span>
          </span>
          <NuxtLink
            v-if="m.fixa?.recorrenteId"
            to="/orcamentos/open-finance/regras"
            class="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            :aria-label="`Ver em Regras: ${m.titulo}`"
          >
            Ver em Regras
          </NuxtLink>
          <button
            v-else-if="m.fixa"
            type="button"
            class="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            :aria-label="`Não é conta fixa: ${m.titulo}`"
            @click="emit('naoEhFixa', m.fixa)"
          >
            Não é fixa
          </button>
          <span v-if="m.valor !== null" class="shrink-0 tabular-nums">{{ dinheiro(m.valor) }}</span>
        </li>
        <li v-for="i in doDia ? doDia.itens : conta.situacao === 'fechado' ? maiores : []" :key="i.chave" class="flex items-center gap-3 py-2">
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ i.descricao }}</span>
            <span v-if="notaDoItem(i)" class="block text-xs text-muted-foreground">{{ notaDoItem(i) }}</span>
          </span>
          <span class="shrink-0 tabular-nums">{{ dinheiro(i.peso) }}</span>
        </li>
      </ul>
      <p v-if="doDia && !doDia.itens.length && !doDia.marcas.length" class="py-2 text-sm text-muted-foreground">Nada neste dia.</p>
      <p v-else-if="!doDia && !(conta.situacao === 'fechado' ? maiores : queVem).length" class="py-2 text-sm text-muted-foreground">Nada com data marcada.</p>
    </div>
  </div>
</template>
