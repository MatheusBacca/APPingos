<script setup lang="ts">
/**
 * Os planejamentos de uma pessoa: o ativo em cima, e o que cada um pode fazer
 * com eles. Os meus, com tudo; os do outro (quando ele abriu "planejar"), com o
 * que a RLS deixa: duplicar, criar e mexer só no que eu escrevi.
 */
import { toast } from 'vue-sonner'
import { CopyIcon, PencilIcon, PlusIcon, StarIcon, StarOffIcon, Trash2Icon } from '@lucide/vue'
import { mensagemDeErro } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { linhasIniciais, nomeDaCopia, totaisDoPlano, type Plano } from '~/lib/financas-compartilhadas'
import {
  useApagarPlano,
  useAtivarPlano,
  useDuplicarPlano,
  usePermissoesDoPlano,
  usePlanejamentosDe,
} from '~/composables/usePlanejamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  dono: string
  /** `null` = os meus. */
  nomeDoDono: string | null
  /** Nome de exibição por user_id, para o "escrito por". */
  nomes: Record<string, string>
  salario?: number | null
  categorias?: string[]
}>()

const { dinheiro } = useValoresOcultos()
const { data: planos, isPending } = usePlanejamentosDe(() => props.dono)
const { podeEditar, podeAtivar } = usePermissoesDoPlano()
const ativar = useAtivarPlano()
const duplicar = useDuplicarPlano()
const apagar = useApagarPlano()

const editando = ref<Plano | null>(null)
const dialogo = ref(false)
const confirmandoApagar = ref<string | null>(null)

function novo() {
  editando.value = null
  dialogo.value = true
}

function editar(p: Plano) {
  editando.value = p
  dialogo.value = true
}

async function acao(fn: () => Promise<unknown>, ok: string, erro: string) {
  try {
    await fn()
    toast.success(ok)
  }
  catch (e) {
    toast.error(mensagemDeErro(e, erro))
  }
}

const onAtivar = (p: Plano) => acao(
  () => ativar.mutateAsync({ id: p.id, ativo: !p.ativo }),
  p.ativo ? 'Nenhum plano ativo agora.' : `"${p.nome}" é o plano ativo.`,
  'Não deu para trocar o plano ativo.',
)

const onDuplicar = (p: Plano) => acao(
  () => duplicar.mutateAsync({ id: p.id, nome: nomeDaCopia(p.nome, (planos.value ?? []).map(x => x.nome)) }),
  'Cópia criada — edite à vontade.',
  'Não deu para duplicar.',
)

async function onApagar(p: Plano) {
  if (confirmandoApagar.value !== p.id) {
    confirmandoApagar.value = p.id
    return
  }
  confirmandoApagar.value = null
  await acao(() => apagar.mutateAsync(p.id), 'Planejamento apagado.', 'Não deu para apagar.')
}

const autoria = (p: Plano) => {
  if (!p.criado_por || p.criado_por === p.user_id) return null
  return `Escrito por ${props.nomes[p.criado_por] ?? 'outra pessoa'}`
}
</script>

<template>
  <section class="space-y-3 rounded-lg border bg-card p-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-sm font-medium">{{ nomeDoDono ? `Planejamentos de ${nomeDoDono}` : 'Seus planejamentos' }}</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">
          <template v-if="nomeDoDono">
            Crie ou duplique um plano para {{ nomeDoDono }}. Você edita os que escreveu; {{ nomeDoDono }} escolhe qual fica ativo.
          </template>
          <template v-else>Quantos quiser; o ativo é o que o "Meu mês" compara com o mês de verdade.</template>
        </p>
      </div>
      <Button size="sm" class="shrink-0 gap-1" @click="novo">
        <PlusIcon class="size-3.5" />
        Novo
      </Button>
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 2" :key="i" class="h-14 w-full" />
    </div>

    <p v-else-if="!planos?.length" class="text-sm text-muted-foreground">
      Nenhum planejamento ainda.
    </p>

    <ul v-else class="divide-y">
      <li v-for="p in planos" :key="p.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-2 text-sm font-medium">
            <span class="truncate">{{ p.nome }}</span>
            <span v-if="p.ativo" class="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Ativo</span>
          </p>
          <p class="text-xs text-muted-foreground">
            {{ p.linhas.length }} linha(s) · sobra prevista {{ dinheiro(totaisDoPlano(p.linhas).sobra) }}
            <template v-if="autoria(p)"> · {{ autoria(p) }}</template>
          </p>
        </div>

        <div class="flex items-center gap-1">
          <Button
            v-if="podeAtivar(p)"
            size="sm"
            variant="ghost"
            class="gap-1"
            :disabled="ativar.isPending.value"
            @click="onAtivar(p)"
          >
            <component :is="p.ativo ? StarOffIcon : StarIcon" class="size-3.5" />
            {{ p.ativo ? 'Desativar' : 'Ativar' }}
          </Button>
          <Button size="icon" variant="ghost" :aria-label="`Duplicar ${p.nome}`" :disabled="duplicar.isPending.value" @click="onDuplicar(p)">
            <CopyIcon class="size-4" />
          </Button>
          <template v-if="podeEditar(p)">
            <Button size="icon" variant="ghost" :aria-label="`Editar ${p.nome}`" @click="editar(p)">
              <PencilIcon class="size-4" />
            </Button>
            <Button
              size="sm"
              :variant="confirmandoApagar === p.id ? 'destructive' : 'ghost'"
              :aria-label="`Apagar ${p.nome}`"
              :disabled="apagar.isPending.value"
              @click="onApagar(p)"
            >
              <Trash2Icon class="size-4" />
              <span v-if="confirmandoApagar === p.id">Apagar?</span>
            </Button>
          </template>
        </div>
      </li>
    </ul>

    <PlanejamentoDialogo
      v-model:aberto="dialogo"
      :dono="dono"
      :nome-do-dono="nomeDoDono"
      :plano="editando"
      :linhas-iniciais="linhasIniciais(salario)"
      :categorias="categorias"
    />
  </section>
</template>
