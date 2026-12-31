<script setup lang="ts">
/**
 * Dar um destino a um item da caixa de entrada.
 *
 * Um diálogo para os cinco destinos que pedem mais que um toque: Compartilhada,
 * Pessoal, Já lancei, Salário e Aporte em meta. "Ignorar" não passa por aqui —
 * é um toque só, na própria linha.
 *
 * Compartilhada oferece as três divisões rápidas (igual, só eu, só o outro). Um
 * rateio diferente se ajusta depois, editando a compra em Chico Moedas — a
 * caixa de entrada existe para classificar rápido, não para repetir o
 * formulário inteiro.
 *
 * Compartilhada e Pessoal abrem com a categoria SUGERIDA já preenchida
 * (`sugerirClassificacao`: o que a pessoa escolheu antes para o estabelecimento,
 * a marca conhecida ou a categoria da Pluggy) — preenchida, nunca salva: só o
 * Confirmar grava, e só ele cria a categoria se ela ainda não existir no espaço.
 * Confirmar também ensina a escolha (`aprender_classificacao`). "Vem todo mês"
 * ensina mais: as próximas cobranças entram sozinhas (`tornar_recorrente`).
 */
import { toast } from 'vue-sonner'
import { AlertTriangleIcon, SparklesIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatarDia, formatarMes, somarDias, somarMeses } from '@/lib/datas'
import { formatarDinheiro } from '@/lib/dinheiro'
import { mensagemDeErro } from '@/lib/utils'
import {
  avisoDeMesAcertado,
  candidatasJaLancei,
  competenciaDoSalario,
  participantesDaDivisao,
} from '~/lib/caixa-de-entrada'
import type { DivisaoRapida, ItemDaCaixa, ModoClassificacao } from '~/lib/caixa-de-entrada'
import { nomeSemMes, textoDaDivisao } from '~/lib/contas-de-todo-mes'
import { chaveDoEstabelecimento } from '~/lib/estabelecimentos'
import { recorrenteDaLinha } from '~/lib/recorrentes'
import { ROTULO_DESTINO_DA_REGRA, limparNomeDaRegra, nomeParaAprender, rotuloParaRegra, sugerirClassificacao } from '~/lib/auto-tag'
import { rateioIgual } from '~/types/orcamento'
import { useCategorias } from '~/composables/useOrcamento'
import {
  useAcertosDoEspaco,
  useClassificar,
  useComprasCandidatas,
  useMembrosDoEspaco,
  useMetasAtivas,
  useRegrasClassificacao,
} from '~/composables/useCaixaDeEntrada'
import { useComprasRecorrentes, useTornarRecorrente } from '~/composables/useComprasRecorrentes'
import { useMinhaRenda, useRendaRecebida } from '~/composables/useRenda'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useSpaceStore } from '~/stores/space'
import { useCaixinhas, useSalvarCaixinha } from '~/composables/useCaixinhas'
import { saldoDaCaixinha } from '~/lib/investimentos'
import { nomeDoBanco } from '~/lib/instituicoes'

const props = defineProps<{
  item: ItemDaCaixa | null
  modo: ModoClassificacao | null
  /** O banco da conta da transação — a caixinha criada aqui nasce com ele. */
  instituicao?: string | null
}>()

const emit = defineEmits<{ fechar: [] }>()

const store = useSpaceStore()
const usuarioId = useUsuarioId()
const classificar = useClassificar()
const tornarRecorrente = useTornarRecorrente()

const espacosDeCasal = computed(() => store.espacos.filter(e => e.tipo === 'casal'))
const espacoPessoal = computed(() => store.espacos.find(e => e.tipo === 'pessoal')?.id ?? null)

// ---- estado do formulário ----------------------------------------------------

const espacoCasal = ref<string | null>(null)
const descricao = ref('')
const categoria = ref('')
const divisao = ref<DivisaoRapida>('igual')
const compraEscolhida = ref<string | null>(null)
const competenciaSalario = ref('')
const metaEscolhida = ref<string | null>(null)
const caixinhaEscolhida = ref<string | null>(null)
/** A caixinha nova, criada ali mesmo: nome e de quem é (o pessoal ou um espaço de casal). */
const novaCaixinha = ref<{ nome: string, space_id: string } | null>(null)
/** A pessoa mexeu na categoria: a sugestão para de sobrescrever o campo. */
const categoriaTocada = ref(false)
/** A pessoa mexeu na descrição: o nome da regra para de sobrescrever o campo. */
const descricaoTocada = ref(false)
/** O que a pessoa respondeu em "Vem todo mês"; nulo enquanto não mexeu. */
const todoMesEscolhido = ref<boolean | null>(null)
/** A pessoa mexeu na divisão: o combinado da conta de todo mês para de sobrescrever. */
const divisaoTocada = ref(false)

const { data: renda } = useMinhaRenda()

watch(() => [props.item, props.modo] as const, ([item]) => {
  if (!item) return
  const ativo = store.espacoAtivo
  espacoCasal.value = ativo?.tipo === 'casal' ? ativo.id : (espacosDeCasal.value[0]?.id ?? null)
  // O nome de onde foi ("iFood"), não o texto cru do extrato ("IFD*IFOOD.COM
  // AGENCIA DE"): é o que aparece depois na lista de compras do espaço.
  descricao.value = sugestao.value?.nome ?? rotuloParaRegra(item.principal)
  descricaoTocada.value = false
  categoria.value = ''
  categoriaTocada.value = false
  divisao.value = 'igual'
  todoMesEscolhido.value = null
  divisaoTocada.value = false
  compraEscolhida.value = null
  metaEscolhida.value = null
  caixinhaEscolhida.value = null
  novaCaixinha.value = null
  competenciaSalario.value = competenciaDoSalario(item.principal.data, renda.value ?? null)
}, { immediate: true })

const espacoDestino = computed(() =>
  props.modo === 'casal' ? espacoCasal.value : props.modo === 'pessoal' ? espacoPessoal.value : null,
)

const { data: membros } = useMembrosDoEspaco(() => (props.modo === 'casal' ? espacoCasal.value : null))
const { data: acertos } = useAcertosDoEspaco(() => (props.modo === 'casal' ? espacoCasal.value : null))
const { data: categorias } = useCategorias(espacoDestino)
const { data: candidatasBrutas, isPending: buscandoCandidatas } = useComprasCandidatas(
  () => (props.modo === 'ja-lancei' && props.item ? props.item.plano : null),
)
const { data: metas } = useMetasAtivas()

/*
 * As caixinhas que a pessoa pode usar: as pessoais e as dos espaços de casal, sem
 * as arquivadas. A aplicação vai para uma; o resgate sai de uma (para pagar uma
 * conta, por exemplo) — a pessoa é quem diz.
 */
const { data: todasAsCaixinhas } = useCaixinhas()
const caixinhas = computed(() => (todasAsCaixinhas.value ?? []).filter(c => !c.arquivada))
const salvarCaixinha = useSalvarCaixinha()
const { data: regras } = useRegrasClassificacao()

// ---- vem todo mês --------------------------------------------------------------

const { data: recorrentes } = useComprasRecorrentes()
const chaveDaCobranca = computed(() => (props.item ? chaveDoEstabelecimento(props.item.principal.descricao) : ''))
/** Parcelada já tem as próximas no mês certo; sem chave, não há como reconhecer a próxima. */
const podeVirTodoMes = computed(() =>
  (props.modo === 'casal' || props.modo === 'pessoal')
  && props.item?.sentido === 'saida' && props.item.plano.parcelas === 1 && !!chaveDaCobranca.value,
)
const recorrente = computed(() => (props.item
  ? recorrenteDaLinha(props.item.principal, (recorrentes.value ?? []).filter(r => r.user_id === usuarioId.value))
  : null))
/**
 * É a deste mês (quase sempre com outro preço), e vai para a mesma gaveta: não uma
 * antiga, nem outra compra no mesmo lugar.
 */
const jaVemTodoMes = computed(() => {
  const r = recorrente.value
  const p = props.item?.principal
  return !!r && !!p && podeVirTodoMes.value && p.data >= somarDias(r.ultima_data, 20) && r.space_id === espacoDestino.value
})
/** O combinado, quando cabe nas três divisões rápidas. */
const divisaoCombinada = computed<DivisaoRapida | null>(() => {
  const partes = (recorrente.value?.divisao ?? []).filter(d => Number(d.peso) > 0)
  if (partes.length === 1) return partes[0]!.user_id === usuarioId.value ? 'so-eu' : 'so-outro'
  return partes.length === 2 && Number(partes[0]!.peso) === Number(partes[1]!.peso) ? 'igual' : null
})
/** 60/40 não cabe nas rápidas: vale o combinado até a pessoa escolher uma. */
const outroRateio = computed(() =>
  (props.modo === 'casal' && jaVemTodoMes.value && !divisaoCombinada.value && !divisaoTocada.value ? recorrente.value!.divisao : null))
const textoDoRateio = computed(() => (outroRateio.value
  ? textoDaDivisao(outroRateio.value, usuarioId.value, id => membros.value?.find(m => m.user_id === id)?.exibicao ?? 'Alguém')
  : null))
// Abre como o combinado: confirmar sem olhar não pode trocar quem paga.
watch([jaVemTodoMes, () => props.item], ([ja]) => {
  if (!ja) return
  if (!divisaoTocada.value && divisaoCombinada.value) divisao.value = divisaoCombinada.value
  if (!descricaoTocada.value) descricao.value = recorrente.value!.descricao
}, { immediate: true })
function escolherDivisao(d: DivisaoRapida) {
  divisao.value = d
  divisaoTocada.value = true
}
const vemTodoMes = computed({
  get: () => todoMesEscolhido.value ?? jaVemTodoMes.value,
  set: (v: boolean) => { todoMesEscolhido.value = v },
})

/*
 * A sugestão com as categorias do espaço de DESTINO: "Mercado" no pessoal e
 * "Supermercado" no casal são nomes diferentes para a mesma coisa. Só para
 * saída — Compartilhada e Pessoal são compras.
 */
const sugestao = computed(() => {
  const item = props.item
  if (!item || item.sentido !== 'saida') return null
  return sugerirClassificacao(item.principal, regras.value ?? [], categorias.value ?? [])
})

/*
 * Preenche (e repreenche quando as categorias ou as regras chegam do banco),
 * até a pessoa digitar no campo.
 */
watch([sugestao, () => props.modo], ([s, modo]) => {
  if (categoriaTocada.value || (modo !== 'casal' && modo !== 'pessoal')) return
  categoria.value = s?.categoriaNome ?? ''
}, { immediate: true })

/*
 * O nome que a pessoa deu ao estabelecimento ("Frigo Life") vem no lugar do que
 * o app deduz — também quando as regras chegam depois de o diálogo abrir.
 */
watch(sugestao, (s) => {
  if (descricaoTocada.value || !props.item) return
  descricao.value = jaVemTodoMes.value ? recorrente.value!.descricao : s?.nome ?? rotuloParaRegra(props.item.principal)
}, { immediate: true })

/** A descrição vai virar o nome do estabelecimento nas próximas (ou deixar de ser). */
const avisoDoNome = computed(() => {
  const item = props.item
  if (!item || item.sentido !== 'saida' || !descricaoTocada.value) return null
  const novo = nomeParaAprender(descricao.value, rotuloParaRegra(item.principal))
  const atual = sugestao.value?.nome ?? ''
  if (novo === atual) return null
  return novo
    ? `As próximas compras deste estabelecimento chegam como “${novo}”.`
    : 'As próximas compras deste estabelecimento voltam a chegar com o nome do app.'
})

/** A categoria preenchida ainda não existe no espaço: Confirmar vai criá-la. */
const categoriaNova = computed(() => {
  const nome = categoria.value.trim().toLowerCase()
  return !!nome && !!categorias.value && !categorias.value.some(c => c.nome.trim().toLowerCase() === nome)
})

/** A regra diz outro destino ("da última vez foi Pessoal") — aviso, a pessoa decide. */
const destinoDiferente = computed(() => {
  const d = sugestao.value?.destino
  return d && d !== props.modo ? ROTULO_DESTINO_DA_REGRA[d] : null
})

const outro = computed(() => membros.value?.find(m => m.user_id !== usuarioId.value) ?? null)

const candidatas = computed(() =>
  props.item ? candidatasJaLancei(props.item.plano, candidatasBrutas.value ?? []) : [],
)

/* Uma só candidata (o caso comum) já vem marcada: sobra só confirmar. O mesmo para meta. */
watch([candidatas, () => props.item, () => props.modo], ([lista]) => {
  if (lista.length === 1 && !compraEscolhida.value) compraEscolhida.value = lista[0]!.id
}, { immediate: true })
watch([() => metas.value, () => props.item, () => props.modo], ([lista]) => {
  if (props.modo === 'meta' && lista?.length === 1 && !metaEscolhida.value) metaEscolhida.value = lista[0]!.id
}, { immediate: true })

/*
 * O salário do mês já marcado: confirmar troca a marcação pelo crédito do extrato
 * (é upsert). Antes trocava em silêncio — agora a tela diz o que vai acontecer.
 */
const { data: salarioJaMarcado } = useRendaRecebida(() => (props.modo === 'salario' ? competenciaSalario.value : ''))

const nomeDoEspaco = (id: string) => store.espacos.find(e => e.id === id)?.nome ?? 'Espaço'

const aviso = computed(() =>
  props.modo === 'casal' && props.item ? avisoDeMesAcertado(props.item.plano, acertos.value ?? []) : null,
)

const titulo = computed(() => ({
  'casal': 'Compra compartilhada',
  'pessoal': 'Compra pessoal',
  'ja-lancei': 'Já lancei esta compra',
  'salario': 'Salário recebido',
  'meta': props.item?.sentido === 'entrada' ? 'Resgate de meta' : 'Aporte em meta',
  'investimento': props.item?.sentido === 'entrada' ? 'Resgate de investimento' : 'Aplicação em investimento',
} as const)[props.modo ?? 'casal'])

// ---- salvar --------------------------------------------------------------------

const podeSalvar = computed(() => {
  if (!props.item || classificar.isPending.value || tornarRecorrente.isPending.value) return false
  switch (props.modo) {
    case 'casal': return !!espacoCasal.value && !!descricao.value.trim() && !!membros.value?.length
    case 'pessoal': return !!espacoPessoal.value && !!descricao.value.trim()
    case 'ja-lancei': return !!compraEscolhida.value
    case 'salario': return !!competenciaSalario.value
    case 'meta': return !!metaEscolhida.value
    case 'investimento': return novaCaixinha.value ? !!novaCaixinha.value.nome.trim() : !!caixinhaEscolhida.value
    default: return false
  }
})

async function salvar() {
  const item = props.item
  if (!item || !podeSalvar.value || !usuarioId.value) return
  const eu = usuarioId.value

  try {
    switch (props.modo) {
      case 'casal':
      case 'pessoal': {
        const casal = props.modo === 'casal'
        const space = casal ? espacoCasal.value! : espacoPessoal.value!
        const todoMes = podeVirTodoMes.value && vemTodoMes.value
          ? { transacao: item.principal.id, chave: recorrente.value?.chave ?? chaveDaCobranca.value, descricao: nomeSemMes(descricao.value) || limparNomeDaRegra(descricao.value), valor: Number(item.principal.valor) }
          : null
        await classificar.mutateAsync({
          tipo: 'compra',
          transacao: item.principal.id,
          space,
          descricao: descricao.value.trim(),
          plano: item.plano,
          participantes: outroRateio.value
            ? outroRateio.value.map(d => ({ user_id: d.user_id, peso: Number(d.peso), informado_como: 'percentual' as const }))
            : casal
            ? participantesDaDivisao(divisao.value, eu, (membros.value ?? []).map(m => m.user_id))
            : rateioIgual([eu]),
          categoria: categoria.value.trim() || null,
          aprender: item.sentido === 'saida'
            ? {
                chave: sugestao.value?.chave ?? chaveDoEstabelecimento(item.principal.descricao),
                rotulo: rotuloParaRegra(item.principal),
                destino: casal ? 'casal' : 'pessoal',
                categoria: categoria.value.trim() || null,
                // Só a descrição digitada ensina o nome: sem toque, a regra fica como está
                // (as regras podem nem ter chegado do banco quando a pessoa confirma).
                ...(descricaoTocada.value ? { nome: nomeParaAprender(descricao.value, rotuloParaRegra(item.principal)) } : {}),
              }
            : undefined,
        })
        toast.success(casal ? `Lançada em ${nomeDoEspaco(space)}.` : 'Lançada nos seus gastos pessoais.')
        if (todoMes) {
          // A compra já foi lançada: falhar aqui não pode parecer que ela falhou.
          try {
            await tornarRecorrente.mutateAsync(todoMes)
          }
          catch (e) {
            toast.error('A compra foi lançada, mas não deu para marcar que vem todo mês. Tente de novo em “Classificadas nos últimos 30 dias”.', {
              description: mensagemDeErro(e, 'Tente de novo daqui a pouco.'),
            })
          }
        }
        break
      }
      case 'ja-lancei':
        await classificar.mutateAsync({ tipo: 'vincular', transacao: item.principal.id, compra: compraEscolhida.value! })
        toast.success('Vinculada à compra que você já tinha lançado.')
        break
      case 'salario':
        await classificar.mutateAsync({ tipo: 'renda', transacao: item.principal.id, competencia: competenciaSalario.value })
        toast.success(`Salário de ${formatarMes(competenciaSalario.value)} marcado como recebido.`)
        break
      case 'meta':
        await classificar.mutateAsync({ tipo: 'aporte', transacao: item.principal.id, meta: metaEscolhida.value! })
        toast.success(item.sentido === 'entrada' ? 'Resgate registrado na meta.' : 'Aporte registrado na meta.')
        break
      case 'investimento': {
        // A caixinha nova nasce com o banco da conta de onde a transação veio.
        if (novaCaixinha.value) {
          caixinhaEscolhida.value = await salvarCaixinha.mutateAsync({
            space_id: novaCaixinha.value.space_id,
            nome: novaCaixinha.value.nome,
            instituicao: props.instituicao ?? null,
            meta_id: null,
          })
          // Já criada: se o passo seguinte falhar, tentar de novo usa esta, e não cria outra.
          novaCaixinha.value = null
        }
        const caixinha = caixinhaEscolhida.value!
        await classificar.mutateAsync({ tipo: 'investimento', transacao: item.principal.id, caixinha })
        toast.success(item.sentido === 'entrada' ? 'Resgate registrado na caixinha.' : 'Aplicação registrada na caixinha.')
        break
      }
    }
    emit('fechar')
  }
  catch (e) {
    toast.error(mensagemDeErro(e, 'Não deu para classificar.'))
  }
}
</script>

<template>
  <Dialog :open="!!item && !!modo" @update:open="(v) => { if (!v) emit('fechar') }">
    <DialogContent v-if="item && modo" class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ titulo }}</DialogTitle>
        <DialogDescription>
          {{ item.principal.descricao }} · {{ formatarDia(item.principal.data) }} ·
          {{ formatarDinheiro(Number(item.principal.valor)) }}
        </DialogDescription>
      </DialogHeader>

      <!-- Compartilhada / Pessoal -->
      <div v-if="modo === 'casal' || modo === 'pessoal'" class="space-y-4">
        <div v-if="modo === 'casal' && espacosDeCasal.length > 1" class="space-y-1.5">
          <Label for="caixa-espaco">Espaço</Label>
          <select id="caixa-espaco" v-model="espacoCasal" class="h-9 w-full rounded-md border bg-background px-2 text-sm">
            <option v-for="e in espacosDeCasal" :key="e.id" :value="e.id">{{ e.nome }}</option>
          </select>
        </div>
        <p v-else-if="modo === 'casal' && !espacosDeCasal.length" class="text-sm text-destructive">
          Você ainda não está em nenhum espaço de casal.
        </p>

        <div class="space-y-1.5">
          <Label for="caixa-descricao">Descrição</Label>
          <Input id="caixa-descricao" v-model="descricao" @input="descricaoTocada = true" />
          <p v-if="avisoDoNome" class="text-xs text-muted-foreground">{{ avisoDoNome }}</p>
        </div>

        <div class="space-y-1.5">
          <Label for="caixa-categoria">Categoria <span class="font-normal text-muted-foreground">(opcional)</span></Label>
          <Input
            id="caixa-categoria"
            v-model="categoria"
            list="caixa-categorias"
            placeholder="Mercado, Casa…"
            @input="categoriaTocada = true"
          />
          <datalist id="caixa-categorias">
            <option v-for="c in categorias ?? []" :key="c.id" :value="c.nome" />
          </datalist>
          <p
            v-if="sugestao && !categoriaTocada && categoria === (sugestao.categoriaNome ?? '')"
            class="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <SparklesIcon class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Sugestão: {{ sugestao.motivo }}<template v-if="categoriaNova"> · a categoria é criada ao confirmar</template>.
            </span>
          </p>
          <p v-else-if="categoriaNova" class="text-xs text-muted-foreground">
            Categoria nova — é criada ao confirmar.
          </p>
        </div>

        <p v-if="destinoDiferente" class="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          <template v-if="sugestao?.destino === 'ignorar'">Da última vez, você ignorou este estabelecimento.</template>
          <template v-else>Da última vez, este estabelecimento foi para <strong>{{ destinoDiferente }}</strong>.</template>
        </p>

        <fieldset v-if="modo === 'casal'" class="space-y-1.5">
          <legend class="text-sm font-medium">Quem deve</legend>
          <div class="flex flex-wrap gap-2 text-sm">
            <label class="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5">
              <input :checked="!outroRateio && divisao === 'igual'" type="radio" name="caixa-divisao" class="accent-primary" @change="escolherDivisao('igual')"> Metade cada
            </label>
            <label class="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5">
              <input :checked="!outroRateio && divisao === 'so-eu'" type="radio" name="caixa-divisao" class="accent-primary" @change="escolherDivisao('so-eu')"> Só eu
            </label>
            <label v-if="outro" class="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5">
              <input :checked="!outroRateio && divisao === 'so-outro'" type="radio" name="caixa-divisao" class="accent-primary" @change="escolherDivisao('so-outro')"> Só {{ outro.exibicao }}
            </label>
          </div>
          <p v-if="textoDoRateio" class="text-xs text-muted-foreground">Como combinado: {{ textoDoRateio }}. Escolha acima para mudar.</p>
          <p v-else class="text-xs text-muted-foreground">Outro rateio se ajusta depois, editando a compra.</p>
        </fieldset>

        <label v-if="podeVirTodoMes" class="flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2">
          <input v-model="vemTodoMes" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-primary">
          <span class="min-w-0 text-sm">
            <span class="font-medium">Vem todo mês</span>
            <span class="block text-xs text-muted-foreground">
              <template v-if="jaVemTodoMes">Você já espera esta conta. Marcado, as próximas seguem o valor e a divisão desta.</template>
              <template v-else>A próxima entra sozinha, com esta divisão, até parar de vir.</template>
            </span>
          </span>
        </label>

        <p v-if="item.plano.parcelas > 1" class="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Compra de {{ formatarDinheiro(item.plano.valor_total) }} em {{ item.plano.parcelas }}x, a partir de
          {{ formatarMes(item.plano.competencia_inicial) }}.
          <template v-if="item.plano.recuo_meses">
            A primeira parcela que chegou do banco é a {{ item.plano.recuo_meses + 1 }}ª, então a compra começa
            {{ item.plano.recuo_meses === 1 ? '1 mês' : `${item.plano.recuo_meses} meses` }} antes — uma linha só, como
            se tivesse sido lançada no dia.
          </template>
        </p>

        <p v-if="aviso" class="flex gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangleIcon class="mt-0.5 size-3.5 shrink-0" />
          {{ aviso }}
        </p>
      </div>

      <!-- Já lancei -->
      <div v-else-if="modo === 'ja-lancei'" class="space-y-2">
        <p v-if="buscandoCandidatas" class="text-sm text-muted-foreground">Procurando…</p>
        <p v-else-if="!candidatas.length" class="text-sm text-muted-foreground">
          Nenhuma compra de {{ formatarDinheiro(item.plano.valor_total) }} lançada perto de
          {{ formatarDia(item.plano.data_compra) }}.
        </p>
        <label
          v-for="c in candidatas"
          :key="c.id"
          class="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm"
        >
          <input
            v-model="compraEscolhida"
            type="radio"
            :value="c.id"
            class="accent-primary"
            :aria-label="`${c.descricao}, ${nomeDoEspaco(c.space_id)}, ${formatarDia(c.data_compra)}`"
          >
          <span class="min-w-0 flex-1 truncate">{{ c.descricao }}</span>
          <span class="text-xs text-muted-foreground">{{ nomeDoEspaco(c.space_id) }} · {{ formatarDia(c.data_compra) }}</span>
        </label>
      </div>

      <!-- Salário -->
      <div v-else-if="modo === 'salario'" class="space-y-2 text-sm">
        <div class="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
          <Button variant="ghost" size="sm" @click="competenciaSalario = somarMeses(competenciaSalario, -1)">‹</Button>
          <span class="font-medium">Salário de {{ formatarMes(competenciaSalario) }}</span>
          <Button variant="ghost" size="sm" @click="competenciaSalario = somarMeses(competenciaSalario, 1)">›</Button>
        </div>
        <p class="text-xs text-muted-foreground">
          <template v-if="renda">O mês sai da data prevista do seu salário; ajuste se o crédito for de outro.</template>
          <template v-else>Sem salário cadastrado em Espaços, o mês é o do crédito.</template>
        </p>
        <p
          v-if="salarioJaMarcado && salarioJaMarcado.transacao_id !== item.principal.id"
          class="flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangleIcon class="mt-0.5 size-3.5 shrink-0" />
          <span>
            {{ formatarMes(competenciaSalario) }} já estava marcado como recebido
            ({{ formatarDinheiro(salarioJaMarcado.valor) }} em {{ formatarDia(salarioJaMarcado.recebido_em) }}).
            Confirmar troca essa marcação por este crédito do extrato.
          </span>
        </p>
      </div>

      <!-- Meta -->
      <div v-else-if="modo === 'meta'" class="space-y-2">
        <p v-if="!metas?.length" class="text-sm text-muted-foreground">Nenhuma meta ativa em Objetivos.</p>
        <label
          v-for="m in metas"
          :key="m.id"
          class="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm"
        >
          <input v-model="metaEscolhida" type="radio" :value="m.id" class="accent-primary" :aria-label="m.titulo">
          <span class="min-w-0 flex-1 truncate">{{ m.titulo }}</span>
          <span class="text-xs text-muted-foreground">{{ nomeDoEspaco(m.space_id) }}</span>
        </label>
        <p class="text-xs text-muted-foreground">
          A meta é uma reserva no app: isto registra que
          {{ formatarDinheiro(Number(item.principal.valor)) }} {{ item.sentido === 'entrada' ? 'saiu da' : 'foi para a' }} meta.
        </p>
      </div>

      <!-- Investimento: qual caixinha -->
      <div v-else-if="modo === 'investimento'" class="space-y-2">
        <template v-if="!novaCaixinha">
          <p v-if="!caixinhas.length" class="text-sm text-muted-foreground">Você ainda não tem caixinhas — crie a primeira abaixo.</p>
          <label
            v-for="c in caixinhas"
            :key="c.id"
            class="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm"
          >
            <input v-model="caixinhaEscolhida" type="radio" :value="c.id" class="accent-primary" :aria-label="c.nome">
            <SeloDoBanco v-if="c.instituicao" :banco="nomeDoBanco({ instituicao: c.instituicao })" tamanho="xs" />
            <span class="min-w-0 flex-1">
              <span class="block truncate">{{ c.nome }}</span>
              <span class="block truncate text-xs text-muted-foreground">
                {{ nomeDoEspaco(c.space_id) }}<template v-if="c.meta"> · meta {{ c.meta.titulo }}</template>
              </span>
            </span>
            <span class="text-xs tabular-nums text-muted-foreground">{{ formatarDinheiro(saldoDaCaixinha(c)) }}</span>
          </label>
          <button
            type="button"
            class="w-full rounded-md border border-dashed px-3 py-2 text-left text-sm font-medium text-primary hover:bg-primary/10"
            @click="novaCaixinha = { nome: '', space_id: espacoPessoal ?? store.espacos[0]!.id }"
          >
            + Nova caixinha
          </button>
        </template>
        <div v-else class="space-y-3 rounded-md border p-3">
          <div class="space-y-1.5">
            <Label for="caixinha-nome">Nome da caixinha</Label>
            <Input id="caixinha-nome" v-model="novaCaixinha.nome" maxlength="60" placeholder="Reserva de emergência" />
          </div>
          <div class="space-y-1.5">
            <Label for="caixinha-espaco">De quem é</Label>
            <select id="caixinha-espaco" v-model="novaCaixinha.space_id" class="h-9 w-full rounded-md border bg-background px-2 text-sm">
              <option v-for="e in store.espacos" :key="e.id" :value="e.id">{{ e.tipo === 'pessoal' ? 'Pessoal (só sua)' : `Compartilhada com ${e.nome}` }}</option>
            </select>
          </div>
          <button type="button" class="text-xs text-muted-foreground underline" @click="novaCaixinha = null">Escolher uma que já existe</button>
        </div>
        <p class="text-xs text-muted-foreground">
          {{ formatarDinheiro(Number(item.principal.valor)) }}
          {{ item.sentido === 'entrada' ? 'saiu da caixinha' : 'foi para a caixinha' }}. Se ela alimenta uma meta,
          {{ item.sentido === 'entrada' ? 'sai da meta também' : 'entra como aporte na meta também' }}.
          A meta e o banco da caixinha se ajustam em Planejamento.
        </p>
      </div>

      <DialogFooter>
        <Button variant="ghost" @click="emit('fechar')">Cancelar</Button>
        <Button :disabled="!podeSalvar" @click="salvar">
          {{ classificar.isPending.value || tornarRecorrente.isPending.value ? 'Salvando…' : 'Confirmar' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
