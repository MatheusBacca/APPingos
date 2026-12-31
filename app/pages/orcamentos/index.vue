<script setup lang="ts">
/**
 * Orçamentos — o mês vai bem ou mal, como deve fechar e o que ainda cabe nele.
 *
 * A tela responde nessa ordem: o selo e a projeção, os meses e os dias do escolhido;
 * ao lado, as faturas. Tudo em duas visões que nunca se somam, "Meu mês" e a do
 * casal, e tudo da conta única (`~/lib/conta-do-mes`), a mesma do Planejamento, de
 * Chico Moedas e do aviso. Ver docs/plano-nova-tela-orcamentos.md.
 *
 * A visão do casal usa só dado do espaço: fatura, salário e extrato são da pessoa,
 * e somem dela.
 */
import { useLocalStorage } from '@vueuse/core'
import { ChevronLeftIcon, ChevronRightIcon, CircleHelpIcon, HandCoinsIcon, PieChartIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'vue-sonner'
import { formatarMes, primeiroDoMes, somarMeses } from '@/lib/datas'
import { dataPrevistaDoSalario } from '@/lib/salario'
import { diaDaPrevista, marcasDaConta, marcasDasFaturas } from '~/lib/calendario-do-mes'
import type { MarcaDoDia } from '~/lib/calendario-do-mes'
import { minhaFaturaDoMes } from '~/lib/cartoes'
import { criarConta, fatiasDaConta, parcelaPrevista, seloDoMes, SELO_ROTULO, sobraDoMes } from '~/lib/conta-do-mes'
import { mesNaUrl } from '~/lib/painel-orcamentos'
import { CLASSE_BARRA, CLASSE_BARRA_SEM_CATEGORIA } from '~/types/orcamento'
import type { CorCategoria } from '~/types/database.types'
import { ESTADOS_ABERTOS } from '~/types/interesse'
import type { Simulacao } from '~/components/SimularInteresses.vue'
import { useAcertoDoCasal } from '~/composables/useAcertoDoCasal'
import { useCartoes } from '~/composables/useCartoes'
import { useCorrigirFixa } from '~/composables/useComprasPrevistas'
import { useGastosPessoais } from '~/composables/useGastosPessoais'
import { useTodosOsInteresses } from '~/composables/useInteresses'
import { useMembros } from '~/composables/useMembros'
import { useMesDeOrcamentos } from '~/composables/useMesDeOrcamentos'
import { useCategorias } from '~/composables/useOrcamento'
import { useProjecoesDoMes } from '~/composables/useProjecoesDoMes'
import { useValoresOcultos } from '~/composables/useValoresOcultos'
import { useSpaceStore } from '~/stores/space'

// Tela de dado: ocupa a largura inteira no computador (ver layouts/default.vue).
definePageMeta({ larguraAmpla: true })

useHead({ title: 'Orçamentos · APPingos' })

const { dinheiro } = useValoresOcultos()

/*
 * O mês é o do módulo inteiro (`useMesDeOrcamentos`): o detalhe abre no mês do
 * painel e, mudado lá, volta aqui no mesmo mês. Sem gravar na URL: o voltar do
 * navegador traria o `?mes=` antigo de volta por cima do mês escolhido depois.
 */
const competencia = useMesDeOrcamentos({ sincronizarUrl: false })

// Lido o `?mes=` de um link, ele sai da URL pelo mesmo motivo.
const route = useRoute()
if (route.query.mes !== undefined) {
  const { mes: _, ...resto } = route.query
  useRouter().replace({ query: resto })
}

const comMes = (caminho: string) => `${caminho}?mes=${mesNaUrl(competencia.value)}`

const {
  conta,
  erro: erroNasReguas,
  rendaAtual,
  carregandoPlanos,
  carregandoContribuicoes,
  minhaRegua,
  reguaDoCasal,
  meuSelo,
  seloDoCasal,
  salario,
  rendaDoMes,
  meusAportes,
} = useProjecoesDoMes(competencia)
const { contaMinha, contaDoCasal, meuGasto, gastoDoCasal, espacoDoCasal, corrente, hoje } = conta
const { data: cartoes, isPending: carregandoCartoes, isError: erroNosCartoes } = useCartoes()

// ---- A visão -------------------------------------------------------------------

/** Lembrada no aparelho: quem acompanha o casal quer abrir sempre nele. */
const preferencia = useLocalStorage<'meu' | 'casal'>('appingos:orcamentos:visao', 'meu')
const visao = computed(() => (espacoDoCasal.value ? preferencia.value : 'meu'))
const ehCasal = computed(() => visao.value === 'casal' && !!gastoDoCasal.value)

/**
 * O que se está experimentando com um interesse, fora da conta até gravar. Se ele já
 * está previsto, a previsão sai da conta enquanto isso: contar as duas dobraria.
 */
const simulacao = ref<Simulacao | null>(null)
watch(visao, () => { simulacao.value = null })
watch(() => simulacao.value?.competencia, (m) => { if (m) competencia.value = m })

const contaNormal = computed(() => (ehCasal.value ? contaDoCasal.value! : contaMinha.value))
const contaSemAPrevisao = computed(() => {
  const id = simulacao.value?.previsaoId
  if (!id) return contaNormal.value
  return criarConta({ ...conta.dados.value, previstas: conta.dados.value.previstas?.filter(p => p.id !== id) }, contaNormal.value.visao)
})
/** Só abrir o interesse não muda o mês: a previsão dele sai quando outro mês é escolhido no lugar. */
const contaDaVisao = computed(() => (simulacao.value?.competencia ? contaSemAPrevisao.value : contaNormal.value))
const mes = computed(() => contaDaVisao.value.mes(competencia.value))

function pesoSimulado(m: string): number {
  const s = simulacao.value
  return s?.competencia ? Math.round(parcelaPrevista({ ...s, competencia: s.competencia }, m) * s.fracao * 100) / 100 : 0
}
const simuladoNoMes = computed(() => pesoSimulado(competencia.value))
const projecao = computed(() => mes.value.projecao + simuladoNoMes.value)
const regua = computed(() => (ehCasal.value ? reguaDoCasal.value : minhaRegua.value))

const carregando = computed(() =>
  conta.carregando.value || (!ehCasal.value && carregandoCartoes.value) || carregandoPlanos.value || rendaAtual.isPending.value || (!!espacoDoCasal.value && carregandoContribuicoes.value))

/** O selo da outra visão, numa linha: ninguém precisa trocar para saber se está tudo bem lá. */
const outraVisao = computed(() => {
  if (!espacoDoCasal.value || !gastoDoCasal.value) return null
  return ehCasal.value
    ? { nome: 'Meu mês', selo: meuSelo.value, projecao: meuGasto.value.projecao, ir: 'meu' as const }
    : { nome: espacoDoCasal.value.nome, selo: seloDoCasal.value, projecao: gastoDoCasal.value.projecao, ir: 'casal' as const }
})

const selo = computed(() => seloDoMes(projecao.value, regua.value.valor))

/** O que espera destino dentro do número do topo: o da fatura ou, sem ela, o do mês. */
const naCaixa = computed(() => {
  const de = (comFatura.value && mes.value.fatura) || mes.value
  return { valor: de.naCaixa, quantos: de.quantosNaCaixa, fora: Math.round((mes.value.naCaixa - de.naCaixa) * 100) / 100 }
})

const sobra = computed(() => {
  const fechado = mes.value.situacao === 'fechado'
  if (ehCasal.value) {
    const total = regua.value.origem === 'contribuicoes' ? regua.value.valor : null
    return {
      rotulo: fechado ? 'Sobrou das contribuições' : 'Deve sobrar das contribuições',
      valor: sobraDoMes(total, projecao.value, 0),
      detalhe: total ? `de ${dinheiro(total)} combinados` : erroNasReguas.value ? 'não deu para carregar agora' : 'combinem no Planejamento quanto cada um põe',
    }
  }
  return {
    rotulo: fechado ? 'Sobrou do salário' : 'Deve sobrar do salário',
    valor: sobraDoMes(salario.value, projecao.value, meusAportes.value),
    detalhe: salario.value
      ? `de ${dinheiro(salario.value)}${comFatura.value ? ', tirando a fatura e o que é fora do cartão' : ''}${meusAportes.value > 0 ? `, com ${dinheiro(meusAportes.value)} guardados` : ''}`
      : erroNasReguas.value ? 'não deu para carregar agora' : 'cadastre o salário no Planejamento',
  }
})

// ---- Faturas ---------------------------------------------------------------------

const nomeDoCartao = (c: { apelido: string | null, banco: string, nome: string }) => c.apelido || c.banco || c.nome

const faturas = computed(() => (cartoes.value?.resumos ?? []).flatMap((r) => {
  const daqui = minhaFaturaDoMes({
    competencia: competencia.value,
    contaId: r.cartao.id,
    ciclo: r.ciclo,
    fechadas: r.faturas,
    lancamentos: cartoes.value?.lancamentos ?? [],
    hoje,
  }, mes.value.fatura?.porCartao.get(r.cartao.id))
  return daqui ? [{ id: r.cartao.id, nome: nomeDoCartao(r.cartao), banco: r.cartao.banco, ...daqui }] : []
}).sort((a, b) => (b.minha ?? 0) - (a.minha ?? 0) || (b.fatura.total ?? 0) - (a.fatura.total ?? 0)))

/** "Meu mês" mostra a fatura no topo; sem cartão nenhum não há fatura, e vale o gasto do mês. */
const comFatura = computed(() => !ehCasal.value
  && (!!cartoes.value?.resumos.length || conta.dados.value.itens.some(i => i.cartaoId)))
const faturaNoTopo = computed(() => (comFatura.value
  ? {
      fechaEm: faturas.value.filter(f => f.fatura.estado === 'aberta').map(f => f.fatura.fechamento ?? '').sort().at(-1) ?? null,
      vencimentos: [...new Set(faturas.value.flatMap(f => f.fatura.vencimento ?? []))].sort(),
    }
  : null))

// ---- Calendário --------------------------------------------------------------------

const marcas = computed<MarcaDoDia[]>(() => {
  const s = simulacao.value
  const daConta = marcasDaConta(mes.value, hoje)
  if (s?.competencia && simuladoNoMes.value) {
    daConta.push({
      chave: 'simulando',
      tipo: 'simulando',
      data: diaDaPrevista({ competencia: s.competencia, data: s.data }, competencia.value, hoje),
      titulo: s.descricao,
      valor: simuladoNoMes.value,
    })
  }
  if (ehCasal.value) return daConta
  const renda = rendaDoMes.value
  return [
    ...daConta,
    ...marcasDasFaturas(competencia.value, (cartoes.value?.resumos ?? []).map(r => ({
      id: r.cartao.id, nome: nomeDoCartao(r.cartao), ciclo: r.ciclo, faturaAberta: r.faturaAberta, faturas: r.faturas,
    }))),
    ...(renda
      ? [{
          chave: 'salario',
          tipo: 'salario' as const,
          data: dataPrevistaDoSalario(competencia.value, renda.recebimento_tipo, renda.recebimento_dia),
          titulo: 'Salário',
          valor: renda.valor_liquido,
        }]
      : []),
  ]
})

// ---- Mês a mês ---------------------------------------------------------------------

/** Três meses fechados, o de agora e oito à frente: cobre um parcelamento comum. */
const meses = computed(() =>
  Array.from({ length: 12 }, (_, i) => contaDaVisao.value.mes(somarMeses(corrente, i - 3))))

const simulando = computed(() => new Map([...meses.value.map(m => m.competencia), competencia.value].map(m => [m, pesoSimulado(m)])))

// ---- Interesses --------------------------------------------------------------------

const store = useSpaceStore()
const { data: todosOsInteresses, isPending: carregandoInteresses, isError: erroNosInteresses } = useTodosOsInteresses()

/**
 * Só os dos meus espaços: o que outra pessoa compartilhou da gaveta dela, só ela prevê.
 * O arquivado, ou o que virou meta, continua aqui enquanto tiver previsão: ela pesa
 * nos meses, e é por esta lista que se remove ou se muda.
 */
const interesses = computed(() => {
  const previstos = new Set(conta.previsoes.value.map(p => p.interesse_id))
  const espacos = new Set(ehCasal.value ? [espacoDoCasal.value!.id] : store.espacos.map(e => e.id))
  return (todosOsInteresses.value ?? []).filter(i => espacos.has(i.space_id) && (ESTADOS_ABERTOS.includes(i.estado) || previstos.has(i.id)))
})
const mesesParaComprar = computed(() => meses.value.filter(m => m.situacao !== 'fechado').map(m => m.competencia))
const fracaoDe = (spaceId: string) => (ehCasal.value ? 1 : conta.fracaoNoEspaco(spaceId))
const nomeDoEspaco = (spaceId: string) =>
  (ehCasal.value || spaceId === conta.espacoPessoalId.value ? null : store.espacos.find(e => e.id === spaceId)?.nome ?? null)
const cartoesParaComprar = computed(() =>
  (ehCasal.value ? [] : cartoes.value?.resumos ?? []).map(r => ({ nome: nomeDoCartao(r.cartao), ciclo: r.ciclo })))

/** Outro mês para uma previsão que não aconteceu: abre o interesse no cartão dele. */
const cartaoDeInteresses = useTemplateRef<{ abrirInteresse: (id: string) => void, $el: HTMLElement }>('cartaoDeInteresses')
function remarcar(interesseId: string) {
  cartaoDeInteresses.value?.abrirInteresse(interesseId)
  cartaoDeInteresses.value?.$el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// ---- Contas fixas --------------------------------------------------------------------

const corrigirFixa = useCorrigirFixa()

async function naoEhFixa(f: { spaceId: string | null, assinatura: string, descricao: string }) {
  if (!f.spaceId) return
  const alvo = { spaceId: f.spaceId, assinatura: f.assinatura, descricao: f.descricao }
  try {
    await corrigirFixa.mutateAsync(alvo)
    toast.success(`${f.descricao} não conta mais como conta fixa.`, {
      action: { label: 'Desfazer', onClick: () => corrigirFixa.mutate({ ...alvo, desfazer: true }) },
    })
  }
  catch {
    toast.error('Não deu para corrigir agora. Tente de novo.')
  }
}

// ---- Acerto e categorias -------------------------------------------------------------

const { acerto, carregando: carregandoAcerto, erro: erroNoAcerto } = useAcertoDoCasal(competencia, espacoDoCasal)
const fatias = computed(() => fatiasDaConta(mes.value.itens))
const classeDaFatia = (cor: string | null) => (cor ? CLASSE_BARRA[cor as CorCategoria] : CLASSE_BARRA_SEM_CATEGORIA)

// ---- Nova compra ---------------------------------------------------------------------

const { data: membros } = useMembros()
const { espacoPessoalId } = useGastosPessoais()
const { data: categorias } = useCategorias()
const { data: categoriasPessoais } = useCategorias(espacoPessoalId)
const dialogoDaCompra = ref(false)
const comoFunciona = ref(false)
</script>

<template>
  <div class="@container space-y-4">
    <header class="flex flex-wrap items-center gap-x-4 gap-y-3">
      <h1 class="flex-1 text-2xl font-semibold tracking-tight">Orçamentos</h1>
      <div class="flex flex-wrap items-center gap-2">
        <BotaoOlho />
        <Button variant="outline" class="gap-1.5" @click="comoFunciona = true">
          <CircleHelpIcon class="size-4" />
          Como funciona
        </Button>
        <Button class="hidden gap-1.5 md:inline-flex" @click="dialogoDaCompra = true">
          <PlusIcon class="size-4" />
          Nova compra
        </Button>
      </div>
    </header>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div class="flex items-center gap-1 rounded-lg border bg-card p-1">
        <Button variant="ghost" size="icon" aria-label="Mês anterior" @click="competencia = somarMeses(competencia, -1)">
          <ChevronLeftIcon class="size-4" />
        </Button>
        <span class="min-w-36 text-center text-sm font-medium">{{ formatarMes(competencia) }}</span>
        <Button variant="ghost" size="icon" aria-label="Próximo mês" @click="competencia = somarMeses(competencia, 1)">
          <ChevronRightIcon class="size-4" />
        </Button>
        <button
          v-if="competencia !== corrente"
          type="button"
          class="mr-1 rounded-full border px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          @click="competencia = primeiroDoMes(hoje)"
        >
          Hoje
        </button>
      </div>

      <div v-if="espacoDoCasal" class="flex rounded-lg border bg-card p-1" role="group" aria-label="De quem é o mês">
        <button
          v-for="o in [{ valor: 'meu' as const, rotulo: 'Meu mês' }, { valor: 'casal' as const, rotulo: 'Casal' }]"
          :key="o.valor"
          type="button"
          class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          :class="visao === o.valor ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
          :aria-pressed="visao === o.valor"
          @click="preferencia = o.valor"
        >
          {{ o.rotulo }}
        </button>
      </div>

      <button
        v-if="outraVisao && !carregando"
        type="button"
        class="text-left text-sm text-muted-foreground underline-offset-2 hover:underline"
        data-testid="outra-visao"
        @click="preferencia = outraVisao.ir"
      >
        {{ outraVisao.nome }}: <template v-if="outraVisao.selo">{{ SELO_ROTULO[outraVisao.selo] }}, </template>{{ mes.situacao === 'fechado' ? 'fechou' : 'deve fechar' }} em {{ dinheiro(outraVisao.projecao) }}
      </button>
    </div>

    <p v-if="conta.erro.value || erroNasReguas" class="rounded-lg border border-red-500/40 p-4 text-sm" role="alert">
      Não deu para carregar tudo agora. Os números abaixo podem estar incompletos; recarregue a página para tentar de novo.
    </p>

    <template v-if="carregando">
      <Skeleton class="h-40 w-full rounded-lg" />
      <div class="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Skeleton class="h-96 w-full rounded-lg" />
        <Skeleton class="h-64 w-full rounded-lg" />
      </div>
    </template>

    <template v-else>
      <ResumoDoMes :conta="mes" :selo="selo" :regua="regua" :simulando="simuladoNoMes" :sobra="sobra" :fatura="faturaNoTopo">
        <template #regua>
          <p v-if="!erroNasReguas && !ehCasal && regua.origem !== 'plano'" class="text-xs text-muted-foreground">
            Sem planejamento ativo.
            <NuxtLink to="/orcamentos/planejamento" class="text-primary underline-offset-2 hover:underline">Criar um</NuxtLink>
            para comparar com o que você quer gastar.
          </p>
          <p v-else-if="!erroNasReguas && ehCasal && regua.origem !== 'contribuicoes'" class="text-xs text-muted-foreground">
            Sem contribuições combinadas.
            <NuxtLink to="/orcamentos/planejamento" class="text-primary underline-offset-2 hover:underline">Combinar</NuxtLink>
          </p>
          <p v-if="naCaixa.fora" class="text-xs text-muted-foreground">
            Fora do cartão, {{ dinheiro(naCaixa.fora) }} também esperam destino na
            <NuxtLink :to="comMes('/orcamentos/open-finance/caixa')" class="text-primary underline-offset-2 hover:underline">caixa de entrada</NuxtLink>.
          </p>
          <p v-if="naCaixa.valor" class="text-xs text-muted-foreground" data-testid="na-caixa">
            Inclui {{ dinheiro(naCaixa.valor) }} de {{ naCaixa.quantos === 1 ? '1 lançamento' : `${naCaixa.quantos} lançamentos` }} sem destino na
            <NuxtLink :to="comMes('/orcamentos/open-finance/caixa')" class="text-primary underline-offset-2 hover:underline">caixa de entrada</NuxtLink><template v-if="comFatura">, 100% seus até você classificar</template>.
          </p>
        </template>
      </ResumoDoMes>

      <PrevistasPendentes
        :previsoes="conta.previsoes.value"
        :ligacoes="conta.ligacoes.value"
        :corrente="corrente"
        :so-do-espaco="ehCasal ? espacoDoCasal!.id : null"
        @remarcar="remarcar"
      />

      <div class="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div class="@container min-w-0 space-y-4">
          <!-- Um cartão só: em cima se escolhe o mês, embaixo estão os dias dele. -->
          <section class="rounded-lg border bg-card p-4" aria-label="Mês a mês e calendário" data-testid="meses-e-dias">
            <MesAMes :meses="meses" :simulando="simulando" :regua="regua.valor" :selecionado="competencia" :aberto="mes" :com-fatura="comFatura" @selecionar="competencia = $event" />
            <CalendarioDoMes class="mt-3 border-t pt-3" :conta="mes" :marcas="marcas" @nao-eh-fixa="naoEhFixa" />
          </section>
        </div>
        <div class="min-w-0 space-y-4">
          <FaturasDoMes
            v-if="!ehCasal"
            :competencia="competencia"
            :faturas="faturas"
            :minha="mes.fatura?.gasto ?? 0"
            :carregando="carregandoCartoes"
            :erro="erroNosCartoes"
            :tem-cartao="!!cartoes?.resumos.length"
          />
          <SimularInteresses
            ref="cartaoDeInteresses"
            v-model="simulacao"
            :interesses="interesses"
            :previstas="conta.previsoes.value"
            :conta="contaSemAPrevisao"
            :carregando="carregandoInteresses"
            :erro="erroNosInteresses"
            :regua="regua.valor"
            :meses="mesesParaComprar"
            :hoje="hoje"
            :cartoes="cartoesParaComprar"
            :fracao-de="fracaoDe"
            :nome-do-espaco="nomeDoEspaco"
          />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
        <PainelCartao
          v-if="espacoDoCasal"
          compacto
          titulo="Acerto do casal"
          :icone="HandCoinsIcon"
          :para="comMes('/orcamentos/gastos')"
          data-testid="acerto"
        >
          <Skeleton v-if="carregandoAcerto" class="h-10 w-full" />
          <p v-else-if="erroNoAcerto" class="text-sm text-muted-foreground">Não deu para carregar o acerto agora.</p>
          <template v-else-if="acerto">
            <p v-if="acerto.valor < 0.01" class="text-sm">{{ acerto.acertado ? 'Mês acertado.' : 'Ninguém deve nada a ninguém.' }}</p>
            <template v-else>
              <p class="text-sm">{{ acerto.devedor }} deve <strong class="tabular-nums">{{ dinheiro(acerto.valor) }}</strong> a {{ acerto.credor }}</p>
              <p class="text-xs text-muted-foreground">Pelas compras de {{ acerto.meses }}. Marque como pago em Chico Moedas.</p>
            </template>
          </template>
          <p v-else class="text-sm text-muted-foreground">O acerto aparece aqui quando o espaço tem duas pessoas.</p>
        </PainelCartao>

        <PainelCartao compacto titulo="Categorias" :icone="PieChartIcon" :para="comMes('/orcamentos/gastos')" data-testid="categorias">
          <ul v-if="fatias.length" class="space-y-2">
            <li v-for="f in fatias.slice(0, 5)" :key="f.chave" class="space-y-1">
              <div class="flex justify-between gap-2 text-sm">
                <span class="truncate">{{ f.nome }}</span>
                <span class="tabular-nums">{{ dinheiro(f.total) }}</span>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full" :class="classeDaFatia(f.cor)" :style="{ width: `${Math.min(f.fracao, 1) * 100}%` }" />
              </div>
            </li>
          </ul>
          <p v-else class="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
          <p v-if="fatias.length > 5" class="mt-2 text-xs text-muted-foreground">
            e mais {{ fatias.length - 5 }}, somando {{ dinheiro(fatias.slice(5).reduce((s, f) => s + f.total, 0)) }}
          </p>
        </PainelCartao>
      </div>

      <nav class="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Telas de detalhe">
        <NuxtLink
          v-for="a in [
            { para: comMes('/orcamentos/gastos'), nome: 'Chico Moedas' },
            { para: comMes('/orcamentos/planejamento'), nome: 'Planejamento' },
            { para: '/orcamentos/open-finance', nome: 'Cartões' },
            { para: '/orcamentos/open-finance/contas', nome: 'Contas e saldos' },
            { para: comMes('/orcamentos/open-finance/caixa'), nome: 'Caixa de entrada' },
            { para: '/orcamentos/open-finance/novidades', nome: 'Novidades do banco' },
            { para: '/objetivos', nome: 'Metas' },
          ]"
          :key="a.nome"
          :to="a.para"
          class="text-primary underline-offset-2 hover:underline"
        >
          {{ a.nome }}
        </NuxtLink>
      </nav>
    </template>

    <!-- No celular "Nova compra" é um botão flutuante, acima da barra de baixo. -->
    <Button
      size="icon"
      class="fixed bottom-20 right-4 z-30 size-12 rounded-full shadow-lg md:hidden print:hidden"
      aria-label="Nova compra"
      @click="dialogoDaCompra = true"
    >
      <PlusIcon class="size-5" />
    </Button>

    <CompraDialogo
      v-model:aberto="dialogoDaCompra"
      :membros="membros ?? []"
      :categorias="categorias ?? []"
      :categorias-pessoais="categoriasPessoais ?? []"
      :competencia-visivel="competencia"
      :compra="null"
    />

    <ComoFuncionaOrcamentos v-model:aberto="comoFunciona" />
  </div>
</template>
