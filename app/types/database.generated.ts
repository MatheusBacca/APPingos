export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      acerto_mes: {
        Row: {
          competencia: string
          pago_em: string
          pago_por: string
          space_id: string
        }
        Insert: {
          competencia: string
          pago_em?: string
          pago_por: string
          space_id: string
        }
        Update: {
          competencia?: string
          pago_em?: string
          pago_por?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acerto_mes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      amostra_pluggy: {
        Row: {
          coletada_em: string
          conexao_id: string
          dados: Json
          recurso: string
          user_id: string
        }
        Insert: {
          coletada_em?: string
          conexao_id: string
          dados: Json
          recurso: string
          user_id: string
        }
        Update: {
          coletada_em?: string
          conexao_id?: string
          dados?: Json
          recurso?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "amostra_pluggy_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "conexao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      caixinha: {
        Row: {
          arquivada: boolean
          criado_em: string
          criado_por: string
          id: string
          instituicao: string | null
          meta_id: string | null
          nome: string
          space_id: string
        }
        Insert: {
          arquivada?: boolean
          criado_em?: string
          criado_por?: string
          id?: string
          instituicao?: string | null
          meta_id?: string | null
          nome: string
          space_id: string
        }
        Update: {
          arquivada?: boolean
          criado_em?: string
          criado_por?: string
          id?: string
          instituicao?: string | null
          meta_id?: string | null
          nome?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "caixinha_meta_id_fkey"
            columns: ["meta_id"]
            isOneToOne: false
            referencedRelation: "meta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixinha_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      caixinha_movimento: {
        Row: {
          caixinha_id: string
          criado_em: string
          data: string
          id: string
          meta_aporte_id: string | null
          transacao_id: string | null
          user_id: string
          valor: number
        }
        Insert: {
          caixinha_id: string
          criado_em?: string
          data?: string
          id?: string
          meta_aporte_id?: string | null
          transacao_id?: string | null
          user_id?: string
          valor: number
        }
        Update: {
          caixinha_id?: string
          criado_em?: string
          data?: string
          id?: string
          meta_aporte_id?: string | null
          transacao_id?: string | null
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "caixinha_movimento_caixinha_id_fkey"
            columns: ["caixinha_id"]
            isOneToOne: false
            referencedRelation: "caixinha"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixinha_movimento_meta_aporte_id_fkey"
            columns: ["meta_aporte_id"]
            isOneToOne: false
            referencedRelation: "meta_aporte"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixinha_movimento_transacao_id_fkey"
            columns: ["transacao_id"]
            isOneToOne: true
            referencedRelation: "transacao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      cartao_bancario: {
        Row: {
          apelido: string | null
          conta_id: string
          criado_em: string
          designada_em: string
          destino: string
          final: string
          id: string
          space_id: string | null
          user_id: string
          visto_em: string
        }
        Insert: {
          apelido?: string | null
          conta_id: string
          criado_em?: string
          designada_em?: string
          destino?: string
          final: string
          id?: string
          space_id?: string | null
          user_id: string
          visto_em?: string
        }
        Update: {
          apelido?: string | null
          conta_id?: string
          criado_em?: string
          designada_em?: string
          destino?: string
          final?: string
          id?: string
          space_id?: string | null
          user_id?: string
          visto_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "cartao_bancario_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "conta_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cartao_bancario_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      categoria: {
        Row: {
          cor: string
          created_at: string
          id: string
          nome: string
          nome_norm: string | null
          space_id: string
        }
        Insert: {
          cor?: string
          created_at?: string
          id?: string
          nome: string
          nome_norm?: string | null
          space_id: string
        }
        Update: {
          cor?: string
          created_at?: string
          id?: string
          nome?: string
          nome_norm?: string | null
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categoria_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      collection: {
        Row: {
          created_at: string
          icone: string | null
          id: string
          nome: string
          space_id: string
        }
        Insert: {
          created_at?: string
          icone?: string | null
          id?: string
          nome: string
          space_id: string
        }
        Update: {
          created_at?: string
          icone?: string | null
          id?: string
          nome?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_item: {
        Row: {
          collection_id: string
          created_at: string
          entry_id: string
        }
        Insert: {
          collection_id: string
          created_at?: string
          entry_id: string
        }
        Update: {
          collection_id?: string
          created_at?: string
          entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_item_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collection"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_item_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "entry"
            referencedColumns: ["id"]
          },
        ]
      }
      compra: {
        Row: {
          aplicacao: boolean
          categoria_id: string | null
          competencia_inicial: string
          created_at: string
          data_compra: string
          descricao: string
          id: string
          lancada_sozinha: boolean
          pago_por: string
          parcelas: number
          recorrente_id: string | null
          registrado_por: string
          space_id: string
          valor_total: number
        }
        Insert: {
          aplicacao?: boolean
          categoria_id?: string | null
          competencia_inicial: string
          created_at?: string
          data_compra?: string
          descricao: string
          id?: string
          lancada_sozinha?: boolean
          pago_por: string
          parcelas?: number
          recorrente_id?: string | null
          registrado_por: string
          space_id: string
          valor_total: number
        }
        Update: {
          aplicacao?: boolean
          categoria_id?: string | null
          competencia_inicial?: string
          created_at?: string
          data_compra?: string
          descricao?: string
          id?: string
          lancada_sozinha?: boolean
          pago_por?: string
          parcelas?: number
          recorrente_id?: string | null
          registrado_por?: string
          space_id?: string
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "compra_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_recorrente_id_fkey"
            columns: ["recorrente_id"]
            isOneToOne: false
            referencedRelation: "compra_recorrente"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      compra_participante: {
        Row: {
          compra_id: string
          informado_como: string
          peso: number
          user_id: string
        }
        Insert: {
          compra_id: string
          informado_como?: string
          peso: number
          user_id: string
        }
        Update: {
          compra_id?: string
          informado_como?: string
          peso?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "compra_participante_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_participante_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "parcela_mensal"
            referencedColumns: ["compra_id"]
          },
        ]
      }
      compra_prevista: {
        Row: {
          competencia: string
          compra_criada: boolean
          compra_id: string | null
          created_at: string
          criado_por: string
          descricao: string
          dia_sugerido: string | null
          estado: string
          id: string
          interesse_estado_antes: string | null
          interesse_id: string
          ligada_em: string | null
          ligada_por: string | null
          ligada_sozinha: boolean
          parcelas: number
          recusadas: (string)[]
          space_id: string
          transacao_id: string | null
          updated_at: string
          valor: number
        }
        Insert: {
          competencia: string
          compra_criada?: boolean
          compra_id?: string | null
          created_at?: string
          criado_por?: string
          descricao: string
          dia_sugerido?: string | null
          estado?: string
          id?: string
          interesse_estado_antes?: string | null
          interesse_id: string
          ligada_em?: string | null
          ligada_por?: string | null
          ligada_sozinha?: boolean
          parcelas?: number
          recusadas?: (string)[]
          space_id: string
          transacao_id?: string | null
          updated_at?: string
          valor: number
        }
        Update: {
          competencia?: string
          compra_criada?: boolean
          compra_id?: string | null
          created_at?: string
          criado_por?: string
          descricao?: string
          dia_sugerido?: string | null
          estado?: string
          id?: string
          interesse_estado_antes?: string | null
          interesse_id?: string
          ligada_em?: string | null
          ligada_por?: string | null
          ligada_sozinha?: boolean
          parcelas?: number
          recusadas?: (string)[]
          space_id?: string
          transacao_id?: string | null
          updated_at?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "compra_prevista_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_prevista_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "parcela_mensal"
            referencedColumns: ["compra_id"]
          },
          {
            foreignKeyName: "compra_prevista_interesse_id_fkey"
            columns: ["interesse_id"]
            isOneToOne: false
            referencedRelation: "interesse"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_prevista_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_prevista_transacao_id_fkey"
            columns: ["transacao_id"]
            isOneToOne: false
            referencedRelation: "transacao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      compra_recorrente: {
        Row: {
          antes_competencia: string
          antes_data: string
          cancelada_em: string | null
          categoria_id: string | null
          chave: string
          conta_id: string | null
          created_at: string
          descricao: string
          divisao: Json
          id: string
          space_id: string
          ultima_competencia: string
          ultima_data: string
          updated_at: string
          user_id: string
          valor: number
          vista_em: string
        }
        Insert: {
          antes_competencia: string
          antes_data: string
          cancelada_em?: string | null
          categoria_id?: string | null
          chave: string
          conta_id?: string | null
          created_at?: string
          descricao: string
          divisao: Json
          id?: string
          space_id: string
          ultima_competencia: string
          ultima_data: string
          updated_at?: string
          user_id: string
          valor: number
          vista_em: string
        }
        Update: {
          antes_competencia?: string
          antes_data?: string
          cancelada_em?: string | null
          categoria_id?: string | null
          chave?: string
          conta_id?: string | null
          created_at?: string
          descricao?: string
          divisao?: Json
          id?: string
          space_id?: string
          ultima_competencia?: string
          ultima_data?: string
          updated_at?: string
          user_id?: string
          valor?: number
          vista_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "compra_recorrente_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_recorrente_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "conta_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_recorrente_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      conexao_bancaria: {
        Row: {
          atualizada_na_pluggy_em: string | null
          atualizado_em: string
          banco: string
          banco_logo_url: string | null
          conectado_em: string
          consentimento_expira_em: string | null
          erro_sincronizacao: string | null
          id: string
          instituicao: string | null
          item_id: string
          sincronizado_em: string | null
          situacao_execucao: string | null
          situacao_produtos: Json | null
          status: string
          user_id: string
          versao_coleta: number
        }
        Insert: {
          atualizada_na_pluggy_em?: string | null
          atualizado_em?: string
          banco?: string
          banco_logo_url?: string | null
          conectado_em?: string
          consentimento_expira_em?: string | null
          erro_sincronizacao?: string | null
          id?: string
          instituicao?: string | null
          item_id: string
          sincronizado_em?: string | null
          situacao_execucao?: string | null
          situacao_produtos?: Json | null
          status?: string
          user_id?: string
          versao_coleta?: number
        }
        Update: {
          atualizada_na_pluggy_em?: string | null
          atualizado_em?: string
          banco?: string
          banco_logo_url?: string | null
          conectado_em?: string
          consentimento_expira_em?: string | null
          erro_sincronizacao?: string | null
          id?: string
          instituicao?: string | null
          item_id?: string
          sincronizado_em?: string | null
          situacao_execucao?: string | null
          situacao_produtos?: Json | null
          status?: string
          user_id?: string
          versao_coleta?: number
        }
        Relationships: []
      }
      conta_bancaria: {
        Row: {
          agencia_conta: string | null
          apelido: string | null
          atualizado_em: string
          bandeira: string | null
          cheque_especial_limite: number | null
          cheque_especial_usado: number | null
          conexao_id: string
          criado_em: string
          designada_em: string
          destino: string
          dia_fechamento_manual: number | null
          dia_vencimento_manual: number | null
          fecha_em: string | null
          id: string
          limite: number | null
          limite_disponivel: number | null
          limite_flexivel: boolean | null
          limite_manual: number | null
          limites_detalhados: Json | null
          moeda: string | null
          nivel: string | null
          nome: string
          numero: string | null
          pagamento_minimo: number | null
          pluggy_account_id: string
          saldo: number | null
          saldo_aplicado_automatico: number | null
          saldo_atualizado_em: string | null
          saldo_com_pendentes: number | null
          saldo_moeda_estrangeira: number | null
          situacao_cartao: string | null
          space_id: string | null
          tipo: string
          titular_documento: string | null
          titular_nome: string | null
          titularidade: string | null
          user_id: string
          vence_em: string | null
        }
        Insert: {
          agencia_conta?: string | null
          apelido?: string | null
          atualizado_em?: string
          bandeira?: string | null
          cheque_especial_limite?: number | null
          cheque_especial_usado?: number | null
          conexao_id: string
          criado_em?: string
          designada_em?: string
          destino?: string
          dia_fechamento_manual?: number | null
          dia_vencimento_manual?: number | null
          fecha_em?: string | null
          id?: string
          limite?: number | null
          limite_disponivel?: number | null
          limite_flexivel?: boolean | null
          limite_manual?: number | null
          limites_detalhados?: Json | null
          moeda?: string | null
          nivel?: string | null
          nome: string
          numero?: string | null
          pagamento_minimo?: number | null
          pluggy_account_id: string
          saldo?: number | null
          saldo_aplicado_automatico?: number | null
          saldo_atualizado_em?: string | null
          saldo_com_pendentes?: number | null
          saldo_moeda_estrangeira?: number | null
          situacao_cartao?: string | null
          space_id?: string | null
          tipo: string
          titular_documento?: string | null
          titular_nome?: string | null
          titularidade?: string | null
          user_id?: string
          vence_em?: string | null
        }
        Update: {
          agencia_conta?: string | null
          apelido?: string | null
          atualizado_em?: string
          bandeira?: string | null
          cheque_especial_limite?: number | null
          cheque_especial_usado?: number | null
          conexao_id?: string
          criado_em?: string
          designada_em?: string
          destino?: string
          dia_fechamento_manual?: number | null
          dia_vencimento_manual?: number | null
          fecha_em?: string | null
          id?: string
          limite?: number | null
          limite_disponivel?: number | null
          limite_flexivel?: boolean | null
          limite_manual?: number | null
          limites_detalhados?: Json | null
          moeda?: string | null
          nivel?: string | null
          nome?: string
          numero?: string | null
          pagamento_minimo?: number | null
          pluggy_account_id?: string
          saldo?: number | null
          saldo_aplicado_automatico?: number | null
          saldo_atualizado_em?: string | null
          saldo_com_pendentes?: number | null
          saldo_moeda_estrangeira?: number | null
          situacao_cartao?: string | null
          space_id?: string | null
          tipo?: string
          titular_documento?: string | null
          titular_nome?: string | null
          titularidade?: string | null
          user_id?: string
          vence_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conta_bancaria_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "conexao_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conta_bancaria_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      conta_fixa_ajuste: {
        Row: {
          assinatura: string
          autor_id: string
          descricao: string
          dia: number | null
          fixa: boolean
          space_id: string
          updated_at: string
          valor: number | null
        }
        Insert: {
          assinatura: string
          autor_id?: string
          descricao: string
          dia?: number | null
          fixa: boolean
          space_id: string
          updated_at?: string
          valor?: number | null
        }
        Update: {
          assinatura?: string
          autor_id?: string
          descricao?: string
          dia?: number | null
          fixa?: boolean
          space_id?: string
          updated_at?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "conta_fixa_ajuste_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      contribuicao: {
        Row: {
          modo: string
          space_id: string
          updated_at: string
          user_id: string
          valor: number
        }
        Insert: {
          modo: string
          space_id: string
          updated_at?: string
          user_id: string
          valor: number
        }
        Update: {
          modo?: string
          space_id?: string
          updated_at?: string
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "contribuicao_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      convite_filme: {
        Row: {
          aceito: boolean | null
          created_at: string
          data_proposta: string
          de_user_id: string
          entry_id: string
          id: string
          para_user_id: string
          respondido_em: string | null
        }
        Insert: {
          aceito?: boolean | null
          created_at?: string
          data_proposta: string
          de_user_id: string
          entry_id: string
          id?: string
          para_user_id: string
          respondido_em?: string | null
        }
        Update: {
          aceito?: boolean | null
          created_at?: string
          data_proposta?: string
          de_user_id?: string
          entry_id?: string
          id?: string
          para_user_id?: string
          respondido_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "convite_filme_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "entry"
            referencedColumns: ["id"]
          },
        ]
      }
      documento_pessoal: {
        Row: {
          atualizado_em: string
          cpf: string
          user_id: string
        }
        Insert: {
          atualizado_em?: string
          cpf: string
          user_id: string
        }
        Update: {
          atualizado_em?: string
          cpf?: string
          user_id?: string
        }
        Relationships: []
      }
      emprestimo: {
        Row: {
          atualizado_em: string
          cet: number | null
          conexao_id: string
          contrato: string | null
          data_contrato: string | null
          id: string
          juros: Json | null
          moeda: string | null
          pagamentos: Json | null
          parcelas: Json | null
          periodicidade: string | null
          pluggy_loan_id: string
          primeira_parcela_em: string | null
          produto: string | null
          tipo: string | null
          user_id: string
          valor_contratado: number | null
          vencimento: string | null
        }
        Insert: {
          atualizado_em?: string
          cet?: number | null
          conexao_id: string
          contrato?: string | null
          data_contrato?: string | null
          id?: string
          juros?: Json | null
          moeda?: string | null
          pagamentos?: Json | null
          parcelas?: Json | null
          periodicidade?: string | null
          pluggy_loan_id: string
          primeira_parcela_em?: string | null
          produto?: string | null
          tipo?: string | null
          user_id: string
          valor_contratado?: number | null
          vencimento?: string | null
        }
        Update: {
          atualizado_em?: string
          cet?: number | null
          conexao_id?: string
          contrato?: string | null
          data_contrato?: string | null
          id?: string
          juros?: Json | null
          moeda?: string | null
          pagamentos?: Json | null
          parcelas?: Json | null
          periodicidade?: string | null
          pluggy_loan_id?: string
          primeira_parcela_em?: string | null
          produto?: string | null
          tipo?: string | null
          user_id?: string
          valor_contratado?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emprestimo_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "conexao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      entry: {
        Row: {
          added_by: string
          created_at: string
          id: string
          media_item_id: string
          space_id: string
        }
        Insert: {
          added_by: string
          created_at?: string
          id?: string
          media_item_id: string
          space_id: string
        }
        Update: {
          added_by?: string
          created_at?: string
          id?: string
          media_item_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_media_item_id_fkey"
            columns: ["media_item_id"]
            isOneToOne: false
            referencedRelation: "media_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      escuta_agora: {
        Row: {
          album: string | null
          artistas: string | null
          atualizado_em: string
          capa_url: string | null
          duracao_ms: number | null
          progresso_ms: number | null
          spotify_track_id: string | null
          titulo: string | null
          tocando: boolean
          url_spotify: string | null
          user_id: string
        }
        Insert: {
          album?: string | null
          artistas?: string | null
          atualizado_em?: string
          capa_url?: string | null
          duracao_ms?: number | null
          progresso_ms?: number | null
          spotify_track_id?: string | null
          titulo?: string | null
          tocando?: boolean
          url_spotify?: string | null
          user_id: string
        }
        Update: {
          album?: string | null
          artistas?: string | null
          atualizado_em?: string
          capa_url?: string | null
          duracao_ms?: number | null
          progresso_ms?: number | null
          spotify_track_id?: string | null
          titulo?: string | null
          tocando?: boolean
          url_spotify?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fatura_cartao: {
        Row: {
          atualizada_em: string
          conta_id: string
          encargos: Json
          fechamento: string | null
          id: string
          minimo: number | null
          pagamentos: Json
          permite_parcelar: boolean | null
          pluggy_bill_id: string
          total: number
          total_encargos: number
          user_id: string
          vencimento: string
        }
        Insert: {
          atualizada_em?: string
          conta_id: string
          encargos?: Json
          fechamento?: string | null
          id?: string
          minimo?: number | null
          pagamentos?: Json
          permite_parcelar?: boolean | null
          pluggy_bill_id: string
          total: number
          total_encargos?: number
          user_id: string
          vencimento: string
        }
        Update: {
          atualizada_em?: string
          conta_id?: string
          encargos?: Json
          fechamento?: string | null
          id?: string
          minimo?: number | null
          pagamentos?: Json
          permite_parcelar?: boolean | null
          pluggy_bill_id?: string
          total?: number
          total_encargos?: number
          user_id?: string
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "fatura_cartao_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "conta_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      financas_compartilhamento: {
        Row: {
          created_at: string
          escopo: string
          space_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          escopo: string
          space_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          escopo?: string
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financas_compartilhamento_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      financas_compartilhamento_evento: {
        Row: {
          acao: string
          ator_id: string | null
          created_at: string
          escopo: string
          id: string
          space_id: string
          user_id: string
        }
        Insert: {
          acao: string
          ator_id?: string | null
          created_at?: string
          escopo: string
          id?: string
          space_id: string
          user_id: string
        }
        Update: {
          acao?: string
          ator_id?: string | null
          created_at?: string
          escopo?: string
          id?: string
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financas_compartilhamento_evento_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      foto: {
        Row: {
          aprovada_em: string | null
          caminho: string
          created_at: string
          enviada_por: string
          id: string
          legenda: string | null
          lote_id: string
          mime: string
          nome_original: string | null
          postada_em: string | null
          space_id: string
          tamanho: number | null
          tipo: string
          updated_at: string
        }
        Insert: {
          aprovada_em?: string | null
          caminho: string
          created_at?: string
          enviada_por: string
          id?: string
          legenda?: string | null
          lote_id?: string
          mime: string
          nome_original?: string | null
          postada_em?: string | null
          space_id: string
          tamanho?: number | null
          tipo: string
          updated_at?: string
        }
        Update: {
          aprovada_em?: string | null
          caminho?: string
          created_at?: string
          enviada_por?: string
          id?: string
          legenda?: string | null
          lote_id?: string
          mime?: string
          nome_original?: string | null
          postada_em?: string | null
          space_id?: string
          tamanho?: number | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "foto_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      foto_curtida: {
        Row: {
          created_at: string
          foto_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          foto_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          foto_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "foto_curtida_foto_id_fkey"
            columns: ["foto_id"]
            isOneToOne: false
            referencedRelation: "foto"
            referencedColumns: ["id"]
          },
        ]
      }
      integracao_spotify: {
        Row: {
          atualizado_em: string
          conectado_em: string
          escopos: string
          mostrar_escuta: boolean
          refresh_cifrado: string
          spotify_user_id: string | null
          user_id: string
        }
        Insert: {
          atualizado_em?: string
          conectado_em?: string
          escopos?: string
          mostrar_escuta?: boolean
          refresh_cifrado: string
          spotify_user_id?: string | null
          user_id: string
        }
        Update: {
          atualizado_em?: string
          conectado_em?: string
          escopos?: string
          mostrar_escuta?: boolean
          refresh_cifrado?: string
          spotify_user_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      interesse: {
        Row: {
          assumido_em: string | null
          assumido_por: string | null
          convertido_em: string | null
          convertido_ref_id: string | null
          convertido_tipo: string | null
          created_at: string
          criado_por: string
          destino: string
          estado: string
          id: string
          observacao: string | null
          para_quem: string | null
          para_quem_user_id: string | null
          space_id: string
          titulo: string
          updated_at: string
        }
        Insert: {
          assumido_em?: string | null
          assumido_por?: string | null
          convertido_em?: string | null
          convertido_ref_id?: string | null
          convertido_tipo?: string | null
          created_at?: string
          criado_por: string
          destino?: string
          estado?: string
          id?: string
          observacao?: string | null
          para_quem?: string | null
          para_quem_user_id?: string | null
          space_id: string
          titulo: string
          updated_at?: string
        }
        Update: {
          assumido_em?: string | null
          assumido_por?: string | null
          convertido_em?: string | null
          convertido_ref_id?: string | null
          convertido_tipo?: string | null
          created_at?: string
          criado_por?: string
          destino?: string
          estado?: string
          id?: string
          observacao?: string | null
          para_quem?: string | null
          para_quem_user_id?: string | null
          space_id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interesse_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      interesse_agrupamento: {
        Row: {
          created_at: string
          escolhido: boolean
          id: string
          interesse_id: string
          nome: string | null
        }
        Insert: {
          created_at?: string
          escolhido?: boolean
          id?: string
          interesse_id: string
          nome?: string | null
        }
        Update: {
          created_at?: string
          escolhido?: boolean
          id?: string
          interesse_id?: string
          nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interesse_agrupamento_interesse_id_fkey"
            columns: ["interesse_id"]
            isOneToOne: false
            referencedRelation: "interesse"
            referencedColumns: ["id"]
          },
        ]
      }
      interesse_compartilhamento: {
        Row: {
          compartilhado_por: string
          created_at: string
          interesse_id: string
          space_id: string
        }
        Insert: {
          compartilhado_por: string
          created_at?: string
          interesse_id: string
          space_id: string
        }
        Update: {
          compartilhado_por?: string
          created_at?: string
          interesse_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interesse_compartilhamento_interesse_id_fkey"
            columns: ["interesse_id"]
            isOneToOne: false
            referencedRelation: "interesse"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interesse_compartilhamento_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      interesse_produto: {
        Row: {
          agrupamento_id: string
          capturado_em: string
          created_at: string
          falhas_seguidas: number
          id: string
          imagem_url: string | null
          interesse_id: string
          loja: string | null
          nome: string
          origem: string
          parcelas: number | null
          preco: number | null
          preco_pix: number | null
          url: string
          valor_parcela: number | null
          verificado_em: string | null
        }
        Insert: {
          agrupamento_id: string
          capturado_em?: string
          created_at?: string
          falhas_seguidas?: number
          id?: string
          imagem_url?: string | null
          interesse_id: string
          loja?: string | null
          nome: string
          origem?: string
          parcelas?: number | null
          preco?: number | null
          preco_pix?: number | null
          url: string
          valor_parcela?: number | null
          verificado_em?: string | null
        }
        Update: {
          agrupamento_id?: string
          capturado_em?: string
          created_at?: string
          falhas_seguidas?: number
          id?: string
          imagem_url?: string | null
          interesse_id?: string
          loja?: string | null
          nome?: string
          origem?: string
          parcelas?: number | null
          preco?: number | null
          preco_pix?: number | null
          url?: string
          valor_parcela?: number | null
          verificado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interesse_produto_agrupamento_id_fkey"
            columns: ["agrupamento_id"]
            isOneToOne: false
            referencedRelation: "interesse_agrupamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interesse_produto_interesse_id_fkey"
            columns: ["interesse_id"]
            isOneToOne: false
            referencedRelation: "interesse"
            referencedColumns: ["id"]
          },
        ]
      }
      interesse_produto_preco: {
        Row: {
          id: string
          parcelas: number | null
          preco: number | null
          preco_pix: number | null
          produto_id: string
          valor_parcela: number | null
          visto_em: string
        }
        Insert: {
          id?: string
          parcelas?: number | null
          preco?: number | null
          preco_pix?: number | null
          produto_id: string
          valor_parcela?: number | null
          visto_em?: string
        }
        Update: {
          id?: string
          parcelas?: number | null
          preco?: number | null
          preco_pix?: number | null
          produto_id?: string
          valor_parcela?: number | null
          visto_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "interesse_produto_preco_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "interesse_produto"
            referencedColumns: ["id"]
          },
        ]
      }
      investimento: {
        Row: {
          atualizado_em: string
          codigo: string | null
          conexao_id: string
          data_compra: string | null
          data_referencia: string | null
          emissor: string | null
          id: string
          impostos: number | null
          indexador: string | null
          meta_id: string | null
          moeda: string | null
          nome: string
          numero: string | null
          pluggy_investment_id: string
          rendimento: number | null
          saldo: number | null
          situacao: string | null
          subtipo: string | null
          taxa: number | null
          taxa_tipo: string | null
          tipo: string | null
          user_id: string
          valor_bruto: number | null
          valor_original: number | null
          valor_resgatavel: number | null
          vencimento: string | null
        }
        Insert: {
          atualizado_em?: string
          codigo?: string | null
          conexao_id: string
          data_compra?: string | null
          data_referencia?: string | null
          emissor?: string | null
          id?: string
          impostos?: number | null
          indexador?: string | null
          meta_id?: string | null
          moeda?: string | null
          nome: string
          numero?: string | null
          pluggy_investment_id: string
          rendimento?: number | null
          saldo?: number | null
          situacao?: string | null
          subtipo?: string | null
          taxa?: number | null
          taxa_tipo?: string | null
          tipo?: string | null
          user_id: string
          valor_bruto?: number | null
          valor_original?: number | null
          valor_resgatavel?: number | null
          vencimento?: string | null
        }
        Update: {
          atualizado_em?: string
          codigo?: string | null
          conexao_id?: string
          data_compra?: string | null
          data_referencia?: string | null
          emissor?: string | null
          id?: string
          impostos?: number | null
          indexador?: string | null
          meta_id?: string | null
          moeda?: string | null
          nome?: string
          numero?: string | null
          pluggy_investment_id?: string
          rendimento?: number | null
          saldo?: number | null
          situacao?: string | null
          subtipo?: string | null
          taxa?: number | null
          taxa_tipo?: string | null
          tipo?: string | null
          user_id?: string
          valor_bruto?: number | null
          valor_original?: number | null
          valor_resgatavel?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "investimento_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "conexao_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "investimento_meta_id_fkey"
            columns: ["meta_id"]
            isOneToOne: false
            referencedRelation: "meta"
            referencedColumns: ["id"]
          },
        ]
      }
      investimento_movimento: {
        Row: {
          data: string
          descricao: string | null
          id: string
          investimento_id: string
          pluggy_id: string
          quantidade: number | null
          sentido: string | null
          tipo: string | null
          user_id: string
          valor: number | null
          valor_liquido: number | null
        }
        Insert: {
          data: string
          descricao?: string | null
          id?: string
          investimento_id: string
          pluggy_id: string
          quantidade?: number | null
          sentido?: string | null
          tipo?: string | null
          user_id: string
          valor?: number | null
          valor_liquido?: number | null
        }
        Update: {
          data?: string
          descricao?: string | null
          id?: string
          investimento_id?: string
          pluggy_id?: string
          quantidade?: number | null
          sentido?: string | null
          tipo?: string | null
          user_id?: string
          valor?: number | null
          valor_liquido?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "investimento_movimento_investimento_id_fkey"
            columns: ["investimento_id"]
            isOneToOne: false
            referencedRelation: "investimento"
            referencedColumns: ["id"]
          },
        ]
      }
      media_item: {
        Row: {
          ano: number | null
          capa_url: string | null
          created_at: string
          fonte: string
          fonte_id: string
          id: string
          metadados: Json
          sinopse: string | null
          tipo: string
          titulo: string
          titulo_original: string | null
        }
        Insert: {
          ano?: number | null
          capa_url?: string | null
          created_at?: string
          fonte: string
          fonte_id: string
          id?: string
          metadados?: Json
          sinopse?: string | null
          tipo: string
          titulo: string
          titulo_original?: string | null
        }
        Update: {
          ano?: number | null
          capa_url?: string | null
          created_at?: string
          fonte?: string
          fonte_id?: string
          id?: string
          metadados?: Json
          sinopse?: string | null
          tipo?: string
          titulo?: string
          titulo_original?: string | null
        }
        Relationships: []
      }
      membership: {
        Row: {
          created_at: string
          papel: string
          space_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          papel?: string
          space_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          papel?: string
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_user_id_profile_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile"
            referencedColumns: ["id"]
          },
        ]
      }
      memoria: {
        Row: {
          concluida_em: string | null
          created_at: string
          criada_por: string
          id: string
          nota: number | null
          roteiro_id: string
          updated_at: string
        }
        Insert: {
          concluida_em?: string | null
          created_at?: string
          criada_por: string
          id?: string
          nota?: number | null
          roteiro_id: string
          updated_at?: string
        }
        Update: {
          concluida_em?: string | null
          created_at?: string
          criada_por?: string
          id?: string
          nota?: number | null
          roteiro_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memoria_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: true
            referencedRelation: "roteiro"
            referencedColumns: ["id"]
          },
        ]
      }
      memoria_item: {
        Row: {
          caminho: string | null
          capa_url: string | null
          created_at: string
          foto_id: string | null
          id: string
          legenda: string | null
          memoria_id: string
          ordem: number
          playlist_id: string | null
          secao_id: string | null
          spotify_id: string | null
          subtitulo: string | null
          tipo: string
          titulo: string | null
          url_spotify: string | null
        }
        Insert: {
          caminho?: string | null
          capa_url?: string | null
          created_at?: string
          foto_id?: string | null
          id?: string
          legenda?: string | null
          memoria_id: string
          ordem?: number
          playlist_id?: string | null
          secao_id?: string | null
          spotify_id?: string | null
          subtitulo?: string | null
          tipo: string
          titulo?: string | null
          url_spotify?: string | null
        }
        Update: {
          caminho?: string | null
          capa_url?: string | null
          created_at?: string
          foto_id?: string | null
          id?: string
          legenda?: string | null
          memoria_id?: string
          ordem?: number
          playlist_id?: string | null
          secao_id?: string | null
          spotify_id?: string | null
          subtitulo?: string | null
          tipo?: string
          titulo?: string | null
          url_spotify?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memoria_item_foto_id_fkey"
            columns: ["foto_id"]
            isOneToOne: false
            referencedRelation: "foto"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memoria_item_memoria_id_fkey"
            columns: ["memoria_id"]
            isOneToOne: false
            referencedRelation: "memoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memoria_item_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlist_spotify"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memoria_item_secao_id_fkey"
            columns: ["secao_id"]
            isOneToOne: false
            referencedRelation: "memoria_secao"
            referencedColumns: ["id"]
          },
        ]
      }
      memoria_secao: {
        Row: {
          created_at: string
          data: string | null
          id: string
          memoria_id: string
          nova_folha: boolean
          ordem: number
          texto: string | null
          titulo: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          data?: string | null
          id?: string
          memoria_id: string
          nova_folha?: boolean
          ordem: number
          texto?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: string | null
          id?: string
          memoria_id?: string
          nova_folha?: boolean
          ordem?: number
          texto?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memoria_secao_memoria_id_fkey"
            columns: ["memoria_id"]
            isOneToOne: false
            referencedRelation: "memoria"
            referencedColumns: ["id"]
          },
        ]
      }
      meta: {
        Row: {
          created_at: string
          criado_por: string
          cumprida_em: string | null
          estado: string
          id: string
          interesse_id: string | null
          prazo: string | null
          space_id: string
          titulo: string
          updated_at: string
          valor_alvo: number
        }
        Insert: {
          created_at?: string
          criado_por: string
          cumprida_em?: string | null
          estado?: string
          id?: string
          interesse_id?: string | null
          prazo?: string | null
          space_id: string
          titulo: string
          updated_at?: string
          valor_alvo: number
        }
        Update: {
          created_at?: string
          criado_por?: string
          cumprida_em?: string | null
          estado?: string
          id?: string
          interesse_id?: string | null
          prazo?: string | null
          space_id?: string
          titulo?: string
          updated_at?: string
          valor_alvo?: number
        }
        Relationships: [
          {
            foreignKeyName: "meta_interesse_id_fkey"
            columns: ["interesse_id"]
            isOneToOne: false
            referencedRelation: "interesse"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_aporte: {
        Row: {
          caixinha_id: string | null
          competencia: string | null
          created_at: string
          data: string
          id: string
          meta_id: string
          origem: string
          transacao_id: string | null
          user_id: string
          valor: number
        }
        Insert: {
          caixinha_id?: string | null
          competencia?: string | null
          created_at?: string
          data?: string
          id?: string
          meta_id: string
          origem?: string
          transacao_id?: string | null
          user_id: string
          valor: number
        }
        Update: {
          caixinha_id?: string | null
          competencia?: string | null
          created_at?: string
          data?: string
          id?: string
          meta_id?: string
          origem?: string
          transacao_id?: string | null
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "meta_aporte_caixinha_id_fkey"
            columns: ["caixinha_id"]
            isOneToOne: false
            referencedRelation: "caixinha"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_aporte_meta_id_fkey"
            columns: ["meta_id"]
            isOneToOne: false
            referencedRelation: "meta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_aporte_transacao_id_fkey"
            columns: ["transacao_id"]
            isOneToOne: false
            referencedRelation: "transacao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_comemoracao: {
        Row: {
          created_at: string
          meta_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          meta_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          meta_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_comemoracao_meta_id_fkey"
            columns: ["meta_id"]
            isOneToOne: false
            referencedRelation: "meta"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_compartilhamento: {
        Row: {
          compartilhado_por: string
          created_at: string
          meta_id: string
          space_id: string
        }
        Insert: {
          compartilhado_por: string
          created_at?: string
          meta_id: string
          space_id: string
        }
        Update: {
          compartilhado_por?: string
          created_at?: string
          meta_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_compartilhamento_meta_id_fkey"
            columns: ["meta_id"]
            isOneToOne: false
            referencedRelation: "meta"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_compartilhamento_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_leitura: {
        Row: {
          alvo: number
          ano: number
          created_at: string
          space_id: string
          user_id: string
        }
        Insert: {
          alvo: number
          ano: number
          created_at?: string
          space_id: string
          user_id: string
        }
        Update: {
          alvo?: number
          ano?: number
          created_at?: string
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_leitura_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacao: {
        Row: {
          ator_id: string | null
          created_at: string
          dados: Json
          entidade: string | null
          entidade_id: string | null
          id: string
          lida_em: string | null
          rota: string | null
          space_id: string | null
          tipo: string
          user_id: string
        }
        Insert: {
          ator_id?: string | null
          created_at?: string
          dados?: Json
          entidade?: string | null
          entidade_id?: string | null
          id?: string
          lida_em?: string | null
          rota?: string | null
          space_id?: string | null
          tipo: string
          user_id: string
        }
        Update: {
          ator_id?: string | null
          created_at?: string
          dados?: Json
          entidade?: string | null
          entidade_id?: string | null
          id?: string
          lida_em?: string | null
          rota?: string | null
          space_id?: string | null
          tipo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacao_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacao_email: {
        Row: {
          ativo: boolean
          atualizado_em: string
          criado_em: string
          endereco: string | null
          token: string
          user_id: string
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          endereco?: string | null
          token?: string
          user_id: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          endereco?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      notificacao_email_fila: {
        Row: {
          criado_em: string
          destinatario: string
          enviado_em: string | null
          erro: string | null
          estado: string
          id: string
          notificacao_id: string
          tentativas: number
          user_id: string
        }
        Insert: {
          criado_em?: string
          destinatario: string
          enviado_em?: string | null
          erro?: string | null
          estado?: string
          id?: string
          notificacao_id: string
          tentativas?: number
          user_id: string
        }
        Update: {
          criado_em?: string
          destinatario?: string
          enviado_em?: string | null
          erro?: string | null
          estado?: string
          id?: string
          notificacao_id?: string
          tentativas?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacao_email_fila_notificacao_id_fkey"
            columns: ["notificacao_id"]
            isOneToOne: true
            referencedRelation: "notificacao"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacao_email_saude: {
        Row: {
          id: boolean
          motivo: string | null
          ok: boolean
          verificado_em: string
        }
        Insert: {
          id?: boolean
          motivo?: string | null
          ok?: boolean
          verificado_em?: string
        }
        Update: {
          id?: boolean
          motivo?: string | null
          ok?: boolean
          verificado_em?: string
        }
        Relationships: []
      }
      notificacao_preferencia: {
        Row: {
          ativo: boolean
          email: boolean
          tipo: string
          user_id: string
        }
        Insert: {
          ativo?: boolean
          email?: boolean
          tipo: string
          user_id: string
        }
        Update: {
          ativo?: boolean
          email?: boolean
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      parada: {
        Row: {
          anotacao: string | null
          atualizado_em: string
          created_at: string
          desativada: boolean
          dia: number | null
          endereco: string | null
          google_place_id: string | null
          id: string
          nome: string
          ordem: number
          roteiro_id: string
        }
        Insert: {
          anotacao?: string | null
          atualizado_em?: string
          created_at?: string
          desativada?: boolean
          dia?: number | null
          endereco?: string | null
          google_place_id?: string | null
          id?: string
          nome: string
          ordem: number
          roteiro_id: string
        }
        Update: {
          anotacao?: string | null
          atualizado_em?: string
          created_at?: string
          desativada?: boolean
          dia?: number | null
          endereco?: string | null
          google_place_id?: string | null
          id?: string
          nome?: string
          ordem?: number
          roteiro_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parada_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiro"
            referencedColumns: ["id"]
          },
        ]
      }
      pin: {
        Row: {
          base: number
          chave: string
          created_at: string
          dados: Json
          entidade: string | null
          entidade_id: string | null
          hotspots: string[]
          id: string
          multiplicador: number
          pontos: number
          regra: string
          space_id: string | null
          user_id: string
        }
        Insert: {
          base: number
          chave: string
          created_at?: string
          dados?: Json
          entidade?: string | null
          entidade_id?: string | null
          hotspots?: string[]
          id?: string
          multiplicador?: number
          pontos: number
          regra: string
          space_id?: string | null
          user_id: string
        }
        Update: {
          base?: number
          chave?: string
          created_at?: string
          dados?: Json
          entidade?: string | null
          entidade_id?: string | null
          hotspots?: string[]
          id?: string
          multiplicador?: number
          pontos?: number
          regra?: string
          space_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pin_regra_fkey"
            columns: ["regra"]
            isOneToOne: false
            referencedRelation: "pin_regra"
            referencedColumns: ["chave"]
          },
          {
            foreignKeyName: "pin_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_hotspot: {
        Row: {
          ativo: boolean
          chave: string
          descricao: string
          fator: number
          ordem: number
          por_dia: boolean
          rotulo: string
          teto: number
        }
        Insert: {
          ativo?: boolean
          chave: string
          descricao: string
          fator: number
          ordem?: number
          por_dia?: boolean
          rotulo: string
          teto: number
        }
        Update: {
          ativo?: boolean
          chave?: string
          descricao?: string
          fator?: number
          ordem?: number
          por_dia?: boolean
          rotulo?: string
          teto?: number
        }
        Relationships: []
      }
      pin_regra: {
        Row: {
          ativa: boolean
          base: number
          chave: string
          descricao: string
          lazer: boolean
          modulo: string
          noturna: boolean
          ordem: number
          rotulo: string
          teto_dia: number | null
        }
        Insert: {
          ativa?: boolean
          base: number
          chave: string
          descricao: string
          lazer?: boolean
          modulo: string
          noturna?: boolean
          ordem?: number
          rotulo: string
          teto_dia?: number | null
        }
        Update: {
          ativa?: boolean
          base?: number
          chave?: string
          descricao?: string
          lazer?: boolean
          modulo?: string
          noturna?: boolean
          ordem?: number
          rotulo?: string
          teto_dia?: number | null
        }
        Relationships: []
      }
      planejamento: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          duplicado_de: string | null
          id: string
          nome: string
          updated_at: string
          user_id: string
        }
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          duplicado_de?: string | null
          id?: string
          nome: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          duplicado_de?: string | null
          id?: string
          nome?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planejamento_duplicado_de_fkey"
            columns: ["duplicado_de"]
            isOneToOne: false
            referencedRelation: "planejamento"
            referencedColumns: ["id"]
          },
        ]
      }
      planejamento_linha: {
        Row: {
          categoria: string | null
          id: string
          ordem: number
          rotulo: string
          tipo: string
          valor: number
          versao_id: string
        }
        Insert: {
          categoria?: string | null
          id?: string
          ordem?: number
          rotulo: string
          tipo: string
          valor: number
          versao_id: string
        }
        Update: {
          categoria?: string | null
          id?: string
          ordem?: number
          rotulo?: string
          tipo?: string
          valor?: number
          versao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planejamento_linha_versao_id_fkey"
            columns: ["versao_id"]
            isOneToOne: false
            referencedRelation: "planejamento_versao"
            referencedColumns: ["id"]
          },
        ]
      }
      planejamento_versao: {
        Row: {
          autor_id: string | null
          base_versao_id: string | null
          created_at: string
          decidida_em: string | null
          decidida_por: string | null
          estado: string
          id: string
          nome: string
          nota: string | null
          numero: number | null
          planejamento_id: string
        }
        Insert: {
          autor_id?: string | null
          base_versao_id?: string | null
          created_at?: string
          decidida_em?: string | null
          decidida_por?: string | null
          estado: string
          id?: string
          nome: string
          nota?: string | null
          numero?: number | null
          planejamento_id: string
        }
        Update: {
          autor_id?: string | null
          base_versao_id?: string | null
          created_at?: string
          decidida_em?: string | null
          decidida_por?: string | null
          estado?: string
          id?: string
          nome?: string
          nota?: string | null
          numero?: number | null
          planejamento_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planejamento_versao_base_versao_id_fkey"
            columns: ["base_versao_id"]
            isOneToOne: false
            referencedRelation: "planejamento_versao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planejamento_versao_planejamento_id_fkey"
            columns: ["planejamento_id"]
            isOneToOne: false
            referencedRelation: "planejamento"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_faixa: {
        Row: {
          album: string | null
          artistas: string
          duracao_ms: number | null
          playlist_id: string
          posicao: number
          spotify_track_id: string
          titulo: string
          url_spotify: string | null
        }
        Insert: {
          album?: string | null
          artistas?: string
          duracao_ms?: number | null
          playlist_id: string
          posicao: number
          spotify_track_id: string
          titulo: string
          url_spotify?: string | null
        }
        Update: {
          album?: string | null
          artistas?: string
          duracao_ms?: number | null
          playlist_id?: string
          posicao?: number
          spotify_track_id?: string
          titulo?: string
          url_spotify?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "playlist_faixa_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlist_spotify"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_favorita: {
        Row: {
          created_at: string
          marcada_por: string
          playlist_id: string
          space_id: string
        }
        Insert: {
          created_at?: string
          marcada_por: string
          playlist_id: string
          space_id: string
        }
        Update: {
          created_at?: string
          marcada_por?: string
          playlist_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_favorita_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlist_spotify"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_favorita_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_spotify: {
        Row: {
          capa_url: string | null
          colaborativa: boolean
          descricao: string | null
          faixas_sincronizadas_em: string | null
          id: string
          nome: string
          publica: boolean
          sincronizado_em: string
          spotify_id: string
          total_faixas: number
          url_spotify: string | null
          user_id: string
        }
        Insert: {
          capa_url?: string | null
          colaborativa?: boolean
          descricao?: string | null
          faixas_sincronizadas_em?: string | null
          id?: string
          nome: string
          publica?: boolean
          sincronizado_em?: string
          spotify_id: string
          total_faixas?: number
          url_spotify?: string | null
          user_id: string
        }
        Update: {
          capa_url?: string | null
          colaborativa?: boolean
          descricao?: string | null
          faixas_sincronizadas_em?: string | null
          id?: string
          nome?: string
          publica?: boolean
          sincronizado_em?: string
          spotify_id?: string
          total_faixas?: number
          url_spotify?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profile: {
        Row: {
          apelido: string | null
          avatar_url: string | null
          chave_pix: string | null
          chave_pix_instituicao: string | null
          chave_pix_tipo: string | null
          created_at: string
          id: string
          nome: string
        }
        Insert: {
          apelido?: string | null
          avatar_url?: string | null
          chave_pix?: string | null
          chave_pix_instituicao?: string | null
          chave_pix_tipo?: string | null
          created_at?: string
          id: string
          nome: string
        }
        Update: {
          apelido?: string | null
          avatar_url?: string | null
          chave_pix?: string | null
          chave_pix_instituicao?: string | null
          chave_pix_tipo?: string | null
          created_at?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      rating: {
        Row: {
          entry_id: string
          enviado_em: string | null
          id: string
          nota: number | null
          pagina_atual: number | null
          planejado_em: string | null
          planejado_para: string | null
          resenha: string | null
          status: string
          updated_at: string
          user_id: string
          visto_em: string | null
        }
        Insert: {
          entry_id: string
          enviado_em?: string | null
          id?: string
          nota?: number | null
          pagina_atual?: number | null
          planejado_em?: string | null
          planejado_para?: string | null
          resenha?: string | null
          status?: string
          updated_at?: string
          user_id: string
          visto_em?: string | null
        }
        Update: {
          entry_id?: string
          enviado_em?: string | null
          id?: string
          nota?: number | null
          pagina_atual?: number | null
          planejado_em?: string | null
          planejado_para?: string | null
          resenha?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          visto_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rating_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "entry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rating_user_id_profile_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile"
            referencedColumns: ["id"]
          },
        ]
      }
      regra_classificacao: {
        Row: {
          automatica: boolean
          automatica_desde: string | null
          categoria_nome: string | null
          chave: string
          destino: string
          id: string
          nome: string | null
          rotulo: string
          ultima_vez: string
          user_id: string
          vezes: number
        }
        Insert: {
          automatica?: boolean
          automatica_desde?: string | null
          categoria_nome?: string | null
          chave: string
          destino: string
          id?: string
          nome?: string | null
          rotulo: string
          ultima_vez?: string
          user_id?: string
          vezes?: number
        }
        Update: {
          automatica?: boolean
          automatica_desde?: string | null
          categoria_nome?: string | null
          chave?: string
          destino?: string
          id?: string
          nome?: string | null
          rotulo?: string
          ultima_vez?: string
          user_id?: string
          vezes?: number
        }
        Relationships: []
      }
      renda: {
        Row: {
          faixa_alerta: number
          faixa_atencao: number
          recebimento_dia: number
          recebimento_tipo: string
          updated_at: string
          user_id: string
          valor_liquido: number
        }
        Insert: {
          faixa_alerta?: number
          faixa_atencao?: number
          recebimento_dia: number
          recebimento_tipo: string
          updated_at?: string
          user_id: string
          valor_liquido: number
        }
        Update: {
          faixa_alerta?: number
          faixa_atencao?: number
          recebimento_dia?: number
          recebimento_tipo?: string
          updated_at?: string
          user_id?: string
          valor_liquido?: number
        }
        Relationships: []
      }
      renda_compartilhamento: {
        Row: {
          created_at: string
          space_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          space_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "renda_compartilhamento_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      renda_historico: {
        Row: {
          criado_em: string
          recebimento_dia: number
          recebimento_tipo: string
          user_id: string
          valor_liquido: number
          vigente_ate: string
        }
        Insert: {
          criado_em?: string
          recebimento_dia: number
          recebimento_tipo: string
          user_id: string
          valor_liquido: number
          vigente_ate: string
        }
        Update: {
          criado_em?: string
          recebimento_dia?: number
          recebimento_tipo?: string
          user_id?: string
          valor_liquido?: number
          vigente_ate?: string
        }
        Relationships: []
      }
      renda_recebida: {
        Row: {
          competencia: string
          created_at: string
          origem: string
          recebido_em: string
          transacao_id: string | null
          user_id: string
          valor: number
        }
        Insert: {
          competencia: string
          created_at?: string
          origem?: string
          recebido_em?: string
          transacao_id?: string | null
          user_id: string
          valor: number
        }
        Update: {
          competencia?: string
          created_at?: string
          origem?: string
          recebido_em?: string
          transacao_id?: string | null
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "renda_recebida_transacao_id_fkey"
            columns: ["transacao_id"]
            isOneToOne: false
            referencedRelation: "transacao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
      roteiro: {
        Row: {
          created_at: string
          criado_por: string
          data_fim: string | null
          data_inicio: string | null
          descricao: string | null
          id: string
          liberado_em: string | null
          modo_transporte: string
          nome: string
          space_id: string
          updated_at: string
          visibilidade: string
        }
        Insert: {
          created_at?: string
          criado_por: string
          data_fim?: string | null
          data_inicio?: string | null
          descricao?: string | null
          id?: string
          liberado_em?: string | null
          modo_transporte?: string
          nome: string
          space_id: string
          updated_at?: string
          visibilidade?: string
        }
        Update: {
          created_at?: string
          criado_por?: string
          data_fim?: string | null
          data_inicio?: string | null
          descricao?: string | null
          id?: string
          liberado_em?: string | null
          modo_transporte?: string
          nome?: string
          space_id?: string
          updated_at?: string
          visibilidade?: string
        }
        Relationships: [
          {
            foreignKeyName: "roteiro_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      roteiro_visto: {
        Row: {
          roteiro_id: string
          user_id: string
          visto_em: string
        }
        Insert: {
          roteiro_id: string
          user_id: string
          visto_em?: string
        }
        Update: {
          roteiro_id?: string
          user_id?: string
          visto_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "roteiro_visto_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiro"
            referencedColumns: ["id"]
          },
        ]
      }
      space: {
        Row: {
          created_at: string
          id: string
          nome: string
          tipo: string
        }
        Insert: {
          created_at?: string
          id?: string
          nome: string
          tipo: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          tipo?: string
        }
        Relationships: []
      }
      space_deletion_notice: {
        Row: {
          deletado_em: string
          deletado_por_nome: string
          id: string
          lido_em: string | null
          space_nome: string
          user_id: string
        }
        Insert: {
          deletado_em?: string
          deletado_por_nome: string
          id?: string
          lido_em?: string | null
          space_nome: string
          user_id: string
        }
        Update: {
          deletado_em?: string
          deletado_por_nome?: string
          id?: string
          lido_em?: string | null
          space_nome?: string
          user_id?: string
        }
        Relationships: []
      }
      space_invite: {
        Row: {
          codigo: string
          created_at: string
          criado_por: string
          expira_em: string
          id: string
          space_id: string
          usado_em: string | null
          usado_por: string | null
        }
        Insert: {
          codigo: string
          created_at?: string
          criado_por: string
          expira_em?: string
          id?: string
          space_id: string
          usado_em?: string | null
          usado_por?: string | null
        }
        Update: {
          codigo?: string
          created_at?: string
          criado_por?: string
          expira_em?: string
          id?: string
          space_id?: string
          usado_em?: string | null
          usado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "space_invite_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      transacao_bancaria: {
        Row: {
          atualizada_em: string
          boleto: Json | null
          cartao_final: string | null
          categoria_pluggy: string | null
          categoria_pluggy_id: string | null
          chave_compra: string | null
          classificada_em: string | null
          competencia: string
          compra_id: string | null
          conexao_id: string
          conta_id: string
          contraparte_documento: string | null
          contraparte_nome: string | null
          credito_tipo: string | null
          data: string
          data_compra: string | null
          data_hora: string | null
          descricao: string
          destino: string | null
          estabelecimento_cnpj: string | null
          estabelecimento_nome: string | null
          fatura_id: string | null
          fatura_prevista: string | null
          id: string
          importada_em: string
          lancada_na_fatura_em: string | null
          mcc: number | null
          mensagem: string | null
          metodo: string | null
          moeda: string | null
          motivo_exclusao: string | null
          par_id: string | null
          parcela_numero: number | null
          parcelas_total: number | null
          pendente: boolean
          pluggy_id: string
          provider_id: string
          sentido: string
          tarifa_tipo: string | null
          tipo_cobranca: string | null
          user_id: string
          valor: number
          valor_moeda_original: number | null
          valor_total_compra: number | null
        }
        Insert: {
          atualizada_em?: string
          boleto?: Json | null
          cartao_final?: string | null
          categoria_pluggy?: string | null
          categoria_pluggy_id?: string | null
          chave_compra?: string | null
          classificada_em?: string | null
          competencia: string
          compra_id?: string | null
          conexao_id: string
          conta_id: string
          contraparte_documento?: string | null
          contraparte_nome?: string | null
          credito_tipo?: string | null
          data: string
          data_compra?: string | null
          data_hora?: string | null
          descricao: string
          destino?: string | null
          estabelecimento_cnpj?: string | null
          estabelecimento_nome?: string | null
          fatura_id?: string | null
          fatura_prevista?: string | null
          id?: string
          importada_em?: string
          lancada_na_fatura_em?: string | null
          mcc?: number | null
          mensagem?: string | null
          metodo?: string | null
          moeda?: string | null
          motivo_exclusao?: string | null
          par_id?: string | null
          parcela_numero?: number | null
          parcelas_total?: number | null
          pendente?: boolean
          pluggy_id: string
          provider_id: string
          sentido: string
          tarifa_tipo?: string | null
          tipo_cobranca?: string | null
          user_id: string
          valor: number
          valor_moeda_original?: number | null
          valor_total_compra?: number | null
        }
        Update: {
          atualizada_em?: string
          boleto?: Json | null
          cartao_final?: string | null
          categoria_pluggy?: string | null
          categoria_pluggy_id?: string | null
          chave_compra?: string | null
          classificada_em?: string | null
          competencia?: string
          compra_id?: string | null
          conexao_id?: string
          conta_id?: string
          contraparte_documento?: string | null
          contraparte_nome?: string | null
          credito_tipo?: string | null
          data?: string
          data_compra?: string | null
          data_hora?: string | null
          descricao?: string
          destino?: string | null
          estabelecimento_cnpj?: string | null
          estabelecimento_nome?: string | null
          fatura_id?: string | null
          fatura_prevista?: string | null
          id?: string
          importada_em?: string
          lancada_na_fatura_em?: string | null
          mcc?: number | null
          mensagem?: string | null
          metodo?: string | null
          moeda?: string | null
          motivo_exclusao?: string | null
          par_id?: string | null
          parcela_numero?: number | null
          parcelas_total?: number | null
          pendente?: boolean
          pluggy_id?: string
          provider_id?: string
          sentido?: string
          tarifa_tipo?: string | null
          tipo_cobranca?: string | null
          user_id?: string
          valor?: number
          valor_moeda_original?: number | null
          valor_total_compra?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "transacao_bancaria_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transacao_bancaria_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "parcela_mensal"
            referencedColumns: ["compra_id"]
          },
          {
            foreignKeyName: "transacao_bancaria_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "conexao_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transacao_bancaria_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "conta_bancaria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transacao_bancaria_par_id_fkey"
            columns: ["par_id"]
            isOneToOne: false
            referencedRelation: "transacao_bancaria"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      parcela_mensal: {
        Row: {
          competencia: string | null
          compra_id: string | null
          numero: number | null
          space_id: string | null
          total: number | null
          valor: number | null
        }
        Relationships: [
          {
            foreignKeyName: "compra_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_saldo: {
        Row: {
          conquistas: number | null
          pontos: number | null
          space_id: string | null
          ultimo: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pin_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "space"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      acordar_envio_de_email: { Args: never; Returns: undefined }
      acordar_sincronizacao_pluggy: { Args: never; Returns: undefined }
      adicionar_item: {
        Args: { p_item: Json; p_space: string }
        Returns: string
      }
      adicionar_produto: {
        Args: { p_interesse: string; p_produto: Json }
        Returns: string
      }
      adicionar_produto_ao_agrupamento: {
        Args: { p_agrupamento: string; p_produto: Json }
        Returns: string
      }
      ajustar_compra_confirmada: {
        Args: {
          p_competencia_antes: string
          p_transacao: string
          p_valor_antes: number
        }
        Returns: undefined
      }
      alternar_curtida: { Args: { p_foto: string }; Returns: boolean }
      anunciar_versao: {
        Args: { p_descricao: string; p_titulo: string; p_versao: string }
        Returns: number
      }
      aporte_da_caixinha: {
        Args: {
          p_caixinha: string
          p_data: string
          p_meta: string
          p_origem: string
          p_transacao: string
          p_valor: number
        }
        Returns: string
      }
      aprender_classificacao: {
        Args: {
          p_categoria_nome?: string
          p_chave: string
          p_destino: string
          p_nome?: string
          p_rotulo: string
        }
        Returns: {
          automatica: boolean
          automatica_desde: string | null
          categoria_nome: string | null
          chave: string
          destino: string
          id: string
          nome: string | null
          rotulo: string
          ultima_vez: string
          user_id: string
          vezes: number
        }
        SetofOptions: {
          from: "*"
          to: "regra_classificacao"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assumir_interesse: { Args: { p_interesse: string }; Returns: undefined }
      ativar_planejamento: {
        Args: { p_ativo?: boolean; p_planejamento: string }
        Returns: undefined
      }
      atualizar_compra: {
        Args: {
          p_categoria_cor?: string
          p_categoria_nome?: string
          p_competencia_inicial: string
          p_compra: string
          p_data_compra: string
          p_descricao: string
          p_pago_por: string
          p_parcelas: number
          p_participantes: Json
          p_valor_total: number
        }
        Returns: undefined
      }
      atualizar_media_item: {
        Args: { p_dados: Json; p_media: string }
        Returns: undefined
      }
      avisar_novidades_open_finance: {
        Args: { p_desde: string; p_user: string }
        Returns: number
      }
      avisar_sobre_planejamento: {
        Args: {
          p_ator: string
          p_dados: Json
          p_para: string
          p_plano: string
          p_tipo: string
        }
        Returns: undefined
      }
      avisar_viagens_concluidas: { Args: never; Returns: number }
      avisar_viagens_proximas: { Args: never; Returns: number }
      can_access_entry: { Args: { p_entry: string }; Returns: boolean }
      can_access_playlist: { Args: { p_playlist: string }; Returns: boolean }
      classificar_aporte: {
        Args: { p_meta: string; p_transacao: string }
        Returns: string
      }
      classificar_compra: {
        Args: {
          p_categoria_cor?: string
          p_categoria_nome?: string
          p_competencia_inicial: string
          p_data_compra: string
          p_descricao: string
          p_parcelas: number
          p_participantes: Json
          p_space: string
          p_transacao: string
          p_valor_total: number
        }
        Returns: string
      }
      classificar_investimento: {
        Args: { p_caixinha: string; p_transacao: string }
        Returns: string
      }
      classificar_renda: {
        Args: { p_competencia: string; p_transacao: string }
        Returns: undefined
      }
      compartilhar_interesse: {
        Args: { p_interesse: string; p_space: string }
        Returns: undefined
      }
      compartilhar_meta: {
        Args: { p_meta: string; p_space: string }
        Returns: undefined
      }
      compra_ja_lancada: {
        Args: {
          p_data: string
          p_parcelas: number
          p_space: string
          p_user: string
          p_valor: number
        }
        Returns: string
      }
      conceder_pins: {
        Args: {
          p_base_extra?: number
          p_chave: string
          p_dados?: Json
          p_entidade?: string
          p_entidade_id?: string
          p_hotspots_extra?: string[]
          p_regra: string
          p_rota?: string
          p_space: string
          p_user: string
        }
        Returns: number
      }
      conceder_pins_todos: {
        Args: {
          p_base_extra?: number
          p_chave: string
          p_dados?: Json
          p_entidade?: string
          p_entidade_id?: string
          p_regra: string
          p_rota?: string
          p_space: string
        }
        Returns: number
      }
      conceder_pins_viagens_concluidas: { Args: never; Returns: number }
      conciliar_acerto: {
        Args: { p_competencia: string; p_space: string; p_transacao: string }
        Returns: undefined
      }
      concluir_memoria: { Args: { p_memoria: string }; Returns: undefined }
      conferir_recorrentes: {
        Args: { p_hoje: string; p_user: string }
        Returns: number
      }
      contrapartes_reconhecidas: {
        Args: never
        Returns: {
          documento: string
          user_id: string
        }[]
      }
      contribuicoes_do_espaco: {
        Args: { p_space: string }
        Returns: {
          modo: string
          percentual: number
          user_id: string
          valor_efetivo: number
        }[]
      }
      create_space: {
        Args: { p_nome: string; p_tipo?: string }
        Returns: string
      }
      criar_agrupamento: {
        Args: { p_interesse: string; p_nome?: string }
        Returns: string
      }
      criar_convite: { Args: { p_space: string }; Returns: string }
      criar_meta: {
        Args: {
          p_interesse?: string
          p_prazo?: string
          p_space: string
          p_titulo: string
          p_valor_alvo: number
        }
        Returns: string
      }
      decidir_sugestao: {
        Args: { p_aceitar: boolean; p_versao: string }
        Returns: undefined
      }
      definir_email_notificacoes: {
        Args: { p_ativo: boolean; p_endereco?: string }
        Returns: undefined
      }
      definir_papel: {
        Args: { p_papel: string; p_space: string; p_user: string }
        Returns: undefined
      }
      deletar_espaco: { Args: { p_space: string }; Returns: undefined }
      descadastrar_email: { Args: { p_token: string }; Returns: undefined }
      descompartilhar_interesse: {
        Args: { p_interesse: string; p_space: string }
        Returns: undefined
      }
      descompartilhar_meta: {
        Args: { p_meta: string; p_space: string }
        Returns: undefined
      }
      desfazer_recorrentes_sumidas: {
        Args: { p_conta: string; p_desde: string; p_provider_ids: Json }
        Returns: number
      }
      lancar_recorrente: {
        Args: { p_compras: Json; p_conta: string; p_recorrente: string }
        Returns: number
      }
      levar_compra_prevista: {
        Args: {
          p_compra: string
          p_prevista: string
        }
        Returns: undefined
      }
      recusar_compra_prevista: {
        Args: {
          p_item: string
          p_prevista: string
        }
        Returns: undefined
      }
      desfazer_compra_prevista: {
        Args: {
          p_prevista: string
        }
        Returns: undefined
      }
      devolver_para_caixa: { Args: { p_transacao: string }; Returns: undefined }
      devolver_planos_vencidos: { Args: never; Returns: number }
      duplicar_planejamento: {
        Args: { p_nome: string; p_planejamento: string }
        Returns: string
      }
      escolher_agrupamento: {
        Args: { p_agrupamento: string }
        Returns: undefined
      }
      escolher_produto: { Args: { p_produto: string }; Returns: undefined }
      espaco_do_caminho: { Args: { p_nome: string }; Returns: string }
      faxina_notificacoes: { Args: never; Returns: number }
      financas_aportes_do_mes_de: {
        Args: { p_competencia: string; p_dono: string }
        Returns: number
      }
      financas_contas_de: {
        Args: { p_dono: string }
        Returns: {
          apelido: string
          banco: string
          id: string
          limite: number
          limite_disponivel: number
          nome: string
          saldo: number
          saldo_atualizado_em: string
          tipo: string
        }[]
      }
      financas_extrato_de: {
        Args: { p_ate: string; p_desde: string; p_dono: string }
        Returns: {
          banco: string
          cartao_final: string
          categoria_pluggy: string
          conta_nome: string
          contraparte_nome: string
          data: string
          descricao: string
          id: string
          ignorada: boolean
          pendente: boolean
          sentido: string
          valor: number
        }[]
      }
      financas_faturas_de: {
        Args: { p_dono: string }
        Returns: {
          banco: string
          conta_nome: string
          fechamento: string
          id: string
          limite: number
          limite_disponivel: number
          minimo: number
          total: number
          vencimento: string
        }[]
      }
      financas_gastos_do_mes_de: {
        Args: { p_competencia: string; p_dono: string }
        Returns: {
          categoria: string
          compra_id: string
          data_compra: string
          descricao: string
          valor: number
        }[]
      }
      financas_investimentos_de: {
        Args: { p_dono: string }
        Returns: {
          banco: string
          classe: string
          id: string
          nome: string
          rendimento: number
          saldo: number
          tipo: string
          vencimento: string
        }[]
      }
      gerar_codigo_convite: { Args: never; Returns: string }
      gravar_linhas_da_versao: {
        Args: { p_linhas: Json; p_versao: string }
        Returns: undefined
      }
      ingerir_transacoes: {
        Args: { p_conta: string; p_desde: string; p_linhas: Json }
        Returns: number
      }
      inicio_do_dia_brt: { Args: { p_dia: string }; Returns: string }
      is_space_admin: { Args: { p_space: string }; Returns: boolean }
      is_space_member: { Args: { p_space: string }; Returns: boolean }
      is_space_owner: { Args: { p_space: string }; Returns: boolean }
      juntar_produto_ao_agrupamento: {
        Args: { p_agrupamento: string; p_produto: string }
        Returns: Json
      }
      lancar_compras_do_cartao: {
        Args: { p_cartao?: string; p_compras: Json; p_conta: string }
        Returns: number
      }
      lancar_compras_por_regra: {
        Args: {
          p_compras: Json
          p_conta: string
          p_cor?: string
          p_regra: string
        }
        Returns: number
      }
      lembrete_semanal_filmes: { Args: never; Returns: number }
      liberar_interesse: { Args: { p_interesse: string }; Returns: undefined }
      liberar_roteiro: { Args: { p_roteiro: string }; Returns: undefined }
      ligar_aporte_a_caixinha: {
        Args: { p_aporte: string; p_caixinha: string }
        Returns: undefined
      }
      ligar_compra_prevista: {
        Args: {
          p_compra?: string
          p_prevista: string
          p_transacao?: string
        }
        Returns: string
      }
      ligar_compra_prevista_de: {
        Args: {
          p_compra: string
          p_prevista: string
          p_sozinha: boolean
          p_transacao: string
          p_user: string
        }
        Returns: string
      }
      linhas_da_versao: { Args: { p_versao: string }; Returns: Json }
      marcar_assistiram_comigo: {
        Args: { p_entry: string; p_usuarios: string[] }
        Returns: number
      }
      marcar_notificacoes_lidas: { Args: { p_ids?: string[] }; Returns: number }
      marcar_roteiro_visto: { Args: { p_roteiro: string }; Returns: undefined }
      meta_compartilhada_comigo: { Args: { p_meta: string }; Returns: boolean }
      meu_multiplicador_de_pins: {
        Args: { p_space?: string }
        Returns: {
          hotspots: string[]
          multiplicador: number
        }[]
      }
      mover_compra: {
        Args: {
          p_compra: string
          p_participantes: Json
          p_space_destino: string
        }
        Returns: string
      }
      nome_para_notificacao: { Args: { p_user: string }; Returns: string }
      notificar: {
        Args: {
          p_ator: string
          p_dados?: Json
          p_entidade?: string
          p_entidade_id?: string
          p_janela?: string
          p_rota?: string
          p_somar?: string[]
          p_space: string
          p_tipo: string
        }
        Returns: number
      }
      notificar_pessoa: {
        Args: {
          p_ator: string
          p_dados?: Json
          p_entidade?: string
          p_entidade_id?: string
          p_rota?: string
          p_space: string
          p_tipo: string
          p_user: string
        }
        Returns: number
      }
      obter_ou_criar_categoria: {
        Args: { p_cor?: string; p_nome: string; p_space: string }
        Returns: string
      }
      parear_pagamentos_de_fatura: { Args: { p_user: string }; Returns: number }
      pendencias_do_espaco: {
        Args: { p_competencia: string; p_space: string }
        Returns: {
          quantidade: number
          user_id: string
        }[]
      }
      pins_hotspots: {
        Args: {
          p_agora: string
          p_extra?: string[]
          p_regra: string
          p_space: string
          p_user: string
        }
        Returns: {
          hotspots: string[]
          multiplicador: number
        }[]
      }
      planejar_filme: {
        Args: { p_data: string; p_entry: string }
        Returns: number
      }
      playlist_e_minha: { Args: { p_playlist: string }; Returns: boolean }
      pode_ver_financas_de: {
        Args: { p_dono: string; p_escopo: string }
        Returns: boolean
      }
      pode_ver_foto: { Args: { p_foto: string }; Returns: boolean }
      pode_ver_interesse: { Args: { p_interesse: string }; Returns: boolean }
      pode_ver_memoria: { Args: { p_memoria: string }; Returns: boolean }
      pode_ver_meta: { Args: { p_meta: string }; Returns: boolean }
      pode_ver_roteiro: { Args: { p_roteiro: string }; Returns: boolean }
      promover_versao: { Args: { p_versao: string }; Returns: undefined }
      reabrir_memoria: { Args: { p_memoria: string }; Returns: undefined }
      reclassificar_compra: {
        Args: {
          p_compra: string
          p_participantes: Json
          p_space_destino: string
        }
        Returns: string
      }
      registrar_aporte: {
        Args: {
          p_data?: string
          p_meta: string
          p_origem?: string
          p_transacao?: string
          p_valor: number
        }
        Returns: string
      }
      registrar_compra: {
        Args: {
          p_categoria_cor?: string
          p_categoria_nome?: string
          p_competencia_inicial: string
          p_data_compra: string
          p_descricao: string
          p_pago_por: string
          p_parcelas: number
          p_participantes: Json
          p_space: string
          p_valor_total: number
        }
        Returns: string
      }
      registrar_escuta: {
        Args: { p_dados: Json; p_user: string }
        Returns: undefined
      }
      registrar_interesse: {
        Args: {
          p_destino?: string
          p_observacao?: string
          p_para_quem?: string
          p_para_quem_user_id?: string
          p_produto?: Json
          p_space: string
          p_titulo: string
        }
        Returns: string
      }
      registrar_movimento_caixinha: {
        Args: { p_caixinha: string; p_data?: string; p_valor: number }
        Returns: string
      }
      registrar_preco_lido: {
        Args: {
          p_parcelas?: number
          p_preco?: number
          p_preco_pix?: number
          p_produto: string
          p_valor_parcela?: number
        }
        Returns: Json
      }
      renda_compartilhada_em: {
        Args: { p_space: string; p_user: string }
        Returns: boolean
      }
      renda_visivel: { Args: { p_user: string }; Returns: boolean }
      resgatar_convite: { Args: { p_codigo: string }; Returns: string }
      responder_convite: {
        Args: { p_aceito: boolean; p_convite: string }
        Returns: undefined
      }
      restaurar_versao: { Args: { p_versao: string }; Returns: string }
      retirar_sugestao: { Args: { p_versao: string }; Returns: undefined }
      salvar_paradas: {
        Args: { p_paradas: Json; p_roteiro: string }
        Returns: number
      }
      salvar_planejamento: {
        Args: {
          p_dono: string
          p_linhas: Json
          p_nome: string
          p_nota?: string
          p_planejamento?: string
        }
        Returns: string
      }
      salvar_secoes: {
        Args: { p_memoria: string; p_secoes: Json }
        Returns: number
      }
      segredos_do_espaco: {
        Args: { p_space: string }
        Returns: {
          created_at: string
          criado_por: string
          id: string
        }[]
      }
      separar_produto: { Args: { p_produto: string }; Returns: string }
      shares_space_with: { Args: { p_user: string }; Returns: boolean }
      sou_dono_do_interesse: { Args: { p_interesse: string }; Returns: boolean }
      status_do_email: { Args: never; Returns: Json }
      token_de_escuta: { Args: { p_user: string }; Returns: string }
      tornar_recorrente: {
        Args: { p_anteriores?: string[]; p_chave: string; p_descricao: string; p_transacao: string }
        Returns: string
      }
      transacao_da_caixa: {
        Args: { p_aceita_pendente?: boolean; p_transacao: string }
        Returns: {
          atualizada_em: string
          boleto: Json | null
          cartao_final: string | null
          categoria_pluggy: string | null
          categoria_pluggy_id: string | null
          chave_compra: string | null
          classificada_em: string | null
          competencia: string
          compra_id: string | null
          conexao_id: string
          conta_id: string
          contraparte_documento: string | null
          contraparte_nome: string | null
          credito_tipo: string | null
          data: string
          data_compra: string | null
          data_hora: string | null
          descricao: string
          destino: string | null
          estabelecimento_cnpj: string | null
          estabelecimento_nome: string | null
          fatura_id: string | null
          fatura_prevista: string | null
          id: string
          importada_em: string
          lancada_na_fatura_em: string | null
          mcc: number | null
          mensagem: string | null
          metodo: string | null
          moeda: string | null
          motivo_exclusao: string | null
          par_id: string | null
          parcela_numero: number | null
          parcelas_total: number | null
          pendente: boolean
          pluggy_id: string
          provider_id: string
          sentido: string
          tarifa_tipo: string | null
          tipo_cobranca: string | null
          user_id: string
          valor: number
          valor_moeda_original: number | null
          valor_total_compra: number | null
        }
        SetofOptions: {
          from: "*"
          to: "transacao_bancaria"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vincular_transacao: {
        Args: { p_compra: string; p_transacao: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
