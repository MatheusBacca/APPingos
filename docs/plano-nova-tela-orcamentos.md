# Plano: a nova tela de Orçamentos

> 26/12/2026. Decisões da entrevista. Protótipo: `orcamentos-tela-escolhida.html` (dados fictícios).
> Substitui o topo do painel previsto em `docs/plano-leitura-do-mes-orcamentos.md` (03/12).

## Objetivo

Abrir Orçamentos e saber se o mês está bem, como deve fechar, quanto está em cada fatura e em que mês cabe a próxima compra, tanto no meu mês quanto no do casal.

## A tela, na ordem

1. **Seletor de mês** e botão **Meu mês / Casal**. Uma linha resume o selo da outra visão.
2. **Selo e projeção:** Bem, Atenção ou Mal, quanto deve fechar, gasto até agora, o que ainda deve gastar e a sobra.
3. **Mês a mês e calendário, num cartão só** (31/12/2026): em cima, o gráfico dos meses, onde se escolhe um; embaixo, os dias dele, com gasto de cada dia pela cor, fechamento e vencimento de faturas, salário, contas fixas e compras previstas. Tocar em um dia lista os itens. No celular, marcadores com a lista embaixo.
4. **Faturas** e **Interesses** na coluna ao lado (no celular, depois do calendário).
5. **Acerto do casal** e **Categorias**, em cartões compactos no fim.

Saldo em contas, metas, outros espaços e movimentações saem do painel e continuam nas telas de detalhe.

## Regras de cálculo

| Tema | Regra |
| --- | --- |
| Gasto do meu mês | Gastos pessoais + minha parte real das compras do casal, de qualquer origem (cartão, Pix, boleto, débito) |
| Contribuição ao casal | Não entra no meu gasto, porque minha parte já entrou. É a referência da visão Casal, e a diferença entre as duas aparece indicada |
| Ainda na caixa de entrada | Saída sem destino conta inteira no meu mês até ser classificada, com aviso de quanto é. Não aparece no Casal |
| Não é gasto | Pagamento de fatura, transferência própria, aplicação, resgate e item ignorado. Aplicação classificada como compra pessoal também não: quem diz é o lançamento do banco, gravado em `compra.aplicacao` (31/12/2026) |
| Selo do meu mês | Projeção contra a soma das saídas do planejamento ativo |
| Selo do casal | Projeção do gasto do espaço contra a soma das contribuições |
| Faixas | Bem até a referência, Atenção até 10% acima, Mal depois disso |
| Projeção do mês aberto | Já gasto + contas fixas que faltam + ritmo diário dos últimos 90 dias × dias restantes |
| Meses futuros | Parcelas + contas fixas + gasto típico de 90 dias + compras previstas |
| Contas fixas | Detectadas pelas repetições em 90 dias. A pessoa pode corrigir |
| Sobra | Salário − gasto do meu mês − aportes em metas |
| Mês do cartão | O do ciclo, como na v1.20.1: a fatura que vence em janeiro é o mês de dezembro |
| Fatura | Valor inteiro cobrado pelo banco, com a minha parte indicada |
| Sem planejamento ativo | Convida a criar um e usa a média dos últimos 3 meses enquanto isso |

## Interesses e compra prevista

- Escolher um Interesse mostra, mês a mês, se ele cabe. Quando não cabe, a tela diz quanto falta por mês.
- "Prever" cria uma **compra prevista** separada de `compra`: não entra no acerto nem em Chico Moedas como gasto realizado.
- Interesse do casal: os dois veem e podem remover. A divisão padrão é meio a meio, e cada um conta a sua parte.
- A previsão guarda o preço do dia e avisa se ele mudar.
- Quando a compra chega no extrato, o app **liga sozinho** (valor e estabelecimento parecidos). A previsão sai, o Interesse vira convertido, e a ligação aparece em Novidades do dia, com Desfazer.
- Se houver mais de uma previsão possível, o app não liga: pergunta. Enquanto espera a resposta, só a compra conta na projeção, não a previsão.
- Mês encerrado sem a compra: a previsão sai da conta e fica como "Não aconteceu", com escolher outro mês ou desistir.

## Aviso

Uma notificação no app quando o selo piora, no máximo uma por mudança no mês. É calculada depois da leitura das 7h.

## Mesmos números em todas as telas

É o requisito principal da entrega.

- **Uma conta só:** funções puras em `app/lib/`, usadas pelo painel, Planejamento, Chico Moedas, cartões, resumo do início e pelo aviso no servidor. Nenhuma tela soma por conta própria.
- **Muda o Planejamento:** hoje "Meu mês" desconta a contribuição (`projecaoPessoal`, `compararPlano`). Passa a usar a minha parte real, para os dois membros.
- **Privacidade:** fatura, extrato, salário e plano são só da pessoa. A visão Casal usa apenas dados do espaço.
- **Testes:** compra dividida, parcela que vira o mês, estorno, compra em dólar, Pix entre os dois, item não classificado, virada de fatura, compra prevista ligada, desfeita e vencida, e a igualdade do total entre as telas.
- **Conferência real:** antes de publicar, comparar o total de um mês fechado com a fatura do banco.

## Etapas (uma versão só)

1. Conta única do mês (eu e casal), com testes, e troca nas telas que já existem.
2. Tela nova: selo, calendário, mês a mês, faturas, acerto e categorias.
3. Compra prevista: migration, regras de acesso, simulação e calendário.
4. Ligação com o extrato, Novidades com Desfazer e previsões vencidas.
5. Aviso quando o selo piora.
6. Celular, tema escuro, ocultar valores, revisão e conferência com um mês real.

A migration só acrescenta tabela e colunas, então voltar à versão anterior não perde dados. Aplicar em produção depende do seu sim.

## Onde está no código

- A conta: `supabase/functions/_shared/conta-do-mes.ts` (app por `useContaDoMes`, servidor por `depois-da-leitura.ts`).
- "Esta compra é aquela?": `_shared/compras-previstas.ts`. Gravar e desfazer: `ligar_compra_prevista` e `desfazer_compra_prevista`.
- O aviso: `avisar_selo_piorou`, chamado depois de cada leitura do banco.
- Verificações SQL em `supabase/verificacoes/`: `compras_previstas_rls`, `ligar_compra_prevista`, `aviso_do_selo`, `aplicacao_nao_e_gasto`, `compras_recorrentes`.
- As contas de todo mês (`compra_recorrente`): `tornar_recorrente` ensina, `lancar_recorrente` lança a cobrança mesmo pendente e antes do cartão designado, `desfazer_recorrentes_sumidas` tira a pendente que o banco desistiu e `conferir_recorrentes` dá por cancelada a que não veio. O peso na previsão está em `_shared/recorrentes.ts`.

Publicar pede as cinco migrations de 26, 27 e 31/12/2026 e um novo deploy das funções `enviar-emails` (o texto do aviso) e `sincronizar-pluggy`, nesta ordem.

## Riscos

- **O número da sobra muda** para os dois no Planejamento. A nota da versão precisa explicar.
- **Contas fixas com só 3 repetições** podem ser detectadas errado no começo.
- **Ligação automática errada** encerra o Interesse. Por isso o Desfazer e a regra de perguntar em caso de dúvida.
- **Versão grande:** cada etapa tem commit e revisão próprios, mesmo saindo tudo junto.
