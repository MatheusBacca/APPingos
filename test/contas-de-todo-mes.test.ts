/** O que as telas escrevem sobre as contas de todo mês. */
import { recorrenteDaLinha } from '~/lib/recorrentes'
import { describe, expect, it } from 'vitest'
import { nomeSemMes, situacaoDaConta, textoDaDivisao } from '~/lib/contas-de-todo-mes'

describe('nomeSemMes', () => {
  it.each([
    ['Academia (dezembro)', 'Academia'],
    ['Academia · (Março de 2026)', 'Academia'],
    ['Academia (março/26) · Plano', 'Academia · Plano'],
    ['  Jogos   online · ', 'Jogos online'],
    ['Academia (plano anual)', 'Academia (plano anual)'],
    ['Maio Modas', 'Maio Modas'],
    ['(dezembro)', ''],
  ])('%s → %s', (de, para) => {
    expect(nomeSemMes(de)).toBe(para)
  })

  it('não passa de 80 letras', () => {
    expect(nomeSemMes('a'.repeat(100))).toHaveLength(80)
  })
})

describe('textoDaDivisao', () => {
  const nomeDe = (id: string) => ({ bia: 'Bia', caio: 'Caio' })[id] ?? 'Alguém'
  const texto = (...d: Array<[string, number]>) =>
    textoDaDivisao(d.map(([user_id, peso]) => ({ user_id, peso })), 'eu', nomeDe)

  it('uma pessoa só', () => {
    expect(texto(['eu', 1])).toBe('Só você')
    expect(texto(['bia', 100])).toBe('100% Bia')
    expect(texto(['eu', 0], ['bia', 100])).toBe('100% Bia')
  })

  it('metade cada só quando eu sou uma das metades', () => {
    expect(texto(['bia', 50], ['eu', 50])).toBe('Metade cada')
    expect(texto(['bia', 1], ['caio', 1])).toBe('Bia 50% · Caio 50%')
  })

  it('outra proporção, comigo primeiro', () => {
    expect(texto(['bia', 20], ['eu', 30])).toBe('Você 60% · Bia 40%')
  })
})

describe('situacaoDaConta', () => {
  const r = { ultima_data: '2026-11-30', ultima_competencia: '2026-12-01', cancelada_em: null }

  it('em dia: o mês em que entrou e o dia da cobrança', () => {
    expect(situacaoDaConta(r, false)).toEqual({ tipo: 'em-dia', texto: 'Veio em dezembro · próxima por volta do dia 30' })
  })

  it('há uma dela na caixa: pede para conferir', () => {
    expect(situacaoDaConta(r, true)).toMatchObject({ tipo: 'na-caixa' })
  })

  it('cancelada vale mais que o resto', () => {
    expect(situacaoDaConta({ ...r, cancelada_em: '2027-02-10' }, true).tipo).toBe('cancelada')
  })
})

describe('recorrenteDaLinha', () => {
  const linha = (valor: number, d: Partial<{ descricao: string, estabelecimento_nome: string | null, sentido: string, parcelas_total: number | null }> = {}) =>
    ({ descricao: 'APPLE.COM/BILL', estabelecimento_nome: null, sentido: 'saida', parcelas_total: null, valor, ...d })
  const musica = { id: 'm', chave: 'apple', valor: 21.9 }
  const nuvem = { id: 'n', chave: 'apple', valor: 3.5 }

  it('duas na mesma loja: a de valor mais próximo', () => {
    expect(recorrenteDaLinha(linha(23.9), [nuvem, musica])?.id).toBe('m')
    expect(recorrenteDaLinha(linha(4.9), [nuvem, musica])?.id).toBe('n')
  })

  it('outra compra na mesma loja, parcelada ou estorno não é dela', () => {
    expect(recorrenteDaLinha(linha(499), [nuvem, musica])).toBeNull()
    expect(recorrenteDaLinha(linha(21.9, { parcelas_total: 10 }), [musica])).toBeNull()
    expect(recorrenteDaLinha(linha(21.9, { sentido: 'entrada' }), [musica])).toBeNull()
  })

  it('reconhece pelo nome do estabelecimento quando a descrição é outra', () => {
    expect(recorrenteDaLinha(linha(21.9, { descricao: 'XYZ 123', estabelecimento_nome: 'APPLE.COM/BILL' }), [musica])?.id).toBe('m')
  })

  it('pessoas diferentes na mesma academia não se misturam', () => {
    const bia = { id: 'b', chave: 'academia ana bia', valor: 199.99 }
    expect(recorrenteDaLinha(linha(199.99, { descricao: 'Academia Ana Caio' }), [bia])).toBeNull()
  })
})
