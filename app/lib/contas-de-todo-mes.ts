/** O que as telas escrevem sobre as contas de todo mês (`compra_recorrente`). */
import { nomeDoMes, partesDaData } from '@/lib/datas'
import { limparNomeDaRegra } from '~/lib/auto-tag'
import type { RecorrenteLida } from '~/lib/recorrentes'

const MES_ENTRE_PARENTESES
  = /\(\s*(?:janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s*(?:de|\/|-)?\s*\d{2,4})?\s*\)/gi

/** "Academia · (dezembro)" → "Academia": o nome vale para todos os meses. */
export function nomeSemMes(descricao: string): string {
  const semMes = descricao.replace(MES_ENTRE_PARENTESES, ' ').replace(/^[\s·]+|[\s·]+$/g, '')
  return limparNomeDaRegra(semMes)
}

/** De quem é a conta: "Só você", "100% Bia", "Metade cada" ou a parte de cada um. */
export function textoDaDivisao(
  divisao: RecorrenteLida['divisao'],
  eu: string | null,
  nomeDe: (userId: string) => string,
): string {
  const partes = divisao.map(d => ({ ...d, peso: Number(d.peso) })).filter(d => d.peso > 0)
  const total = partes.reduce((s, d) => s + d.peso, 0)
  if (partes.length === 1) return partes[0]!.user_id === eu ? 'Só você' : `100% ${nomeDe(partes[0]!.user_id)}`
  if (partes.length === 2 && partes[0]!.peso === partes[1]!.peso && partes.some(d => d.user_id === eu)) return 'Metade cada'
  return [...partes]
    .sort((a, b) => Number(b.user_id === eu) - Number(a.user_id === eu))
    .map(d => `${d.user_id === eu ? 'Você' : nomeDe(d.user_id)} ${Math.round((d.peso / total) * 100)}%`)
    .join(' · ')
}

export interface SituacaoDaConta {
  tipo: 'em-dia' | 'outro-valor' | 'cancelada'
  texto: string
}

/** Em que pé ela está. `dono` é o nome de quem tem o cartão, quando não sou eu: a caixa é dela. */
export function situacaoDaConta(
  r: Pick<RecorrenteLida, 'ultima_data' | 'ultima_competencia' | 'vista_em' | 'cancelada_em'>,
  dono: string | null = null,
): SituacaoDaConta {
  if (r.cancelada_em) {
    return { tipo: 'cancelada', texto: 'Parou de vir. Não é mais esperada; se voltar, entra de novo.' }
  }
  if (r.vista_em > r.ultima_data) {
    return {
      tipo: 'outro-valor',
      texto: dono
        ? `Veio com outro valor: está na caixa de entrada de ${dono}.`
        : 'Veio com outro valor: confira na caixa de entrada.',
    }
  }
  return {
    tipo: 'em-dia',
    texto: `Veio em ${nomeDoMes(r.ultima_competencia).toLowerCase()} · próxima por volta do dia ${partesDaData(r.ultima_data).dia}`,
  }
}
