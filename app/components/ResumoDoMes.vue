<script setup lang="ts">
/**
 * O topo de Orçamentos: quanto o mês já gastou, em destaque, e em quanto deve fechar.
 *
 * A barra e os três números são a mesma conta (`~/lib/conta-do-mes`): o que já
 * foi, o que ainda deve ir, e a régua contra a qual o selo é dado.
 *
 * Em "Meu mês" (`fatura`) o destaque é a minha parte nas faturas do mês, que é o que se
 * acompanha até o vencimento. O planejamento e a sobra continuam no total: o Pix também
 * saiu do salário. No casal não há fatura, e vale o gasto do mês.
 */
import { formatarMes, nomeDoMes } from '@/lib/datas'
import { SELO_ROTULO } from '~/lib/conta-do-mes'
import type { ContaDoMes, Selo } from '~/lib/conta-do-mes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  conta: ContaDoMes
  selo: Selo | null
  regua: { valor: number | null, origem: 'plano' | 'contribuicoes' | 'media' | null }
  /** Uma compra que a pessoa está experimentando no mês, fora da conta. */
  simulando?: number
  sobra: { rotulo: string, valor: number | null, detalhe: string }
  /** Até quando alguma fatura do mês está aberta (`null`: nenhuma está) e quando elas vencem. */
  fatura?: { fechaEm: string | null, vencimentos: string[] } | null
}>()

const { dinheiro } = useValoresOcultos()

const simulado = computed(() => props.simulando ?? 0)
const projecao = computed(() => Math.round((props.conta.projecao + simulado.value) * 100) / 100)
const falta = computed(() => Math.round((projecao.value - props.conta.gasto) * 100) / 100)

/** A minha parte nas faturas, só na visão que a mostra. */
const minhaFatura = computed(() => (props.fatura ? props.conta.fatura : null))
const faturaDeveFechar = computed(() =>
  Math.round(((minhaFatura.value?.projecao ?? 0) + simulado.value) * 100) / 100)

const diaEMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const vence = computed(() => {
  const datas = (props.fatura?.vencimentos ?? []).map(diaEMes)
  return datas.length ? `Vence em ${[datas.slice(0, -1).join(', '), datas.at(-1)].filter(Boolean).join(' e ')}. ` : ''
})

const nome = computed(() => nomeDoMes(props.conta.competencia))
const titulo = computed(() => minhaFatura.value ? `Minha fatura de ${nome.value.toLowerCase()}` : ({
  fechado: `Gasto de ${nome.value.toLowerCase()}`,
  aberto: `Gasto até agora em ${nome.value.toLowerCase()}`,
  futuro: `Já comprometido em ${nome.value.toLowerCase()}`,
})[props.conta.situacao])

/**
 * Bem, atenção ou mal, na cor dos dois números que dizem isso. Para quem não distingue
 * as cores, a comparação com o limite diz o mesmo por escrito, e o leitor de tela ouve o estado.
 */
const COR_DO_SELO: Record<Selo, string> = {
  bem: 'text-emerald-700 dark:text-emerald-400',
  atencao: 'text-amber-700 dark:text-amber-400',
  mal: 'text-red-600 dark:text-red-400',
}
const cor = computed(() => (props.selo ? COR_DO_SELO[props.selo] : null))

const NOME_DA_REGUA = {
  plano: 'do seu planejamento',
  contribuicoes: 'das contribuições de vocês',
  media: 'da média dos últimos três meses',
} as const

const comparacao = computed(() => {
  const { valor, origem } = props.regua
  if (!valor || !origem) return null
  const diferenca = Math.round((projecao.value - valor) * 100) / 100
  const quanto = diferenca === 0
    ? 'Exatamente o valor'
    : `${dinheiro(Math.abs(diferenca))} ${diferenca > 0 ? 'acima' : 'abaixo'} dos ${dinheiro(valor)}`
  return `${quanto} ${NOME_DA_REGUA[origem]}`
})

/** Os pedaços da barra, na mesma ordem e cor do "Mês a mês". */
const pedacos = computed(() => {
  const c = props.conta
  const base = Math.max(projecao.value, props.regua.valor ?? 0) * 1.04 || 1
  return {
    marca: props.regua.valor ? `${(props.regua.valor / base) * 100}%` : null,
    partes: [
      { chave: 'gasto', rotulo: minhaFatura.value ? 'Minha fatura' : 'Já lançado', valor: minhaFatura.value?.gasto ?? c.gasto, classe: 'bg-[var(--serie-gasto)]' },
      { chave: 'fora', rotulo: 'Fora do cartão', valor: minhaFatura.value?.foraDoCartao ?? 0, classe: 'bg-[var(--serie-fora)]' },
      { chave: 'fixas', rotulo: 'Contas fixas que faltam', valor: c.totalFixas, classe: 'bg-[var(--serie-gasto)] opacity-50' },
      { chave: 'previstas', rotulo: 'Compras previstas', valor: c.totalPrevistas, classe: 'bg-[var(--serie-prevista)]' },
      { chave: 'simulando', rotulo: 'Simulando', valor: simulado.value, classe: 'serie-simulando' },
      { chave: 'estimativa', rotulo: 'Dia a dia estimado', valor: c.estimativa, classe: 'bg-[var(--serie-estimativa)]' },
    ].filter(p => p.valor > 0).map(p => ({ ...p, largura: `${(p.valor / base) * 100}%` })),
  }
})

/** De que é feito o "ainda deve gastar". */
function oQueFalta(c: { totalFixas: number, estimativa: number }): string {
  return [
    c.totalFixas > 0 ? `fixas ${dinheiro(c.totalFixas)}` : null,
    props.conta.totalPrevistas > 0 ? `previstas ${dinheiro(props.conta.totalPrevistas)}` : null,
    simulado.value > 0 ? `simulando ${dinheiro(simulado.value)}` : null,
    c.estimativa > 0 ? `dia a dia ${dinheiro(c.estimativa)}` : null,
  ].filter(Boolean).join(' · ')
}
</script>

<template>
  <section class="grid grid-cols-1 items-center gap-x-8 gap-y-4 rounded-lg border bg-card p-4 @3xl:grid-cols-[2fr_3fr] @3xl:p-5" data-testid="resumo-do-mes">
    <div class="space-y-1.5">
      <h2 class="text-sm font-medium text-muted-foreground">
        {{ titulo }}<span v-if="selo" class="sr-only"> (mês: {{ SELO_ROTULO[selo] }})</span>
      </h2>
      <p class="text-4xl font-semibold leading-tight tracking-tight tabular-nums" :class="minhaFatura ? '' : cor" data-testid="gasto">{{ dinheiro(minhaFatura?.gasto ?? conta.gasto) }}</p>
      <template v-if="minhaFatura">
        <p class="text-sm text-muted-foreground">
          {{ vence }}{{ minhaFatura.parcelas > 0 ? `${dinheiro(minhaFatura.parcelas)} em parcelas` : 'Sem parcelas' }}
        </p>
        <p class="text-sm text-muted-foreground" data-testid="fora-do-cartao">
          Fora do cartão: <span class="tabular-nums text-foreground">{{ dinheiro(minhaFatura.foraDoCartao) }}</span> em Pix, transferência e conta
        </p>
      </template>
      <p v-else class="text-sm text-muted-foreground">
        {{ conta.parcelas > 0 ? `${dinheiro(conta.parcelas)} em parcelas` : 'sem parcelas' }}<template v-if="conta.situacao === 'fechado' && comparacao">. {{ comparacao }}</template>
      </p>
      <p v-if="!comparacao" class="text-sm text-muted-foreground">Ainda não há com o que comparar {{ formatarMes(conta.competencia) }}.</p>
      <slot name="regua" />
    </div>

    <div class="min-w-0 space-y-4">
      <div class="relative flex h-3.5 gap-0.5 rounded bg-muted" role="img" :aria-label="pedacos.partes.map(p => `${p.rotulo}: ${dinheiro(p.valor)}`).join(', ') || 'Nada lançado'">
        <div v-for="p in pedacos.partes" :key="p.chave" class="h-full rounded" :class="p.classe" :style="{ width: p.largura }" :title="`${p.rotulo}: ${dinheiro(p.valor)}`" />
        <div v-if="pedacos.marca" class="absolute -inset-y-1 w-0.5 bg-foreground" :style="{ left: pedacos.marca }" />
      </div>

      <dl class="grid grid-cols-1 gap-x-4 gap-y-3 @md:grid-cols-3">
        <template v-if="minhaFatura">
          <div v-if="fatura?.fechaEm">
            <dt class="text-xs text-muted-foreground">Minha fatura deve fechar em</dt>
            <dd class="text-lg font-semibold" data-testid="fatura-projecao">{{ dinheiro(faturaDeveFechar) }}</dd>
            <dd class="text-xs text-muted-foreground"><template v-if="oQueFalta(minhaFatura)">Com {{ oQueFalta(minhaFatura) }}. </template>Aberta até {{ diaEMes(fatura.fechaEm) }}: o que você comprar até lá ainda entra.</dd>
          </div>
          <div>
            <dt class="text-xs text-muted-foreground">{{ conta.situacao === 'fechado' ? 'Total do mês' : 'Total do mês deve chegar a' }}</dt>
            <dd class="text-lg font-semibold" :class="cor" data-testid="projecao">{{ dinheiro(projecao) }}</dd>
            <dd class="text-xs text-muted-foreground">Fatura + fora do cartão<template v-if="oQueFalta(conta)">, com o que falta: {{ oQueFalta(conta) }}</template><template v-if="comparacao">. {{ comparacao }}</template></dd>
          </div>
        </template>
        <div v-if="!minhaFatura && conta.situacao !== 'fechado'">
          <dt class="text-xs text-muted-foreground">Deve fechar em</dt>
          <dd class="text-lg font-semibold" :class="cor" data-testid="projecao">{{ dinheiro(projecao) }}</dd>
          <dd v-if="comparacao" class="text-xs text-muted-foreground">{{ comparacao }}</dd>
        </div>
        <div v-if="!minhaFatura && conta.situacao !== 'fechado'">
          <dt class="text-xs text-muted-foreground">Ainda deve gastar</dt>
          <dd class="text-lg font-semibold">{{ dinheiro(falta) }}</dd>
          <dd class="text-xs text-muted-foreground">{{ oQueFalta(conta) || 'nada previsto' }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted-foreground">{{ sobra.rotulo }}</dt>
          <dd class="text-lg font-semibold" :class="(sobra.valor ?? 0) < 0 ? 'text-red-600 dark:text-red-400' : ''" data-testid="sobra">
            {{ sobra.valor === null ? '—' : dinheiro(sobra.valor) }}
          </dd>
          <dd class="text-xs text-muted-foreground">{{ sobra.detalhe }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>
