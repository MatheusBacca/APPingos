<script setup lang="ts">
/**
 * Escrever um planejamento: o nome e as linhas do mês (entra, sai, guardar), com
 * a categoria opcional que liga a saída ao gasto de verdade.
 *
 * Dois papéis, uma tela:
 *   - o DONO salva uma nova versão (ou a v1 de um plano novo) — ela passa a valer
 *     na hora e a anterior vai para o histórico;
 *   - o OUTRO MEMBRO envia uma sugestão (ou uma proposta de plano novo), com um
 *     recado; o dono aceita ou recusa. Se ele já tem uma sugestão pendente nesse
 *     plano, a tela abre com ela e enviar a atualiza.
 *
 * Quem decide o que acontece é o banco (`salvar_planejamento`); `souDono` só
 * troca os textos.
 */
import { toast } from 'vue-sonner'
import { PlusIcon, Trash2Icon } from '@lucide/vue'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  TIPO_DA_LINHA_ROTULO,
  problemaNaLinha,
  totaisDoPlano,
  type LinhaDoPlano,
  type Plano,
  type TipoDaLinha,
  type VersaoDoPlano,
} from '~/lib/financas-compartilhadas'
import { useSalvarPlano } from '~/composables/usePlanejamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  dono: string
  /** De quem é o plano, para os textos — `null` quando é o meu. */
  nomeDoDono: string | null
  souDono: boolean
  /** O plano que recebe a versão; vazio = plano novo. */
  plano?: Plano | null
  /** De onde vem o conteúdo inicial: a vigente, ou a minha sugestão pendente. */
  versaoBase?: VersaoDoPlano | null
  /** As linhas com que um plano novo começa. */
  linhasIniciais?: LinhaDoPlano[]
  /** Sugestões para o campo de categoria. */
  categorias?: string[]
}>()

const aberto = defineModel<boolean>('aberto', { required: true })

const salvar = useSalvarPlano()
const { dinheiro } = useValoresOcultos()

const nome = ref('')
const nota = ref('')
const linhas = ref<LinhaDoPlano[]>([])

/** Editando a sugestão que eu já tinha mandado (e não a vigente do dono). */
const editandoMinhaSugestao = computed(() => !props.souDono && props.versaoBase?.estado === 'sugerida')

watch(aberto, (a) => {
  if (!a) return
  nome.value = props.versaoBase?.nome ?? props.plano?.nome ?? 'Meu plano do mês'
  nota.value = editandoMinhaSugestao.value ? (props.versaoBase?.nota ?? '') : ''
  linhas.value = (props.versaoBase?.linhas ?? props.linhasIniciais ?? []).map(l => ({ ...l }))
  if (!linhas.value.length) adicionar('sai')
}, { immediate: true })

function adicionar(tipo: TipoDaLinha) {
  linhas.value.push({ tipo, rotulo: '', valor: Number.NaN, categoria: null })
}

const totais = computed(() => totaisDoPlano(linhas.value.map(l => ({ tipo: l.tipo, valor: Number.isFinite(l.valor) ? l.valor : 0 }))))

const problema = computed(() => {
  if (!nome.value.trim()) return 'Dê um nome ao plano.'
  if (nome.value.trim().length > 80) return 'Nome com até 80 letras.'
  if (nota.value.trim().length > 500) return 'Recado com até 500 letras.'
  const i = linhas.value.findIndex(l => problemaNaLinha(l))
  return i < 0 ? null : `Linha ${i + 1}: ${problemaNaLinha(linhas.value[i]!)}`
})

const titulo = computed(() => {
  if (props.souDono) return props.plano ? `Nova versão de "${props.plano.nome}"` : 'Novo planejamento'
  if (editandoMinhaSugestao.value) return `Sua sugestão para ${props.nomeDoDono}`
  return props.plano ? `Sugerir uma versão para ${props.nomeDoDono}` : `Propor um planejamento para ${props.nomeDoDono}`
})

const proximaVersao = computed(() => (props.plano?.vigente?.numero ?? 0) + 1)

async function onSalvar() {
  if (problema.value) return
  try {
    await salvar.mutateAsync({
      planoId: props.plano?.id,
      dono: props.dono,
      nome: nome.value.trim(),
      nota: props.souDono ? null : nota.value.trim() || null,
      linhas: linhas.value.map(l => ({ ...l, rotulo: l.rotulo.trim(), categoria: l.categoria?.trim() || null })),
    })
    toast.success(props.souDono
      ? (props.plano ? `Salvo como v${proximaVersao.value}.` : 'Planejamento criado (v1).')
      : `Sugestão enviada. ${props.nomeDoDono} decide se aceita.`)
    aberto.value = false
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para salvar o planejamento.'))
  }
}

const idLista = useId()
</script>

<template>
  <Dialog v-model:open="aberto">
    <DialogContent class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ titulo }}</DialogTitle>
        <DialogDescription>
          <template v-if="souDono && plano">
            Salvar cria a v{{ proximaVersao }}, que passa a valer agora. A v{{ plano.vigente?.numero }} fica no histórico.
          </template>
          <template v-else-if="souDono">
            O que entra, o que sai e o que guardar num mês. A saída com categoria é comparada com os gastos do Pessoal naquela categoria.
          </template>
          <template v-else>
            Isto não muda o plano de {{ nomeDoDono }}: vira uma versão de sugestão, e {{ nomeDoDono }} aceita
            (ela passa a valer) ou recusa (a versão atual permanece).
          </template>
        </DialogDescription>
      </DialogHeader>

      <form class="space-y-4" @submit.prevent="onSalvar">
        <div class="space-y-1.5">
          <Label for="plano-nome">Nome</Label>
          <Input id="plano-nome" v-model="nome" maxlength="80" />
        </div>

        <datalist :id="idLista">
          <option v-for="c in categorias ?? []" :key="c" :value="c" />
        </datalist>

        <ul class="space-y-2">
          <li
            v-for="(l, i) in linhas"
            :key="i"
            class="grid grid-cols-[6.5rem_1fr_auto] gap-2 rounded-md border p-2 sm:grid-cols-[6.5rem_1fr_8rem_9rem_auto]"
          >
            <select
              v-model="l.tipo"
              :aria-label="`Tipo da linha ${i + 1}`"
              class="h-9 rounded-md border bg-background px-2 text-sm"
            >
              <option v-for="(rotulo, tipo) in TIPO_DA_LINHA_ROTULO" :key="tipo" :value="tipo">{{ rotulo }}</option>
            </select>
            <Input v-model="l.rotulo" :aria-label="`Nome da linha ${i + 1}`" placeholder="Mercado" maxlength="80" />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="sm:order-last"
              :aria-label="`Tirar a linha ${i + 1}`"
              @click="linhas.splice(i, 1)"
            >
              <Trash2Icon class="size-4" />
            </Button>
            <Input
              v-model.number="l.valor"
              type="number"
              min="0.01"
              step="0.01"
              inputmode="decimal"
              :aria-label="`Valor da linha ${i + 1}`"
              placeholder="0,00"
              class="col-span-1 col-start-1 sm:col-auto"
            />
            <Input
              :model-value="l.categoria ?? ''"
              :list="idLista"
              :aria-label="`Categoria da linha ${i + 1}`"
              placeholder="Categoria (opcional)"
              class="col-span-2 sm:col-auto"
              @update:model-value="v => (l.categoria = String(v) || null)"
            />
          </li>
        </ul>

        <div class="flex flex-wrap gap-2">
          <Button v-for="(rotulo, tipo) in TIPO_DA_LINHA_ROTULO" :key="tipo" type="button" variant="outline" size="sm" class="gap-1" @click="adicionar(tipo)">
            <PlusIcon class="size-3.5" />
            {{ rotulo }}
          </Button>
        </div>

        <dl class="grid grid-cols-4 gap-2 rounded-md bg-muted/50 p-3 text-sm">
          <div><dt class="text-xs text-muted-foreground">Entra</dt><dd class="tabular-nums">{{ dinheiro(totais.entra) }}</dd></div>
          <div><dt class="text-xs text-muted-foreground">Sai</dt><dd class="tabular-nums">{{ dinheiro(totais.sai) }}</dd></div>
          <div><dt class="text-xs text-muted-foreground">Guardar</dt><dd class="tabular-nums">{{ dinheiro(totais.guardar) }}</dd></div>
          <div>
            <dt class="text-xs text-muted-foreground">Sobra</dt>
            <dd class="font-medium tabular-nums" :class="totais.sobra < 0 ? 'text-destructive' : ''">{{ dinheiro(totais.sobra) }}</dd>
          </div>
        </dl>

        <div v-if="!souDono" class="space-y-1.5">
          <Label for="plano-nota">Recado para {{ nomeDoDono }} (opcional)</Label>
          <Textarea id="plano-nota" v-model="nota" maxlength="500" rows="2" placeholder="Por que esta versão? Ex.: dá para apertar o mercado e guardar para a viagem." />
        </div>

        <p v-if="problema" class="text-xs text-destructive">{{ problema }}</p>

        <DialogFooter>
          <Button type="button" variant="ghost" @click="aberto = false">Cancelar</Button>
          <Button type="submit" :disabled="!!problema || salvar.isPending.value">
            <template v-if="salvar.isPending.value">Salvando…</template>
            <template v-else-if="souDono">{{ plano ? `Salvar como v${proximaVersao}` : 'Criar' }}</template>
            <template v-else>{{ editandoMinhaSugestao ? 'Atualizar sugestão' : 'Enviar sugestão' }}</template>
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
