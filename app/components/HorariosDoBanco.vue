<script setup lang="ts">
/**
 * Os três horários de um banco conectado: quando o banco atualizou o MeuPluggy,
 * quando o APPingos sincronizou e o dia do lançamento mais recente.
 *
 * Os três juntos dizem onde está o atraso. Banco atualizado ontem com o último
 * lançamento de três dias atrás é o banco que ainda não mandou as compras, e
 * não o APPingos — ver `horariosDoBanco` em ~/lib/novidades-open-finance.
 */
import { CalendarIcon, LandmarkIcon, RefreshCwIcon } from '@lucide/vue'
import { hojeIso } from '@/lib/datas'
import { horariosDoBanco } from '~/lib/novidades-open-finance'
import type { HorariosDoBanco } from '~/lib/novidades-open-finance'

const props = defineProps<{ horarios: HorariosDoBanco }>()

const ICONE = { banco: LandmarkIcon, appingos: RefreshCwIcon, lancamento: CalendarIcon } as const

const linhas = computed(() => horariosDoBanco(props.horarios, hojeIso()))
</script>

<template>
  <dl class="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
    <div v-for="l in linhas" :key="l.chave" class="flex items-center gap-1.5">
      <component :is="ICONE[l.chave]" class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <dt class="text-muted-foreground">{{ l.rotulo }}</dt>
      <dd class="font-medium">{{ l.valor }}</dd>
    </div>
  </dl>
</template>
