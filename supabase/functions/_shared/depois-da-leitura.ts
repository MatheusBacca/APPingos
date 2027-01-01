/**
 * O que acontece depois que o extrato entra: ligar as compras previstas que chegaram
 * e avisar se o mês piorou.
 *
 * Roda com `service_role`, que não passa pela RLS: TODA consulta daqui filtra pela
 * pessoa ou pelos espaços dela. A regra é a mesma das telas (`conta-do-mes.ts`,
 * `compras-previstas.ts`); aqui só se buscam os dados e se grava o resultado.
 *
 * O cliente chega de fora, e não por import, para a mesma função rodar na Edge
 * Function (Deno) e na verificação contra o banco local (Node).
 */
import { COBRANCAS_DA_COMPRA, criarConta, itemDaCompra, JANELA_DA_CONTA, itensDaCaixaNaConta, seloDoMes } from './conta-do-mes.ts'
import type { AjusteDeFixa, CompraParaConta, DadosDaConta, TransacaoParaConta } from './conta-do-mes.ts'
import { ligacoesPossiveis, paraLigar } from './compras-previstas.ts'
import type { PrevistaLida } from './compras-previstas.ts'
import { COLUNAS_DA_RECORRENTE, marcarRecorrentes, recorrenteNaConta } from './recorrentes.ts'
import type { RecorrenteLida } from './recorrentes.ts'

/** O pedaço do supabase-js usado aqui. */
export interface Banco {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabela: string) => any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (funcao: string, args: Record<string, unknown>) => any
}

const PAGINA = 1000

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function lerTudo<T>(consulta: () => any): Promise<T[]> {
  const linhas: T[] = []
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta().range(de, de + PAGINA - 1)
    if (error) throw new Error(error.message)
    linhas.push(...((data ?? []) as T[]))
    if ((data ?? []).length < PAGINA) return linhas
  }
}

function mesesAntes(hoje: string, n: number): string {
  const total = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1 - n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

interface PrevistaDaPessoa extends PrevistaLida {
  parcelas: number
  competencia: string
  dia_sugerido: string | null
  estado: string
  compra_id: string | null
}

/** Os mesmos dados que `useContaDoMes` junta no app, na mesma janela. */
export async function dadosDaPessoa(banco: Banco, pessoa: string, hoje: string) {
  const { data: minhas, error } = await banco.from('membership').select('space_id, space:space(id, tipo)').eq('user_id', pessoa)
  if (error) throw new Error(error.message)
  const espacos = (minhas ?? []) as Array<{ space_id: string, space: { tipo: string } }>
  const ids = espacos.map(e => e.space_id)
  const pessoal = espacos.find(e => e.space.tipo === 'pessoal')?.space_id ?? null
  if (!ids.length) return null

  const [parcelas, caixa, previstas, ajustes, membros, recorrentes] = await Promise.all([
    lerTudo<{ compra_id: string, competencia: string, numero: number, valor: number }>(() => banco
      .from('parcela_mensal').select('compra_id, competencia, numero, valor').in('space_id', ids)
      .gte('competencia', mesesAntes(hoje, JANELA_DA_CONTA.antes)).lte('competencia', mesesAntes(hoje, -JANELA_DA_CONTA.depois)).order('compra_id').order('numero')),
    lerTudo<TransacaoParaConta>(() => banco
      .from('transacao_bancaria')
      .select('id, descricao, valor, sentido, data, competencia, destino, motivo_exclusao, parcela_numero, parcelas_total, chave_compra, categoria_pluggy, estabelecimento_nome, contraparte_nome, pendente, conta_id, conta:conta_bancaria(tipo)')
      .eq('user_id', pessoa).is('destino', null).order('data').order('id')),
    lerTudo<PrevistaDaPessoa>(() => banco
      .from('compra_prevista')
      .select('id, space_id, descricao, valor, parcelas, competencia, dia_sugerido, estado, created_at, recusadas, compra_id, interesse:interesse(agrupamentos:interesse_agrupamento(produtos:interesse_produto(loja)))')
      .in('space_id', ids).order('id')),
    lerTudo<AjusteDeFixa>(() => banco
      .from('conta_fixa_ajuste').select('space_id, assinatura, descricao, fixa, valor, dia').in('space_id', ids).order('space_id').order('assinatura')),
    lerTudo<{ space_id: string }>(() => banco.from('membership').select('space_id, user_id').in('space_id', ids).order('space_id').order('user_id')),
    lerTudo<RecorrenteLida>(() => banco.from('compra_recorrente').select(COLUNAS_DA_RECORRENTE).in('space_id', ids).order('id')),
  ])

  const compras = new Map<string, CompraParaConta>()
  const idsDeCompra = [...new Set(parcelas.map(p => p.compra_id))]
  for (let i = 0; i < idsDeCompra.length; i += 100) {
    const lote = await banco.from('compra')
      .select(`id, space_id, descricao, data_compra, parcelas, aplicacao, recorrente_id, categoria:categoria(nome, cor), participantes:compra_participante(user_id, peso), ${COBRANCAS_DA_COMPRA}`)
      // A mesma compra pode ter lançamento de outra pessoa do espaço: aqui só os desta.
      .eq('cobrancas.user_id', pessoa)
      .in('id', idsDeCompra.slice(i, i + 100))
    if (lote.error) throw new Error(lote.error.message)
    for (const c of lote.data as CompraParaConta[]) compras.set(c.id, c)
  }

  const itens = marcarRecorrentes([
    ...parcelas.flatMap((p) => {
      const compra = compras.get(p.compra_id)
      return compra ? [itemDaCompra(compra, p, pessoa, pessoal)] : []
    }),
    ...itensDaCaixaNaConta(caixa, pessoal),
  ], caixa, recorrentes, pessoa)
  const usadas = new Set(previstas.flatMap(p => p.compra_id ?? []))
  const abertas = previstas.filter(p => p.estado === 'prevista')
  const ligacoes = ligacoesPossiveis(abertas.map(paraLigar), itens, usadas)
  const dados: DadosDaConta = {
    itens,
    ajustes,
    recorrentes: recorrentes.map(r => recorrenteNaConta(r, pessoa)),
    foraDoRitmo: usadas,
    talvezChegaram: [...ligacoes.certas, ...ligacoes.duvidas],
    previstas: abertas.map(p => ({
      id: p.id,
      spaceId: p.space_id,
      descricao: p.descricao,
      valor: Number(p.valor),
      parcelas: p.parcelas,
      competencia: p.competencia,
      data: p.dia_sugerido,
      minhaFracao: p.space_id === pessoal ? 1 : 1 / Math.max(membros.filter(m => m.space_id === p.space_id).length, 1),
    })),
    hoje,
  }
  return { dados, certas: ligacoes.certas }
}

/**
 * A conta do mês da pessoa ("Meu mês") e o limite dele, como em `useProjecoesDoMes`:
 * as saídas do planejamento ativo ou, sem ele, a média dos três últimos meses.
 */
export async function mesDaPessoa(banco: Banco, pessoa: string, hoje: string) {
  const lido = await dadosDaPessoa(banco, pessoa, hoje)
  if (!lido) return null
  const conta = criarConta(lido.dados, { tipo: 'meu' })

  const { data, error } = await banco
    .from('planejamento')
    .select('versoes:planejamento_versao(estado, linhas:planejamento_linha(tipo, valor))')
    .eq('user_id', pessoa).eq('ativo', true).maybeSingle()
  if (error) throw new Error(error.message)
  const plano = data as { versoes: Array<{ estado: string, linhas: Array<{ tipo: string, valor: number }> }> } | null
  const saidas = (plano?.versoes.find(v => v.estado === 'vigente')?.linhas ?? [])
    .filter(l => l.tipo === 'sai').reduce((s, l) => s + Number(l.valor), 0)

  const mes = conta.mes(mesesAntes(hoje, 0))
  const limite = saidas > 0 ? saidas : conta.media()
  return { mes, limite, selo: seloDoMes(mes.projecao, limite) }
}

/** Avisa se o mês de hoje ficou pior que o pior que já esteve. Quem decide é o banco. */
export async function avisarPiora(banco: Banco, pessoa: string, hoje: string): Promise<boolean> {
  const lido = await mesDaPessoa(banco, pessoa, hoje)
  if (!lido?.selo) return false
  const { data, error } = await banco.rpc('avisar_selo_piorou', {
    p_user: pessoa,
    p_competencia: lido.mes.competencia,
    p_selo: lido.selo,
  })
  if (error) throw new Error(error.message)
  return !!data
}

/** O que devia ter vindo e não veio foi cancelado. Quem decide é o banco. */
export async function conferirRecorrentes(banco: Banco, pessoa: string, hoje: string): Promise<number> {
  const { data, error } = await banco.rpc('conferir_recorrentes', { p_user: pessoa, p_hoje: hoje })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

/** Liga o que é certo. Devolve quantas ligou. */
export async function ligarPrevistas(banco: Banco, pessoa: string, hoje: string): Promise<number> {
  const lido = await dadosDaPessoa(banco, pessoa, hoje)

  let ligadas = 0
  for (const l of lido?.certas ?? []) {
    const { error } = await banco.rpc('ligar_compra_prevista_de', {
      p_user: pessoa,
      p_prevista: l.previstaId,
      p_transacao: l.item.origem === 'caixa' ? l.item.id : null,
      p_compra: l.item.origem === 'compra' ? l.item.id : null,
      p_sozinha: true,
    })
    // Uma que não ligou fica para a tela perguntar; as outras seguem.
    if (error) console.error(`compra prevista ${l.previstaId} não ligada:`, error.message)
    else ligadas++
  }
  return ligadas
}
