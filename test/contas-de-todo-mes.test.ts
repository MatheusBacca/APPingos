/** O que as telas escrevem sobre as contas de todo mês. */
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
  const nomeDe = (id: string) => ({ pinga: 'Pinga', bixo: 'Bixo' })[id] ?? 'Alguém'
  const texto = (...d: Array<[string, number]>) =>
    textoDaDivisao(d.map(([user_id, peso]) => ({ user_id, peso })), 'eu', nomeDe)

  it('uma pessoa só', () => {
    expect(texto(['eu', 1])).toBe('Só você')
    expect(texto(['pinga', 100])).toBe('100% Pinga')
    expect(texto(['eu', 0], ['pinga', 100])).toBe('100% Pinga')
  })

  it('metade cada só quando eu sou uma das metades', () => {
    expect(texto(['pinga', 50], ['eu', 50])).toBe('Metade cada')
    expect(texto(['pinga', 1], ['bixo', 1])).toBe('Pinga 50% · Bixo 50%')
  })

  it('outra proporção, comigo primeiro', () => {
    expect(texto(['pinga', 20], ['eu', 30])).toBe('Você 60% · Pinga 40%')
  })
})

describe('situacaoDaConta', () => {
  const r = { ultima_data: '2026-11-30', ultima_competencia: '2026-12-01', vista_em: '2026-11-30', cancelada_em: null }

  it('em dia: o mês em que entrou e o dia da cobrança', () => {
    expect(situacaoDaConta(r)).toEqual({ tipo: 'em-dia', texto: 'Veio em dezembro · próxima por volta do dia 30' })
  })

  it('outro valor: na minha caixa ou na de quem tem o cartão', () => {
    const outra = { ...r, vista_em: '2026-12-30' }
    expect(situacaoDaConta(outra).texto).toBe('Veio com outro valor: confira na caixa de entrada.')
    expect(situacaoDaConta(outra, 'Pinga').texto).toContain('caixa de entrada de Pinga')
  })

  it('cancelada vale mais que o resto', () => {
    expect(situacaoDaConta({ ...r, vista_em: '2026-12-30', cancelada_em: '2027-02-10' }).tipo).toBe('cancelada')
  })
})
