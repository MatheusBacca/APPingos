<script setup lang="ts">
/**
 * Um planejamento contra o mês de verdade: o que o plano previa e o que já
 * aconteceu, linha a linha onde dá para medir e nos totais.
 *
 * Serve ao "meu mês" e ao "mês de <outro>". A diferença é de onde vem o
 * realizado: o meu é sempre conhecido; o do outro só no que ele abriu, e o que
 * ele não abriu aparece como "não compartilhado" — nunca como zero.
 */
import { CheckIcon } from '@lucide/vue'
import { compararPlano, TIPO_DA_LINHA_ROTULO, type Plano, type RealizadoDoMes } from '~/lib/financas-compartilhadas'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  plano: Plano
  realizado: RealizadoDoMes
  /** Rótulo para o que não se sabe porque não foi aberto. */
  rotuloDesconhecido?: string
}>()

const { dinheiro } = useValoresOcultos()

const comparado = computed(() => compararPlano(props.plano.linhas, props.realizado))
const desconhecido = computed(() => props.rotuloDesconhecido ?? '—')

const valorOuNada = (v: number | null) => (v === null ? desconhecido.value : dinheiro(v))

/** Saída que passou do previsto fica vermelha; o resto, neutro. */
const passou = (previsto: number, real: number | null) => real !== null && real > previsto

const totais = computed(() => [
  { rotulo: 'Entra', previsto: comparado.value.previsto.entra, real: comparado.value.realizado.entra, alerta: false },
  { rotulo: 'Sai', previsto: comparado.value.previsto.sai, real: comparado.value.realizado.sai, alerta: passou(comparado.value.previsto.sai, comparado.value.realizado.sai) },
  { rotulo: 'Guardar', previsto: comparado.value.previsto.guardar, real: comparado.value.realizado.guardar, alerta: false },
])
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2">
      <span class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
        <CheckIcon class="size-3" />
        Ativo
      </span>
      <span class="min-w-0 truncate text-sm font-medium">{{ plano.nome }}</span>
      <span v-if="plano.vigente" class="shrink-0 rounded-full border px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">v{{ plano.vigente.numero }}</span>
    </div>

    <table class="w-full text-sm">
      <thead>
        <tr class="text-xs text-muted-foreground">
          <th class="py-1 text-left font-normal">Linha</th>
          <th class="py-1 text-right font-normal">Previsto</th>
          <th class="py-1 text-right font-normal">Realizado</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(l, i) in comparado.linhas" :key="l.id ?? i" class="border-t">
          <td class="py-1.5 pr-2">
            <span class="block truncate">{{ l.rotulo }}</span>
            <span class="text-xs text-muted-foreground">
              {{ TIPO_DA_LINHA_ROTULO[l.tipo] }}<template v-if="l.categoria"> · {{ l.categoria }}</template>
            </span>
          </td>
          <td class="py-1.5 text-right tabular-nums">{{ dinheiro(l.valor) }}</td>
          <td
            class="py-1.5 text-right tabular-nums"
            :class="passou(l.valor, l.realizado) ? 'text-destructive' : 'text-muted-foreground'"
          >
            {{ l.realizado === null ? '' : dinheiro(l.realizado) }}
          </td>
        </tr>
        <tr v-if="!comparado.linhas.length" class="border-t">
          <td colspan="3" class="py-2 text-xs text-muted-foreground">Este plano ainda não tem linhas.</td>
        </tr>
      </tbody>
      <tbody class="border-t-2">
        <tr v-for="t in totais" :key="t.rotulo">
          <td class="pt-1.5 font-medium">{{ t.rotulo }}</td>
          <td class="pt-1.5 text-right tabular-nums">{{ dinheiro(t.previsto) }}</td>
          <td class="pt-1.5 text-right tabular-nums" :class="t.alerta ? 'text-destructive' : ''">{{ valorOuNada(t.real) }}</td>
        </tr>
        <tr>
          <td class="pt-1.5 text-base font-semibold">Sobra</td>
          <td class="pt-1.5 text-right tabular-nums font-semibold" :class="comparado.previsto.sobra < 0 ? 'text-destructive' : ''">
            {{ dinheiro(comparado.previsto.sobra) }}
          </td>
          <td
            class="pt-1.5 text-right tabular-nums font-semibold"
            :class="(comparado.realizado.sobra ?? 0) < 0 ? 'text-destructive' : ''"
          >
            {{ valorOuNada(comparado.realizado.sobra) }}
          </td>
        </tr>
      </tbody>
    </table>

    <p v-if="comparado.foraDoPlano" class="text-xs text-muted-foreground">
      {{ dinheiro(comparado.foraDoPlano) }} em gastos de categorias que o plano não tem.
    </p>
  </div>
</template>
