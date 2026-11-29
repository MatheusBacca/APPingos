<script setup lang="ts">
/**
 * O histórico de um planejamento: as versões que valeram (da mais nova para
 * trás) e as sugestões — pendentes e recusadas —, com quem escreveu e quem
 * decidiu. O dono restaura uma versão antiga (ela vira a seguinte, nada se perde)
 * e abre a revisão de uma sugestão pendente.
 *
 * Quem não é o dono vê as versões que valeram e as próprias sugestões; a RLS de
 * `planejamento_versao` esconde a sugestão de terceiros.
 */
import { toast } from 'vue-sonner'
import { ChevronDownIcon, RotateCcwIcon } from '@lucide/vue'
import { mensagemDeErro } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatarInstante, tempoRelativo } from '@/lib/datas'
import {
  TIPO_DA_LINHA_ROTULO,
  historicoDoPlano,
  rotuloDaVersao,
  totaisDoPlano,
  type Plano,
  type VersaoDoPlano,
} from '~/lib/financas-compartilhadas'
import { useRestaurarVersao } from '~/composables/usePlanejamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  plano: Plano | null
  souDono: boolean
  nomes: Record<string, string>
}>()

const emit = defineEmits<{ revisar: [sugestao: VersaoDoPlano] }>()
const aberto = defineModel<boolean>('aberto', { required: true })

const { dinheiro } = useValoresOcultos()
const restaurar = useRestaurarVersao()
const expandida = ref<string | null>(null)

const versoes = computed(() => (props.plano ? historicoDoPlano(props.plano) : []))
const nome = (id: string | null) => (id ? props.nomes[id] ?? 'Alguém' : 'conta apagada')
const quando = (iso: string) => tempoRelativo(iso) ?? formatarInstante(iso)

const ESTADO: Record<VersaoDoPlano['estado'], { rotulo: string, cor: string }> = {
  vigente: { rotulo: 'Vigente', cor: 'bg-primary/15 text-primary' },
  anterior: { rotulo: 'Anterior', cor: 'bg-muted text-muted-foreground' },
  sugerida: { rotulo: 'Aguardando', cor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  recusada: { rotulo: 'Recusada', cor: 'bg-destructive/15 text-destructive' },
}

/** "Escrita por Matheus · aceita por Daiane", conforme quem fez o quê. */
function autoria(v: VersaoDoPlano) {
  const escrita = `Escrita por ${nome(v.autor_id)}`
  if (!v.decidida_por || v.decidida_por === v.autor_id) return escrita
  return `${escrita} · ${v.estado === 'recusada' ? 'recusada' : 'aceita'} por ${nome(v.decidida_por)}`
}

async function onRestaurar(v: VersaoDoPlano) {
  try {
    await restaurar.mutateAsync(v.id)
    toast.success(`A v${v.numero} voltou como a versão vigente.`)
    aberto.value = false
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para restaurar a versão.'))
  }
}
</script>

<template>
  <Dialog v-model:open="aberto">
    <DialogContent class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Histórico de "{{ plano?.nome }}"</DialogTitle>
        <DialogDescription>
          Cada edição do dono é uma versão nova; cada sugestão do outro membro fica aqui, aceita ou recusada.
        </DialogDescription>
      </DialogHeader>

      <ol class="space-y-2">
        <li v-for="v in versoes" :key="v.id" class="rounded-md border p-3">
          <div class="flex items-start gap-3">
            <span class="w-20 shrink-0 text-sm font-semibold tabular-nums">{{ rotuloDaVersao(v) }}</span>
            <div class="min-w-0 flex-1">
              <p class="flex flex-wrap items-center gap-2 text-sm">
                <span class="truncate font-medium">{{ v.nome }}</span>
                <span class="rounded-full px-2 py-0.5 text-xs" :class="ESTADO[v.estado].cor">{{ ESTADO[v.estado].rotulo }}</span>
              </p>
              <p class="text-xs text-muted-foreground">
                {{ autoria(v) }} · {{ quando(v.decidida_em ?? v.created_at) }}
              </p>
              <p class="text-xs text-muted-foreground">
                {{ v.linhas.length }} linha(s) · sobra prevista {{ dinheiro(totaisDoPlano(v.linhas).sobra) }}
              </p>
              <p v-if="v.nota" class="mt-1 text-xs italic">“{{ v.nota }}”</p>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button
                v-if="souDono && v.estado === 'anterior'"
                size="sm"
                variant="ghost"
                class="gap-1"
                :disabled="restaurar.isPending.value"
                @click="onRestaurar(v)"
              >
                <RotateCcwIcon class="size-3.5" />
                Restaurar
              </Button>
              <Button v-if="souDono && v.estado === 'sugerida'" size="sm" @click="emit('revisar', v)">Revisar</Button>
              <Button
                size="icon"
                variant="ghost"
                :aria-label="`Ver as linhas de ${rotuloDaVersao(v)}`"
                :aria-expanded="expandida === v.id"
                @click="expandida = expandida === v.id ? null : v.id"
              >
                <ChevronDownIcon class="size-4 transition-transform" :class="expandida === v.id ? 'rotate-180' : ''" />
              </Button>
            </div>
          </div>

          <ul v-if="expandida === v.id" class="mt-2 divide-y border-t pt-1 text-xs">
            <li v-for="(l, i) in v.linhas" :key="i" class="flex gap-2 py-1">
              <span class="w-14 shrink-0 text-muted-foreground">{{ TIPO_DA_LINHA_ROTULO[l.tipo] }}</span>
              <span class="min-w-0 flex-1 truncate">{{ l.rotulo }}<template v-if="l.categoria"> · {{ l.categoria }}</template></span>
              <span class="tabular-nums">{{ dinheiro(l.valor) }}</span>
            </li>
          </ul>
        </li>
      </ol>
    </DialogContent>
  </Dialog>
</template>
