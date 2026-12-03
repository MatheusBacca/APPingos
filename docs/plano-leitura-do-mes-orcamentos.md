# Plano — a leitura do mês em Orçamentos

> 03/12/2026. Branch `leitura-do-mes`. Continua a v1.20.0 ("Quanto do mês foi seu", PR #22), que
> criou o mês único do módulo (`useMesDeOrcamentos`) e a minha parte em destaque no Chico Moedas.
> Ponto de partida: uma tela de referência de "mês fechado" enviada pelo usuário, adaptada aos
> dados que o app já tem.

## Por que

Hoje cada tela de Orçamentos conta o mês de um jeito. O painel é uma grade de cartões
independentes; Chico Moedas, Planejamento e Caixa têm cabeçalhos e números próprios. Num mês
fechado, nenhuma delas responde de uma vez às perguntas de quem quer saber **como foi o mês**:

1. quanto a gente gastou, e quanto disso foi meu;
2. onde o dinheiro foi parar;
3. quem pagou e se o mês já foi acertado;
4. se eu fiquei dentro do que planejei;
5. como este mês se compara aos anteriores.

A proposta é **uma leitura do mês, com o mesmo desenho para o módulo inteiro**: o painel passa a
ser essa leitura, e as subtelas detalham um bloco dela com o mesmo cabeçalho e a mesma linha de
números. Vale para o mês aberto, o fechado e o futuro; o que muda entre eles é a ênfase, não a
estrutura.

## Decisões já tomadas

| Assunto | Decisão |
| --- | --- |
| Status de pagamento | Só **"Mês pago"**, pelo acerto do mês (`acerto_mes`). Nada de status por compra. |
| De quem é o plano | O plano é **da pessoa**. O realizado comparado com ele é a **minha parte das compras do casal mais os meus gastos pessoais**. |
| Plano de um mês passado | Vale o **planejamento vigente naquele mês**, não o de hoje. |
| Exportar relatório | Fora por enquanto. |
| Dados além da referência | Entram: salário recebido, sobra do mês, aportes em metas e caixinhas, faturas de cartão, pendências da caixa de entrada. |

## Decisões em aberto

1. **Histórico de qual planejamento estava ativo.** O app guarda as versões de cada planejamento
   (`planejamento_versao.decidida_em`), mas não *quando cada planejamento esteve ativo*
   (`planejamento.ativo` é só um booleano). Duas saídas:
   - **a) aproximada, sem migration:** usar o planejamento ativo hoje, na versão aceita mais recente
     com `decidida_em` até o fim do mês. Erra se a pessoa trocou de planejamento depois.
   - **b) exata, com migration:** registrar as ativações (`planejamento_ativacao`, com
     `ativado_em`/`desativado_em`, gravadas pela RPC `ativar_planejamento`). Para meses anteriores
     ao registro, cai na saída (a).
   - *Recomendação:* (b), porque é a única que cumpre "o vigente naquele mês" daqui para frente.
2. **O que sai do painel atual.** Saldo em contas, Outros espaços, Últimas movimentações e Metas
   em evolução não estão na referência. *Recomendação:* Saldo em contas e Metas entram na faixa
   "O resto do mês"; Outros espaços vira uma linha da mesma faixa; Últimas movimentações sai para a
   Caixa de entrada, que já é a tela delas.
3. **Rosca ou barras em "Onde foi".** A referência usa rosca. *Recomendação:* barras horizontais,
   como o `GraficoCategorias` já faz. O comprimento da barra é a porcentagem, e a minha parte cabe
   dentro dela na cor do tema; numa rosca, as duas leituras disputam o mesmo anel.

## Regras visuais do módulo

- **Cor do tema = o que é meu; cinza = o dos outros.** É a regra que a v1.20.0 aplicou no Chico
  Moedas, agora em todo o módulo.
- **Verde e vermelho só para "a favor" e "contra"**: diferenças do planejado e variações. Gasto
  maior que o anterior é vermelho.
- **Todo número grande vem com a comparação ao lado**: contra o mês anterior ou contra o planejado.
- **O mês do filtro fica marcado em todo gráfico de meses** (contorno e rótulo na cor do tema,
  como o `GraficoBarras` já faz com `selecionada`).
- **O olho esconde todo valor em dinheiro**, como hoje (`useValoresOcultos`).
- **Ordem de leitura fixa**: os blocos aparecem sempre na mesma ordem, em qualquer tela e estado.

## Os blocos, na ordem de leitura

### 1. Cabeçalho do mês

Seletor de mês (o mês único do módulo), olho, Nova compra e um selo de estado:

| Estado | Selo |
| --- | --- |
| Aberto | "Em aberto · X% do mês passou" (`fracaoDoMes`) |
| Fechado, acertado | "Fechado · Mês pago em DD/MM" (`acerto_mes.pago_em`) |
| Fechado, sem acerto | "Fechado · Daiane deve R$ X a Matheus" (`saldoDoMes`) |
| Futuro | "Já comprometido" |

Componente novo `CabecalhoDoMes`, usado no painel e em todas as subtelas.

### 2. Quatro números

| Número | Conta | Comparação |
| --- | --- | --- |
| Gasto do espaço | `totalDoMes(compras)` | vs. mês anterior (`variacaoEntre` sobre `useSerieMensal`) |
| Minha parte | `meuBolso(compras, pessoais, eu)` | % do total e vs. mês anterior |
| Planejado para mim | soma das linhas `sai` do plano vigente no mês | — |
| Diferença do planejado | minha parte − planejado | % acima ou abaixo |

No mês aberto, a diferença vira **projeção pelo ritmo** (minha parte ÷ fração do mês passada).
No mês futuro, os números mostram só o que as parcelas já comprometeram.

Componente novo `NumeroDoMes` (valor, rótulo, comparação com sinal e cor).

### 3. Onde foi

Categorias com **total, sua parte e % do total**, pela `gastoPorCategoria(compras, minhaParteDe)`
da v1.20.0, mais **maior gasto do mês** e **número de compras**. Clicar abre a categoria
(`CategoriaCompras`, que já mostra a minha parte).

### 4. Pessoas e acerto

Dois modos:
- **Por pessoa**: quanto do mês é de cada um (`saldoDoMes` → `devido`).
- **Por pagador**: quanto cada um pagou (`saldoDoMes` → `pago`).

Embaixo, o selo do acerto. "Marcar como pago" (`AcertoBotao`) só aparece em mês aberto ou fechado
sem acerto. Some no mês futuro.

### 5. Planejado × realizado

`compararPlano(linhas, realizado)` (`app/lib/financas-compartilhadas.ts`) já compara o plano por
categoria e devolve o que ficou **fora do plano**. Duas mudanças:
- **o realizado** passa a ser a minha parte do casal mais os meus pessoais, por categoria (hoje o
  Planejamento passa só os pessoais);
- **o plano** é o vigente no mês (ver Decisão em aberto 1).

Um aviso destaca a categoria que mais estourou: "Você gastou R$ X a mais do que o planejado em
Mercado".

### 6. Comparativo com outros meses

Este mês, o anterior e a **média dos 3 meses anteriores**, em três modos: total, sua parte e por
categoria. O gráfico de barras marca o mês do filtro e, clicado, troca o filtro (já funciona no
painel).

### 7. Despesas do mês

Tabela com data, despesa e categoria, pagador, valor, sua parte e a dos outros. Filtro por
categoria e por pagador, ordenação por data ou valor, linha de total. Reaproveita a lógica da
`ListaDeCompras` (minha parte, compra só dos outros em cinza). No celular, vira a lista em cartões.

### 8. O resto do mês

Uma faixa compacta, um item por dado:

| Item | Fonte |
| --- | --- |
| Salário recebido | `useRendaRecebida`, `rendaDaCompetencia` |
| Sobra do mês | `useProjecoesDoMes` → `Projecao.sobra` |
| Guardado em metas e caixinhas | `useAportesDoMes`, `aplicadoNasCaixinhas` |
| Faturas de cartão | `useCartoes`, `usePagamentosDeFatura` |
| Sem destino na caixa | `usePendenciasDoEspaco` |
| Saldo em contas e outros espaços | o que hoje está no painel (Decisão em aberto 2) |

## O que muda com o estado do mês

| Bloco | Aberto | Fechado | Futuro |
| --- | --- | --- | --- |
| Selo | "X% do mês passou" | Mês pago / quem deve | Já comprometido |
| Diferença do planejado | projeção pelo ritmo | valor final | só o comprometido |
| Pessoas e acerto | acerto em andamento | Mês pago ou quem deve | escondido |
| Planejado × realizado | parcial, com ritmo | final | só o plano |
| Despesas | até hoje | o mês inteiro | só parcelas |
| Sem destino na caixa | em destaque | "ficou para trás" | escondido |

## Etapas

Cada etapa fecha com os testes direcionados, `npm run verificar` e um code review do que entrou.

### Etapa 1 — Fundação (lib + componentes base)

Funções puras, com teste em `test/`:
- `planoVigenteEm(planos, competencia)`: a versão que valia no mês (e, com a Decisão 1b, o
  planejamento que estava ativo);
- `realizadoParaPlano(compras, pessoais, eu)`: minha parte por categoria, no formato de
  `RealizadoDoMes`;
- `mediaDosMeses(pontos, competencia, n)`;
- `resumoDoMes(compras)`: maior gasto, número de compras, parceladas;
- `situacaoDoAcerto(acertos, saldos, competencia)`: pago em, ou quem deve quanto.

Componentes: `CabecalhoDoMes` e `NumeroDoMes`.

Se a Decisão 1 for (b): migration `planejamento_ativacao` + ajuste da RPC `ativar_planejamento`,
aplicada no teste antes de qualquer tela depender dela.

### Etapa 2 — Painel como leitura do mês

`app/pages/orcamentos/index.vue` com os blocos 1 a 8, nos três estados. Uma coluna no celular;
grade no computador (números em 4 colunas; "Onde foi", "Pessoas" e "Planejado" lado a lado;
"Comparativo" e "Despesas" embaixo). Os cartões que saem do painel vão para onde a Decisão 2
mandar.

### Etapa 3 — Subtelas no mesmo padrão

- **Chico Moedas**: `CabecalhoDoMes` + quatro números no topo; o resto continua sendo o detalhe dos
  gastos.
- **Planejamento**: mesmo topo; `PlanoComparadoCartao` passa a receber o realizado da Etapa 1 e o
  plano vigente no mês.
- **Caixa de entrada**: só o `CabecalhoDoMes`.

### Etapa 4 — Acabamento e lançamento

Celular, tema claro e escuro, olho, estados vazios (mês sem compra, sem plano, sem acerto),
verificação visual no navegador com a conta de teste, versão nova pelo `npm run release` e o
roteiro de produção de sempre.

## Riscos

- **Mais consultas por tela.** O painel passa a pedir série do ano, aportes, renda e acertos de uma
  vez. Reaproveitar as chaves de cache que já existem e só habilitar cada query quando o bloco
  aparece.
- **Categoria do plano é texto.** O casamento é pelo nome normalizado; uma categoria renomeada
  depois do plano cai em "fora do plano". Mostrar isso como está, sem tentar adivinhar.
- **Painel mais longo no celular.** A ordem de leitura fixa ajuda, mas os blocos 6 e 7 precisam
  abrir recolhidos no celular.
