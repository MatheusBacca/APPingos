<script setup lang="ts">
/**
 * O dono revisa uma versão de sugestão: o que muda em relação à versão atual,
 * linha a linha e nos totais, o recado de quem sugeriu, e os dois botões.
 *
 *   Aceitar → a sugestão vira a nova versão vigente (a próxima, v3, v4...).
 *   Recusar → a versão atual permanece; a sugestão fica no histórico como recusada.
 *
 * Numa proposta de plano novo não há versão atual: tudo aparece como novo e
 * aceitar cria a v1.
 */
import { toast } from 'vue-sonner'
import { AlertTriangleIcon, CheckIcon, XIcon } from '@lucide/vue'
import { mensagemDeErro } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatarInstante, tempoRelativo } from '@/lib/datas'
import {
  TIPO_DA_LINHA_ROTULO,
  compararVersoes,
  sugestaoDesatualizada,
  type MudancaNaLinha,
  type Plano,
  type VersaoDoPlano,
} from '~/lib/financas-compartilhadas'
import { useDecidirSugestao } from '~/composables/usePlanejamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  plano: Plano | null
  sugestao: VersaoDoPlano | null
  /** Nome de exibição por user_id. */
  nomes: Record<string, string>
}>()

const aberto = defineModel<boolean>('aberto', { required: true })

const { dinheiro } = useValoresOcultos()
const decidir = useDecidirSugestao()

const autor = computed(() => props.nomes[props.sugestao?.autor_id ?? ''] ?? 'O outro membro')
const atual = computed(() => props.plano?.vigente ?? null)
const comparacao = computed(() => (props.sugestao ? compararVersoes(atual.value?.linhas ?? null, props.sugestao.linhas) : null))
const desatualizada = computed(() => !!props.sugestao && sugestaoDesatualizada(props.sugestao, atual.value))
const proxima = computed(() => (props.plano?.versoes.reduce((m, v) => Math.max(m, v.numero ?? 0), 0) ?? 0) + 1)
const nomeMuda = computed(() => !!atual.value && !!props.sugestao && atual.value.nome !== props.sugestao.nome)

const ROTULO_MUDANCA: Record<MudancaNaLinha, string> = { nova: 'Nova', removida: 'Sai do plano', alterada: 'Muda', igual: '' }
const COR_MUDANCA: Record<MudancaNaLinha, string> = {
  nova: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  removida: 'bg-destructive/15 text-destructive',
  alterada: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  igual: '',
}

const valor = (v: number | null) => (v === null ? '—' : dinheiro(v))

/*
 * Quem sugeriu pode trocar a sugestão (vira uma versão nova, com outro id) ou
 * retirá-la enquanto este diálogo está aberto. Aí o que está na tela não é mais
 * o que existe: fecha, em vez de deixar aceitar às cegas. Durante a própria
 * decisão a sugestão também some da lista — por isso o `isPending`.
 */
const sugestaoSumiu = () => !props.plano?.sugestoes.some(s => s.id === props.sugestao?.id)

function fecharPorqueMudou() {
  aberto.value = false
  toast.info(`${autor.value} mudou ou retirou esta sugestão. Abra de novo para ver a versão atual.`)
}

watch(() => props.plano, () => {
  if (aberto.value && props.sugestao && !decidir.isPending.value && sugestaoSumiu()) fecharPorqueMudou()
})

async function onDecidir(aceitar: boolean) {
  if (!props.sugestao) return
  // Lidos antes: depois de gravar, o plano já chega com a versão nova.
  const numero = proxima.value
  const nome = props.sugestao.nome
  const vigente = atual.value?.numero
  try {
    await decidir.mutateAsync({ versaoId: props.sugestao.id, aceitar })
    toast.success(aceitar
      ? `Aceita: agora é a v${numero} de "${nome}".`
      : (vigente ? `Recusada: a v${vigente} continua como estava.` : 'Recusada: a proposta foi descartada.'))
    aberto.value = false
  }
  catch (e) {
    // A falha já recarregou os planos (`onError`): se a sugestão sumiu, ela mudou enquanto estava aberta.
    if (sugestaoSumiu()) return fecharPorqueMudou()
    toast.error(mensagemDeErro(e, 'Não deu para decidir a sugestão.'))
  }
}
</script>

<template>
  <Dialog v-model:open="aberto">
    <DialogContent v-if="sugestao && comparacao" class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {{ atual ? `${autor} sugeriu uma versão de "${atual.nome}"` : `${autor} propôs um planejamento` }}
        </DialogTitle>
        <DialogDescription>
          Enviada {{ tempoRelativo(sugestao.created_at) ?? formatarInstante(sugestao.created_at) }}.
          <template v-if="atual">
            Aceitar faz dela a v{{ proxima }}; recusar mantém a v{{ atual.numero }} como está.
          </template>
          <template v-else>Aceitar cria a v1 deste planejamento; recusar descarta a proposta.</template>
        </DialogDescription>
      </DialogHeader>

      <blockquote v-if="sugestao.nota" class="rounded-md border-l-4 border-primary/60 bg-muted/50 px-3 py-2 text-sm">
        “{{ sugestao.nota }}”
        <span class="block text-xs text-muted-foreground">— {{ autor }}</span>
      </blockquote>

      <p v-if="desatualizada" class="flex items-start gap-2 rounded-md bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">
        <AlertTriangleIcon class="mt-0.5 size-3.5 shrink-0" />
        Esta sugestão foi escrita em cima de uma versão anterior. Aceitar troca o plano inteiro pelo que está aqui — inclusive o que você mudou depois.
      </p>

      <p v-if="nomeMuda" class="text-sm">
        Nome: <span class="text-muted-foreground line-through">{{ atual?.nome }}</span> → <strong>{{ sugestao.nome }}</strong>
      </p>

      <table class="w-full text-sm">
        <thead>
          <tr class="text-xs text-muted-foreground">
            <th class="py-1 text-left font-normal">Linha</th>
            <th class="py-1 text-right font-normal">{{ atual ? `v${atual.numero}` : 'Antes' }}</th>
            <th class="py-1 text-right font-normal">Sugestão</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(l, i) in comparacao.linhas" :key="i" class="border-t" :class="l.mudanca === 'igual' ? 'text-muted-foreground' : ''">
            <td class="py-1.5 pr-2">
              <span class="flex items-center gap-2">
                <span class="truncate" :class="l.mudanca === 'removida' ? 'line-through' : ''">{{ l.rotulo }}</span>
                <span v-if="l.mudanca !== 'igual'" class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium" :class="COR_MUDANCA[l.mudanca]">
                  {{ ROTULO_MUDANCA[l.mudanca] }}
                </span>
              </span>
              <span class="text-xs text-muted-foreground">
                {{ TIPO_DA_LINHA_ROTULO[l.tipo] }}
                <template v-if="l.categoriaAntes !== undefined"> · categoria {{ l.categoriaAntes ?? 'nenhuma' }} → {{ l.categoria ?? 'nenhuma' }}</template>
                <template v-else-if="l.categoria"> · {{ l.categoria }}</template>
              </span>
            </td>
            <td class="py-1.5 text-right tabular-nums">{{ valor(l.antes) }}</td>
            <td class="py-1.5 text-right font-medium tabular-nums">{{ valor(l.depois) }}</td>
          </tr>
        </tbody>
        <tbody class="border-t-2">
          <tr v-for="t in (['entra', 'sai', 'guardar', 'sobra'] as const)" :key="t">
            <td class="pt-1.5 font-medium">{{ t === 'sobra' ? 'Sobra prevista' : TIPO_DA_LINHA_ROTULO[t] }}</td>
            <td class="pt-1.5 text-right tabular-nums">{{ comparacao.totaisAntes ? dinheiro(comparacao.totaisAntes[t]) : '—' }}</td>
            <td
              class="pt-1.5 text-right font-medium tabular-nums"
              :class="t === 'sobra' && comparacao.totaisDepois.sobra < 0 ? 'text-destructive' : ''"
            >
              {{ dinheiro(comparacao.totaisDepois[t]) }}
            </td>
          </tr>
        </tbody>
      </table>

      <p v-if="atual && !comparacao.mudancas && !nomeMuda" class="text-xs text-muted-foreground">
        A sugestão é igual à versão atual.
      </p>

      <DialogFooter class="gap-2">
        <Button variant="outline" class="gap-1.5" :disabled="decidir.isPending.value" @click="onDecidir(false)">
          <XIcon class="size-4" />
          Recusar
        </Button>
        <Button class="gap-1.5" :disabled="decidir.isPending.value" @click="onDecidir(true)">
          <CheckIcon class="size-4" />
          Aceitar como v{{ proxima }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
