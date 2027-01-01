/**
 * O changelog do APPingos — a única fonte de verdade das versões.
 *
 * No mesmo molde de `app/modules.ts`: um registro em TypeScript, versionado no
 * git, lido por quem precisa. A tela `/novidades` desenha a timeline daqui, e o
 * `npm run release` acrescenta a entrada nova no topo.
 *
 * POR QUE NÃO UMA TABELA NO BANCO. Foi a primeira ideia, e ela custa mais do que
 * entrega: uma tabela `app_versao` daria changelog atualizável sem deploy — só
 * que changelog descreve o que ESTE build faz, então "sem deploy" não é vantagem,
 * é incoerência (a pessoa leria sobre uma versão que o app dela não tem). Em
 * troca vinham tabela, RLS, tipos gerados, uma consulta com skeleton de carga e
 * uma tela que não abre offline. Aqui a timeline é instantânea, funciona com o
 * PWA sem rede, e o teste de `test/changelog.test.ts` alcança o conteúdo.
 *
 * A NOTIFICAÇÃO É OUTRA COISA, e é ela que precisa do banco: "chegou a versão
 * v1.000.0" é uma linha por pessoa, com estado de lida, e nasce de uma migration
 * por release (ver `supabase/migrations/*_notificacoes_versao.sql`). O título e a
 * descrição vão gravados em `dados` como snapshot — o mesmo desenho do resto do
 * motor de notificações, e o que faz o aviso continuar legível para quem só abrir
 * o app duas versões depois.
 *
 * Isso significa o mesmo texto em dois lugares (aqui e na migration do release).
 * Não é copiar à mão: `npm run release` escreve os dois de uma vez, a partir do
 * que você digitou uma vez só.
 */
import { formatarVersao } from '~/lib/notificacoes'

export interface Lancamento {
  /** `MAIOR.MENOR.CORRECAO` — sem o `v`, que é coisa de exibição. */
  versao: string
  /** O que a pessoa vê primeiro. Curto, e sobre o que ela ganhou. */
  titulo: string
  /** Uma ou duas frases. É o corpo da notificação e a linha da timeline. */
  descricao: string
  /** `YYYY-MM-DD` do dia em que a versão foi publicada. */
  data: string
}

/**
 * Do mais recente para o mais antigo — a ordem em que a timeline é lida.
 *
 * As entradas anteriores a v1.000.0 são retroativas: o projeto rodou cinco
 * semanas sem numeração, e uma timeline que começa vazia esconde tudo o que já
 * existe no app. Elas vêm de `docs/notion-changelog.md` e do histórico do git,
 * agrupadas por marco (o que a pessoa notou), não por commit. Nenhuma delas
 * gerou notificação: só o que é publicado a partir de v1.000.0 avisa.
 */
export const LANCAMENTOS: Lancamento[] = [
  {
    versao: '1.24.0',
    titulo: 'Sua fatura do mês em destaque',
    descricao: 'Em Orçamentos, "Meu mês" abre com a sua parte nas faturas do mês, igual no gráfico e na lista de cartões. Pix e transferências ficam à parte, e o total continua comparado com o planejamento.',
    data: '2026-12-31',
  },
  {
    versao: '1.23.0',
    titulo: 'Veja o mês antes de ele chegar',
    descricao: 'A tela de Orçamentos mostra quanto o mês deve fechar, seu e do casal, com calendário e os próximos meses. E as contas de todo mês, como assinaturas, entram sozinhas quando o banco traz.',
    data: '2026-12-31',
  },
  {
    versao: '1.22.0',
    titulo: 'Confirme a compra antes do banco',
    descricao: 'As compras pendentes do cartão já podem ser divididas na Caixa de entrada. Quando o banco confirmar, o app liga sozinho, sem duplicar.',
    data: '2026-12-31',
  },
  {
    versao: '1.21.0',
    titulo: 'Cada lugar com o nome que você der',
    descricao: 'Em Orçamentos, as regras aprendidas guardam um nome seu para o estabelecimento: digite na descrição ao classificar, ou toque no lápis em Regras aprendidas, e as próximas compras de lá já chegam com esse nome — o açougue do extrato vira o Frigo Life.',
    data: '2026-12-06',
  },
  {
    versao: '1.20.1',
    titulo: 'As compras do cartão no mês certo',
    descricao: 'O que entra pelo cartão agora cai no mês do ciclo da fatura — a que fecha no começo de dezembro é o acerto de novembro — e as compras que ficavam presas como pendentes voltam a aparecer na caixa de entrada.',
    data: '2026-12-06',
  },
  {
    versao: '1.20.0',
    titulo: 'Quanto do mês foi seu',
    descricao: 'Em Orçamentos, o mês escolhido vale para todas as telas do módulo. No Chico Moedas, gráficos e tabelas mostram a sua parte na cor do tema e a dos outros em cinza, e a tabela por mês acompanha o ano do filtro.',
    data: '2026-12-02',
  },
  {
    versao: '1.19.0',
    titulo: 'Finanças a dois',
    descricao: 'No espaço do casal, cada um escolhe o que mostra ao outro (contas, extrato, cartões, investimentos, gastos e salário) e pode deixá-lo montar planejamentos por você. As sugestões dele viram versões que você aceita ou recusa, e o Planejamento mostra lado a lado o seu mês, o do espaço e o dele.',
    data: '2026-11-28',
  },
  {
    versao: '1.18.0',
    titulo: 'O banco avisa o que chegou',
    descricao: 'Um aviso no sino quando a sincronização com o Open Finance traz lançamentos novos, uma tela com o que cada sincronização trouxe e, em cada banco, quando ele atualizou, quando o APPingos sincronizou e o último lançamento.',
    data: '2026-11-28',
  },
  {
    versao: '1.17.0',
    titulo: 'O acerto entra no salário',
    descricao: 'O Salário do mês virou uma conta: as faturas com o que você vai receber ou deve no acerto, o investido e o que sobra do salário. Um olho ao lado de "Como funciona" esconde os valores de Orçamentos, e os investimentos agora moram no Planejamento.',
    data: '2026-11-25',
  },
  {
    versao: '1.16.0',
    titulo: 'Cada espaço no seu painel',
    descricao: 'O painel de Orçamentos agora segue o espaço aberto: o Planejamento mostra os gastos do espaço semana a semana, com o acerto do mês no compartilhado e o que você tem a pagar do salário no pessoal. Gastos do mês e Em que foi começam pelo espaço aberto e mostram, numa linha por espaço, quanto os outros tiram do seu mês. As cores da barra do salário se ajustam em Espaços › Seu salário, e o painel se acomoda em celular, tablet e computador.',
    data: '2026-11-25',
  },
  {
    versao: '1.15.0',
    titulo: 'Orçamentos num painel só',
    descricao: 'O mês inteiro numa tela: o saldo das contas, os gastos com as faturas abertas, o salário repartido entre faturas, investido e livre, o planejado semana a semana e as últimas movimentações do extrato. Cada cartão abre a sua tela, em tela larga no computador, e o "Como funciona" explica cada número.',
    data: '2026-11-24',
  },
  {
    versao: '1.14.0',
    titulo: 'Cada banco com a sua cara, e as caixinhas no Planejamento',
    descricao: 'Os bancos aparecem com nome, ícone e cores de verdade, e contas e cartões ganham apelido. O pagamento de fatura entre bancos é reconhecido e sai da caixa sozinho. O salário se ajusta no Planejamento e vale dali em diante. Com o CPF cadastrado, os Pix entre vocês aparecem como "Pinga Fogo transferiu para Bixo Pingo". E as aplicações e resgates do extrato agora vão para caixinhas, que podem alimentar uma meta.',
    data: '2026-11-20',
  },
  {
    versao: '1.13.0',
    titulo: 'Cada cartão no seu espaço',
    descricao: 'O virtual do casal e o físico pessoal da mesma fatura agora vão cada um para o seu lugar. E chegaram o saldo das contas, o fechamento e os juros de cada fatura, a mensagem do Pix e a multa do boleto.',
    data: '2026-11-19',
  },
  {
    versao: '1.12.0',
    titulo: 'A caixa por mês, e o que falta no acerto',
    descricao: 'A Caixa de entrada agora vai mês a mês, com um calendário ao lado que mostra quantas compras chegaram em cada dia — toque num dia para ver só ele, e o que ficou de meses anteriores está a um toque. No Chico Moedas, as compras do cartão do casal que ainda esperam destino aparecem antes do acerto, e os dois veem quantas faltam. E Orçamentos parou de escapar da tela no celular.',
    data: '2026-11-19',
  },
  {
    versao: '1.11.0',
    titulo: 'Cartões, categorias e a caixa que aprende',
    descricao: 'Open Finance abre nos seus cartões: a fatura aberta, quando fecha e vence e quanto do limite já foi. As compras ganham o ícone da categoria e o selo da loja, e a caixa de entrada aprende com as suas escolhas — o que ela já sabe, você aceita num toque.',
    data: '2026-11-17',
  },
  {
    versao: '1.10.1',
    titulo: 'Open Finance numa aba só',
    descricao: 'Em Orçamentos, Caixa de entrada, Contas e o guia agora moram juntos na aba Open Finance, cada um numa seção. E as abas subiram para o lado do título, com o botão da tela logo abaixo delas.',
    data: '2026-11-16',
  },
  {
    versao: '1.10.0',
    titulo: 'O extrato chega na hora',
    descricao: 'Conectou o banco? Não precisa esperar o dia seguinte: na Caixa de entrada, "Trazer agora" busca os últimos 90 dias do extrato na hora. Quem não apertar recebe tudo do mesmo jeito na sincronização das 7h.',
    data: '2026-11-16',
  },
  {
    versao: '1.9.0',
    titulo: 'Planejamento e Open Finance',
    descricao: 'Orçamentos ganhou a aba Planejamento: cada um informa o salário e vê quanto entra no casal e como o mês fecha. Em Objetivos, as metas têm aportes, progresso e uma sugestão de quanto guardar por mês, e um interesse vira meta com um toque. E dá para conectar o banco pelo Open Finance: o extrato chega numa caixa de entrada só sua, onde você decide se cada gasto é do casal ou só seu, e o Pix do acerto marca o mês como pago sozinho.',
    data: '2026-11-15',
  },
  {
    versao: '1.8.0',
    titulo: 'Menos tela, mais resposta',
    descricao: 'O acerto do mês saiu do card e virou uma linha na barra de Orçamentos, com a conta a um clique — e "Em que foi" agora alterna entre as categorias e a lista corrida das compras do mês. Em Filmes, o plano que ninguém cumpriu volta sozinho para Disponível depois de dois dias, o calendário marca uma bolinha por filme (e não uma por pessoa), e o cartaz da busca abre a ficha com sinopse antes de você adicionar. Em Objetivos dá para mover o status pelo próprio card e ver de quem é cada interesse e quem vai dar de presente. E os seus Pins agora aparecem ao lado do seu nome na tela inicial, com um fogo quando algum hotspot está multiplicando.',
    data: '2026-09-08',
  },
  {
    versao: '1.7.0',
    titulo: 'Livros: a estante de vocês',
    descricao: 'Cada um marca o que quer ler, o que está lendo e o que já leu — a estante é dos dois, e a prateleira é de cada um. Clicando no livro tem o resumo e a sua resenha, que trava depois de enviada: você só vê a do outro depois de mandar a sua. E dá para pôr uma meta de leitura do ano, com a barra dos dois lado a lado.',
    data: '2026-09-08',
  },
  {
    versao: '1.6.0',
    titulo: 'Pins, a moeda de vocês',
    descricao: 'Lançar um gasto, marcar um filme, curtir uma foto ou fechar o mês gastando o mesmo que o anterior agora rende Pins — e o outro fica sabendo por quanto e por quê. Fim de semana, viagem em curso e dias seguidos multiplicam o que você ganhou, e o extrato explica a conta de cada conquista.',
    data: '2026-09-07',
  },
  {
    versao: '1.5.0',
    titulo: 'O app na cor de vocês',
    descricao: 'Escolha entre oito cores de destaque, e o app inteiro acompanha — do brilho do fundo aos botões. As telas ganharam superfícies de vidro, que deixam a luz passar por trás. E o filtro "Todas" em Fotos, que voltava sozinho para "Esperando curtida", parou de voltar.',
    data: '2026-09-07',
  },
  {
    versao: '1.4.0',
    titulo: 'O painel mostra, e você arruma',
    descricao: 'A tela inicial virou vitrine: os três últimos meses de gasto, os próximos filmes, as fotos liberadas passando sozinhas, a última música ouvida no espaço, o mapa da próxima viagem e os interesses em aberto. Pela engrenagem dá para reordenar, redimensionar e esconder cada cartão — e o conteúdo de cada um acompanha o tamanho que você deu.',
    data: '2026-09-03',
  },
  {
    versao: '1.3.0',
    titulo: 'Memória da viagem',
    descricao: 'Quando a viagem termina, o roteiro vira caderno: seções por dia, as fotos do mural e as músicas que tocaram, tudo em folhas A4 prontas para baixar em PDF. O app avisa no dia seguinte ao fim da viagem, e de novo quando alguém fecha o documento.',
    data: '2026-08-25',
  },
  {
    versao: '1.2.0',
    titulo: 'Músicas, com o Spotify de cada um',
    descricao: 'O módulo Músicas estreia: busquem faixas e álbuns e avaliem juntos, tragam as playlists de cada um para o espaço e favoritem as que são de vocês. Com a conta conectada, dá para ver na barra lateral o que a outra pessoa está ouvindo agora.',
    data: '2026-08-16',
  },
  {
    versao: '1.1.0',
    titulo: 'Interesses que se comparam por conjunto',
    descricao: 'Um interesse agora tem saídas possíveis — produtos que só valem juntos —, e a comparação é entre elas: dá para juntar e separar produtos arrastando, compartilhar o interesse com o espaço, e escolher na extensão quais preços reler.',
    data: '2026-08-13',
  },
  {
    versao: '1.0.0',
    titulo: 'Novidades, com versão e changelog',
    descricao: 'O app passa a ter versão, e cada atualização vira um aviso na sua caixa e uma parada nesta timeline.',
    data: '2026-08-12',
  },
  {
    versao: '0.9.0',
    titulo: 'Interesses, e a extensão que captura da loja',
    descricao: 'O módulo Objetivos estreia com a aba Interesses: produto visto na internet com preço por loja e histórico de preço, e a extensão do Chrome que captura a página com um clique.',
    data: '2026-08-12',
  },
  {
    versao: '0.8.0',
    titulo: 'O mês em gráfico de barras',
    descricao: 'A lista de gastos do mês virou um gráfico por categoria — dá para ver para onde o dinheiro foi sem somar nada.',
    data: '2026-08-12',
  },
  {
    versao: '0.7.0',
    titulo: 'Notificações num canal só',
    descricao: 'O sino com a caixa de avisos, preferências por categoria e envio por e-mail. Em Viagens, parada desativável e mapa de um dia só.',
    data: '2026-08-11',
  },
  {
    versao: '0.6.0',
    titulo: 'Módulo de Viagens',
    descricao: 'Roteiros com as paradas do Google Maps na ordem, abrir no Maps por dia ou por seleção, roteiro-surpresa sem spoiler — e cada um escolhe como o app o chama.',
    data: '2026-08-09',
  },
  {
    versao: '0.5.0',
    titulo: 'Gastos pessoais em Orçamentos',
    descricao: 'Abas separando o que é do casal do que é de cada um, no mesmo módulo.',
    data: '2026-08-07',
  },
  {
    versao: '0.4.0',
    titulo: 'Módulo de Orçamentos',
    descricao: 'Gastos compartilhados com parcelamento e rateio, o acerto do mês, e o painel de resumos na tela inicial.',
    data: '2026-08-05',
  },
  {
    versao: '0.3.0',
    titulo: 'Filmes numa tela só',
    descricao: 'Arrastar as capas entre os grupos, o recorte "Assistindo" para série que leva dias, a agenda do mês, convite para assistir junto e o papel de admin no espaço.',
    data: '2026-08-03',
  },
  {
    versao: '0.2.0',
    titulo: 'Convite por link, e espaço que o dono pode apagar',
    descricao: 'Quem recebe o link cria a conta e já entra no espaço. E o dono pode excluir o espaço, com aviso para quem estava nele.',
    data: '2026-07-31',
  },
  {
    versao: '0.1.0',
    titulo: 'Fundação: contas, espaços e Filmes & Séries',
    descricao: 'O começo: login, espaço de casal com convite por código, e o primeiro módulo — buscar no TMDB, marcar o que assistir e dar nota.',
    data: '2026-07-30',
  },
]

/**
 * A versão que este build é.
 *
 * Sai do topo do registro, e não de `package.json` lido em runtime: no client não
 * existe `fs`, e injetar por `runtimeConfig` seria mais uma engrenagem para
 * desalinhar. O `package.json` continua sendo a versão do PACOTE, e
 * `test/changelog.test.ts` trava as duas juntas — quem esquecer de subir uma das
 * pontas quebra o `npm run verificar`, não a produção.
 */
export const VERSAO_ATUAL = LANCAMENTOS[0]!.versao

/** `v1.000.0` — a versão como ela aparece na tela. */
export const VERSAO_ATUAL_EXIBICAO = formatarVersao(VERSAO_ATUAL)

/**
 * O texto do toast de "chegou versão nova" — o do service worker, não o da caixa.
 *
 * Recebe a versão que está ESPERANDO para assumir, que não é a deste build (ver
 * `app.vue`). Sem ela — offline, dev server, `versao.json` fora do ar — a frase
 * perde o número e continua de pé: dizer "a nova versão está pronta" sem o
 * número é honesto; dizer o número da versão errada não é.
 */
export function textoDeNovaVersao(versaoNova?: string | null): {
  titulo: string
  descricao: string
} {
  const v = formatarVersao(versaoNova)

  return {
    titulo: 'Uma nova versão do APPingos chegou!',
    descricao: v
      ? `A versão ${v} está pronta para ser utilizada!`
      : 'A nova versão está pronta para ser utilizada!',
  }
}

/**
 * Compara duas versões como números, não como texto.
 *
 * `'0.10.0' > '0.9.0'` é falso em ordem alfabética, e é exatamente o erro que
 * aparece na décima versão menor — longe o bastante para passar em toda revisão.
 * Devolve negativo se `a` vem antes, positivo se depois, zero se iguais.
 */
export function compararVersoes(a: string, b: string): number {
  const partes = (v: string) => v.replace(/^v/, '').split('.').map(n => Number(n) || 0)
  const [ma = 0, na = 0, ca = 0] = partes(a)
  const [mb = 0, nb = 0, cb = 0] = partes(b)
  return ma - mb || na - nb || ca - cb
}
