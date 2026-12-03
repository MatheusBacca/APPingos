<script setup lang="ts">
/**
 * Barras para série temporal — o "componente só" que a arquitetura previa para
 * a primitiva de série temporal (orçamento, treinos, objetivos).
 *
 * Decisões de leitura, e o porquê:
 *
 * - **Uma medida por gráfico, um eixo.** Nada de segundo eixo y: a escala entre
 *   duas medidas é arbitrária e inventa correlação que não existe nos dados.
 * - **Um matiz só.** Passado, mês corrente e futuro são estados ordenados no
 *   tempo, não identidades diferentes — então variam em intensidade do mesmo
 *   matiz, e não em cores distintas. Cor por identidade seria mentira aqui.
 * - **O segmento empilhado é a exceção que confirma a regra.** `valorSecundario`
 *   (os gastos pessoais, hoje) É uma identidade diferente dentro da mesma
 *   medida, então ganha um preenchimento próprio — mas empilhado, na mesma
 *   unidade e no mesmo eixo. Continua sendo um gráfico, uma escala; o que muda é
 *   de que parte do total aquela altura veio.
 * - **Minha parte × dos outros** (`minhaParte`) troca o empilhamento: a sua
 *   parte na cor do tema, embaixo, e o resto em cinza por cima. É a leitura de
 *   Chico Moedas, onde a pergunta é quanto do período foi você.
 * - **Rótulo direto só no que importa** (o mês corrente). Número em cima de toda
 *   barra vira ruído e ninguém lê; o resto sai no eixo e no tooltip.
 * - **O tooltip nunca é o único caminho para o valor** — o botão "tabela" mostra
 *   os mesmos números em texto, que é a versão legível por leitor de tela.
 */
import { TableIcon, BarChart3Icon, TrendingUpIcon, TrendingDownIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatarPercentual } from '@/lib/dinheiro'

export interface Barra {
  chave: string
  /** Rótulo curto do eixo. */
  rotulo: string
  /** Rótulo completo, para o tooltip e a tabela. */
  rotuloLongo: string
  valor: number
  /**
   * Parcela empilhada em cima de `valor`, na mesma unidade — os gastos pessoais
   * do período. Ausente ou zero: a barra é uma só, como sempre foi.
   */
  valorSecundario?: number
  tom: 'passado' | 'atual' | 'futuro'
  /** Segunda linha do tooltip — a sua parte, por exemplo. */
  detalhe?: string
  /**
   * Quanto da barra inteira (`valor` + `valorSecundario`) é seu. Presente em
   * alguma barra, o gráfico troca de leitura: em vez de "espaço + pessoal", a
   * barra se divide em "minha parte" (a cor do tema) e "dos outros" (cinza).
   */
  minhaParte?: number
  /** O período escolhido no filtro da tela — marcado no gráfico e na tabela. */
  selecionada?: boolean
  /**
   * Variação fracionária ante o período anterior (0,25 = +25%), só para a
   * tabela. `null`/ausente quando não há período anterior com que comparar —
   * dividir por um total zero não vira "infinito%" na tela, vira nada.
   */
  variacao?: number | null
}

const props = withDefaults(defineProps<{
  barras: Barra[]
  formatar: (valor: number) => string
  /** Mantém o render anterior esmaecido em vez de piscar esqueleto. */
  atualizando?: boolean
  vazio?: string
  /**
   * Linhas da tabela, se diferente do gráfico. O gráfico de "por mês" mostra
   * uma janela deslizante (passado + projeção futura) de propósito — é o que
   * entrega a projeção da fase 5 —, mas a tabela pode precisar de um recorte
   * mais estrito (só o ano corrente, por exemplo) sem tirar essa janela do
   * gráfico de barras. Ausente = usa as mesmas `barras`.
   */
  barrasTabela?: Barra[]
  /** Como o segmento empilhado se chama na legenda e no tooltip. */
  rotuloSecundario?: string
}>(), {
  atualizando: false,
  vazio: 'Sem dados no período.',
  barrasTabela: undefined,
  rotuloSecundario: 'Pessoal',
})

const linhasTabela = computed(() => props.barrasTabela ?? props.barras)

const emit = defineEmits<{ selecionar: [chave: string] }>()

const mostrandoTabela = ref(false)
const emFoco = ref<string | null>(null)

/** A barra inteira: o que é do espaço mais o que é pessoal. */
function total(barra: Barra): number {
  return barra.valor + (barra.valorSecundario ?? 0)
}

const maximo = computed(() => Math.max(...props.barras.map(total), 0))

/** Altura em % do plot. Piso de 2% para uma barra de valor zero ainda existir. */
function altura(valor: number): string {
  if (maximo.value <= 0) return '2%'
  return `${Math.max((valor / maximo.value) * 100, 2)}%`
}

/** Quanto da própria barra o segmento pessoal ocupa. */
function fatia(parte: number, inteiro: number): string {
  if (inteiro <= 0) return '0%'
  return `${Math.min((parte / inteiro) * 100, 100)}%`
}

const temSecundario = computed(() => props.barras.some(b => (b.valorSecundario ?? 0) > 0))

/*
 * A leitura "minha parte × dos outros". Liga sozinha quando a página manda a
 * medida, e então substitui o empilhamento "espaço + pessoal": o pessoal é todo
 * seu e já está dentro da sua parte; a pergunta que a barra responde passa a ser
 * quanto do período foi você.
 */
const porMinhaParte = computed(() => props.barras.some(b => b.minhaParte !== undefined))

function minha(barra: Barra): number {
  return Math.min(Math.max(barra.minhaParte ?? 0, 0), total(barra))
}

function dosOutros(barra: Barra): number {
  return Math.max(total(barra) - minha(barra), 0)
}

/** O segmento empilhado em cima: o pessoal, ou — na leitura por pessoa — o dos outros. */
function segmentoDeCima(barra: Barra): number {
  return porMinhaParte.value ? dosOutros(barra) : (barra.valorSecundario ?? 0)
}

function rotuloDaBarra(barra: Barra): string {
  if (porMinhaParte.value) {
    return `${barra.rotuloLongo}: ${props.formatar(total(barra))}, sendo ${props.formatar(minha(barra))} seus e ${props.formatar(dosOutros(barra))} dos outros`
  }
  return (barra.valorSecundario ?? 0) > 0
    ? `${barra.rotuloLongo}: ${props.formatar(total(barra))}, sendo ${props.formatar(barra.valorSecundario ?? 0)} ${props.rotuloSecundario.toLowerCase()}`
    : `${barra.rotuloLongo}: ${props.formatar(barra.valor)}`
}

/*
 * A sua parte segue os três estados do calendário, mas num degrau mais forte que
 * o da barra única: ao lado do cinza dos outros, o `primary/35` do mês fechado
 * se confundia com ele.
 */
const CLASSE_TOM_MINHA: Record<Barra['tom'], string> = {
  passado: 'bg-primary/65',
  atual: 'bg-primary',
  futuro: 'bg-primary/35',
}

/** O que não é seu: cinza e sem matiz, para a cor do tema ser só sua. */
const CLASSE_DOS_OUTROS = 'bg-foreground/15'

function classeDeBaixo(tom: Barra['tom']): string {
  return porMinhaParte.value ? CLASSE_TOM_MINHA[tom] : CLASSE_TOM[tom]
}

const classeDeCima = computed(() => (porMinhaParte.value ? CLASSE_DOS_OUTROS : CLASSE_SECUNDARIO))

const CLASSE_TOM: Record<Barra['tom'], string> = {
  passado: 'bg-primary/35',
  atual: 'bg-primary',
  futuro: 'bg-primary/15',
}

/*
 * Cinza derivado do texto, e não uma cor da paleta semântica: verde e vermelho
 * já querem dizer "a favor" e "contra" no módulo inteiro, e o gasto pessoal não
 * é nem uma coisa nem outra. Derivar do `foreground` também resolve o tema
 * escuro sem um segundo valor para manter em sincronia.
 */
const CLASSE_SECUNDARIO = 'bg-foreground/30'

const tonsPresentes = computed(() => {
  const vistos = new Set(props.barras.map(b => b.tom))
  return (['passado', 'atual', 'futuro'] as const).filter(t => vistos.has(t))
})

const ROTULO_TOM: Record<Barra['tom'], string> = {
  passado: 'Fechado',
  atual: 'Mês corrente',
  futuro: 'Já comprometido',
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-end">
      <Button
        variant="ghost"
        size="sm"
        class="gap-1.5 text-xs"
        @click="mostrandoTabela = !mostrandoTabela"
      >
        <component :is="mostrandoTabela ? BarChart3Icon : TableIcon" class="size-3.5" />
        {{ mostrandoTabela ? 'Ver gráfico' : 'Ver tabela' }}
      </Button>
    </div>

    <p v-if="mostrandoTabela ? !linhasTabela.length : !barras.length" class="py-8 text-center text-sm text-muted-foreground">
      {{ vazio }}
    </p>

    <!--
      Tabela: o mesmo dado em texto, para leitor de tela e para conferência.
      Rola dentro do card: no celular, três colunas de valor passam da largura,
      e uma tabela mais larga que o pai empurrava a PÁGINA inteira para o lado.
    -->
    <div v-else-if="mostrandoTabela" class="-mx-1 overflow-x-auto px-1">
    <table class="w-full text-sm">
      <thead>
        <tr class="border-b text-left text-xs text-muted-foreground">
          <th scope="col" class="py-1.5 font-medium">Período</th>
          <th v-if="porMinhaParte" scope="col" class="py-1.5 text-right font-medium text-primary">Minha parte</th>
          <th scope="col" class="py-1.5 text-right font-medium">{{ porMinhaParte ? 'Total' : 'Valor' }}</th>
          <th scope="col" class="py-1.5 text-right font-medium">Ante o anterior</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="barra in linhasTabela"
          :key="barra.chave"
          class="border-b border-dashed last:border-0"
          :class="barra.selecionada ? 'bg-primary/5 font-medium' : ''"
          :aria-current="barra.selecionada ? 'true' : undefined"
        >
          <td class="py-1.5 pl-1">
            {{ barra.rotuloLongo }}
            <span v-if="barra.tom !== 'passado'" class="ml-1 text-xs font-normal text-muted-foreground">
              ({{ ROTULO_TOM[barra.tom] }})
            </span>
            <!-- A quebra do total, em texto: é a versão legível do empilhamento -->
            <span v-if="(barra.valorSecundario ?? 0) > 0" class="block text-xs font-normal text-muted-foreground">
              {{ formatar(barra.valor) }} do espaço +
              {{ formatar(barra.valorSecundario ?? 0) }} {{ rotuloSecundario.toLowerCase() }}
            </span>
          </td>
          <!-- A sua parte na cor do tema; o total, que inclui a dos outros, recua. -->
          <td v-if="porMinhaParte" class="py-1.5 text-right font-medium tabular-nums text-primary">{{ formatar(minha(barra)) }}</td>
          <td class="py-1.5 text-right tabular-nums" :class="porMinhaParte ? 'text-muted-foreground' : ''">{{ formatar(total(barra)) }}</td>
          <td class="py-1.5 text-right tabular-nums">
            <!--
              Vermelho = gastou mais que o período anterior; verde = gastou
              menos. É o oposto da convenção de "ganho financeiro", de propósito
              — aqui a métrica é gasto, não saldo, e gasto maior é a notícia ruim.
            -->
            <span
              v-if="barra.variacao != null"
              class="inline-flex items-center justify-end gap-1"
              :class="barra.variacao > 0
                ? 'text-destructive'
                : barra.variacao < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-muted-foreground'"
            >
              <TrendingUpIcon v-if="barra.variacao > 0" class="size-3.5" />
              <TrendingDownIcon v-else-if="barra.variacao < 0" class="size-3.5" />
              {{ barra.variacao > 0 ? '+' : '' }}{{ formatarPercentual(barra.variacao) }}
            </span>
            <span v-else class="text-muted-foreground">—</span>
          </td>
        </tr>
      </tbody>
    </table>
    </div>

    <div v-else class="transition-opacity" :class="atualizando ? 'opacity-50' : ''">
      <!-- O container cresce com o eixo: altura fixa só no plot, nunca no todo -->
      <div class="relative flex h-40 items-end gap-0.5">
        <button
          v-for="barra in barras"
          :key="barra.chave"
          type="button"
          class="group relative flex h-full flex-1 cursor-pointer flex-col justify-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="rotuloDaBarra(barra)"
          :aria-current="barra.selecionada ? 'true' : undefined"
          @mouseenter="emFoco = barra.chave"
          @mouseleave="emFoco = null"
          @focus="emFoco = barra.chave"
          @blur="emFoco = null"
          @click="emit('selecionar', barra.chave)"
        >
          <!--
            Rótulo direto só no mês corrente e no mês escolhido no filtro; o resto
            fica no eixo e no tooltip.
          -->
          <span
            v-if="(barra.tom === 'atual' || barra.selecionada) && total(barra) > 0"
            class="mb-1 text-center text-[10px] font-medium tabular-nums"
            :class="barra.selecionada ? 'text-primary' : 'text-muted-foreground'"
          >
            {{ formatar(total(barra)) }}
          </span>

          <!--
            Empilhado, não lado a lado: as duas partes somam o mesmo total, e
            barras vizinhas convidariam a comparar uma com a outra quando a
            pergunta é quanto elas formam juntas.

            O mês do filtro ganha um contorno na cor do tema: é a barra cujo
            detalhe a tela inteira está mostrando.
          -->
          <span
            class="flex w-full flex-col justify-end rounded-t transition-[height]"
            :class="barra.selecionada ? 'outline outline-2 outline-offset-2 outline-primary' : ''"
            :style="{ height: altura(total(barra)) }"
          >
            <span
              v-if="segmentoDeCima(barra) > 0"
              class="w-full rounded-t"
              :class="classeDeCima"
              :style="{ height: fatia(segmentoDeCima(barra), total(barra)) }"
            />
            <span
              class="w-full grow"
              :class="[classeDeBaixo(barra.tom), segmentoDeCima(barra) > 0 ? '' : 'rounded-t']"
            />
          </span>

          <span
            v-if="emFoco === barra.chave"
            class="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs shadow-md"
          >
            <span class="font-medium">{{ barra.rotuloLongo }}</span>
            <span class="ml-2 tabular-nums">{{ formatar(total(barra)) }}</span>
            <template v-if="porMinhaParte">
              <span class="block font-medium text-primary">Minha parte {{ formatar(minha(barra)) }}</span>
              <span class="block text-muted-foreground">
                Dos outros {{ formatar(dosOutros(barra)) }}<template v-if="(barra.valorSecundario ?? 0) > 0">
                  · {{ rotuloSecundario.toLowerCase() }} {{ formatar(barra.valorSecundario ?? 0) }}, todo seu</template>
              </span>
            </template>
            <span v-else-if="(barra.valorSecundario ?? 0) > 0" class="block text-muted-foreground">
              Do espaço {{ formatar(barra.valor) }} ·
              {{ rotuloSecundario.toLowerCase() }} {{ formatar(barra.valorSecundario ?? 0) }}
            </span>
            <span v-if="barra.detalhe" class="block text-muted-foreground">{{ barra.detalhe }}</span>
          </span>
        </button>
      </div>

      <!-- Régua fina, um tom acima da superfície -->
      <div class="mt-1 h-px bg-border" />

      <div class="mt-1 flex gap-0.5">
        <span
          v-for="barra in barras"
          :key="barra.chave"
          class="flex-1 text-center text-[10px] tabular-nums"
          :class="barra.selecionada
            ? 'font-semibold text-primary underline decoration-2 underline-offset-2'
            : barra.tom === 'atual' ? 'font-medium text-foreground' : 'text-muted-foreground'"
        >
          {{ barra.rotulo }}
        </span>
      </div>

      <!--
        Na leitura por pessoa, a legenda diz de quem é cada cor: os estados do
        calendário continuam, mas como degraus da SUA parte, e o cinza é o resto.
      -->
      <div
        v-if="porMinhaParte"
        class="mt-3 flex flex-wrap gap-x-4 gap-y-1"
      >
        <span v-for="tom in tonsPresentes" :key="tom" class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span class="size-2.5 rounded-sm" :class="CLASSE_TOM_MINHA[tom]" />
          {{ tonsPresentes.length > 1 ? `Minha parte · ${ROTULO_TOM[tom].toLowerCase()}` : 'Minha parte' }}
        </span>
        <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span class="size-2.5 rounded-sm" :class="CLASSE_DOS_OUTROS" />
          Dos outros
        </span>
      </div>

      <div
        v-else-if="tonsPresentes.length > 1 || temSecundario"
        class="mt-3 flex flex-wrap gap-x-4 gap-y-1"
      >
        <span v-for="tom in tonsPresentes" :key="tom" class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span class="size-2.5 rounded-sm" :class="CLASSE_TOM[tom]" />
          {{ ROTULO_TOM[tom] }}
        </span>
        <span v-if="temSecundario" class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span class="size-2.5 rounded-sm" :class="CLASSE_SECUNDARIO" />
          {{ rotuloSecundario }}
        </span>
      </div>
    </div>
  </div>
</template>
