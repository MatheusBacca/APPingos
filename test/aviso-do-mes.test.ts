/** O aviso "o mês piorou" no sino e no e-mail, e onde ele se desliga. */
import { describe, expect, it } from 'vitest'
import { textoDaNotificacao, TIPOS_DA_CATEGORIA } from '~/lib/notificacoes'

const aviso = (selo: string) => textoDaNotificacao({
  id: 'n', space_id: null, tipo: 'mes_piorou', dados: { selo, competencia: '2026-12-01' }, rota: '/orcamentos?mes=2026-12',
  created_at: '2026-12-16T10:00:00Z', lida_em: null,
})

describe('mes_piorou', () => {
  it('diz o mês e o que esperar, sem valor nenhum', () => {
    expect(aviso('mal').titulo).toBe('Seu mês de dezembro vai mal')
    expect(aviso('atencao').titulo).toBe('Seu mês de dezembro pede atenção')
    expect(aviso('mal').corpo + aviso('atencao').corpo).not.toMatch(/R\$/)
    expect(aviso('mal').rota).toBe('/orcamentos?mes=2026-12')
  })

  it('desliga junto com Orçamentos', () => {
    expect(TIPOS_DA_CATEGORIA.orcamentos).toContain('mes_piorou')
  })
})
