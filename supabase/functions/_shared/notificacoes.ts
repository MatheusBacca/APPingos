/**
 * O texto das notificações — para a tela E para o e-mail.
 *
 * POR QUE ESTE ARQUIVO MORA AQUI, e não em `app/lib/`: ele é a única coisa do
 * repo lida por dois runtimes. O app o importa via `app/lib/notificacoes.ts`
 * (Vite/Vitest resolvem o caminho relativo sem cerimônia); a Edge Function o
 * importa por `../_shared/notificacoes.ts`, e o bundler do Deno só enxerga o que
 * está dentro de `supabase/functions/`. Duas cópias seria o desenho óbvio e
 * errado: a frase do e-mail e a frase do sino divergiriam na primeira vez que
 * alguém ajustasse uma delas.
 *
 * Daí a regra que sustenta o arquivo: ZERO IMPORTS. Nada de Vue, nada de
 * Supabase, nada de `~/lib/dinheiro` — um import relativo sem extensão quebraria
 * no Deno, e um import com extensão é ruído no app. O que precisa de formatação
 * é formatado aqui, com `Intl`, que existe nos dois lados.
 *
 * O banco guarda `tipo` + `dados` e nunca o texto pronto (ver
 * 20260811230436_notificacoes_motor.sql): mudar uma frase é mexer neste arquivo,
 * sem migration.
 */

// ---------------------------------------------------------------------------
// Os tipos de evento
// ---------------------------------------------------------------------------

export type TipoNotificacao =
  | 'gasto_novo'
  | 'gasto_editado'
  | 'gasto_removido'
  | 'mes_fechado'
  | 'mes_piorou'
  | 'roteiro_novo'
  | 'roteiro_liberado'
  | 'roteiro_editado'
  | 'viagem_perto'
  | 'viagem_terminou'
  | 'memoria_pronta'
  | 'interesse_novo'
  | 'marcado_assistiu'
  | 'plano_expirado'
  | 'lembrete_filmes'
  | 'foto_nova'
  | 'foto_aprovada'
  | 'pins_ganhos'
  | 'meta_cumprida'
  | 'meta_comemorada'
  | 'app_atualizado'
  | 'open_finance_novidades'
  | 'financas_compartilhadas'
  | 'planejamento_sugerido'
  | 'planejamento_sugestao_decidida'

export interface Notificacao {
  id: string
  space_id: string | null
  tipo: string
  dados: Record<string, unknown>
  ator_id?: string | null
  entidade?: string | null
  entidade_id?: string | null
  rota: string | null
  created_at: string
  lida_em: string | null
}

export interface TextoNotificacao {
  titulo: string
  corpo: string
  rota: string
  /** Nome do componente do @lucide/vue — o mesmo vocabulário de `modules.ts`. */
  icone: string
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatarValor(valor: unknown): string {
  const n = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(n) ? MOEDA.format(n) : ''
}

/**
 * "12 de agosto" a partir de `YYYY-MM-DD`.
 *
 * Sem passar por `new Date(iso)`: num fuso a oeste isso interpreta em UTC e
 * devolve o dia anterior. Mesma lição de `app/lib/datas.ts`, repetida aqui
 * porque este arquivo não pode importar de lá.
 */
export function formatarDataIso(iso: unknown): string {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  return new Date(ano!, mes! - 1, dia!).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
  })
}

/**
 * `1.0.0` → `v1.000.0`.
 *
 * O zero à esquerda no meio é escolha de exibição, e ele tem função: alinha a
 * coluna de versões da timeline e faz `v1.002.0` e `v1.010.0` terem a mesma
 * largura, em vez de a lista dançar a cada release. O que é gravado e comparado
 * é sempre o semver cru — o padding nunca entra em `dados` nem no `package.json`.
 *
 * Mora aqui, e não em `app/changelog.ts`, porque o assunto da versão aparece nos
 * dois runtimes: a linha do sino e o assunto do e-mail. Este é o único arquivo
 * que os dois leem. `app/changelog.ts` a importa de volta via `~/lib/notificacoes`.
 *
 * Versão fora do formato devolve string vazia — e não um `v` sozinho ou o texto
 * cru —, para quem chama poder cair num texto sem versão em vez de mostrar lixo.
 */
export function formatarVersao(versao: unknown): string {
  if (typeof versao !== 'string') return ''

  const partes = versao.trim().replace(/^v/, '').split('.')
  if (partes.length !== 3 || partes.some(p => !/^\d+$/.test(p))) return ''

  const [maior, menor, correcao] = partes.map(Number) as [number, number, number]
  return `v${maior}.${String(menor).padStart(3, '0')}.${correcao}`
}

function texto(dados: Record<string, unknown>, chave: string, padrao = ''): string {
  const v = dados[chave]
  return typeof v === 'string' && v.trim() !== '' ? v : padrao
}

/** Quantas vezes o evento agrupado se repetiu. Sem `vezes` gravado, é uma. */
export function vezesDe(n: Notificacao): number {
  const v = Number(n.dados?.vezes)
  return Number.isFinite(v) && v > 1 ? Math.trunc(v) : 1
}

// ---------------------------------------------------------------------------
// A frase
// ---------------------------------------------------------------------------

/**
 * Título, corpo, destino e ícone de uma notificação.
 *
 * O título carrega QUEM e O QUÊ, porque é a única linha que aparece no push do
 * celular e no assunto do e-mail. O corpo é o detalhe que confirma — valor,
 * data, quantas vezes — e pode ser vazio.
 *
 * Um tipo desconhecido não quebra a tela: ele cai no genérico. Isso importa
 * porque o banco pode gravar um tipo novo antes de o app instalado no celular
 * ser atualizado.
 */
/** O nome das categorias de `financas_compartilhamento` — espelha `ESCOPOS` em app/lib/financas-compartilhadas.ts. */
const ESCOPO_ROTULO: Record<string, string> = {
  salario: 'Salário e faixas',
  gastos: 'Gastos do Pessoal',
  contas: 'Contas e saldos',
  extrato: 'Extrato do banco',
  cartoes: 'Faturas dos cartões',
  investimentos: 'Investimentos e empréstimos',
  planejar: 'Planejar por mim',
}

export function textoDaNotificacao(n: Notificacao): TextoNotificacao {
  const d = n.dados ?? {}
  const quem = texto(d, 'ator_nome', 'Alguém')
  const vezes = vezesDe(n)

  switch (n.tipo) {
    case 'gasto_novo':
      return {
        titulo: `${quem} lançou ${texto(d, 'descricao', 'um gasto')}`,
        corpo: [formatarValor(d.valor), parcelasEmTexto(d.parcelas)].filter(Boolean).join(' · '),
        rota: n.rota ?? '/orcamentos',
        icone: 'WalletIcon',
      }

    case 'gasto_editado':
      return {
        titulo: vezes > 1
          ? `${vezes} alterações em ${texto(d, 'descricao', 'um gasto')}`
          : `${quem} editou ${texto(d, 'descricao', 'um gasto')}`,
        corpo: mudancaDeValor(d),
        rota: n.rota ?? '/orcamentos',
        icone: 'PencilIcon',
      }

    case 'gasto_removido':
      return {
        titulo: `${quem} apagou ${texto(d, 'descricao', 'um gasto')}`,
        corpo: formatarValor(d.valor),
        rota: n.rota ?? '/orcamentos',
        icone: 'Trash2Icon',
      }

    case 'mes_fechado':
      return {
        titulo: `${quem} acertou ${mesPorExtenso(d.competencia)}`,
        corpo: d.total != null ? `Total do mês: ${formatarValor(d.total)}` : '',
        rota: n.rota ?? '/orcamentos',
        icone: 'CircleCheckIcon',
      }

    // Sem valores: o texto vai também para o e-mail. Quanto é, está na tela.
    case 'mes_piorou':
      return {
        titulo: d.selo === 'mal'
          ? `Seu mês de ${mesPorExtenso(d.competencia).toLowerCase()} vai mal`
          : `Seu mês de ${mesPorExtenso(d.competencia).toLowerCase()} pede atenção`,
        corpo: d.selo === 'mal'
          ? 'No ritmo de agora, deve fechar mais de 10% acima do limite'
          : 'No ritmo de agora, deve passar um pouco do limite',
        rota: n.rota ?? '/orcamentos',
        icone: 'TrendingUpIcon',
      }

    case 'roteiro_novo':
      return {
        titulo: `${quem} criou o roteiro ${texto(d, 'nome', 'novo')}`,
        corpo: dataDaViagem(d),
        rota: n.rota ?? '/viagens',
        icone: 'PlaneIcon',
      }

    /*
      A revelação da surpresa. É o único texto do app que celebra em vez de
      informar — até este instante o outro só sabia que existia "alguma coisa",
      e nada além disso jamais foi gravado sobre o roteiro.
    */
    case 'roteiro_liberado':
      return {
        titulo: `${quem} revelou a surpresa: ${texto(d, 'nome', 'um roteiro')}`,
        corpo: dataDaViagem(d) || 'O roteiro secreto agora é seu também.',
        rota: n.rota ?? '/viagens',
        icone: 'SparklesIcon',
      }

    case 'roteiro_editado':
      return {
        titulo: vezes > 1
          ? `${vezes} alterações em ${texto(d, 'nome', 'um roteiro')}`
          : `${quem} mexeu no roteiro ${texto(d, 'nome', '')}`.trim(),
        corpo: '',
        rota: n.rota ?? '/viagens',
        icone: 'PencilIcon',
      }

    case 'viagem_perto': {
      const dias = Number(d.dias)
      return {
        titulo: dias === 1
          ? `${texto(d, 'nome', 'A sua viagem')} é amanhã`
          : `${texto(d, 'nome', 'A sua viagem')} é em ${dias} dias`,
        corpo: dataDaViagem(d),
        rota: n.rota ?? '/viagens',
        icone: 'PlaneIcon',
      }
    }

    /*
      A viagem acabou ontem, e o módulo continua.

      É o único aviso do app que PEDE alguma coisa em vez de contar — e por isso
      o corpo diz o que se ganha ao atender, não o que se deve fazer. Nasce no
      cron, sem ator: "acabou" aconteceu para os dois, inclusive para quem montou
      o roteiro.
    */
    case 'viagem_terminou':
      return {
        titulo: `A viagem ${texto(d, 'nome', 'de vocês')} acabou`,
        corpo: 'Contem como foi — a memória de vocês fica guardada aqui.',
        rota: n.rota ?? '/viagens',
        icone: 'NotebookPenIcon',
      }

    /*
      O par fechado, como em `foto_aprovada`: o documento existe e está pronto
      para baixar. A nota entra no corpo quando houver — ela é a única coisa da
      memória que cabe numa linha.
    */
    case 'memoria_pronta': {
      const nota = Number(d.nota)
      return {
        titulo: `${quem} fechou a memória de ${texto(d, 'nome', 'uma viagem')}`,
        corpo: Number.isFinite(nota) && nota > 0
          ? `A viagem levou ${nota} de 5. O documento está pronto para baixar.`
          : 'O documento está pronto para baixar.',
        rota: n.rota ?? '/viagens',
        icone: 'BookHeartIcon',
      }
    }

    case 'interesse_novo':
      return {
        titulo: `${quem} quer ver ${texto(d, 'titulo', 'algo novo')}`,
        corpo: texto(d, 'tipo_midia') === 'serie' ? 'Série adicionada à lista' : 'Adicionado à lista',
        rota: n.rota ?? '/filmes',
        icone: 'ClapperboardIcon',
      }

    case 'marcado_assistiu':
      return {
        titulo: `${quem} marcou que você assistiu ${texto(d, 'titulo', 'um título')}`,
        corpo: d.visto_em ? `Em ${formatarDataIso(d.visto_em)}` : 'Dê a sua nota quando quiser.',
        rota: n.rota ?? '/filmes',
        icone: 'EyeIcon',
      }

    /*
      O plano que venceu (ver 20260908120000_filmes_plano_vencido.sql).

      O texto não cobra e não lamenta: o filme continua na lista, e é isso que a
      frase precisa deixar claro. "Voltou para Disponível" é a notícia; "vocês
      não viram" seria o app dando bronca por uma sexta que não aconteceu.
    */
    case 'plano_expirado':
      return {
        titulo: `${texto(d, 'titulo', 'Um título')} voltou para Disponível`,
        corpo: d.planejado_para
          ? `A data marcada era ${formatarDataIso(d.planejado_para)}. Continua na lista — é só remarcar.`
          : 'Continua na lista — é só remarcar.',
        rota: n.rota ?? '/filmes',
        icone: 'CalendarOffIcon',
      }

    case 'lembrete_filmes':
      return {
        titulo: 'Viu algo essa semana?',
        corpo: 'Joga no APPingos — nota, resenha e a data de quando vocês viram.',
        rota: n.rota ?? '/filmes',
        icone: 'ClapperboardIcon',
      }

    /*
      Fotos chegam em rajada e a notificação vem agrupada (`p_janela` no gatilho),
      então o título fala em quantidade, não em legenda: "3 fotos novas" é o que a
      pessoa consegue usar; o nome de uma das três não é.

      A legenda entra no corpo só quando é uma foto só — aí ela é o assunto.
    */
    case 'foto_nova':
      return {
        titulo: vezes > 1
          ? `${quem} mandou ${vezes} fotos`
          : `${quem} mandou ${umaMidia(d.tipo)}`,
        corpo: vezes > 1 ? 'Curta as que puderem ser postadas.' : texto(d, 'legenda'),
        rota: n.rota ?? '/fotos',
        icone: 'ImageIcon',
      }

    /*
      O par fechado. É o aviso que o módulo inteiro existe para dar — o "pode
      postar" que antes se perdia no meio da conversa.
    */
    case 'foto_aprovada':
      return {
        titulo: `Vocês dois curtiram ${umaMidia(d.tipo)}`,
        corpo: texto(d, 'legenda', 'Pode postar.'),
        rota: n.rota ?? '/fotos',
        icone: 'HeartIcon',
      }

    /*
      Pins ganhos pela outra pessoa.

      É o único tipo em que o agrupamento SOMA em vez de sobrescrever (o
      `p_somar` de `notificar()`): `vezes` conta as conquistas e `pontos` traz o
      total delas. Sem isso, dois ganhos de 10 dentro da janela virariam "2
      vezes, 10 Pins" — a contagem certa e o número errado.

      Por isso o corpo muda de assunto quando agrupa: com uma conquista só, o
      rótulo dela É a explicação ("Foto curtida"); com várias, o que importa é
      quantas foram, e o rótulo vira só a mais recente.
    */
    case 'pins_ganhos': {
      const pontos = Math.trunc(Number(d.pontos))
      const quantos = Number.isFinite(pontos) && pontos > 0 ? pontos : 0
      return {
        titulo: `${quem} ganhou ${quantos} ${quantos === 1 ? 'Pin' : 'Pins'}`,
        corpo: vezes > 1
          ? `${vezes} conquistas — a última: ${texto(d, 'rotulo', 'no APPingos')}`
          : texto(d, 'rotulo'),
        rota: n.rota ?? '/pins',
        icone: 'SparklesIcon',
      }
    }

    /*
      A meta pessoal que a outra pessoa compartilhou com o espaço foi cumprida.
      É o convite para comemorar (ver 20261112160200_meta_compartilhamento.sql) —
      por isso o corpo diz o valor que foi juntado, e não só que acabou.
    */
    case 'meta_cumprida': {
      const valor = formatarValor(d.valor_alvo)
      return {
        titulo: `${quem} cumpriu a meta ${texto(d, 'titulo', 'que compartilhou')}`,
        corpo: valor ? `Juntou ${valor}. Que tal comemorar?` : 'Que tal comemorar?',
        rota: n.rota ?? '/objetivos',
        icone: 'PartyPopperIcon',
      }
    }

    // A resposta: alguém comemorou a sua meta cumprida.
    case 'meta_comemorada':
      return {
        titulo: `${quem} comemorou a sua meta`,
        corpo: texto(d, 'titulo'),
        rota: n.rota ?? '/objetivos',
        icone: 'PartyPopperIcon',
      }

    /*
      A versão nova do app.

      Único tipo em que o texto vem INTEIRO do `dados`, e não montado a partir de
      campos: título e descrição são o changelog daquele release, escritos à mão
      por quem publicou (ver `app/changelog.ts`). Gravados como snapshot, então o
      aviso de duas versões atrás continua dizendo o que ELA trouxe.

      Também é o único que não tem ator: ninguém do espaço causou isto. Por isso
      não passa por `notificar()` — quem insere é `anunciar_versao()`, como os
      lembretes do cron.
    */
    case 'app_atualizado': {
      const versao = formatarVersao(d.versao)
      const oQue = texto(d, 'titulo', 'Melhorias e correções')
      return {
        titulo: versao ? `APPingos ${versao} — ${oQue}` : `Atualização do APPingos: ${oQue}`,
        corpo: texto(d, 'descricao'),
        rota: n.rota ?? '/novidades',
        icone: 'RocketIcon',
      }
    }

    /*
      O que a sincronização com o banco trouxe. Sem ator, como `app_atualizado`:
      quem insere é `avisar_novidades_open_finance()`, ao fim da rodada. O corpo
      diz quantos ainda esperam destino — é o que decide se vale abrir a caixa
      de entrada agora.

      Sem valores, de propósito, embora `dados` os guarde: o texto vai também
      para o e-mail, e o sino não segue o olho de Orçamentos. O total do extrato
      fica na tela de novidades, que esconde os valores com o olho fechado.
    */
    case 'open_finance_novidades': {
      const novas = Math.max(0, Math.trunc(Number(d.novas) || 0))
      const naCaixa = Math.max(0, Math.trunc(Number(d.na_caixa) || 0))
      return {
        titulo: novas === 1
          ? '1 lançamento novo do banco'
          : `${novas} lançamentos novos do banco`,
        corpo: naCaixa > 0
          ? (naCaixa === 1 ? '1 espera destino na caixa de entrada' : `${naCaixa} esperam destino na caixa de entrada`)
          : 'Todos já têm destino',
        rota: n.rota ?? '/orcamentos/open-finance/novidades',
        icone: 'LandmarkIcon',
      }
    }

    /*
      Alguém do espaço abriu ou fechou uma categoria das PRÓPRIAS finanças para
      quem recebe (`registrar_financas_compartilhamento`). Agrupa por pessoa em 10
      minutos: marcar três categorias seguidas é uma mudança só, e aí o texto
      deixa de nomear a categoria.
    */
    case 'financas_compartilhadas': {
      const rotulo = ESCOPO_ROTULO[texto(d, 'escopo')] ?? 'uma parte das finanças'
      return {
        titulo: vezes > 1
          ? `${quem} mudou o que compartilha das finanças com você`
          : d.acao === 'revogou'
            ? `${quem} deixou de compartilhar: ${rotulo}`
            : `${quem} compartilhou com você: ${rotulo}`,
        corpo: 'Veja o que está aberto em Espaços',
        rota: n.rota ?? '/espacos',
        icone: 'HandCoinsIcon',
      }
    }

    /*
      Quem tem "Planejar por mim" escreveu uma versão de sugestão — num plano do
      dono (`novo` falso) ou num plano novo, a proposta. Nada muda até o dono
      aceitar: por isso o aviso.
    */
    case 'planejamento_sugerido':
      return {
        titulo: d.novo === true
          ? `${quem} propôs um planejamento para você`
          : `${quem} sugeriu uma nova versão do seu planejamento`,
        corpo: `${texto(d, 'nome', 'Planejamento')} — revise para aceitar ou recusar`,
        rota: n.rota ?? '/orcamentos/planejamento',
        icone: 'NotebookPenIcon',
      }

    /*
      O dono decidiu a sugestão de quem recebe o aviso: aceita, ela virou a versão
      vigente; recusada, a versão de antes permaneceu.
    */
    case 'planejamento_sugestao_decidida':
      return {
        titulo: d.aceita === true
          ? `${quem} aceitou a sua sugestão`
          : `${quem} recusou a sua sugestão`,
        corpo: d.aceita === true
          ? `${texto(d, 'nome', 'O planejamento')} agora segue a sua versão`
          : `${texto(d, 'nome', 'O planejamento')} continua na versão de antes`,
        rota: n.rota ?? '/orcamentos/planejamento',
        icone: 'NotebookPenIcon',
      }

    default:
      return {
        titulo: 'Novidade no APPingos',
        corpo: '',
        rota: n.rota ?? '/',
        icone: 'BellIcon',
      }
  }
}

/**
 * "uma foto" ou "um vídeo".
 *
 * Existe para o texto não precisar concordar em gênero no meio de um template
 * literal — a alternativa era um ternário escolhendo a letra final de "liberada",
 * que é o tipo de linha que ninguém consegue reler.
 */
function umaMidia(tipo: unknown): string {
  return tipo === 'video' ? 'um vídeo' : 'uma foto'
}

function parcelasEmTexto(parcelas: unknown): string {
  const n = Number(parcelas)
  return Number.isFinite(n) && n > 1 ? `em ${n}x` : ''
}

function mudancaDeValor(d: Record<string, unknown>): string {
  const novo = formatarValor(d.valor)
  const antigo = formatarValor(d.valor_antigo)
  if (!novo) return ''
  if (!antigo || antigo === novo) return novo
  return `${antigo} → ${novo}`
}

function mesPorExtenso(competencia: unknown): string {
  if (typeof competencia !== 'string') return 'o mês'
  const [ano, mes] = competencia.slice(0, 7).split('-').map(Number)
  if (!ano || !mes) return 'o mês'
  const nome = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}`
}

function dataDaViagem(d: Record<string, unknown>): string {
  const inicio = formatarDataIso(d.data_inicio)
  return inicio ? `Começa em ${inicio}` : ''
}

// ---------------------------------------------------------------------------
// A caixa
// ---------------------------------------------------------------------------

/** `9+` acima de nove: o contador do sino é um sinal, não um número exato. */
export function textoDoBadge(naoLidas: number): string {
  if (naoLidas <= 0) return ''
  return naoLidas > 9 ? '9+' : String(naoLidas)
}

export interface DiaDeNotificacoes {
  /** "Hoje", "Ontem" ou "12 de agosto". */
  rotulo: string
  /** `YYYY-MM-DD` local — a chave estável do grupo, para o `v-for`. */
  dia: string
  itens: Notificacao[]
}

/** `YYYY-MM-DD` do timestamptz no fuso de quem está olhando. */
function diaLocal(ts: string): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

function diaAnterior(iso: string): string {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const d = new Date(ano!, mes! - 1, dia! - 1)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dd}`
}

/**
 * A caixa fatiada por dia, na ordem em que chegou (mais recente primeiro).
 *
 * `hoje` é parâmetro e não `new Date()` porque a tela pode ficar aberta a noite
 * inteira num app instalado — e porque um teste que depende do relógio da
 * máquina é um teste que quebra sozinho às 21h de 31 de dezembro.
 */
export function agruparPorDia(lista: Notificacao[], hoje: string): DiaDeNotificacoes[] {
  const ontem = diaAnterior(hoje)
  const grupos: DiaDeNotificacoes[] = []

  for (const n of [...lista].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const dia = diaLocal(n.created_at)
    const ultimo = grupos[grupos.length - 1]

    if (ultimo && ultimo.dia === dia) {
      ultimo.itens.push(n)
      continue
    }

    grupos.push({
      dia,
      rotulo: dia === hoje ? 'Hoje' : dia === ontem ? 'Ontem' : formatarDataIso(dia),
      itens: [n],
    })
  }

  return grupos
}

const RELATIVO = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })

/**
 * "agora", "há 5 min", "há 3 h", "ontem".
 *
 * Só até uma semana: além disso o número perde utilidade ("há 23 dias" não
 * situa ninguém) e a lista já está agrupada por data, que situa.
 */
export function tempoRelativo(iso: string, agora: number = Date.now()): string {
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return ''

  const segundos = Math.round((ts - agora) / 1000)
  const passados = Math.abs(segundos)

  if (passados < 60) return 'agora'
  if (passados < 3600) return RELATIVO.format(Math.round(segundos / 60), 'minute')
  if (passados < 86400) return RELATIVO.format(Math.round(segundos / 3600), 'hour')
  if (passados < 604800) return RELATIVO.format(Math.round(segundos / 86400), 'day')

  return formatarDataIso(iso.slice(0, 10))
}

// ---------------------------------------------------------------------------
// Preferências
// ---------------------------------------------------------------------------

export type CategoriaNotificacao =
  | 'orcamentos'
  | 'viagens'
  | 'filmes'
  | 'fotos'
  | 'edicoes'
  | 'lembretes'
  | 'pins'
  | 'metas'
  | 'open_finance'
  | 'financas'
  | 'app'

/**
 * Vinte e cinco tipos em onze interruptores.
 *
 * A tabela do banco é por TIPO, e a tela é por CATEGORIA: uma caixa com
 * dezoito chaves é uma caixa que ninguém configura. O agrupamento vive aqui, e
 * não numa coluna, para poder mudar sem migration no dia em que "Edições"
 * precisar ser partida ao meio.
 *
 * `viagem_terminou` fica em Lembretes, e não em Viagens: ele é "a data chegou",
 * irmão de `viagem_perto`, e nasce do mesmo cron. Quem desliga os lembretes está
 * desligando o app que cutuca pelo calendário — e é essa a expectativa.
 *
 * "Novidades do app" é a última de propósito: é a categoria menos frequente
 * (algumas por mês, contra várias por dia das outras) e a única que não fala de
 * algo que a outra pessoa fez.
 */
export const TIPOS_DA_CATEGORIA: Record<CategoriaNotificacao, TipoNotificacao[]> = {
  orcamentos: ['gasto_novo', 'mes_fechado', 'mes_piorou'],
  viagens: ['roteiro_novo', 'roteiro_liberado', 'memoria_pronta'],
  filmes: ['interesse_novo', 'marcado_assistiu', 'plano_expirado'],
  fotos: ['foto_nova', 'foto_aprovada'],
  edicoes: ['gasto_editado', 'gasto_removido', 'roteiro_editado'],
  lembretes: ['lembrete_filmes', 'viagem_perto', 'viagem_terminou'],
  pins: ['pins_ganhos'],
  metas: ['meta_cumprida', 'meta_comemorada'],
  open_finance: ['open_finance_novidades'],
  financas: ['financas_compartilhadas', 'planejamento_sugerido', 'planejamento_sugestao_decidida'],
  app: ['app_atualizado'],
}

export const CATEGORIAS = Object.keys(TIPOS_DA_CATEGORIA) as CategoriaNotificacao[]

export const CATEGORIA_ROTULO: Record<CategoriaNotificacao, string> = {
  orcamentos: 'Orçamentos',
  viagens: 'Viagens',
  filmes: 'Filmes & Séries',
  fotos: 'Fotos',
  edicoes: 'Edições e remoções',
  lembretes: 'Lembretes',
  pins: 'Pins',
  metas: 'Metas',
  open_finance: 'Open Finance',
  financas: 'Finanças compartilhadas',
  app: 'Novidades do app',
}

export const CATEGORIA_DESCRICAO: Record<CategoriaNotificacao, string> = {
  orcamentos: 'Gastos novos, o mês acertado e quando o seu mês piora.',
  viagens: 'Roteiro novo, surpresa revelada e a memória da viagem fechada.',
  filmes: 'Interesse novo, quando marcam que você assistiu e o plano que venceu.',
  fotos: 'Foto nova esperando o seu coração, e quando os dois curtiram.',
  edicoes: 'Quando o outro mexe ou apaga algo que já existia.',
  lembretes: 'Domingo de filmes, a viagem que se aproxima e a que acabou de terminar.',
  pins: 'Quando a outra pessoa conquista Pins, e por quê.',
  metas: 'Quando uma meta compartilhada com você é cumprida, e quando comemoram a sua.',
  open_finance: 'Quando a sincronização com o seu banco traz lançamentos novos.',
  financas: 'Quando o outro abre ou fecha as finanças dele para você, sugere uma versão do seu planejamento ou decide a sua sugestão.',
  app: 'Quando uma versão nova entra no ar, com o que ela trouxe.',
}

export interface Preferencia {
  tipo: string
  ativo: boolean
  email: boolean
}

export type EstadoDoInterruptor = 'ligado' | 'desligado' | 'parcial'

export interface CategoriaComEstado {
  categoria: CategoriaNotificacao
  rotulo: string
  descricao: string
  tipos: TipoNotificacao[]
  app: EstadoDoInterruptor
  email: EstadoDoInterruptor
}

/**
 * O estado dos cinco interruptores a partir das linhas gravadas.
 *
 * Ausência de linha é LIGADO — é o que faz um usuário novo nascer recebendo tudo
 * sem trigger de seed. `parcial` existe porque a tabela é por tipo: se um dia
 * alguém desligar um tipo por SQL, a tela precisa mostrar isso em vez de mentir
 * "ligado" e reativar o resto no primeiro clique.
 */
export function categoriasDePreferencia(prefs: Preferencia[]): CategoriaComEstado[] {
  const porTipo = new Map(prefs.map(p => [p.tipo, p]))

  return CATEGORIAS.map((categoria) => {
    const tipos = TIPOS_DA_CATEGORIA[categoria]
    const estado = (campo: 'ativo' | 'email'): EstadoDoInterruptor => {
      const ligados = tipos.filter(t => porTipo.get(t)?.[campo] ?? true).length
      if (ligados === tipos.length) return 'ligado'
      if (ligados === 0) return 'desligado'
      return 'parcial'
    }

    return {
      categoria,
      rotulo: CATEGORIA_ROTULO[categoria],
      descricao: CATEGORIA_DESCRICAO[categoria],
      tipos,
      app: estado('ativo'),
      email: estado('email'),
    }
  })
}

// ---------------------------------------------------------------------------
// O estado do canal de e-mail
// ---------------------------------------------------------------------------

/** O que `status_do_email()` devolve. */
export interface StatusDoEmail {
  /** As duas camadas de pé: o banco alcança a função, e ela tem o que precisa. */
  disponivel: boolean
  /** Por que não, em uma frase — nulo quando está tudo certo. */
  motivo: string | null
  /** E-mails desta pessoa parados na fila há mais de 10 minutos. */
  pendentes: number
  /** E-mails desta pessoa que falharam e não serão retentados. */
  falhas: number
}

export type SituacaoDoEmail =
  | 'indisponivel'
  | 'travado'
  | 'com_falhas'
  | 'ligado'
  | 'desligado'

export interface AvisoDoCanal {
  situacao: SituacaoDoEmail
  titulo: string
  texto: string
  tom: 'neutro' | 'aviso' | 'ok'
  /** Dá para ligar o interruptor agora? */
  podeLigar: boolean
}

/**
 * O que a tela de preferências diz sobre o e-mail, em uma frase.
 *
 * Vive aqui, e não no `<template>`, por dois motivos: é a única regra de
 * precedência entre cinco estados que se sobrepõem (quem está com a fila travada
 * também está "ligado"), e é testável sem montar componente.
 *
 * A ordem é do mais grave para o menos: um canal fora do ar explica tudo o mais
 * que estiver acontecendo, e dizer "ligado" para quem não está recebendo seria a
 * pior das mensagens possíveis.
 */
export function avisoDoCanalDeEmail(status: StatusDoEmail, ativo: boolean): AvisoDoCanal {
  if (!status.disponivel) {
    return {
      situacao: 'indisponivel',
      titulo: 'Envio por e-mail ainda não disponível',
      texto: status.motivo
        ? `As notificações continuam chegando aqui no app. ${maiuscula(status.motivo)}.`
        : 'As notificações continuam chegando aqui no app.',
      tom: 'neutro',
      podeLigar: false,
    }
  }

  if (ativo && status.pendentes > 0) {
    return {
      situacao: 'travado',
      titulo: `${status.pendentes} e-mail(s) parado(s) na fila`,
      texto: 'Eles saem sozinhos quando o envio voltar — nada se perde no caminho.',
      tom: 'aviso',
      podeLigar: true,
    }
  }

  if (ativo && status.falhas > 0) {
    return {
      situacao: 'com_falhas',
      titulo: `${status.falhas} e-mail(s) não saíram`,
      texto: 'Costuma ser endereço com erro de digitação. Os próximos continuam tentando.',
      tom: 'aviso',
      podeLigar: true,
    }
  }

  if (ativo) {
    return {
      situacao: 'ligado',
      titulo: 'E-mail ligado',
      texto: 'Cada aviso chega também na sua caixa de entrada, na hora em que acontece.',
      tom: 'ok',
      podeLigar: true,
    }
  }

  return {
    situacao: 'desligado',
    titulo: 'Receber por e-mail',
    texto: 'O caminho que funciona igual no Android e no iPhone, com o app fechado.',
    tom: 'neutro',
    podeLigar: true,
  }
}

function maiuscula(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ---------------------------------------------------------------------------
// O e-mail
// ---------------------------------------------------------------------------

export interface OpcoesDeEmail {
  /** Raiz do app, sem barra no fim: `https://appingos.vercel.app`. */
  appUrl: string
  /** Link de descadastro com o token da pessoa. */
  urlDescadastro: string
}

export interface EmailRenderizado {
  assunto: string
  html: string
  texto: string
}

function escapar(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * A notificação como e-mail.
 *
 * Três restrições moldam o HTML abaixo, e nenhuma delas é estética:
 *
 *   1. CSS inline e tabela. Gmail e Outlook descartam `<style>` e não conhecem
 *      flexbox; o que sobrevive nos dois é o que está no atributo `style` de um
 *      elemento de tabela.
 *   2. Sem imagem remota. Cliente de e-mail bloqueia imagem por padrão, então um
 *      layout que depende de logo ou de pôster chega quebrado — o pôster do
 *      filme fica como link, não como `<img>` que vira retângulo vazio.
 *   3. Descadastro no rodapé de TODO e-mail. Não é enfeite de conformidade: sem
 *      saída visível, a saída que a pessoa acha é o botão de spam, e aí o
 *      domínio inteiro para de entregar.
 *
 * O `texto` acompanha porque um e-mail só-HTML pontua pior em filtro de spam, e
 * porque alguém ainda lê e-mail em terminal.
 */
export function emailDaNotificacao(n: Notificacao, opcoes: OpcoesDeEmail): EmailRenderizado {
  const { titulo, corpo, rota } = textoDaNotificacao(n)
  const link = `${opcoes.appUrl.replace(/\/$/, '')}${rota.startsWith('/') ? rota : `/${rota}`}`
  const espaco = texto(n.dados ?? {}, 'space_nome')

  const assunto = espaco ? `${titulo} · ${espaco}` : titulo

  const texto_ = [
    titulo,
    corpo,
    '',
    `Abrir no APPingos: ${link}`,
    '',
    `Para não receber mais estes e-mails: ${opcoes.urlDescadastro}`,
  ].filter(l => l !== undefined).join('\n')

  const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e4e4e7;">
    <tr>
      <td style="padding:24px 24px 8px 24px;">
        <p style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#71717a;">
          APPingos${espaco ? ` · ${escapar(espaco)}` : ''}
        </p>
        <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.35;color:#18181b;font-weight:600;">
          ${escapar(titulo)}
        </h1>
        ${corpo ? `<p style="margin:8px 0 0 0;font-size:15px;line-height:1.5;color:#52525b;">${escapar(corpo)}</p>` : ''}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 24px 24px 24px;">
        <a href="${escapar(link)}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
          Abrir no APPingos
        </a>
      </td>
    </tr>
    <tr>
      <td style="padding:0 24px 20px 24px;border-top:1px solid #f4f4f5;">
        <p style="margin:16px 0 0 0;font-size:12px;line-height:1.5;color:#a1a1aa;">
          Você recebe este e-mail porque ligou os avisos do APPingos.
          <a href="${escapar(opcoes.urlDescadastro)}" style="color:#71717a;">Parar de receber</a>
          — ou escolher só alguns tipos em Notificações › Preferências.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`

  return { assunto, html, texto: texto_ }
}
