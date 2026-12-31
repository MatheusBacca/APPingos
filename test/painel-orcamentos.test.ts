/**
 * As contas próprias do painel de Orçamentos.
 *
 * O resto do painel reaproveita funções que já têm teste (`totalDoMes`,
 * `projecaoPessoal`, `saldoDoMes`); aqui fica o que só o painel calcula.
 */
import { describe, expect, it } from 'vitest'
import { competenciaDaUrl, corDeDado, mesNaUrl, quandoFoi, variacaoEntre } from '~/lib/painel-orcamentos'

describe('variacaoEntre', () => {
  it('é a fração sobre o anterior', () => {
    expect(variacaoEntre(110, 100)).toBeCloseTo(0.1)
    expect(variacaoEntre(90, 100)).toBeCloseTo(-0.1)
  })

  it('não inventa variação sem anterior ou com anterior zero', () => {
    expect(variacaoEntre(100, 0)).toBeNull()
    expect(variacaoEntre(100, undefined)).toBeNull()
    expect(variacaoEntre(100, null)).toBeNull()
  })
})

describe('mês na URL', () => {
  it('vai e volta', () => {
    expect(mesNaUrl('2026-11-01')).toBe('2026-11')
    expect(competenciaDaUrl('2026-11')).toBe('2026-11-01')
  })

  it('ignora o que não é mês', () => {
    expect(competenciaDaUrl('2026-13')).toBeNull()
    expect(competenciaDaUrl('ontem')).toBeNull()
    expect(competenciaDaUrl(undefined)).toBeNull()
    expect(competenciaDaUrl(['2026-11'])).toBeNull()
  })
})

describe('corDeDado', () => {
  it('mantém a cor do banco quando ela aparece nos dois temas', () => {
    expect(corDeDado('#820AD1')).toBe('#820AD1')
  })

  it('devolve null para preto e branco, que somem num dos temas', () => {
    expect(corDeDado('#000000')).toBeNull()
    expect(corDeDado('#121212')).toBeNull()
    expect(corDeDado('#FFFFFF')).toBeNull()
    expect(corDeDado('azul')).toBeNull()
  })
})

describe('quandoFoi', () => {
  it('fala hoje e ontem, e data curta no resto', () => {
    expect(quandoFoi('2026-11-24', '2026-11-24')).toBe('Hoje')
    expect(quandoFoi('2026-11-23', '2026-11-24')).toBe('Ontem')
    expect(quandoFoi('2026-10-31', '2026-11-01')).toBe('Ontem')
    expect(quandoFoi('2026-11-21', '2026-11-24')).toBe('21/11')
  })
})
