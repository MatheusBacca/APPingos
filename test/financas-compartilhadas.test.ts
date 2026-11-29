/**
 * Finanças compartilhadas: a comparação previsto × realizado do planejamento e
 * as regras que a tela aplica antes de gravar. A RLS e o portão de leitura são
 * testados no Postgres (ver a migration 20261128200000_financas_compartilhadas).
 */
import { describe, expect, it } from 'vitest'
import {
  ESCOPOS,
  compararPlano,
  compararVersoes,
  historicoDoPlano,
  linhasIniciais,
  montarPlano,
  nomeDaCopia,
  problemaNaLinha,
  rotuloDaVersao,
  rotuloDoEscopo,
  sugestaoDesatualizada,
  totaisDoPlano,
  type LinhaDoPlano,
  type PlanoDoBanco,
  type VersaoDoPlano,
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

// ---- Versões ------------------------------------------------------------------

const versao = (v: Partial<VersaoDoPlano> & Pick<VersaoDoPlano, 'id' | 'estado'>): VersaoDoPlano => ({
  numero: null, autor_id: 'a', base_versao_id: null, nome: 'Plano', nota: null,
  created_at: '2026-11-01T10:00:00Z', decidida_em: null, decidida_por: null, linhas: [], ...v,
})

const bruto = (versoes: VersaoDoPlano[]): PlanoDoBanco => ({
  id: 'p', user_id: 'a', criado_por: 'a', nome: 'Plano', ativo: false, duplicado_de: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z', versoes,
})

describe('montarPlano e historicoDoPlano', () => {
  const versoes = [
    versao({ id: 'v1', estado: 'anterior', numero: 1 }),
    versao({ id: 's-recusada', estado: 'recusada', created_at: '2026-11-03T10:00:00Z' }),
    versao({ id: 'v2', estado: 'vigente', numero: 2, linhas: [
      { tipo: 'sai', rotulo: 'B', valor: 2, categoria: null, ordem: 1 },
      { tipo: 'sai', rotulo: 'A', valor: 1, categoria: null, ordem: 0 },
    ] }),
    versao({ id: 's2', estado: 'sugerida', created_at: '2026-11-05T10:00:00Z' }),
    versao({ id: 's1', estado: 'sugerida', created_at: '2026-11-04T10:00:00Z', autor_id: 'b' }),
  ]

  it('separa a vigente, as sugestões pendentes (mais antiga primeiro) e as linhas em ordem', () => {
    const p = montarPlano(bruto(versoes))
    expect(p.vigente?.id).toBe('v2')
    expect(p.sugestoes.map(s => s.id)).toEqual(['s1', 's2'])
    expect(p.linhas.map(l => l.rotulo)).toEqual(['A', 'B'])
  })

  it('uma proposta ainda não aceita não tem vigente nem linhas', () => {
    const p = montarPlano(bruto([versao({ id: 's', estado: 'sugerida' })]))
    expect(p.vigente).toBeNull()
    expect(p.linhas).toEqual([])
    expect(p.sugestoes).toHaveLength(1)
  })

  it('o histórico lista as que valeram da mais nova para trás, depois as sugestões', () => {
    expect(historicoDoPlano({ versoes }).map(v => v.id)).toEqual(['v2', 'v1', 's2', 's1', 's-recusada'])
  })

  it('rotula pelo número, ou pelo estado da sugestão', () => {
    expect(rotuloDaVersao({ numero: 3, estado: 'vigente' })).toBe('v3')
    expect(rotuloDaVersao({ numero: null, estado: 'sugerida' })).toBe('Sugestão')
    expect(rotuloDaVersao({ numero: null, estado: 'recusada' })).toBe('Recusada')
  })

  it('sugestão escrita em cima de outra vigente fica desatualizada', () => {
    expect(sugestaoDesatualizada({ base_versao_id: 'v2' }, { id: 'v2' })).toBe(false)
    expect(sugestaoDesatualizada({ base_versao_id: 'v1' }, { id: 'v2' })).toBe(true)
    // Proposta de plano novo: não há vigente para estar desatualizada.
    expect(sugestaoDesatualizada({ base_versao_id: null }, null)).toBe(false)
  })
})

describe('compararVersoes', () => {
  const atual: LinhaDoPlano[] = [
    { tipo: 'entra', rotulo: 'Salário', valor: 6000, categoria: null },
    { tipo: 'sai', rotulo: 'Mercado', valor: 1200, categoria: 'Mercado' },
    { tipo: 'sai', rotulo: 'Lazer', valor: 400, categoria: 'Lazer' },
    { tipo: 'guardar', rotulo: 'Reserva', valor: 500, categoria: null },
  ]
  const sugerida: LinhaDoPlano[] = [
    { tipo: 'entra', rotulo: 'salário ', valor: 6000, categoria: null },
    { tipo: 'sai', rotulo: 'Mercado', valor: 900, categoria: 'Mercado' },
    { tipo: 'sai', rotulo: 'Lazer', valor: 400, categoria: 'Diversão' },
    { tipo: 'guardar', rotulo: 'Viagem', valor: 700, categoria: null },
  ]

  it('marca cada linha: igual, alterada (valor ou categoria), nova e removida no fim', () => {
    const r = compararVersoes(atual, sugerida)
    expect(r.linhas.map(l => `${l.rotulo}:${l.mudanca}`)).toEqual([
      'salário :igual', 'Mercado:alterada', 'Lazer:alterada', 'Viagem:nova', 'Reserva:removida',
    ])
    expect(r.linhas[1]).toMatchObject({ antes: 1200, depois: 900 })
    expect(r.linhas[2]).toMatchObject({ categoriaAntes: 'Lazer', categoria: 'Diversão' })
    expect(r.linhas[4]).toMatchObject({ antes: 500, depois: null })
    expect(r.mudancas).toBe(4)
  })

  it('compara os totais das duas versões', () => {
    const r = compararVersoes(atual, sugerida)
    expect(r.totaisAntes).toEqual({ entra: 6000, sai: 1600, guardar: 500, sobra: 3900 })
    expect(r.totaisDepois).toEqual({ entra: 6000, sai: 1300, guardar: 700, sobra: 4000 })
  })

  it('a mesma linha em outro tipo é outra linha', () => {
    const r = compararVersoes([{ tipo: 'sai', rotulo: 'Reserva', valor: 1, categoria: null }], [{ tipo: 'guardar', rotulo: 'Reserva', valor: 1, categoria: null }])
    expect(r.linhas.map(l => l.mudanca)).toEqual(['nova', 'removida'])
  })

  it('proposta de plano novo: tudo é novo e não há totais de antes', () => {
    const r = compararVersoes(null, sugerida)
    expect(r.linhas.every(l => l.mudanca === 'nova')).toBe(true)
    expect(r.totaisAntes).toBeNull()
  })

  it('linhas com o mesmo nome casam uma a uma, na ordem', () => {
    const duas: LinhaDoPlano[] = [
      { tipo: 'sai', rotulo: 'Mercado', valor: 100, categoria: null },
      { tipo: 'sai', rotulo: 'Mercado', valor: 50, categoria: null },
    ]
    expect(compararVersoes(duas, duas.map(l => ({ ...l }))).mudancas).toBe(0)

    const r = compararVersoes(duas, [{ tipo: 'sai', rotulo: 'Mercado', valor: 100, categoria: null }])
    expect(r.linhas.map(l => `${l.mudanca}:${l.antes}`)).toEqual(['igual:100', 'removida:50'])
  })

  it('sugestão igual à vigente não tem mudanças', () => {
    expect(compararVersoes(atual, atual.map(l => ({ ...l }))).mudancas).toBe(0)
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
