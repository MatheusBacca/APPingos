<script setup lang="ts">
/**
 * As contas que o app espera todo mês: o que cada uma é e em que pé está.
 *
 * São do espaço, e não da pessoa: os dois do casal veem a mesma lista e qualquer um
 * pode parar de esperar. Ensinar é na caixa de entrada, a partir de uma cobrança.
 */
import { toast } from 'vue-sonner'
import { Trash2Icon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { mensagemDeErro } from '@/lib/utils'
import { situacaoDaConta, textoDaDivisao } from '~/lib/contas-de-todo-mes'
import { recorrenteDaLinha } from '~/lib/recorrentes'
import type { RecorrenteLida } from '~/lib/recorrentes'
import { useTransacoesDaCaixa } from '~/composables/useCaixaDeEntrada'
import { useComprasRecorrentes, usePararDeEsperar } from '~/composables/useComprasRecorrentes'
import { nomeDaPessoa, usePessoas } from '~/composables/useMembros'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useValoresOcultos } from '~/composables/useValoresOcultos'
import { useSpaceStore } from '~/stores/space'

const store = useSpaceStore()
const eu = useUsuarioId()
const { dinheiro } = useValoresOcultos()
const { data: recorrentes, isPending, isError } = useComprasRecorrentes()
const { data: pessoas } = usePessoas()
const { data: caixa } = useTransacoesDaCaixa()
const parar = usePararDeEsperar()

const nomeDe = (id: string) => nomeDaPessoa(pessoas.value, id) ?? 'Alguém'

const minhas = computed(() => (recorrentes.value ?? []).filter(r => r.user_id === eu.value))
const esperandoDestino = (r: RecorrenteLida) =>
  (caixa.value ?? []).some(t => t.data > r.ultima_data && recorrenteDaLinha(t, minhas.value)?.id === r.id)

const contas = computed(() => (recorrentes.value ?? []).map(r => ({
  r,
  espaco: store.espacos.find(e => e.id === r.space_id)?.nome ?? 'Espaço',
  divisao: textoDaDivisao(r.divisao, eu.value, nomeDe),
  // A caixa é de quem tem o cartão: a do outro não aparece aqui.
  situacao: situacaoDaConta(r, r.user_id === eu.value && esperandoDestino(r)),
})))

async function pararDeEsperar(r: RecorrenteLida) {
  if (!confirm(`Parar de esperar "${r.descricao}"? As próximas deixam de entrar por aqui e saem da previsão. O que já foi lançado fica.`)) return
  try {
    await parar.mutateAsync(r)
    toast.success(`${r.descricao} não é mais esperada.`)
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para parar de esperar.'))
  }
}
</script>

<template>
  <section class="space-y-2" data-testid="contas-de-todo-mes">
    <h2 class="text-sm font-medium">Contas de todo mês</h2>

    <Skeleton v-if="isPending" class="h-16 w-full" />
    <p v-else-if="isError" class="text-sm text-destructive">Não deu para carregar as contas de todo mês.</p>
    <p v-else-if="!contas.length" class="rounded-lg border border-dashed px-4 py-4 text-sm text-muted-foreground">
      Nenhuma ainda. Na
      <NuxtLink to="/orcamentos/open-finance/caixa" class="underline">caixa de entrada</NuxtLink>,
      marque “Vem todo mês” numa assinatura, e a próxima entra sozinha.
    </p>

    <template v-else>
      <p class="text-sm text-muted-foreground">
        Entram sozinhas quando o banco traz. O preço acompanha o do banco; se mudar mais de 20%, a cobrança
        espera você na caixa. Para mudar a divisão, edite a compra mais nova e toque em “Todo mês” nela, na caixa.
      </p>
      <ul class="divide-y rounded-lg border bg-card">
        <li v-for="{ r, espaco, divisao, situacao } in contas" :key="r.id" class="flex items-center gap-3 px-3 py-3">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium" :class="situacao.tipo === 'cancelada' ? 'text-muted-foreground' : ''">{{ r.descricao }}</p>
            <p class="text-xs text-muted-foreground">{{ espaco }} · {{ divisao }}</p>
            <p class="text-xs" :class="situacao.tipo === 'na-caixa' ? 'text-amber-800 dark:text-amber-200' : 'text-muted-foreground'">
              {{ situacao.texto }}
            </p>
          </div>
          <span class="shrink-0 text-sm tabular-nums" :class="situacao.tipo === 'cancelada' ? 'text-muted-foreground' : ''">
            {{ dinheiro(Number(r.valor)) }}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Parar de esperar"
            :aria-label="`Parar de esperar ${r.descricao}`"
            :disabled="parar.isPending.value"
            @click="pararDeEsperar(r)"
          >
            <Trash2Icon class="size-4" />
          </Button>
        </li>
      </ul>
    </template>
  </section>
</template>
