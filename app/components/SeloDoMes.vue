<script setup lang="ts">
/**
 * Bem, Atenção ou Mal. O ícone e a palavra dizem o mesmo que a cor: verde e
 * vermelho sozinhos falham para daltonismo e em impressão.
 */
import { AlertTriangleIcon, CheckIcon, XIcon } from '@lucide/vue'
import { SELO_ROTULO } from '~/lib/conta-do-mes'
import type { Selo } from '~/lib/conta-do-mes'

defineProps<{ selo: Selo }>()

const ICONE = { bem: CheckIcon, atencao: AlertTriangleIcon, mal: XIcon } as const
const CLASSE = {
  bem: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  atencao: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
  mal: 'bg-red-100 text-red-900 dark:bg-red-900/50 dark:text-red-100',
} as const
</script>

<template>
  <span class="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="CLASSE[selo]">
    <component :is="ICONE[selo]" class="size-3.5" aria-hidden="true" />
    {{ SELO_ROTULO[selo] }}
  </span>
</template>
