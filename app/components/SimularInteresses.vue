<script setup lang="ts">
/**
 * Os interesses que podem virar compra, e em que mês cada um cabe.
 *
 * Escolher um abre os meses com "cabe" ou quanto passa; tocar num mês põe a compra
 * na tela inteira (resumo, calendário, mês a mês) sem gravar nada. Só "Prever"
 * grava, e a partir daí ela conta na projeção, para os dois se o interesse é do casal.
 */
import { SparklesIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatarDiaCurto, formatarMes, mesAbreviado, nomeDoMes } from '@/lib/datas'
import { formasDePagar, melhorDiaDeCompra, precoAgora } from '~/lib/compra-prevista'
import type { FormaDePagar } from '~/lib/compra-prevista'
import { simularCompra } from '~/lib/conta-do-mes'
import type { Conta } from '~/lib/conta-do-mes'
import type { InteresseComAgrupamentos } from '~/types/interesse'
import { usePreverCompra, useRemoverPrevisao } from '~/composables/useComprasPrevistas'
import type { CompraPrevistaDoBanco } from '~/composables/useComprasPrevistas'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

export interface Simulacao {
  interesseId: string
  previsaoId: string | null
  descricao: string
  valor: number
  parcelas: number
  /** Que parte da compra pesa na visão aberta. */
  fracao: number
  /** `null` enquanto a pessoa não tocou num mês. */
  competencia: string | null
  data: string | null
}

const props = defineProps<{
  interesses: InteresseComAgrupamentos[]
  previstas: CompraPrevistaDoBanco[]
  /** A conta da visão aberta, sem a previsão do interesse aberto: é nela que se vê se ele cabe. */
  conta: Pick<Conta, 'mes'>
  regua: number | null
  meses: string[]
  hoje: string
  cartoes: Array<{ nome: string, ciclo: { fechamento: string, vencimento: string | null } }>
  /** A fração de cada espaço que pesa na visão. */
  fracaoDe: (spaceId: string) => number
  nomeDoEspaco: (spaceId: string) => string | null
  carregando: boolean
  erro: boolean
}>()

const simulacao = defineModel<Simulacao | null>({ required: true })

const { dinheiro } = useValoresOcultos()
const prever = usePreverCompra()
const remover = useRemoverPrevisao()

const TODOS = 5
const mostrarTodos = ref(false)

const linhas = computed(() => props.interesses.map((i) => {
  const formas = formasDePagar(i.agrupamentos)
  const prevista = props.previstas.find(p => p.interesse_id === i.id) ?? null
  const agora = prevista ? precoAgora(i.agrupamentos, prevista.parcelas) : null
  return {
    interesse: i,
    formas,
    prevista,
    preco: prevista?.valor ?? formas[0]?.valor ?? null,
    precoNovo: prevista && agora !== null && Math.abs(agora - Number(prevista.valor)) >= 0.01 ? agora : null,
  }
}).sort((a, b) => (a.prevista?.competencia ?? '9').localeCompare(b.prevista?.competencia ?? '9')))

const aberta = computed(() => linhas.value.find(l => l.interesse.id === simulacao.value?.interesseId) ?? null)
/** A linha aberta não some ao recolher: a simulação dela está na tela inteira. */
const visiveis = computed(() => linhas.value.filter((l, i) => mostrarTodos.value || i < TODOS || l === aberta.value))
// Comprado, arquivado ou removido por outra pessoa: sem a linha, a simulação ficaria sem dono.
watch(aberta, (l) => { if (!l && simulacao.value) simulacao.value = null })

function abrir(l: (typeof linhas.value)[number]) {
  if (simulacao.value?.interesseId === l.interesse.id) {
    simulacao.value = null
    return
  }
  simulacao.value = {
    interesseId: l.interesse.id,
    previsaoId: l.prevista?.id ?? null,
    descricao: l.interesse.titulo,
    valor: Number(l.prevista?.valor ?? l.formas[0]?.valor ?? 0),
    parcelas: l.prevista?.parcelas ?? 1,
    fracao: props.fracaoDe(l.interesse.space_id),
    competencia: null,
    data: null,
  }
}

/** Para a tela abrir um interesse a partir de outro lugar ("escolher outro mês"). */
defineExpose({
  abrirInteresse(id: string) {
    const l = linhas.value.find(x => x.interesse.id === id)
    if (!l) return
    mostrarTodos.value = linhas.value.indexOf(l) >= TODOS || mostrarTodos.value
    if (simulacao.value?.interesseId !== id) abrir(l)
  },
})

const mudar = (m: Partial<Simulacao>) => { if (simulacao.value) simulacao.value = { ...simulacao.value, ...m } }
// No `change`, e não a cada tecla: "12." no meio de "12.50" apagaria o campo.
const digitado = (e: Event) => Number((e.target as HTMLInputElement).value)
const ajustarValor = (e: Event) => mudar({ valor: Math.max(0, Math.round(digitado(e) * 100) / 100 || 0) })
const ajustarParcelas = (e: Event) => mudar({ parcelas: Math.min(120, Math.max(1, Math.trunc(digitado(e)) || 1)) })

const resultado = computed(() =>
  simulacao.value && simulacao.value.valor > 0 ? simularCompra(props.conta, props.meses, simulacao.value, props.regua) : [])

const dica = computed(() =>
  simulacao.value?.competencia ? melhorDiaDeCompra(simulacao.value.competencia, props.cartoes, props.hoje) : null)

const escolherMes = (competencia: string) => {
  const mesmo = simulacao.value?.competencia === competencia
  mudar({
    competencia: mesmo ? null : competencia,
    data: mesmo ? null : melhorDiaDeCompra(competencia, props.cartoes, props.hoje)?.data ?? null,
  })
}

const rotuloDaForma = (f: FormaDePagar) =>
  f.parcelas === 1 ? `À vista ${dinheiro(f.valor)}` : `${f.parcelas}x de ${dinheiro(f.valor / f.parcelas)}`

async function gravar() {
  const s = simulacao.value
  const l = aberta.value
  if (!s?.competencia || !l || s.valor <= 0) return
  try {
    await prever.mutateAsync({
      id: s.previsaoId,
      spaceId: l.interesse.space_id,
      interesseId: l.interesse.id,
      descricao: s.descricao,
      valor: s.valor,
      parcelas: s.parcelas,
      competencia: s.competencia,
      diaSugerido: s.data,
    })
    toast.success(`${s.descricao}: previsto para ${formatarMes(s.competencia).toLowerCase()}.`)
    simulacao.value = null
  }
  catch (e) {
    toast.error('Não deu para prever a compra', { description: e instanceof Error ? e.message : undefined })
  }
}

async function tirar(id: string) {
  try {
    await remover.mutateAsync(id)
    simulacao.value = null
    toast.success('Previsão removida. O interesse continua na sua lista.')
  }
  catch {
    toast.error('Não deu para remover agora. Tente de novo.')
  }
}

async function atualizarPreco(l: (typeof linhas.value)[number]) {
  const p = l.prevista
  if (!p || l.precoNovo === null) return
  try {
    await prever.mutateAsync({
      id: p.id, spaceId: p.space_id, interesseId: p.interesse_id, descricao: p.descricao,
      valor: l.precoNovo, parcelas: p.parcelas, competencia: p.competencia, diaSugerido: p.dia_sugerido,
    })
  }
  catch {
    toast.error('Não deu para atualizar o preço agora. Tente de novo.')
  }
}
</script>

<template>
  <section class="rounded-lg border bg-card p-4" data-testid="interesses">
    <div class="flex items-center justify-between gap-2">
      <h2 class="flex items-center gap-2 text-sm font-medium">
        <SparklesIcon class="size-4 text-primary" />
        Interesses
      </h2>
      <NuxtLink to="/objetivos/interesses" class="text-xs text-primary underline-offset-2 hover:underline">Ver todos</NuxtLink>
    </div>
    <p class="mt-0.5 text-xs text-muted-foreground">Escolha um para ver em que mês ele cabe.</p>

    <ul v-if="linhas.length" class="mt-2 divide-y">
      <li v-for="l in visiveis" :key="l.interesse.id" class="py-1">
        <button
          type="button"
          class="flex w-full items-start gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/60"
          :class="l === aberta ? 'bg-muted/60' : ''"
          :aria-expanded="l === aberta"
          @click="abrir(l)"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm">{{ l.interesse.titulo }}</span>
            <span class="block text-xs text-muted-foreground">
              <template v-if="l.prevista">Previsto para {{ formatarMes(l.prevista.competencia).toLowerCase() }}</template>
              <template v-else-if="l.formas[1]">ou {{ rotuloDaForma(l.formas[1]) }}</template>
              <template v-else-if="!l.formas.length">Sem preço ainda</template>
              <template v-else>À vista</template>
              <template v-if="nomeDoEspaco(l.interesse.space_id)"> · {{ nomeDoEspaco(l.interesse.space_id) }}</template>
            </span>
          </span>
          <span v-if="l.preco !== null" class="shrink-0 text-sm tabular-nums">{{ dinheiro(l.preco) }}</span>
        </button>

        <p v-if="l.precoNovo !== null && l.prevista" class="px-2 pb-1 text-xs">
          O preço mudou para {{ dinheiro(l.precoNovo) }}.
          <button type="button" class="text-primary underline-offset-2 hover:underline" :disabled="prever.isPending.value" @click="atualizarPreco(l)">Usar o novo</button>
        </p>

        <div v-if="l === aberta && simulacao" class="space-y-3 px-2 pb-3 pt-1">
          <div v-if="l.formas.length > 1" class="flex flex-wrap gap-1.5">
            <button
              v-for="f in l.formas"
              :key="f.parcelas"
              type="button"
              class="rounded-full border px-2.5 py-1 text-xs transition-colors"
              :class="simulacao.parcelas === f.parcelas && simulacao.valor === f.valor ? 'border-primary text-primary' : 'text-muted-foreground hover:text-foreground'"
              :aria-pressed="simulacao.parcelas === f.parcelas && simulacao.valor === f.valor"
              @click="mudar(f)"
            >
              {{ rotuloDaForma(f) }}
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <Label :for="`valor-${l.interesse.id}`" class="text-xs">Valor total</Label>
              <Input :id="`valor-${l.interesse.id}`" type="number" inputmode="decimal" min="0" step="0.01" :model-value="simulacao.valor || ''" @change="ajustarValor" />
            </div>
            <div class="space-y-1">
              <Label :for="`parcelas-${l.interesse.id}`" class="text-xs">Parcelas</Label>
              <Input :id="`parcelas-${l.interesse.id}`" type="number" inputmode="numeric" min="1" max="120" :model-value="simulacao.parcelas" @change="ajustarParcelas" />
            </div>
          </div>
          <p v-if="simulacao.fracao < 1" class="text-xs text-muted-foreground">
            Sua parte: {{ dinheiro(simulacao.valor * simulacao.fracao) }}, dividindo igualmente.
          </p>

          <p v-if="!simulacao.valor" class="text-sm text-muted-foreground">Diga quanto custa para ver em que mês cabe.</p>
          <p v-else-if="!regua" class="text-sm text-muted-foreground">
            Sem um limite para comparar.
            <NuxtLink to="/orcamentos/planejamento" class="text-primary underline-offset-2 hover:underline">Criar um planejamento</NuxtLink>
          </p>
          <div class="grid grid-cols-3 gap-1.5" role="group" aria-label="Mês da compra">
            <button
              v-for="(m, i) in simulacao.valor ? meses : []"
              :key="m"
              type="button"
              class="rounded-md border px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/60"
              :class="simulacao.competencia === m ? 'border-primary ring-1 ring-primary' : ''"
              :aria-pressed="simulacao.competencia === m"
              :aria-label="`${formatarMes(m)}${resultado[i] ? resultado[i]!.cabe ? ', cabe' : `, passa ${dinheiro(resultado[i]!.excesso)}` : ''}`"
              @click="escolherMes(m)"
            >
              <span class="block font-medium capitalize">{{ mesAbreviado(m) }}</span>
              <span v-if="resultado[i]?.cabe" class="block text-emerald-700 dark:text-emerald-400">Cabe</span>
              <span v-else-if="resultado[i]" class="block tabular-nums text-red-600 dark:text-red-400">+{{ dinheiro(resultado[i]!.excesso) }}</span>
            </button>
          </div>
          <p v-if="resultado.some(r => !r.cabe)" class="text-xs text-muted-foreground">
            Em vermelho, quanto passa do limite no mês mais apertado{{ simulacao.parcelas > 1 ? ' das parcelas' : '' }}.
          </p>
          <p v-if="simulacao.competencia && dica" class="text-xs text-muted-foreground">
            Melhor dia: {{ formatarDiaCurto(dica.data) }}, no {{ dica.cartao }}<template v-if="dica.vencimento">. Vence em {{ formatarDiaCurto(dica.vencimento) }}</template>.
          </p>

          <div class="flex flex-wrap items-center gap-2">
            <Button size="sm" :disabled="!simulacao.competencia || !simulacao.valor || prever.isPending.value" @click="gravar">
              {{ simulacao.competencia ? `Prever para ${nomeDoMes(simulacao.competencia).toLowerCase()}` : 'Escolha um mês' }}
            </Button>
            <Button v-if="l.prevista" size="sm" variant="ghost" :disabled="remover.isPending.value" @click="tirar(l.prevista.id)">Remover previsão</Button>
          </div>
        </div>
      </li>
    </ul>
    <p v-else class="mt-2 text-sm text-muted-foreground">
      {{ erro ? 'Não deu para carregar os interesses agora.' : carregando ? 'Carregando…' : 'Nada na lista de interesses por enquanto.' }}
    </p>
    <button v-if="linhas.length > TODOS" type="button" class="mt-2 text-xs text-primary underline-offset-2 hover:underline" @click="mostrarTodos = !mostrarTodos">
      {{ mostrarTodos ? 'Mostrar menos' : `Mostrar mais ${linhas.length - TODOS}` }}
    </button>
  </section>
</template>
