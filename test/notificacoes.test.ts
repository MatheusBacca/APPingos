/**
 * O texto é a feature.
 *
 * O motor é gatilho e RLS, e nada disso aparece em teste de unidade — a
 * verificação dele é com duas contas reais, como foi em Viagens. O que dá para
 * travar aqui é o que quebra em silêncio: a frase que muda quando o evento é
 * agrupado, a data que volta um dia por causa de fuso, o e-mail que sai sem link
 * de descadastro.
 */
import { describe, expect, it } from 'vitest'
import {
  agruparPorDia,
  avisoDoCanalDeEmail,
  categoriasDePreferencia,
  emailDaNotificacao,
  tempoRelativo,
  textoDaNotificacao,
  textoDoBadge,
} from '~/lib/notificacoes'
import type { Notificacao } from '~/lib/notificacoes'

function notificacao(extra: Partial<Notificacao> = {}): Notificacao {
  return {
    id: 'n1',
    space_id: 'casal',
    tipo: 'gasto_novo',
    dados: { ator_nome: 'Ana', space_nome: 'Nós dois', descricao: 'Mercado', valor: 250.5 },
    ator_id: 'ana',
    entidade: 'compra',
    entidade_id: 'c1',
    rota: '/orcamentos',
    created_at: '2026-08-11T14:00:00Z',
    lida_em: null,
    ...extra,
  }
}

describe('textoDaNotificacao', () => {
  it('põe quem e o quê no título, e o valor no corpo', () => {
    const t = textoDaNotificacao(notificacao())

    expect(t.titulo).toBe('Ana lançou Mercado')
    expect(t.corpo).toContain('250,50')
    expect(t.rota).toBe('/orcamentos')
  })

  it('conta as parcelas só quando há mais de uma', () => {
    const uma = textoDaNotificacao(notificacao({ dados: { descricao: 'Mercado', valor: 10, parcelas: 1 } }))
    const tres = textoDaNotificacao(notificacao({ dados: { descricao: 'Sofá', valor: 900, parcelas: 3 } }))

    expect(uma.corpo).not.toContain('x')
    expect(tres.corpo).toContain('em 3x')
  })

  it('troca a frase quando a edição foi agrupada', () => {
    const uma = textoDaNotificacao(notificacao({ tipo: 'gasto_editado' }))
    const tres = textoDaNotificacao(notificacao({
      tipo: 'gasto_editado',
      dados: { ator_nome: 'Ana', descricao: 'Mercado', valor: 300, vezes: 3 },
    }))

    expect(uma.titulo).toBe('Ana editou Mercado')
    expect(tres.titulo).toBe('3 alterações em Mercado')
  })

  it('mostra o valor de antes e o de agora numa edição', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'gasto_editado',
      dados: { descricao: 'Mercado', valor: 300, valor_antigo: 250 },
    }))

    expect(t.corpo).toContain('250,00')
    expect(t.corpo).toContain('300,00')
  })

  it('anuncia a surpresa revelada com o nome do roteiro', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'roteiro_liberado',
      dados: { ator_nome: 'Ana', nome: 'Litoral', data_inicio: '2026-09-05' },
      rota: '/viagens/r1',
    }))

    expect(t.titulo).toBe('Ana revelou a surpresa: Litoral')
    expect(t.corpo).toBe('Começa em 5 de setembro')
    expect(t.rota).toBe('/viagens/r1')
  })

  it('fala "amanhã" no aviso de um dia, e conta os dias nos outros', () => {
    const amanha = textoDaNotificacao(notificacao({
      tipo: 'viagem_perto',
      dados: { nome: 'Litoral', dias: 1, data_inicio: '2026-08-12' },
    }))
    const semana = textoDaNotificacao(notificacao({
      tipo: 'viagem_perto',
      dados: { nome: 'Litoral', dias: 7, data_inicio: '2026-08-18' },
    }))

    expect(amanha.titulo).toBe('Litoral é amanhã')
    expect(semana.titulo).toBe('Litoral é em 7 dias')
  })

  /*
    O app instalado no celular pode estar duas versões atrás do banco. Um tipo
    que ele não conhece não pode deixar buraco na lista nem quebrar a tela.
  */
  /*
    Pins é o único tipo em que o agrupamento SOMA (o `p_somar` de `notificar()`):
    `vezes` conta as conquistas e `pontos` traz o total delas. Os dois casos
    abaixo são as duas frases que isso produz — e o singular importa, porque
    "1 Pins" seria a primeira coisa que alguém notaria.
  */
  it('conta os Pins ganhos, concordando em número', () => {
    const um = textoDaNotificacao(notificacao({
      tipo: 'pins_ganhos',
      dados: { ator_nome: 'Ana', pontos: 1, rotulo: 'Foto curtida' },
      rota: '/pins',
    }))

    expect(um.titulo).toBe('Ana ganhou 1 Pin')
    expect(um.corpo).toBe('Foto curtida')
    expect(um.rota).toBe('/pins')
  })

  it('convida a comemorar a meta compartilhada que foi cumprida', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'meta_cumprida',
      dados: { ator_nome: 'Ana', titulo: 'Bicicleta', valor_alvo: 1000 },
      rota: '/objetivos',
    }))

    expect(t.titulo).toBe('Ana cumpriu a meta Bicicleta')
    expect(t.corpo).toBe('Juntou R$ 1.000,00. Que tal comemorar?')
    expect(t.icone).toBe('PartyPopperIcon')
  })

  it('avisa o dono de quem comemorou', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'meta_comemorada',
      dados: { ator_nome: 'Bia', titulo: 'Bicicleta' },
      rota: '/objetivos',
    }))

    expect(t.titulo).toBe('Bia comemorou a sua meta')
    expect(t.corpo).toBe('Bicicleta')
  })

  it('muda de assunto quando os ganhos foram agrupados', () => {
    const varios = textoDaNotificacao(notificacao({
      tipo: 'pins_ganhos',
      dados: { ator_nome: 'Ana', pontos: 60, rotulo: 'Filme ou série visto', vezes: 5 },
      rota: '/pins',
    }))

    // O total somado no título, e o rótulo rebaixado a "a última" — com cinco
    // conquistas, o nome de uma delas não é o assunto.
    expect(varios.titulo).toBe('Ana ganhou 60 Pins')
    expect(varios.corpo).toContain('5 conquistas')
    expect(varios.corpo).toContain('Filme ou série visto')
  })

  it('não quebra num tipo que ainda não conhece', () => {
    const t = textoDaNotificacao(notificacao({ tipo: 'coisa_do_futuro', rota: null }))

    expect(t.titulo).toBe('Novidade no APPingos')
    expect(t.rota).toBe('/')
  })

  /*
    A data vem do banco como 'YYYY-MM-DD'. Passá-la por new Date(iso) a
    interpretaria em UTC e, num fuso a oeste, devolveria o dia anterior — o
    clássico "a viagem aparece um dia antes".
  */
  it('não recua um dia na data da viagem', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'roteiro_novo',
      dados: { nome: 'Serra', data_inicio: '2026-01-01' },
    }))

    expect(t.corpo).toBe('Começa em 1 de janeiro')
  })

  /*
    O plano que venceu. O texto não pode soar como cobrança — ninguém deve nada
    ao app por não ter visto o filme na sexta —, e precisa dizer que o item
    continua na lista, senão a pessoa vai procurá-lo achando que sumiu.
  */
  it('diz que o plano venceu sem cobrar, e que o filme continua na lista', () => {
    const t = textoDaNotificacao(notificacao({
      tipo: 'plano_expirado',
      dados: { titulo: 'Duna', planejado_para: '2026-09-10' },
      rota: '/filmes/e1',
    }))

    expect(t.titulo).toBe('Duna voltou para Disponível')
    expect(t.corpo).toContain('10 de setembro')
    expect(t.corpo).toContain('remarcar')
    expect(t.rota).toBe('/filmes/e1')
  })

  // Finanças compartilhadas e planejamentos versionados.
  it('nomeia a categoria aberta ou fechada, e generaliza quando agrupado', () => {
    const abriu = textoDaNotificacao(notificacao({ tipo: 'financas_compartilhadas', dados: { ator_nome: 'Ana', escopo: 'extrato', acao: 'concedeu' }, rota: '/espacos' }))
    const fechou = textoDaNotificacao(notificacao({ tipo: 'financas_compartilhadas', dados: { ator_nome: 'Ana', escopo: 'salario', acao: 'revogou' } }))
    const varias = textoDaNotificacao(notificacao({ tipo: 'financas_compartilhadas', dados: { ator_nome: 'Ana', escopo: 'contas', acao: 'concedeu', vezes: 3 } }))

    expect(abriu.titulo).toBe('Ana compartilhou com você: Extrato do banco')
    expect(fechou.titulo).toBe('Ana deixou de compartilhar: Salário e faixas')
    expect(varias.titulo).toBe('Ana mudou o que compartilha das finanças com você')
  })

  it('diferencia a sugestão de versão da proposta de plano novo', () => {
    const versao = textoDaNotificacao(notificacao({ tipo: 'planejamento_sugerido', dados: { ator_nome: 'Bia', nome: 'Dezembro', novo: false } }))
    const proposta = textoDaNotificacao(notificacao({ tipo: 'planejamento_sugerido', dados: { ator_nome: 'Bia', nome: 'Viagem', novo: true } }))

    expect(versao.titulo).toBe('Bia sugeriu uma nova versão do seu planejamento')
    expect(versao.corpo).toBe('Dezembro — revise para aceitar ou recusar')
    expect(proposta.titulo).toBe('Bia propôs um planejamento para você')
  })

  it('conta a quem sugeriu se a sugestão foi aceita ou recusada', () => {
    const aceita = textoDaNotificacao(notificacao({ tipo: 'planejamento_sugestao_decidida', dados: { ator_nome: 'Ana', nome: 'Dezembro', aceita: true } }))
    const recusada = textoDaNotificacao(notificacao({ tipo: 'planejamento_sugestao_decidida', dados: { ator_nome: 'Ana', nome: 'Dezembro', aceita: false } }))

    expect(aceita.titulo).toBe('Ana aceitou a sua sugestão')
    expect(aceita.corpo).toBe('Dezembro agora segue a sua versão')
    expect(recusada.titulo).toBe('Ana recusou a sua sugestão')
    expect(recusada.corpo).toBe('Dezembro continua na versão de antes')
    expect(recusada.rota).toBe('/orcamentos')
  })
})

describe('textoDoBadge', () => {
  it('some com zero e trava em 9+', () => {
    expect(textoDoBadge(0)).toBe('')
    expect(textoDoBadge(3)).toBe('3')
    expect(textoDoBadge(9)).toBe('9')
    expect(textoDoBadge(42)).toBe('9+')
  })
})

describe('agruparPorDia', () => {
  const HOJE = '2026-08-11'

  it('nomeia hoje, ontem e o resto pela data', () => {
    const lista = [
      notificacao({ id: 'a', created_at: '2026-08-11T10:00:00' }),
      notificacao({ id: 'b', created_at: '2026-08-10T22:00:00' }),
      notificacao({ id: 'c', created_at: '2026-08-04T09:00:00' }),
    ]

    const dias = agruparPorDia(lista, HOJE)

    expect(dias.map(d => d.rotulo)).toEqual(['Hoje', 'Ontem', '4 de agosto'])
  })

  it('junta o que caiu no mesmo dia, mais recente primeiro', () => {
    const lista = [
      notificacao({ id: 'velha', created_at: '2026-08-11T08:00:00' }),
      notificacao({ id: 'nova', created_at: '2026-08-11T18:00:00' }),
    ]

    const dias = agruparPorDia(lista, HOJE)

    expect(dias).toHaveLength(1)
    expect(dias[0]!.itens.map(n => n.id)).toEqual(['nova', 'velha'])
  })

  it('não inventa grupo com a caixa vazia', () => {
    expect(agruparPorDia([], HOJE)).toEqual([])
  })
})

describe('tempoRelativo', () => {
  const AGORA = new Date('2026-08-11T14:00:00Z').getTime()

  it('diz "agora" para o que acabou de chegar', () => {
    expect(tempoRelativo('2026-08-11T13:59:30Z', AGORA)).toBe('agora')
  })

  it('conta minutos, horas e dias', () => {
    expect(tempoRelativo('2026-08-11T13:30:00Z', AGORA)).toContain('30')
    expect(tempoRelativo('2026-08-11T11:00:00Z', AGORA)).toContain('3')
    expect(tempoRelativo('2026-08-10T14:00:00Z', AGORA)).toBe('ontem')
  })

  it('vira data depois de uma semana', () => {
    expect(tempoRelativo('2026-08-01T14:00:00Z', AGORA)).toBe('1 de agosto')
  })
})

describe('categoriasDePreferencia', () => {
  it('sem linha nenhuma, tudo ligado', () => {
    const cats = categoriasDePreferencia([])

    // Onze desde que "Finanças compartilhadas" entrou — o número está escrito para quebrar
    // quando uma categoria for acrescentada sem revisar esta tela. Ele já cumpriu
    // o papel cinco vezes (Fotos, Pins, Metas, Open Finance, Finanças); mantenha-o literal.
    expect(cats).toHaveLength(11)
    expect(cats.every(c => c.app === 'ligado' && c.email === 'ligado')).toBe(true)
  })

  it('desliga a categoria só quando todos os tipos dela estão desligados', () => {
    const cats = categoriasDePreferencia([
      { tipo: 'gasto_novo', ativo: false, email: false },
      { tipo: 'mes_fechado', ativo: false, email: false },
      { tipo: 'mes_piorou', ativo: false, email: false },
    ])

    const orcamentos = cats.find(c => c.categoria === 'orcamentos')!
    expect(orcamentos.app).toBe('desligado')
    expect(orcamentos.email).toBe('desligado')
  })

  /*
    "Parcial" existe porque a tabela é por tipo e a tela é por categoria: se
    alguém desligar um tipo por SQL, a tela precisa mostrar isso em vez de dizer
    "ligado" e reativar o resto no primeiro clique.
  */
  it('mostra parcial quando só uma parte da categoria foi desligada', () => {
    const cats = categoriasDePreferencia([{ tipo: 'gasto_novo', ativo: false, email: true }])

    const orcamentos = cats.find(c => c.categoria === 'orcamentos')!
    expect(orcamentos.app).toBe('parcial')
    expect(orcamentos.email).toBe('ligado')
  })

  it('trata os dois canais separadamente', () => {
    const cats = categoriasDePreferencia([
      { tipo: 'gasto_editado', ativo: true, email: false },
      { tipo: 'gasto_removido', ativo: true, email: false },
      { tipo: 'roteiro_editado', ativo: true, email: false },
    ])

    const edicoes = cats.find(c => c.categoria === 'edicoes')!
    expect(edicoes.app).toBe('ligado')
    expect(edicoes.email).toBe('desligado')
  })
})

describe('avisoDoCanalDeEmail', () => {
  const DE_PE = { disponivel: true, motivo: null, pendentes: 0, falhas: 0 }

  /*
    O estado que motivou a função: a caixa in-app foi liberada antes de existir
    senha de app do Gmail. A tela precisa dizer isso em vez de oferecer um
    interruptor que não entrega.
  */
  it('barra o interruptor e explica quando o canal está fora do ar', () => {
    const a = avisoDoCanalDeEmail(
      { disponivel: false, motivo: 'o banco ainda não sabe chamar o serviço de envio', pendentes: 0, falhas: 0 },
      false,
    )

    expect(a.situacao).toBe('indisponivel')
    expect(a.podeLigar).toBe(false)
    expect(a.texto).toContain('continuam chegando aqui no app')
    expect(a.texto).toContain('O banco ainda não sabe')
  })

  it('não promete e-mail nem para quem já tinha ligado', () => {
    const a = avisoDoCanalDeEmail({ disponivel: false, motivo: null, pendentes: 3, falhas: 0 }, true)

    expect(a.situacao).toBe('indisponivel')
    expect(a.podeLigar).toBe(false)
  })

  it('fila travada vence "ligado" — dizer que está tudo bem seria a pior mensagem', () => {
    const a = avisoDoCanalDeEmail({ ...DE_PE, pendentes: 2 }, true)

    expect(a.situacao).toBe('travado')
    expect(a.titulo).toContain('2')
    expect(a.tom).toBe('aviso')
  })

  it('avisa das falhas quando não há nada travado', () => {
    const a = avisoDoCanalDeEmail({ ...DE_PE, falhas: 1 }, true)

    expect(a.situacao).toBe('com_falhas')
    expect(a.tom).toBe('aviso')
  })

  it('canal de pé e desligado é convite, não alerta', () => {
    const a = avisoDoCanalDeEmail(DE_PE, false)

    expect(a.situacao).toBe('desligado')
    expect(a.tom).toBe('neutro')
    expect(a.podeLigar).toBe(true)
  })

  it('canal de pé e ligado, sem pendência, é confirmação', () => {
    expect(avisoDoCanalDeEmail(DE_PE, true).situacao).toBe('ligado')
  })

  // Fila só conta como travada com quem ligou o e-mail: sem opt-in não há linha
  // nenhuma na fila, e um número ali seria de outra pessoa.
  it('ignora pendências de quem está com o e-mail desligado', () => {
    expect(avisoDoCanalDeEmail({ ...DE_PE, pendentes: 5 }, false).situacao).toBe('desligado')
  })
})

describe('emailDaNotificacao', () => {
  const OPCOES = {
    appUrl: 'https://appingos.exemplo.app',
    urlDescadastro: 'https://appingos.exemplo.app/descadastrar?token=abc',
  }

  it('leva o espaço no assunto e o link absoluto no corpo', () => {
    const { assunto, html, texto } = emailDaNotificacao(notificacao(), OPCOES)

    expect(assunto).toBe('Ana lançou Mercado · Nós dois')
    expect(html).toContain('https://appingos.exemplo.app/orcamentos')
    expect(texto).toContain('https://appingos.exemplo.app/orcamentos')
  })

  /*
    Sem saída visível, a saída que a pessoa acha é o botão de spam — e aí o
    domínio inteiro passa a entregar pior. O link vai nas duas versões.
  */
  it('sempre traz o descadastro, no HTML e no texto', () => {
    const { html, texto } = emailDaNotificacao(notificacao(), OPCOES)

    expect(html).toContain(OPCOES.urlDescadastro)
    expect(texto).toContain(OPCOES.urlDescadastro)
  })

  it('escapa o que veio do usuário, em vez de confiar', () => {
    const { html } = emailDaNotificacao(
      notificacao({ dados: { ator_nome: 'Ana', descricao: '<script>alert(1)</script>' } }),
      OPCOES,
    )

    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('não duplica a barra quando a raiz do app vem com uma', () => {
    const { html } = emailDaNotificacao(notificacao(), {
      ...OPCOES,
      appUrl: 'https://appingos.exemplo.app/',
    })

    expect(html).toContain('https://appingos.exemplo.app/orcamentos')
    expect(html).not.toContain('app//orcamentos')
  })
})
