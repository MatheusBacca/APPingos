/**
 * Finanças compartilhadas: a comparação previsto × realizado do planejamento e
 * as regras que a tela aplica antes de gravar. A RLS e o portão de leitura são
 * testados no Postgres (ver a migration 20261128200000_financas_compartilhadas).
 */
import { describe, expect, it } from 'vitest'
import {
  ESCOPOS,
  compararPlano,
  linhasIniciais,
  nomeDaCopia,
  problemaNaLinha,
  rotuloDoEscopo,
  totaisDoPlano,
  type LinhaDoPlano,
} from '~/lib/financas-compartilhadas'

const plano: LinhaDoPlano[] = [
  { tipo: 'entra', rotulo: 'Salário', valor: 6000, categoria: null },
  { tipo: 'sai', rotulo: 'Mercado', valor: 1200, categoria: 'Mercado' },
  { tipo: 'sai', rotulo: 'Lazer', valor: 400, categoria: 'lazer ' },
  { tipo: 'sai', rotulo: 'Aluguel', valor: 2000, categoria: null },
  { tipo: 'guardar', rotulo: 'Reserva', valor: 500, categoria: null },
]

describe('totaisDoPlano', () => {
  it('soma por tipo e a sobra é entra − sai − guardar', () => {
    expect(totaisDoPlano(plano)).toEqual({ entra: 6000, sai: 3600, guardar: 500, sobra: 1900 })
  })

  it('plano que não fecha tem sobra negativa', () => {
    expect(totaisDoPlano([{ tipo: 'sai', valor: 10 }]).sobra).toBe(-10)
  })

  it('arredonda no centavo', () => {
    expect(totaisDoPlano([{ tipo: 'entra', valor: 0.1 }, { tipo: 'entra', valor: 0.2 }]).entra).toBe(0.3)
  })
})

describe('compararPlano', () => {
  const gastos = [
    { categoria: 'mercado', valor: 700 },
    { categoria: 'Mercado', valor: 150.5 },
    { categoria: 'Lazer', valor: 90 },
    { categoria: 'Farmácia', valor: 60 },
    { categoria: null, valor: 40 },
  ]

  it('a linha de saída com categoria mede o gasto daquela categoria, sem caixa nem espaços', () => {
    const r = compararPlano(plano, { salario: 6000, gastos, aportes: 300 })
    expect(r.linhas.find(l => l.rotulo === 'Mercado')?.realizado).toBe(850.5)
    expect(r.linhas.find(l => l.rotulo === 'Lazer')?.realizado).toBe(90)
  })

  it('linha sem categoria, entrada e guardar não se medem sozinhas', () => {
    const r = compararPlano(plano, { salario: 6000, gastos, aportes: 300 })
    expect(r.linhas.find(l => l.rotulo === 'Aluguel')?.realizado).toBeNull()
    expect(r.linhas.find(l => l.rotulo === 'Salário')?.realizado).toBeNull()
    expect(r.linhas.find(l => l.rotulo === 'Reserva')?.realizado).toBeNull()
  })

  it('os totais realizados vêm do salário, de todos os gastos e dos aportes', () => {
    const r = compararPlano(plano, { salario: 6000, gastos, aportes: 300 })
    expect(r.realizado).toEqual({ entra: 6000, sai: 1040.5, guardar: 300, sobra: 4659.5 })
  })

  it('o que nenhuma categoria do plano cobre fica "fora do plano"', () => {
    const r = compararPlano(plano, { salario: 6000, gastos, aportes: 300 })
    // Farmácia (60) + sem categoria (40)
    expect(r.foraDoPlano).toBe(100)
  })

  it('duas linhas da mesma categoria: a primeira leva o gasto, a segunda fica sem medida', () => {
    const r = compararPlano([
      { tipo: 'sai', rotulo: 'Mercado do mês', valor: 800, categoria: 'Mercado' },
      { tipo: 'sai', rotulo: 'Mercado extra', valor: 200, categoria: 'mercado' },
    ], { salario: null, gastos: [{ categoria: 'Mercado', valor: 500 }], aportes: 0 })
    expect(r.linhas.map(l => l.realizado)).toEqual([500, null])
    expect(r.foraDoPlano).toBe(0)
  })

  it('o que não foi compartilhado é null, e não zero', () => {
    const r = compararPlano(plano, { salario: null, gastos: null, aportes: null })
    expect(r.realizado).toEqual({ entra: null, sai: null, guardar: null, sobra: null })
    expect(r.foraDoPlano).toBeNull()
    expect(r.linhas.every(l => l.realizado === null)).toBe(true)
  })

  it('sem salário, a sobra real fica desconhecida mesmo com os gastos', () => {
    const r = compararPlano(plano, { salario: null, gastos, aportes: 0 })
    expect(r.realizado.sai).toBe(1040.5)
    expect(r.realizado.sobra).toBeNull()
  })

  it('a contribuição aos espaços entra no "Sai" realizado, como o "Meu mês" desconta', () => {
    // salário 6.000, contribuição 2.000, gastos 1.000 → sobra 3.000 (e não 5.000)
    const r = compararPlano(plano, { salario: 6000, contribuicoes: 2000, gastos: [{ categoria: 'Mercado', valor: 1000 }], aportes: 0 })
    expect(r.realizado.sai).toBe(3000)
    expect(r.realizado.sobra).toBe(3000)
    // A contribuição não é gasto de categoria: não conta como "fora do plano".
    expect(r.foraDoPlano).toBe(0)
  })

  it('categoria do plano sem gasto no mês mede zero', () => {
    const r = compararPlano(plano, { salario: 1, gastos: [], aportes: 0 })
    expect(r.linhas.find(l => l.rotulo === 'Mercado')?.realizado).toBe(0)
  })
})

describe('problemaNaLinha', () => {
  it('aceita a linha válida', () => {
    expect(problemaNaLinha({ rotulo: 'Mercado', valor: 10 })).toBeNull()
  })

  it.each([
    [{ rotulo: '  ', valor: 10 }, 'Dê um nome à linha.'],
    [{ rotulo: 'x'.repeat(81), valor: 10 }, 'Nome com até 80 letras.'],
    [{ rotulo: 'Mercado', valor: 0 }, 'O valor tem de ser maior que zero.'],
    [{ rotulo: 'Mercado', valor: Number.NaN }, 'O valor tem de ser maior que zero.'],
  ])('recusa %o', (linha, msg) => {
    expect(problemaNaLinha(linha)).toBe(msg)
  })
})

describe('nomeDaCopia', () => {
  it('acrescenta "(cópia)" e numera sem repetir', () => {
    expect(nomeDaCopia('Plano', ['Plano'])).toBe('Plano (cópia)')
    expect(nomeDaCopia('Plano', ['Plano', 'Plano (cópia)'])).toBe('Plano (cópia 2)')
    expect(nomeDaCopia('Plano (cópia)', ['Plano', 'Plano (cópia)'])).toBe('Plano (cópia 2)')
  })
})

describe('linhasIniciais e escopos', () => {
  it('começa com o salário quando ele é conhecido', () => {
    expect(linhasIniciais(5000)).toEqual([{ tipo: 'entra', rotulo: 'Salário', valor: 5000, categoria: null }])
    expect(linhasIniciais(null)).toEqual([])
  })

  it('os escopos da tela são os do CHECK do banco, mais o salário', () => {
    // O CHECK de financas_compartilhamento.escopo; 'salario' mora em renda_compartilhamento.
    expect(ESCOPOS.map(e => e.escopo).sort()).toEqual(
      ['cartoes', 'contas', 'extrato', 'gastos', 'investimentos', 'planejar', 'salario'],
    )
    expect(rotuloDoEscopo('extrato')).toBe('Extrato do banco')
    expect(rotuloDoEscopo('desconhecido')).toBe('desconhecido')
  })
})
