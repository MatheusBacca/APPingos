<script setup lang="ts">
/**
 * Orçamentos › Planejamento — "como vai ser o mês".
 *
 * Chico Moedas responde "quanto gastamos e quem deve a quem"; esta aba responde
 * a pergunta de antes: quanto o mês TEM, e quanto ainda sobra dele. Duas
 * projeções, e elas não se somam:
 *
 *   - **Meu mês** — salário − o que gastei (o que é só meu mais a minha parte real
 *     nas compras divididas) − aportes em metas. Só quem olha vê, porque usa o
 *     salário de quem olha (e só o dele: a projeção de uma pessoa nunca lê a renda
 *     da outra). O gasto é o da conta única, `~/lib/conta-do-mes`.
 *   - **Mês do casal** — valor central − parcelas do mês − aportes em metas do
 *     casal. Só existe num espaço compartilhado.
 *   - **Mês de <outro>** — o planejamento ATIVO do outro membro contra o mês dele,
 *     quando ele abriu "Planejar por mim" (ver Espaços › Suas finanças). O
 *     realizado aparece só no que ele abriu (salário, gastos do Pessoal).
 *
 * Embaixo, os planejamentos: cada pessoa tem quantos quiser e um ativo, que o
 * "Meu mês" compara com o mês de verdade (previsto × realizado).
 *
 * As duas leem gavetas diferentes ao mesmo tempo — o pessoal e o compartilhado —
 * com `useEspacoQuery`, o mesmo par de primitivas que os gastos pessoais usam em
 * Chico Moedas. No espaço pessoal de quem não está em casal, a tela continua
 * inteira: é só o "meu mês".
 */
import { ChevronLeftIcon, ChevronRightIcon, MessageSquareIcon, PencilIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { formatarDia, formatarMes, hojeIso, primeiroDoMes, somarMeses } from '@/lib/datas'
import { dataPrevistaDoSalario, descreverRecebimento } from '@/lib/salario'
import { useMesDeOrcamentos } from '~/composables/useMesDeOrcamentos'
import type { LinhaDaProjecao } from '~/components/ProjecaoCartao.vue'
import { useMembros } from '~/composables/useMembros'
import { useProjecoesDoMes } from '~/composables/useProjecoesDoMes'
import { useMeusCompartilhamentos } from '~/composables/useRenda'
import { useConcessoesDoEspaco, useGastosDoMesDe, useOutrosMembros, useSalarioDe } from '~/composables/useFinancasCompartilhadas'
import { usePlanejamentosDe } from '~/composables/usePlanejamentos'
import { useUsuarioId } from '~/composables/useUsuarioId'
import { useValoresOcultos } from '~/composables/useValoresOcultos'
import { rotuloDoEscopo, type EscopoFinancas, type Plano, type RealizadoDoMes, type VersaoDoPlano } from '~/lib/financas-compartilhadas'
import { somaDosAportes } from '~/types/meta'
import { parteDe } from '~/types/orcamento'
import { useSpaceStore } from '~/stores/space'

// Tela de dado: ocupa a largura inteira no computador (ver layouts/default.vue).
definePageMeta({ larguraAmpla: true })

useHead({ title: 'Planejamento · Orçamentos · APPingos' })

const { dinheiro } = useValoresOcultos()
const store = useSpaceStore()
const { data: membros } = useMembros()

// O mês do módulo (`useMesDeOrcamentos`): o do painel, ou o `?mes=AAAA-MM` do atalho.
const competencia = useMesDeOrcamentos()
const mesCorrente = computed(() => primeiroDoMes(hojeIso()))

// As duas projeções e o que as compõe — as mesmas que o painel de Orçamentos mostra.
const {
  espacoCasal,
  minhasContribuicoes,
  rendaDoMes,
  salario,
  contribuicoesEmReais,
  meuMes,
  meusAportes,
  sobraPrevista,
  conta,
  carregandoMeuMes,
  contribuicoes,
  carregandoContribuicoes,
  mesDoCasal,
  comprasDoCasal,
  aportesDoCasal,
} = useProjecoesDoMes(competencia)

const compartilhamentos = useMeusCompartilhamentos()

// ---- Planejamentos: o meu ativo, e o do outro quando ele abriu --------------------

/*
 * O "previsto × realizado" usa o mesmo mês das projeções acima. O meu realizado
 * é sempre conhecido; o do outro, só no que ele abriu — o resto é `null`, e o
 * cartão diz "não aberto" em vez de zero.
 */
const usuarioId = useUsuarioId()
const { data: meusPlanos } = usePlanejamentosDe(usuarioId)
const meuPlanoAtivo = computed(() => meusPlanos.value?.find(p => p.ativo) ?? null)

const meuRealizado = computed<RealizadoDoMes>(() => ({
  salario: salario.value,
  gastos: conta.meuGasto.value.itens.map(i => ({ categoria: i.categoria, valor: i.peso })),
  aportes: meusAportes.value,
}))

const outros = useOutrosMembros()
/** No casal, a outra pessoa. Num espaço de mais gente, a primeira — a tela de finanças lista todos. */
const outro = computed(() => (espacoCasal.value ? outros.value[0] ?? null : null))
const concessoes = useConcessoesDoEspaco(espacoCasal)
const abertosDoOutro = computed(() => concessoes.data.value?.get(outro.value?.user_id ?? '') ?? new Set<EscopoFinancas>())
const abriu = (e: EscopoFinancas) => abertosDoOutro.value.has(e)

const outroId = computed(() => outro.value?.user_id ?? null)
const { data: planosDoOutro } = usePlanejamentosDe(outroId, () => abriu('planejar'))
const planoAtivoDoOutro = computed(() => planosDoOutro.value?.find(p => p.ativo) ?? null)
const salarioDoOutro = useSalarioDe(outroId, competencia, () => abriu('salario'))
const gastosDoOutro = useGastosDoMesDe(outroId, competencia, () => abriu('gastos'))

/*
 * A mesma régua do meu mês: o que é só da pessoa mais a parte real dela nas compras
 * do espaço (que eu já vejo). A caixa de entrada dela fica de fora — é só dela.
 */
const realizadoDoOutro = computed<RealizadoDoMes>(() => {
  const pessoais = abriu('gastos') ? gastosDoOutro.data.value ?? null : null
  const id = outroId.value
  return {
    salario: abriu('salario') ? salarioDoOutro.data.value ?? null : null,
    gastos: pessoais && id
      ? [
          ...pessoais.gastos,
          ...(comprasDoCasal.value ?? []).map(c => ({ categoria: c.categoria?.nome ?? null, valor: parteDe(c.participantes, id, c.valor) })),
        ]
      : null,
    aportes: pessoais && id
      ? pessoais.aportes + somaDosAportes((aportesDoCasal.value ?? []).filter(a => a.user_id === id))
      : null,
  }
})

/** O que falta para o realizado do outro ficar completo — dito com o nome da categoria. */
const naoAbertosDoOutro = computed(() =>
  (['salario', 'gastos'] as const).filter(e => !abriu(e)).map(rotuloDoEscopo),
)

const nomes = computed(() => Object.fromEntries((membros.value ?? []).map(m => [m.user_id, m.exibicao])))

/*
 * As sugestões do outro membro esperando por mim, em todos os meus planos — no
 * alto da tela, para não ficarem perdidas na lista lá embaixo.
 */
const sugestoesParaMim = computed(() =>
  (meusPlanos.value ?? []).flatMap(p => p.sugestoes.map(s => ({ plano: p, sugestao: s }))),
)
const revisando = ref(false)
const emRevisao = ref<{ plano: Plano, sugestao: VersaoDoPlano } | null>(null)
// O plano sempre na versão mais recente da lista: o diálogo fecha se a sugestão mudar.
const planoEmRevisao = computed(() => meusPlanos.value?.find(p => p.id === emRevisao.value?.plano.id) ?? null)
function revisar(item: { plano: Plano, sugestao: VersaoDoPlano }) {
  emRevisao.value = item
  revisando.value = true
}

/** Sugestões de categoria: as do mês e as que os planos já usam. */
const categorias = computed(() => {
  const todas = [
    ...conta.meuGasto.value.itens.map(i => i.categoria),
    ...(gastosDoOutro.data.value?.gastos ?? []).map(g => g.categoria),
    ...[...(meusPlanos.value ?? []), ...(planosDoOutro.value ?? [])].flatMap(p => p.linhas.map(l => l.categoria)),
  ].filter((c): c is string => !!c)
  return [...new Map(todas.map(c => [c.trim().toLowerCase(), c.trim()])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
})

/*
 * O salário se ajusta daqui também, sem passar por Espaços: muda o valor dali
 * em diante. O "Quem vê" continua só em Espaços, ao lado do resto do perfil.
 */
const editandoSalario = ref(false)

const nomeDoEspaco = (id: string) => store.espacos.find(e => e.id === id)?.nome ?? 'um espaço'

const dataDoSalario = computed(() => {
  const r = rendaDoMes.value
  if (!r) return null
  return dataPrevistaDoSalario(competencia.value, r.recebimento_tipo, r.recebimento_dia)
})

const linhasDoMeuMes = computed<LinhaDaProjecao[]>(() => {
  const r = rendaDoMes.value
  if (!r || !meuMes.value) return []

  return [
    {
      rotulo: 'Salário',
      valor: meuMes.value.salario,
      sentido: 'entra',
      detalhe: `${descreverRecebimento(r.recebimento_tipo, r.recebimento_dia)} — ${formatarDia(dataDoSalario.value!)}`,
    },
  ]
})

/**
 * A contribuição é o combinado; a minha parte real, o que aconteceu. Ela não é
 * descontada do meu mês, então a diferença é dita aqui — por espaço.
 */
const combinadoComOsEspacos = computed(() =>
  contribuicoesEmReais.value
    .filter(c => c.valor !== null)
    .map((c) => {
      const real = conta.meuGasto.value.itens
        .filter(i => i.origem === 'compra' && i.spaceId === c.space_id)
        .reduce((s, i) => s + i.peso, 0)
      return { id: c.space_id, nome: nomeDoEspaco(c.space_id), combinado: c.valor!, real }
    }),
)

// ---- O casal --------------------------------------------------------------------

/**
 * Cada contribuição é uma linha que ENTRA no valor central, com o nome de quem
 * pôs. O percentual não aparece aqui de propósito: a lista de contribuições, logo
 * abaixo, é o lugar dele — e lá a regra de quem pode vê-lo já está aplicada.
 */
const linhasDoCasal = computed<LinhaDaProjecao[]>(() =>
  (membros.value ?? []).map(m => ({
    rotulo: m.exibicao,
    valor: contribuicoes.value?.find(c => c.user_id === m.user_id)?.valor_efetivo ?? 0,
    sentido: 'entra' as const,
  })),
)

const minhaNoCasal = computed(() =>
  (minhasContribuicoes.data.value ?? []).find(c => c.space_id === espacoCasal.value) ?? null,
)

const salarioAbertoAqui = computed(() =>
  !!espacoCasal.value && (compartilhamentos.data.value?.has(espacoCasal.value) ?? false),
)

// ---- Mês ------------------------------------------------------------------------

const situacao = computed(() => {
  if (competencia.value < mesCorrente.value) return 'fechado'
  if (competencia.value > mesCorrente.value) return 'futuro'
  return 'aberto'
})
</script>

<template>
  <div class="space-y-6">
    <OrcamentosCabecalho titulo="Planejamento" subtitulo="Como vai ser o mês: o que entra, o que já saiu e o que sobra." />

    <section v-if="sugestoesParaMim.length" class="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
      <h2 class="flex items-center gap-2 text-sm font-medium">
        <MessageSquareIcon class="size-4 text-amber-600 dark:text-amber-400" />
        {{ sugestoesParaMim.length === 1 ? 'Uma sugestão espera você' : `${sugestoesParaMim.length} sugestões esperam você` }}
      </h2>
      <ul class="space-y-1.5">
        <li v-for="item in sugestoesParaMim" :key="item.sugestao.id" class="flex flex-wrap items-center gap-2 text-sm">
          <span class="min-w-0 flex-1">
            <strong>{{ nomes[item.sugestao.autor_id ?? ''] ?? 'O outro membro' }}</strong>
            {{ item.plano.vigente ? `sugeriu uma nova versão de "${item.plano.nome}"` : `propôs o planejamento "${item.sugestao.nome}"` }}
          </span>
          <Button size="sm" @click="revisar(item)">Revisar</Button>
        </li>
      </ul>
    </section>

    <section class="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
      <div class="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Mês anterior" @click="competencia = somarMeses(competencia, -1)">
          <ChevronLeftIcon class="size-4" />
        </Button>
        <span class="min-w-40 text-center text-sm font-medium">{{ formatarMes(competencia) }}</span>
        <Button variant="ghost" size="icon" aria-label="Próximo mês" @click="competencia = somarMeses(competencia, 1)">
          <ChevronRightIcon class="size-4" />
        </Button>
      </div>

      <button
        v-if="situacao !== 'aberto'"
        type="button"
        class="rounded-full border px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
        @click="competencia = mesCorrente"
      >
        Hoje
      </button>

      <p v-if="situacao === 'futuro'" class="text-xs text-muted-foreground">
        Os gastos de um mês futuro são só as parcelas já comprometidas.
      </p>
    </section>

    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" :class="outro ? 'xl:grid-cols-3' : ''">
      <!-- ---- Meu mês ---- -->
      <div class="space-y-4">
      <div v-if="carregandoMeuMes" class="space-y-3 rounded-lg border bg-card p-4">
        <Skeleton v-for="i in 5" :key="i" class="h-6 w-full" />
      </div>

      <ProjecaoCartao
        v-else-if="meuMes"
        titulo="Meu mês"
        subtitulo="Seu salário menos o que você gastou (o que é só seu mais a sua parte nas compras divididas) e o que guardou em metas. Só você vê."
        :projecao="meuMes"
        :linhas="linhasDoMeuMes"
        rotulo-planejado="Para o seu mês"
        rotulo-gastos="Gasto do mês"
        rotulo-aportes="Guardado em metas"
      >
        <div class="space-y-1 text-xs text-muted-foreground">
          <p v-if="conta.meuGasto.value.naCaixa">
            {{ dinheiro(conta.meuGasto.value.naCaixa) }} ainda esperam destino na
            <NuxtLink to="/orcamentos/open-finance/caixa" class="text-primary underline-offset-2 hover:underline">caixa de entrada</NuxtLink>
            e contam inteiros até você classificar.
          </p>
          <p v-if="situacao !== 'fechado' && sobraPrevista !== null">
            No ritmo de hoje o mês fecha em {{ dinheiro(conta.meuGasto.value.projecao) }}, com sobra de {{ dinheiro(sobraPrevista) }}.
          </p>
          <p v-for="c in combinadoComOsEspacos" :key="c.id">
            {{ c.nome }}: você combinou {{ dinheiro(c.combinado) }}, e a sua parte até agora é {{ dinheiro(c.real) }}.
          </p>
        </div>
        <SalarioDoMes
          v-if="dataDoSalario"
          :competencia="competencia"
          :previsto="meuMes.salario"
          :data-prevista="dataDoSalario"
        />
        <div class="flex justify-end">
          <Button size="sm" variant="ghost" class="gap-1.5 text-muted-foreground" @click="editandoSalario = true">
            <PencilIcon class="size-3.5" />
            Ajustar salário
          </Button>
        </div>
      </ProjecaoCartao>

      <section v-else class="space-y-2 rounded-lg border border-dashed bg-card p-4">
        <h2 class="text-sm font-medium">Meu mês</h2>
        <p class="text-sm text-muted-foreground">
          Sem o salário, não há o que planejar. Cadastre o valor líquido e quando ele cai — ele
          fica privado, a menos que você compartilhe em
          <NuxtLink to="/espacos" class="text-primary underline-offset-2 hover:underline">Espaços › Seu salário</NuxtLink>.
        </p>
        <Button size="sm" @click="editandoSalario = true">Cadastrar salário</Button>
      </section>

      <section class="space-y-2 rounded-lg border bg-card p-4">
        <h2 class="text-sm font-medium">Meu plano × meu mês</h2>
        <PlanoComparadoCartao v-if="meuPlanoAtivo" :plano="meuPlanoAtivo" :realizado="meuRealizado" />
        <p v-else class="text-sm text-muted-foreground">
          Nenhum planejamento ativo. Crie um em "Seus planejamentos", logo abaixo, e ative-o para
          comparar o previsto com o mês de verdade.
        </p>
      </section>
      </div>

      <!-- ---- Mês do casal ---- -->
      <template v-if="espacoCasal">
        <div v-if="carregandoContribuicoes" class="space-y-3 rounded-lg border bg-card p-4">
          <Skeleton v-for="i in 5" :key="i" class="h-6 w-full" />
        </div>

        <ProjecaoCartao
          v-else
          :titulo="`Mês de ${store.espacoAtivo?.nome}`"
          subtitulo="O valor central — a soma das contribuições — menos as parcelas que caem neste mês e o que vocês guardam nas metas do espaço."
          :projecao="mesDoCasal"
          :linhas="linhasDoCasal"
          rotulo-planejado="Valor central"
          rotulo-gastos="Parcelas do mês"
          rotulo-aportes="Guardado nas metas do espaço"
        />
      </template>

      <!-- ---- Mês de <outro> ---- -->
      <section v-if="outro" class="space-y-3 rounded-lg border bg-card p-4">
        <div>
          <h2 class="text-sm font-medium">Mês de {{ outro.exibicao }}</h2>
          <p class="mt-0.5 text-xs text-muted-foreground">
            O planejamento ativo de {{ outro.exibicao }} contra o mês de verdade — só no que foi aberto para você.
          </p>
        </div>

        <p v-if="!abriu('planejar')" class="text-sm text-muted-foreground">
          {{ outro.exibicao }} ainda não abriu os planejamentos para você. Quem compartilha escolhe
          em <NuxtLink to="/espacos" class="text-primary underline-offset-2 hover:underline">Espaços › Suas finanças</NuxtLink>.
        </p>
        <p v-else-if="!planoAtivoDoOutro" class="text-sm text-muted-foreground">
          {{ outro.exibicao }} não tem um plano ativo. Você pode criar ou duplicar um em
          "Planejamentos de {{ outro.exibicao }}", logo abaixo — e só {{ outro.exibicao }} o ativa.
        </p>
        <PlanoComparadoCartao v-else :plano="planoAtivoDoOutro" :realizado="realizadoDoOutro" />

        <p v-if="abriu('planejar') && naoAbertosDoOutro.length" class="text-xs text-muted-foreground">
          Sem {{ naoAbertosDoOutro.join(' e ') }}: o realizado fica em branco nessas partes.
        </p>

        <NuxtLink
          v-if="abertosDoOutro.size"
          :to="`/orcamentos/financas/${outro.user_id}`"
          class="inline-block text-sm text-primary underline-offset-2 hover:underline"
        >
          Ver as finanças de {{ outro.exibicao }}
        </NuxtLink>
      </section>
    </div>

    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <PlanejamentosLista
        v-if="usuarioId"
        :dono="usuarioId"
        :nome-do-dono="null"
        :nomes="nomes"
        :salario="salario"
        :categorias="categorias"
      />
      <PlanejamentosLista
        v-if="outro && abriu('planejar')"
        :dono="outro.user_id"
        :nome-do-dono="outro.exibicao"
        :nomes="nomes"
        :salario="realizadoDoOutro.salario"
        :categorias="categorias"
      />
    </div>

    <ContribuicoesDoCasal
      v-if="espacoCasal && contribuicoes"
      :space-id="espacoCasal"
      :membros="membros ?? []"
      :contribuicoes="contribuicoes"
      :minha="minhaNoCasal"
      :meu-salario="salario"
      :salario-aberto-aqui="salarioAbertoAqui"
    />

    <!-- A âncora é o destino do cartão "Investido" do painel. -->
    <InvestimentosDoPlanejamento id="investimentos" class="scroll-mt-20" />

    <p class="text-xs text-muted-foreground">
      Aqui o aporte numa meta conta como dinheiro que saiu do mês — mas não é compra: não entra no
      gasto do espaço, no gráfico de categorias nem no acerto de Chico Moedas.
    </p>

    <RevisarSugestaoDialogo v-model:aberto="revisando" :plano="planoEmRevisao" :sugestao="emRevisao?.sugestao ?? null" :nomes="nomes" />

    <Dialog v-model:open="editandoSalario">
      <DialogContent class="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Seu salário</DialogTitle>
          <DialogDescription>
            O novo valor vale daqui em diante. Os meses já marcados como recebidos guardam o que
            caiu de verdade. Quem vê o salário continua sendo escolhido em Espaços.
          </DialogDescription>
        </DialogHeader>
        <SalarioFormulario
          id-base="planejamento-salario"
          :permite-remover="false"
          @salvo="editandoSalario = false"
          @cancelar="editandoSalario = false"
        />
      </DialogContent>
    </Dialog>
  </div>
</template>
