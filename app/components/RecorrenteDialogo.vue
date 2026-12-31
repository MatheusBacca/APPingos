<script setup lang="ts">
/**
 * "Vem todo mês": ensina o app a esperar uma cobrança que já virou compra.
 *
 * Só o nome se escolhe aqui. Gaveta, categoria, divisão e valor são os da compra
 * (`tornar_recorrente` copia dela); repetir numa cobrança mais nova atualiza tudo.
 */
import { toast } from 'vue-sonner'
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
import { formatarDia } from '@/lib/datas'
import { mensagemDeErro } from '@/lib/utils'
import { limparNomeDaRegra } from '~/lib/auto-tag'
import { nomeSemMes } from '~/lib/contas-de-todo-mes'
import { chaveDoEstabelecimento } from '~/lib/estabelecimentos'
import type { LinhaClassificada } from '~/composables/useCaixaDeEntrada'
import { useTornarRecorrente } from '~/composables/useComprasRecorrentes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'
import { useSpaceStore } from '~/stores/space'

const props = defineProps<{
  linha: LinhaClassificada | null
  /** Já é esperada todo mês, por esta chave: confirmar atualiza. */
  existente: string | null
}>()

const emit = defineEmits<{ fechar: [] }>()

const store = useSpaceStore()
const tornar = useTornarRecorrente()
const { dinheiro } = useValoresOcultos()

const nome = ref('')
watch(() => props.linha, (linha) => {
  if (linha) nome.value = nomeSemMes(linha.compra?.descricao ?? '')
}, { immediate: true })

const espaco = computed(() => store.espacos.find(e => e.id === props.linha?.compra?.space_id)?.nome ?? null)
const podeSalvar = computed(() => !!props.linha?.compra && !!limparNomeDaRegra(nome.value) && !tornar.isPending.value)

async function salvar() {
  const linha = props.linha
  if (!linha?.compra || !podeSalvar.value) return
  const descricao = limparNomeDaRegra(nome.value)
  const atualiza = !!props.existente
  try {
    await tornar.mutateAsync({
      transacao: linha.id,
      chave: props.existente ?? chaveDoEstabelecimento(linha.descricao),
      descricao,
      valor: Number(linha.valor),
    })
    toast.success(atualiza ? `${descricao}: atualizada para as próximas.` : `${descricao}: a próxima entra sozinha.`)
    emit('fechar')
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para marcar que vem todo mês.'))
  }
}
</script>

<template>
  <Dialog :open="!!linha" @update:open="(v) => { if (!v) emit('fechar') }">
    <DialogContent v-if="linha" class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ existente ? 'Atualizar conta de todo mês' : 'Vem todo mês' }}</DialogTitle>
        <DialogDescription>{{ dinheiro(Number(linha.valor)) }} · {{ formatarDia(linha.data) }}</DialogDescription>
      </DialogHeader>

      <form id="recorrente-form" class="space-y-4" @submit.prevent="salvar">
        <div class="space-y-1.5">
          <Label for="recorrente-nome">Nome</Label>
          <Input id="recorrente-nome" v-model="nome" maxlength="80" />
        </div>
        <p class="text-sm text-muted-foreground">
          <template v-if="existente">
            Você já espera esta conta. Confirmar atualiza: as próximas passam a usar o valor, a categoria e a
            divisão desta compra<template v-if="espaco">, em {{ espaco }}</template>.
          </template>
          <template v-else>
            A próxima entra sozinha<template v-if="espaco"> em {{ espaco }}</template>, com a categoria e a divisão
            desta compra, até parar de vir.
          </template>
        </p>
      </form>

      <DialogFooter>
        <Button variant="ghost" @click="emit('fechar')">Cancelar</Button>
        <Button type="submit" form="recorrente-form" :disabled="!podeSalvar">
          {{ tornar.isPending.value ? 'Salvando…' : existente ? 'Atualizar' : 'Confirmar' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
