<script setup lang="ts">
/**
 * O que as compras previstas estão esperando da pessoa: "é esta a compra?" e as que
 * passaram do mês sem acontecer. Some quando não há nada a responder.
 *
 * O que é certo a leitura diária liga sozinha; aqui aparece o que ficou em dúvida, e
 * também o que foi lançado à mão depois da última leitura.
 */
import { CircleHelpIcon } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { formatarDiaCurto, formatarMes } from '@/lib/datas'
import type { ItemDaConta } from '~/lib/conta-do-mes'
import { ligacoesPossiveis, paraLigar } from '~/lib/ligar-previstas'
import type { Ligacao } from '~/lib/ligar-previstas'
import { useLigarPrevista, useRecusarLigacao, useRemoverPrevisao } from '~/composables/useComprasPrevistas'
import type { CompraPrevistaDoBanco } from '~/composables/useComprasPrevistas'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  previsoes: CompraPrevistaDoBanco[]
  itens: ReadonlyArray<ItemDaConta>
  usadas: ReadonlySet<string>
  corrente: string
  /** Na visão do casal: só as dele, e só com compras já lançadas (o extrato é pessoal). */
  soDoEspaco: string | null
}>()

const emit = defineEmits<{ remarcar: [interesseId: string] }>()

const { dinheiro } = useValoresOcultos()
const ligar = useLigarPrevista()
const recusar = useRecusarLigacao()
const remover = useRemoverPrevisao()
const ocupado = computed(() => ligar.isPending.value || recusar.isPending.value || remover.isPending.value)

const abertas = computed(() => props.previsoes.filter(p => !props.soDoEspaco || p.space_id === props.soDoEspaco))

const perguntas = computed(() => {
  const { certas, duvidas } = ligacoesPossiveis(
    abertas.value.map(paraLigar),
    props.soDoEspaco ? props.itens.filter(i => i.origem === 'compra') : props.itens,
    props.usadas,
  )
  // Uma pergunta por previsão de cada vez: respondida esta, vem a próxima.
  const vistas = new Set<string>()
  return [...certas, ...duvidas].filter((l) => {
    if (vistas.has(l.previstaId)) return false
    vistas.add(l.previstaId)
    return true
  }).map(l => ({ ...l, prevista: abertas.value.find(p => p.id === l.previstaId)! }))
})

const vencidas = computed(() =>
  abertas.value.filter(p => p.competencia < props.corrente && !perguntas.value.some(q => q.previstaId === p.id)))

async function tentar(acao: () => Promise<unknown>, sucesso: string | null) {
  try {
    await acao()
    if (sucesso) toast.success(sucesso)
  }
  catch (e) {
    toast.error('Não deu para gravar agora', { description: e instanceof Error ? e.message : undefined })
  }
}

const confirmar = (l: Ligacao, nome: string) =>
  tentar(() => ligar.mutateAsync({ previstaId: l.previstaId, item: l.item }), `${nome}: comprado. O interesse foi concluído.`)
</script>

<template>
  <section v-if="perguntas.length || vencidas.length" class="rounded-lg border bg-card p-4" data-testid="previstas-pendentes">
    <h2 class="flex items-center gap-2 text-sm font-medium">
      <CircleHelpIcon class="size-4 text-primary" />
      Suas compras previstas
    </h2>
    <ul class="mt-1 divide-y">
      <li v-for="q in perguntas" :key="q.previstaId" class="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 last:pb-0">
        <div class="min-w-0 flex-1 basis-64">
          <p class="text-sm">Esta é a compra de “{{ q.prevista.descricao }}”?</p>
          <p class="text-xs text-muted-foreground">
            {{ q.item.descricao }}, {{ formatarDiaCurto(q.item.data) }}, {{ dinheiro(q.total) }}<template v-if="q.item.parcelas > 1"> em {{ q.item.parcelas }}x</template>.
            Previsto: {{ dinheiro(Number(q.prevista.valor)) }}.
          </p>
        </div>
        <div class="flex gap-2">
          <Button size="sm" :disabled="ocupado" @click="confirmar(q, q.prevista.descricao)">É esta</Button>
          <Button size="sm" variant="outline" :disabled="ocupado" @click="tentar(() => recusar.mutateAsync({ prevista: q.prevista, itemId: q.item.id }), null)">Não é</Button>
        </div>
      </li>
      <li v-for="p in vencidas" :key="p.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 last:pb-0">
        <div class="min-w-0 flex-1 basis-64">
          <p class="text-sm">Não aconteceu: “{{ p.descricao }}”</p>
          <p class="text-xs text-muted-foreground">
            Estava previsto para {{ formatarMes(p.competencia).toLowerCase() }}, {{ dinheiro(Number(p.valor)) }}. Já saiu da conta.
          </p>
        </div>
        <div class="flex gap-2">
          <Button size="sm" variant="outline" :disabled="ocupado" @click="emit('remarcar', p.interesse_id)">Escolher outro mês</Button>
          <Button size="sm" variant="ghost" :disabled="ocupado" @click="tentar(() => remover.mutateAsync(p.id), 'Previsão removida. O interesse continua na sua lista.')">Desistir</Button>
        </div>
      </li>
    </ul>
  </section>
</template>
