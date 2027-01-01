<script setup lang="ts">
/**
 * "Como a tela funciona" — o guia do painel de Orçamentos.
 *
 * As seções seguem a ordem da tela, com os mesmos nomes: quem abre o guia por causa
 * de um número acha a explicação dele na mesma posição em que o viu. Cada uma diz de
 * onde o número vem e quem mais o vê.
 */
import { ExternalLinkIcon } from '@lucide/vue'
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogScrollContent,
  DialogTitle,
} from '@/components/ui/dialog'

const aberto = defineModel<boolean>('aberto', { required: true })

const SECOES = [
  {
    titulo: 'Meu mês e Casal',
    texto: '"Meu mês" é o que é só seu mais a sua parte das compras divididas, de qualquer origem. "Casal" é o que vocês compraram juntos, pelo valor cheio, igual para os dois. Um não se soma ao outro: a sua parte já está dentro do casal. Salário, faturas e extrato são seus e não aparecem na visão do casal.',
  },
  {
    titulo: 'Minha fatura',
    texto: 'Em "Meu mês", o número grande é a sua parte nas faturas do mês escolhido, as que vencem no mês seguinte: suas compras no cartão, a sua parte das divididas, as parcelas do mês que o banco ainda não listou e o que espera destino na caixa de entrada. É o mesmo valor em "Mês a mês" e em "Faturas". "Fora do cartão" é o resto: Pix, transferência, conta e a sua parte do que outra pessoa pagou. O total do mês soma os dois, e é ele que se compara com o planejamento e sai do salário.',
  },
  {
    titulo: 'Bem, Atenção ou Mal',
    texto: 'É a cor do total do mês em "Meu mês" e dos valores de "Gasto até agora" e "Deve fechar em" em "Casal": verde vai bem, amarelo pede atenção, vermelho vai mal. Compara como o mês deve fechar com o seu limite: as saídas do planejamento ativo em "Meu mês", a soma das contribuições em "Casal". Até o limite vai bem; até 10% acima, atenção; daí em diante, mal. Sem planejamento, o limite é a média dos três últimos meses. Quando o seu mês piora, chega um aviso no sino.',
  },
  {
    titulo: 'Como o mês deve fechar',
    texto: 'É o que já foi gasto, mais as contas fixas que ainda não vieram, as compras previstas e o seu dia a dia (a média por dia dos últimos 90 dias, pelos dias que faltam). O que está na caixa de entrada conta inteiro em "Meu mês" até você dar um destino. Aplicação e resgate não são gasto, mesmo classificados como pessoais. A contribuição ao casal não entra: a sua parte real das compras já está no gasto.',
  },
  {
    titulo: 'Calendário',
    texto: 'Os dias do mês escolhido no gráfico de cima. Quanto mais forte a cor, maior o gasto; toque em um dia para ver o que tem nele. As marcas mostram contas fixas esperadas, compras previstas, salário e quando cada fatura fecha e vence. Conta fixa é a que se repetiu todo mês nos últimos três, em dia e valor parecidos; se uma não for, toque em "Não é fixa". A que você marca como "Vem todo mês", na caixa de entrada, é esperada desde a primeira: entra sozinha quando o banco traz e sai da previsão se parar de vir. Parcela de compra antiga aparece no dia 1.',
  },
  {
    titulo: 'Mês a mês',
    texto: 'Os três meses que passaram, o de agora e os próximos oito. Nos que vêm, as parcelas, as contas fixas e as previstas já são conhecidas; o cinza é a estimativa do dia a dia. A linha tracejada é o seu limite. Clique num mês para abri-lo na tela, ou em "Tabela" para ver os números.',
  },
  {
    titulo: 'Faturas',
    texto: 'A sua parte em cada cartão e, menor, a fatura inteira, que é o que se paga ao banco; a diferença volta no acerto do casal. O mês da fatura é o do ciclo: a que vence em janeiro é a de dezembro.',
  },
  {
    titulo: 'Interesses',
    texto: 'Escolha um interesse para ver em que mês ele cabe, à vista ou em parcelas. Tocar num mês põe a compra na tela inteira sem gravar nada; "Prever" grava. Uma compra prevista só entra na projeção, nunca no acerto. A do casal aparece para os dois, dividida em partes iguais.',
  },
  {
    titulo: 'Quando a compra acontece',
    texto: 'Se o valor e a loja batem com o que chegou do banco, a compra é ligada à previsão e o interesse é concluído; dá para desfazer em Novidades do banco. Na dúvida, a tela pergunta. Se o mês passou e nada aconteceu, a previsão sai da conta e você escolhe outro mês ou desiste.',
  },
  {
    titulo: 'Acerto e Categorias',
    texto: 'Quem deve a quem pelas compras do casal, no mês aberto e no anterior ainda não acertado, e em que o dinheiro foi gasto na visão aberta. Os dois levam a Chico Moedas.',
  },
  {
    titulo: 'O olho',
    texto: 'Esconde os valores em dinheiro em todas as telas de Orçamentos e lembra a escolha neste aparelho.',
  },
]
</script>

<template>
  <Dialog v-model:open="aberto">
    <DialogScrollContent class="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Como esta tela funciona</DialogTitle>
        <DialogDescription>
          Como o seu mês está indo, como ele deve fechar e o que ainda cabe nele.
        </DialogDescription>
      </DialogHeader>

      <ol class="space-y-4 text-sm">
        <li v-for="(secao, i) in SECOES" :key="secao.titulo" class="flex gap-3">
          <span class="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {{ i + 1 }}
          </span>
          <div>
            <h3 class="font-medium">{{ secao.titulo }}</h3>
            <p class="mt-0.5 text-muted-foreground">{{ secao.texto }}</p>
          </div>
        </li>
      </ol>

      <!--
        O caminho para os cartões de banco ganharem número: cadastrar o banco no
        MeuPluggy primeiro, e só então conectá-lo aqui. Sem o primeiro passo, o
        "Conectar banco" do APPingos não encontra conta nenhuma.
      -->
      <section class="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <h3 class="font-medium">Para conectar um banco novo</h3>
        <ol class="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>
            Cadastre o banco no MeuPluggy, em
            <a
              href="https://meu.pluggy.ai/overview"
              target="_blank"
              rel="noopener"
              class="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
            >meu.pluggy.ai/overview <ExternalLinkIcon class="size-3.5" /></a>.
          </li>
          <li>
            Depois, conecte-o no APPingos em
            <NuxtLink to="/orcamentos/open-finance/contas" class="font-medium text-primary underline-offset-2 hover:underline" @click="aberto = false">
              Open Finance › Contas
            </NuxtLink>.
          </li>
        </ol>
        <p class="text-muted-foreground">
          O passo a passo completo está no
          <NuxtLink to="/orcamentos/open-finance/como-funciona" class="font-medium text-primary underline-offset-2 hover:underline" @click="aberto = false">
            guia do Open Finance
          </NuxtLink>.
        </p>
      </section>
    </DialogScrollContent>
  </Dialog>
</template>
