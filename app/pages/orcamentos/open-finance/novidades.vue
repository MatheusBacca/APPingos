<script setup lang="ts">
/**
 * Novidades do Open Finance — o que cada sincronização com o banco trouxe.
 *
 * É para onde leva o aviso do sino (`open_finance_novidades`). A pergunta da tela
 * é "o que chegou?": cada rodada de sincronização dos últimos 30 dias, com os
 * lançamentos que entraram nela, por conta e por cartão (o final), e onde cada
 * um está agora — na caixa de entrada, já lançado, ignorado.
 *
 * O aviso leva `?desde=` com o instante em que a rodada começou; aquela rodada
 * abre destacada. Sem o parâmetro (vindo pelo link da tela de Cartões), abre a
 * mais recente.
 *
 * Tudo aqui é da pessoa logada (RLS `user_id = auth.uid()`).
 */
import { InboxIcon, LandmarkIcon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatarDiaCurto, hojeIso } from '@/lib/datas'
import { useValoresOcultos } from '~/composables/useValoresOcultos'
import { useNovidadesOpenFinance } from '~/composables/useNovidadesOpenFinance'
import { useConexoesBancarias } from '~/composables/useContasBancarias'
import type { ConexaoBancaria } from '~/composables/useContasBancarias'
import { nomeDoBanco } from '~/lib/instituicoes'
import {
  ROTULO_DA_SITUACAO,
  quandoFoi,
  rodadaDoAviso,
  situacaoDaNovidade,
  ultimaSemNovidade,
} from '~/lib/novidades-open-finance'
import type { LinhaDeNovidade, Rodada, SituacaoDaNovidade } from '~/lib/novidades-open-finance'

definePageMeta({ larguraAmpla: true })

useHead({ title: 'Novidades do Open Finance · APPingos' })

const { dinheiro } = useValoresOcultos()
const route = useRoute()
const { data, isPending, isError } = useNovidadesOpenFinance()

const rodadas = computed(() => data.value?.rodadas ?? [])

/** A rodada do aviso, se veio de um; senão a mais recente. */
const destacada = computed<Rodada | null>(() => {
  const desde = typeof route.query.desde === 'string' ? route.query.desde : null
  return rodadaDoAviso(rodadas.value, desde) ?? rodadas.value[0] ?? null
})

const semNovidadeNaUltima = computed(() =>
  ultimaSemNovidade(data.value?.ultimaSincronizacao ?? null, rodadas.value),
)

const hoje = hojeIso()

/*
 * O que a sincronização trouxe é do mês de agora: a Caixa abre nele, e não no
 * mês em que o módulo estava (`useMesDeOrcamentos`) — que pode ser um mês antigo,
 * onde as compras recém-chegadas não aparecem.
 */
const caixaDeHoje = `/orcamentos/open-finance/caixa?mes=${hoje.slice(0, 7)}`

/** "hoje às 07:00", "ontem às 21:52" ou "24 de novembro às 07:00", em Brasília. */
function quando(iso: string): string {
  return quandoFoi(iso, hoje)
}

const { data: conexoes } = useConexoesBancarias()

function bancoDaConexao(c: ConexaoBancaria): string {
  const corrente = c.contas.find(x => x.tipo === 'conta') ?? c.contas[0]
  return nomeDoBanco(c, corrente?.nome ?? '')
}

function maiuscula(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${n} ${varios}`
}

const CLASSE_DA_SITUACAO: Record<SituacaoDaNovidade, string> = {
  na_caixa: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  pendente: 'bg-muted text-muted-foreground',
  compra: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  renda: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  aporte: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  ignorada: 'bg-muted text-muted-foreground',
  pagamento_fatura: 'bg-muted text-muted-foreground',
  transferencia_propria: 'bg-muted text-muted-foreground',
  valor_zero: 'bg-muted text-muted-foreground',
}

function situacao(l: LinhaDeNovidade): SituacaoDaNovidade {
  return situacaoDaNovidade(l)
}

function parcela(l: LinhaDeNovidade): string {
  return l.parcelas_total && l.parcelas_total > 1 ? ` · ${l.parcela_numero ?? '?'}/${l.parcelas_total}` : ''
}
</script>

<template>
  <div class="space-y-6">
    <OrcamentosCabecalho
      titulo="Novidades do banco"
      subtitulo="O que cada sincronização com o Open Finance trouxe nos últimos 30 dias. Só você vê."
      voltar-para="/orcamentos/open-finance"
      rotulo-do-voltar="Cartões"
    >
      <template #acoes>
        <Button as-child variant="outline" class="gap-1.5">
          <NuxtLink :to="caixaDeHoje">
            <InboxIcon class="size-4" />
            Caixa de entrada
          </NuxtLink>
        </Button>
      </template>
    </OrcamentosCabecalho>

    <!-- Fora da condição do banco: a compra lançada à mão também encerra uma previsão, e se desfaz aqui. -->
    <ComprasQueChegaram />

    <div v-if="isPending" class="space-y-3">
      <Skeleton class="h-14 w-full rounded-xl" />
      <Skeleton v-for="i in 3" :key="i" class="h-40 w-full rounded-xl" />
    </div>

    <Card v-else-if="isError">
      <CardContent class="text-sm text-muted-foreground">
        Não deu para carregar as novidades agora. Tente de novo em instantes.
      </CardContent>
    </Card>

    <Card v-else-if="!data?.conectado">
      <CardContent class="flex items-start gap-3 text-sm text-muted-foreground">
        <LandmarkIcon class="mt-0.5 size-5 shrink-0" />
        <p>
          Você ainda não conectou um banco. Quando conectar, cada sincronização aparece aqui com o que trouxe.
          <NuxtLink to="/orcamentos/open-finance/contas" class="font-medium text-primary underline-offset-2 hover:underline">
            Conectar meu banco
          </NuxtLink>
        </p>
      </CardContent>
    </Card>

    <template v-else>
      <!-- A pergunta de todo dia: a última sincronização trouxe algo? -->
      <!--
        Um banco por linha, com os três horários: quando o banco atualizou, quando
        o APPingos sincronizou e o último lançamento. É aqui que se vê se a
        demora é do banco ou do app.
      -->
      <div class="divide-y rounded-xl border bg-card" data-testid="horarios-dos-bancos">
        <div v-for="c in conexoes ?? []" :key="c.id" class="space-y-1.5 px-4 py-3">
          <p class="flex items-center gap-2 text-sm font-medium">
            <SeloDoBanco :banco="bancoDaConexao(c)" tamanho="xs" />
            {{ bancoDaConexao(c) || 'Banco' }}
          </p>
          <HorariosDoBanco :horarios="c" />
        </div>
        <p
          v-if="data.ultimaSincronizacao && semNovidadeNaUltima"
          class="flex items-start gap-2 px-4 py-3 text-sm text-muted-foreground"
        >
          <RefreshCwIcon class="mt-0.5 size-4 shrink-0" />
          <span>
            A sincronização de {{ quando(data.ultimaSincronizacao) }} não trouxe nada novo: os bancos ainda não
            mandaram lançamentos depois
            <template v-if="rodadas[0]">dos que chegaram {{ quando(rodadas[0].fim) }}</template><template v-else>da anterior</template>.
          </span>
        </p>
      </div>

      <Card v-if="!rodadas.length">
        <CardContent class="text-sm text-muted-foreground">
          Nenhum lançamento chegou do banco nos últimos 30 dias.
        </CardContent>
      </Card>

      <section
        v-for="r in rodadas"
        :key="r.inicio"
        class="overflow-hidden rounded-xl border bg-card"
        :class="r === destacada ? 'ring-2 ring-primary/40' : ''"
        :data-destacada="r === destacada ? 'sim' : undefined"
      >
        <details :open="r === destacada" class="group">
          <summary class="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/40">
            <h2 class="font-semibold">
              {{ maiuscula(quando(r.inicio)) }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{ plural(r.resumo.novas, 'lançamento novo', 'lançamentos novos') }}
              <template v-if="r.resumo.saidas > 0"> · {{ dinheiro(r.resumo.saidas) }} em saídas</template>
              <template v-if="r.resumo.entradas > 0"> · {{ dinheiro(r.resumo.entradas) }} em entradas</template>
              <template v-if="r.resumo.naCaixa > 0">
                · <span class="font-medium text-amber-700 dark:text-amber-300">{{ r.resumo.naCaixa }} na caixa</span>
              </template>
            </p>
          </summary>

          <div class="space-y-4 border-t px-4 py-3">
            <div v-for="g in r.grupos" :key="g.chave" class="space-y-1.5">
              <h3 class="flex items-center gap-2 text-sm font-medium">
                <SeloDoBanco :banco="g.banco" tamanho="xs" />
                <span>{{ g.banco }} · {{ g.conta }}</span>
                <span v-if="g.cartao_final" class="tabular-nums text-muted-foreground">•••• {{ g.cartao_final }}</span>
              </h3>

              <ul class="divide-y rounded-lg border">
                <li
                  v-for="l in g.linhas"
                  :key="l.id"
                  class="flex items-start gap-3 px-3 py-2 text-sm"
                >
                  <div class="min-w-0 flex-1 space-y-0.5">
                    <p class="truncate" :title="l.descricao">
                      {{ l.descricao }}<span class="text-muted-foreground">{{ parcela(l) }}</span>
                    </p>
                    <p class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <span class="whitespace-nowrap">{{ formatarDiaCurto(l.data) }}</span>
                      <span
                        class="rounded-full px-1.5 py-px font-medium"
                        :class="CLASSE_DA_SITUACAO[situacao(l)]"
                      >
                        {{ ROTULO_DA_SITUACAO[situacao(l)] }}
                      </span>
                    </p>
                  </div>
                  <span
                    class="shrink-0 whitespace-nowrap text-right font-medium tabular-nums"
                    :class="l.sentido === 'entrada' ? 'text-emerald-600 dark:text-emerald-400' : ''"
                  >
                    {{ l.sentido === 'entrada' ? '+' : '−' }} {{ dinheiro(l.valor) }}
                  </span>
                </li>
              </ul>
            </div>

            <div v-if="r.resumo.naCaixa > 0" class="flex justify-end">
              <Button as-child size="sm" class="gap-1.5">
                <NuxtLink :to="caixaDeHoje">
                  <InboxIcon class="size-4" />
                  Dar destino na caixa de entrada
                </NuxtLink>
              </Button>
            </div>
          </div>
        </details>
      </section>
    </template>
  </div>
</template>
