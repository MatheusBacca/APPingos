<script setup lang="ts">
/** As compras previstas que viraram compra nos últimos 30 dias, com o caminho de volta. */
import { SparklesIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { useComprasPrevistas, useDesfazerLigacao } from '~/composables/useComprasPrevistas'
import { hojeIso } from '@/lib/datas'
import { quandoFoi } from '~/lib/novidades-open-finance'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const { dinheiro } = useValoresOcultos()
const eu = useUsuarioId()
const { data } = useComprasPrevistas()
const desfazer = useDesfazerLigacao()

const hoje = hojeIso()
const limite = Date.now() - 30 * 24 * 60 * 60 * 1000
const ligadas = computed(() => (data.value ?? [])
  .filter(p => p.estado === 'comprada' && p.ligada_em && Date.parse(p.ligada_em) >= limite)
  .sort((a, b) => b.ligada_em!.localeCompare(a.ligada_em!)))

async function voltar(id: string, nome: string) {
  try {
    await desfazer.mutateAsync(id)
    toast.success(`${nome} voltou a ser uma compra prevista.`)
  }
  catch (e) {
    toast.error('Não deu para desfazer', { description: e instanceof Error ? e.message : undefined })
  }
}
</script>

<template>
  <section v-if="ligadas.length" class="rounded-xl border bg-card px-4 py-3" data-testid="compras-que-chegaram">
    <h2 class="flex items-center gap-2 font-semibold">
      <SparklesIcon class="size-4 text-primary" />
      Compras previstas que chegaram
    </h2>
    <ul class="mt-1 divide-y">
      <li v-for="p in ligadas" :key="p.id" class="flex items-center gap-3 py-2.5 text-sm last:pb-0">
        <div class="min-w-0 flex-1">
          <p class="truncate">{{ p.descricao }}</p>
          <p class="text-xs text-muted-foreground">
            {{ p.ligada_sozinha ? 'Reconhecida pelo valor e pela loja' : 'Confirmada na tela' }}, {{ quandoFoi(p.ligada_em!, hoje) }}. Previsto: {{ dinheiro(Number(p.valor)) }}.
          </p>
        </div>
        <!-- O lançamento volta para a caixa de quem pagou: só essa pessoa desfaz. -->
        <Button v-if="(!p.compra_criada && !p.transacao_id) || p.ligada_por === eu" size="sm" variant="outline" :disabled="desfazer.isPending.value" @click="voltar(p.id, p.descricao)">
          Desfazer
        </Button>
      </li>
    </ul>
  </section>
</template>
