<script setup lang="ts">
/**
 * Espaços › Suas finanças com <outro>: o que eu abro das MINHAS finanças para
 * quem divide este espaço, o que ele abriu para mim, e o registro de cada
 * mudança.
 *
 * Tudo nasce fechado e cada categoria liga sozinha. Quem recebe é avisado no
 * sino, e entrar ou sair alguém do espaço fecha tudo de novo (a plateia mudou).
 * O salário é o mesmo interruptor de "Seu salário › Quem vê" — uma tabela só.
 */
import { toast } from 'vue-sonner'
import { ArrowRightIcon, HandCoinsIcon, HistoryIcon, LockIcon } from '@lucide/vue'
import { mensagemDeErro } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatarInstante, tempoRelativo } from '@/lib/datas'
import { ESCOPOS, rotuloDoEscopo, type EscopoFinancas } from '~/lib/financas-compartilhadas'
import {
  useAlternarConcessao,
  useConcessoesDoEspaco,
  useEspacoCompartilhadoAtivo,
  useOutrosMembros,
  useRegistroDoEspaco,
} from '~/composables/useFinancasCompartilhadas'
import { useMembros } from '~/composables/useMembros'
import { useUsuarioId } from '~/composables/useUsuarioId'

const espaco = useEspacoCompartilhadoAtivo()
const usuarioId = useUsuarioId()
const outros = useOutrosMembros()
const { data: membros } = useMembros()
const concessoes = useConcessoesDoEspaco(espaco)
const registro = useRegistroDoEspaco(espaco)
const alternar = useAlternarConcessao(espaco)

/** "Daiane", ou "Daiane e Caio" num espaço de três. */
const nomeDosOutros = computed(() => {
  const nomes = outros.value.map(m => m.exibicao)
  return nomes.length <= 1 ? (nomes[0] ?? 'o outro membro') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`
})

const meus = computed(() => concessoes.data.value?.get(usuarioId.value ?? '') ?? new Set<EscopoFinancas>())
const abertos = (user: string) => [...(concessoes.data.value?.get(user) ?? [])]

const nome = (id: string | null) => membros.value?.find(m => m.user_id === id)?.exibicao ?? 'Alguém'

async function onAlternar(escopo: EscopoFinancas) {
  const abrir = !meus.value.has(escopo)
  try {
    await alternar.mutateAsync({ escopo, abrir })
    toast.success(abrir
      ? `${rotuloDoEscopo(escopo)}: aberto para ${nomeDosOutros.value}.`
      : `${rotuloDoEscopo(escopo)}: fechado.`)
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para mudar o compartilhamento.'))
  }
}

function frase(e: { user_id: string, escopo: string, acao: string, ator_id: string | null }) {
  const verbo = e.acao === 'concedeu' ? 'abriu' : 'fechou'
  // Fechado por outra pessoa = alguém entrou ou saiu do espaço.
  if (e.acao === 'revogou' && e.ator_id !== e.user_id) {
    return `${rotuloDoEscopo(e.escopo)} de ${nome(e.user_id)} fechou quando o espaço mudou de membros`
  }
  return `${nome(e.user_id)} ${verbo} ${rotuloDoEscopo(e.escopo)}`
}
</script>

<template>
  <Card v-if="espaco">
    <CardHeader>
      <CardTitle class="flex items-center gap-2 text-base">
        <HandCoinsIcon class="size-4 text-muted-foreground" />
        Suas finanças com {{ nomeDosOutros }}
      </CardTitle>
      <CardDescription>
        Abra o que {{ nomeDosOutros }} pode ver das SUAS finanças para planejar com você. Tudo começa
        fechado, cada item liga e desliga sozinho, e só leitura — exceto "Planejar por mim".
      </CardDescription>
    </CardHeader>

    <CardContent class="space-y-5">
      <p v-if="!outros.length" class="flex items-center gap-2 text-sm text-muted-foreground">
        <LockIcon class="size-4" />
        Ainda não há mais ninguém neste espaço.
      </p>

      <ul v-else class="space-y-2">
        <li v-for="e in ESCOPOS" :key="e.escopo" class="flex items-center gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">{{ e.rotulo }}</p>
            <p class="text-xs text-muted-foreground">{{ e.descricao }}</p>
          </div>
          <Button
            type="button"
            size="sm"
            class="shrink-0"
            :variant="meus.has(e.escopo) ? 'default' : 'outline'"
            :aria-pressed="meus.has(e.escopo)"
            :aria-label="`${e.rotulo}: ${meus.has(e.escopo) ? 'compartilhado' : 'privado'}`"
            :disabled="alternar.isPending.value || concessoes.isPending.value"
            @click="onAlternar(e.escopo)"
          >
            {{ meus.has(e.escopo) ? 'Compartilhado' : 'Compartilhar' }}
          </Button>
        </li>
      </ul>

      <div v-for="m in outros" :key="m.user_id" class="space-y-2 border-t pt-4">
        <h3 class="text-sm font-medium">O que {{ m.exibicao }} abriu para você</h3>
        <p v-if="!abertos(m.user_id).length" class="text-xs text-muted-foreground">Nada por enquanto.</p>
        <template v-else>
          <ul class="flex flex-wrap gap-1.5">
            <li
              v-for="esc in abertos(m.user_id)"
              :key="esc"
              class="rounded-full border px-2 py-0.5 text-xs"
            >
              {{ rotuloDoEscopo(esc) }}
            </li>
          </ul>
          <NuxtLink
            :to="`/orcamentos/financas/${m.user_id}`"
            class="inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline"
          >
            Ver as finanças de {{ m.exibicao }}
            <ArrowRightIcon class="size-3.5" />
          </NuxtLink>
        </template>
      </div>

      <div v-if="registro.data.value?.length" class="space-y-2 border-t pt-4">
        <h3 class="flex items-center gap-2 text-sm font-medium">
          <HistoryIcon class="size-4 text-muted-foreground" />
          Registro
        </h3>
        <ul class="space-y-1 text-xs text-muted-foreground">
          <li v-for="e in registro.data.value" :key="e.id" class="flex gap-2">
            <span class="min-w-0 flex-1">{{ frase(e) }}</span>
            <time :datetime="e.created_at" class="shrink-0">{{ tempoRelativo(e.created_at) ?? formatarInstante(e.created_at) }}</time>
          </li>
        </ul>
      </div>
    </CardContent>
  </Card>
</template>
