<script setup lang="ts">
/**
 * As faturas do mês da tela: o que o banco cobra, inteiro, e quanto disso é meu.
 *
 * O total é o do banco porque é ele que sai da conta; a minha parte é a que entra
 * no meu mês. A diferença volta pelo acerto do casal.
 */
import { nomeDoMes } from '@/lib/datas'
import type { FaturaDoMes } from '~/lib/cartoes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  competencia: string
  faturas: Array<{ id: string, nome: string, banco: string, fatura: FaturaDoMes }>
  carregando: boolean
  erro: boolean
  temCartao: boolean
}>()

const { dinheiro } = useValoresOcultos()

const total = computed(() => props.faturas.reduce((s, f) => s + f.fatura.total, 0))
/** Se falta a parte de uma, a soma diria menos do que é. */
const minha = computed(() => props.faturas.reduce<number | null>(
  (s, f) => (s === null || f.fatura.minhaParte === null ? null : s + f.fatura.minhaParte), 0))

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
</script>

<template>
  <section class="rounded-lg border bg-card p-4" data-testid="faturas">
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium">
        <NuxtLink to="/orcamentos/open-finance" class="underline-offset-2 hover:underline">Faturas de {{ nomeDoMes(competencia).toLowerCase() }}</NuxtLink>
      </h2>
      <span v-if="faturas.length" class="font-semibold tabular-nums">{{ dinheiro(total) }}</span>
    </div>

    <div v-if="carregando" class="mt-3 h-24 animate-pulse rounded-md bg-muted" />
    <template v-else-if="faturas.length">
      <p v-if="minha !== null" class="text-xs text-muted-foreground">Sua parte: {{ dinheiro(minha) }}</p>
      <ul class="mt-2 divide-y">
        <li v-for="f in faturas" :key="f.id" class="flex items-start gap-3 py-2.5 last:pb-0">
          <SeloDoBanco :banco="f.banco" tamanho="sm" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ f.nome }}</p>
            <p class="text-xs text-muted-foreground">{{ situacao(f.fatura) }}</p>
            <p v-if="f.fatura.projecao !== null && f.fatura.projecao > f.fatura.total" class="text-xs text-muted-foreground">
              Deve fechar em {{ dinheiro(f.fatura.projecao) }}
            </p>
          </div>
          <div class="shrink-0 text-right">
            <p class="text-sm tabular-nums">{{ dinheiro(f.fatura.total) }}</p>
            <p v-if="f.fatura.minhaParte !== null" class="text-xs tabular-nums text-muted-foreground">sua parte {{ dinheiro(f.fatura.minhaParte) }}</p>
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
