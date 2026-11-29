<script setup lang="ts">
/**
 * Os planejamentos de uma pessoa, com a versão vigente de cada um e as sugestões
 * esperando decisão.
 *
 *   - Os MEUS: crio, edito (vira a versão seguinte), ativo, duplico, apago, vejo
 *     o histórico (e restauro) e reviso as sugestões do outro membro.
 *   - Os do OUTRO (com "Planejar por mim"): sugiro uma versão, proponho um plano
 *     novo, duplico (vira proposta), vejo o histórico e edito ou retiro a minha
 *     sugestão enquanto ela espera.
 */
import { toast } from 'vue-sonner'
import { CopyIcon, HistoryIcon, MessageSquarePlusIcon, PencilIcon, PlusIcon, StarIcon, StarOffIcon, Trash2Icon, Undo2Icon } from '@lucide/vue'
import { mensagemDeErro } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatarInstante, tempoRelativo } from '@/lib/datas'
import { linhasIniciais, nomeDaCopia, totaisDoPlano, type Plano, type VersaoDoPlano } from '~/lib/financas-compartilhadas'
import {
  useApagarPlano,
  useAtivarPlano,
  useDuplicarPlano,
  usePermissoesDoPlano,
  usePlanejamentosDe,
  useRetirarSugestao,
} from '~/composables/usePlanejamentos'
import { useValoresOcultos } from '~/composables/useValoresOcultos'

const props = defineProps<{
  dono: string
  /** `null` = os meus. */
  nomeDoDono: string | null
  /** Nome de exibição por user_id. */
  nomes: Record<string, string>
  salario?: number | null
  categorias?: string[]
}>()

const { dinheiro } = useValoresOcultos()
const { data: planos, isPending } = usePlanejamentosDe(() => props.dono)
const { souDono, minhaSugestao } = usePermissoesDoPlano()
const ativar = useAtivarPlano()
const duplicar = useDuplicarPlano()
const apagar = useApagarPlano()
const retirar = useRetirarSugestao()

const eDono = computed(() => !props.nomeDoDono)

// ---- Diálogos ---------------------------------------------------------------------

const escrevendo = ref(false)
const planoEmEdicao = ref<Plano | null>(null)
const versaoBase = ref<VersaoDoPlano | null>(null)

const revisando = ref(false)
const planoEmRevisao = ref<Plano | null>(null)
const sugestaoEmRevisao = ref<VersaoDoPlano | null>(null)

const vendoHistorico = ref(false)
const planoDoHistorico = ref<Plano | null>(null)

const confirmandoApagar = ref<string | null>(null)

/** Plano novo (meu) ou proposta (para o outro). */
function novo() {
  planoEmEdicao.value = null
  versaoBase.value = null
  escrevendo.value = true
}

/** O dono parte da vigente; o outro, da sugestão dele se já houver uma, senão da vigente. */
function escrever(p: Plano) {
  planoEmEdicao.value = p
  versaoBase.value = (eDono.value ? null : minhaSugestao(p)) ?? p.vigente
  escrevendo.value = true
}

function revisar(p: Plano, s: VersaoDoPlano) {
  planoEmRevisao.value = p
  sugestaoEmRevisao.value = s
  vendoHistorico.value = false
  revisando.value = true
}

function historico(p: Plano) {
  planoDoHistorico.value = p
  vendoHistorico.value = true
}

// Mantém os diálogos com a versão mais recente do plano depois de cada gravação.
watch(planos, (lista) => {
  const achar = (p: Plano | null) => (p ? lista?.find(x => x.id === p.id) ?? null : null)
  planoDoHistorico.value = achar(planoDoHistorico.value)
  planoEmRevisao.value = achar(planoEmRevisao.value)
})

// ---- Ações ------------------------------------------------------------------------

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
  eDono.value ? 'Cópia criada (v1).' : `Cópia enviada como proposta para ${props.nomeDoDono}.`,
  'Não deu para duplicar.',
)

const onRetirar = (s: VersaoDoPlano) => acao(() => retirar.mutateAsync(s.id), 'Sugestão retirada.', 'Não deu para retirar a sugestão.')

async function onApagar(p: Plano) {
  if (confirmandoApagar.value !== p.id) {
    confirmandoApagar.value = p.id
    return
  }
  confirmandoApagar.value = null
  await acao(() => apagar.mutateAsync(p.id), 'Planejamento apagado.', 'Não deu para apagar.')
}

const nome = (id: string | null) => (id ? props.nomes[id] ?? 'Alguém' : 'Alguém')
const quando = (iso: string) => tempoRelativo(iso) ?? formatarInstante(iso)
</script>

<template>
  <section class="space-y-3 rounded-lg border bg-card p-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-sm font-medium">{{ nomeDoDono ? `Planejamentos de ${nomeDoDono}` : 'Seus planejamentos' }}</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">
          <template v-if="nomeDoDono">
            O que você escreve aqui vira uma versão de sugestão: {{ nomeDoDono }} aceita ou recusa.
          </template>
          <template v-else>Cada edição vira uma versão nova; o ativo é o que o "Meu mês" compara com o mês de verdade.</template>
        </p>
      </div>
      <Button size="sm" class="shrink-0 gap-1" @click="novo">
        <PlusIcon class="size-3.5" />
        {{ eDono ? 'Novo' : 'Propor' }}
      </Button>
    </div>

    <div v-if="isPending" class="space-y-2">
      <Skeleton v-for="i in 2" :key="i" class="h-14 w-full" />
    </div>

    <p v-else-if="!planos?.length" class="text-sm text-muted-foreground">
      Nenhum planejamento ainda.
    </p>

    <ul v-else class="divide-y">
      <li v-for="p in planos" :key="p.id" class="space-y-2 py-2.5">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <!-- basis: no celular, os botões descem para a linha de baixo em vez de espremer o nome. -->
          <div class="min-w-0 flex-1 basis-56">
            <p class="flex flex-wrap items-center gap-2 text-sm font-medium">
              <span class="truncate">{{ p.nome }}</span>
              <span v-if="p.vigente" class="rounded-full border px-1.5 py-0.5 text-xs font-normal tabular-nums">v{{ p.vigente.numero }}</span>
              <span v-else class="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-300">
                Proposta de {{ nome(p.criado_por) }}
              </span>
              <span v-if="p.ativo" class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-normal text-primary">Ativo</span>
            </p>
            <p v-if="p.vigente" class="text-xs text-muted-foreground">
              {{ p.linhas.length }} linha(s) · sobra prevista {{ dinheiro(totaisDoPlano(p.linhas).sobra) }}
            </p>
          </div>

          <div class="flex items-center gap-1">
            <template v-if="souDono(p)">
              <Button v-if="p.vigente" size="sm" variant="ghost" class="gap-1" :disabled="ativar.isPending.value" @click="onAtivar(p)">
                <component :is="p.ativo ? StarOffIcon : StarIcon" class="size-3.5" />
                {{ p.ativo ? 'Desativar' : 'Ativar' }}
              </Button>
              <Button v-if="p.vigente" size="icon" variant="ghost" :aria-label="`Editar ${p.nome} (nova versão)`" @click="escrever(p)">
                <PencilIcon class="size-4" />
              </Button>
            </template>
            <Button v-else-if="p.vigente" size="sm" variant="ghost" class="gap-1" @click="escrever(p)">
              <MessageSquarePlusIcon class="size-3.5" />
              {{ minhaSugestao(p) ? 'Editar sugestão' : 'Sugerir versão' }}
            </Button>

            <Button v-if="p.vigente" size="icon" variant="ghost" :aria-label="`Duplicar ${p.nome}`" :disabled="duplicar.isPending.value" @click="onDuplicar(p)">
              <CopyIcon class="size-4" />
            </Button>
            <Button size="icon" variant="ghost" :aria-label="`Histórico de ${p.nome}`" @click="historico(p)">
              <HistoryIcon class="size-4" />
            </Button>
            <Button
              v-if="souDono(p)"
              size="sm"
              :variant="confirmandoApagar === p.id ? 'destructive' : 'ghost'"
              :aria-label="`Apagar ${p.nome}`"
              :disabled="apagar.isPending.value"
              @click="onApagar(p)"
            >
              <Trash2Icon class="size-4" />
              <span v-if="confirmandoApagar === p.id">Apagar?</span>
            </Button>
          </div>
        </div>

        <!-- As sugestões esperando decisão: o dono revisa; o autor vê a dele. -->
        <ul v-if="p.sugestoes.length" class="space-y-1.5">
          <li
            v-for="s in p.sugestoes"
            :key="s.id"
            class="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs"
          >
            <span class="min-w-0 flex-1">
              <template v-if="souDono(p)">
                <strong>{{ nome(s.autor_id) }}</strong> {{ p.vigente ? 'sugeriu uma nova versão' : 'propôs este planejamento' }} · {{ quando(s.created_at) }}
              </template>
              <template v-else>
                Sua sugestão aguarda {{ nomeDoDono }} · {{ quando(s.created_at) }}
              </template>
              <span v-if="s.nota" class="block truncate italic text-muted-foreground">“{{ s.nota }}”</span>
            </span>
            <Button v-if="souDono(p)" size="sm" @click="revisar(p, s)">Revisar</Button>
            <template v-else>
              <Button v-if="!p.vigente" size="sm" variant="ghost" class="gap-1" @click="escrever(p)">
                <PencilIcon class="size-3.5" />
                Editar
              </Button>
              <Button size="sm" variant="ghost" class="gap-1" :disabled="retirar.isPending.value" @click="onRetirar(s)">
                <Undo2Icon class="size-3.5" />
                Retirar
              </Button>
            </template>
          </li>
        </ul>
      </li>
    </ul>

    <PlanejamentoDialogo
      v-model:aberto="escrevendo"
      :dono="dono"
      :nome-do-dono="nomeDoDono"
      :sou-dono="eDono"
      :plano="planoEmEdicao"
      :versao-base="versaoBase"
      :linhas-iniciais="linhasIniciais(salario)"
      :categorias="categorias"
    />
    <RevisarSugestaoDialogo v-model:aberto="revisando" :plano="planoEmRevisao" :sugestao="sugestaoEmRevisao" :nomes="nomes" />
    <HistoricoDoPlanoDialogo
      v-model:aberto="vendoHistorico"
      :plano="planoDoHistorico"
      :sou-dono="eDono"
      :nomes="nomes"
      @revisar="s => planoDoHistorico && revisar(planoDoHistorico, s)"
    />
  </section>
</template>
