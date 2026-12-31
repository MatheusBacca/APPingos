/**
 * O servidor tem de chegar ao mesmo número da tela: a compra feita depois de o cartão
 * fechar é do mês que vem, mas é ela que diz que a prevista já aconteceu.
 */
import { describe, expect, it } from 'vitest'
import { dadosDaPessoa } from '../supabase/functions/_shared/depois-da-leitura'
import { criarConta } from '~/lib/conta-do-mes'

const EU = 'eu'

/** Só o bastante do supabase-js: aplica os filtros de data e devolve as linhas da tabela. */
function banco(tabelas: Record<string, Array<Record<string, unknown>>>) {
  return {
    rpc: () => { throw new Error('sem rpc') },
    from: (tabela: string) => {
      let linhas = tabelas[tabela] ?? []
      const consulta: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is', 'in', 'order', 'range']) consulta[m] = () => consulta
      consulta.gte = (c: string, v: string) => { linhas = linhas.filter(l => String(l[c]) >= v); return consulta }
      consulta.lte = (c: string, v: string) => { linhas = linhas.filter(l => String(l[c]) <= v); return consulta }
      consulta.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok)
      return consulta
    },
  }
}

describe('dadosDaPessoa', () => {
  it('lê a compra que caiu na fatura do mês que vem, e a prevista sai da projeção', async () => {
    const lido = await dadosDaPessoa(banco({
      membership: [{ space_id: 'p', user_id: EU, space: { id: 'p', tipo: 'pessoal' } }],
      parcela_mensal: [{ compra_id: 'c', competencia: '2027-01-01', numero: 1, valor: 3000 }],
      compra: [{ id: 'c', space_id: 'p', descricao: 'Sofá', data_compra: '2026-12-28', parcelas: 1, aplicacao: false, participantes: [{ user_id: EU, peso: 1 }] }],
      compra_prevista: [{
        id: 'v', space_id: 'p', descricao: 'Sofá', valor: 3000, parcelas: 1, competencia: '2026-12-01', dia_sugerido: null,
        estado: 'prevista', created_at: '2026-12-01T12:00:00Z', recusadas: [], compra_id: null, interesse: null,
      }],
    }), EU, '2026-12-30')

    expect(lido!.certas.map(l => l.item.id)).toEqual(['c'])
    expect(criarConta(lido!.dados, { tipo: 'meu' }).mes('2026-12-01').totalPrevistas).toBe(0)
  })
})
