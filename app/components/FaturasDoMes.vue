<script setup lang="ts">
/**
 * As faturas do mês da tela: a minha parte de cada uma e, menor, o que o banco cobra.
 *
 * A soma das partes é o número do topo da tela ("Minha fatura") — a mesma conta. A
 * inteira aparece porque é ela que se paga ao banco; a diferença volta pelo acerto.
 */
import { nomeDoMes } from '@/lib/datas'
import type { FaturaDoMes, MinhaFatura } from '~/lib/cartoes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  competencia: string
  faturas: Array<{ id: string, nome: string, banco: string } & MinhaFatura>
  /** A minha parte em todas: vem da conta do mês, como o número do topo. */
  minha: number
  carregando: boolean
  erro: boolean
  temCartao: boolean
}>()

const { dinheiro } = useValoresOcultos()

/** Se falta o total de uma, a soma diria menos do que é. */
const inteiras = computed(() => props.faturas.reduce<number | null>(
  (s, f) => (s === null || f.fatura.total === null ? null : s + f.fatura.total), 0))
const temAberta = computed(() => props.faturas.some(f => f.fatura.estado === 'aberta'))
/** De alguma não se sabe a minha parte (ver `minhaFaturaDoMes`): a soma não a conta. */
const faltaParte = computed(() => props.faturas.some(f => f.minha === null))

const diaEMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

function situacao(f: FaturaDoMes): string {
  const vence = f.vencimento ? `vence ${diaEMes(f.vencimento)}` : null
  const partes = f.estado === 'aberta'
    ? [f.fechamento ? `Fecha ${diaEMes(f.fechamento)}` : 'Aberta', vence]
    : f.estado === 'fechada'
      ? ['Fechada', vence]
      : ['Só as parcelas até agora', vence]
  return partes.filter(Boolean).join(', ')
}

function inteira(f: FaturaDoMes, minha: number | null): string {
  if (f.total === null) return 'o banco ainda não mandou a inteira'
  // A minha parte já conta a parcela do mês que ele ainda não listou.
  if (f.estado === 'aberta' && (minha ?? 0) > f.total) return `o banco listou ${dinheiro(f.total)} até agora`
  return `inteira ${dinheiro(f.total)}${f.estado === 'aberta' ? ' até agora' : ''}`
}
</script>

<template>
  <section class="rounded-lg border bg-card p-4" data-testid="faturas">
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium">
        <NuxtLink to="/orcamentos/open-finance" class="underline-offset-2 hover:underline">Minhas faturas de {{ nomeDoMes(competencia).toLowerCase() }}</NuxtLink>
      </h2>
      <span v-if="faturas.length && !carregando" class="font-semibold tabular-nums" data-testid="minhas-faturas">{{ dinheiro(minha) }}</span>
    </div>

    <div v-if="carregando" class="mt-3 h-24 animate-pulse rounded-md bg-muted" />
    <template v-else-if="faturas.length">
      <p v-if="inteiras !== null" class="text-xs text-muted-foreground">Sua parte. Inteiras{{ temAberta ? ' até agora' : '' }}, para pagar aos bancos: {{ dinheiro(inteiras) }}</p>
      <p v-if="faltaParte" class="text-xs text-muted-foreground">Falta a sua parte de alguma: o banco ainda não pôs as compras nela, ou elas são de antes do que foi lido.</p>
      <ul class="mt-2 divide-y">
        <li v-for="f in faturas" :key="f.id" class="flex items-start gap-3 py-2.5 last:pb-0">
          <SeloDoBanco :banco="f.banco" tamanho="sm" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ f.nome }}</p>
            <p class="text-xs text-muted-foreground">{{ situacao(f.fatura) }}</p>
            <p v-if="f.fatura.projecao !== null && f.fatura.projecao > Math.max(f.fatura.total ?? 0, f.minha ?? 0)" class="text-xs text-muted-foreground">
              A inteira deve fechar em {{ dinheiro(f.fatura.projecao) }}
            </p>
          </div>
          <div class="shrink-0 text-right">
            <p class="font-semibold tabular-nums" data-testid="minha-parte">{{ f.minha === null ? '—' : dinheiro(f.minha) }}</p>
            <p class="max-w-32 text-xs tabular-nums text-muted-foreground">{{ inteira(f.fatura, f.minha) }}</p>
          </div>
        </li>
      </ul>
    </template>
    <p v-else class="mt-2 text-sm text-muted-foreground">
      <template v-if="erro">Não deu para carregar as faturas agora.</template>
      <template v-else-if="temCartao">Nenhuma fatura conhecida neste mês.</template>
      <template v-else>
        Conecte um banco para acompanhar as faturas.
        <NuxtLink to="/orcamentos/open-finance/contas" class="text-primary underline-offset-2 hover:underline">Conectar</NuxtLink>
      </template>
    </p>
  </section>
</template>
