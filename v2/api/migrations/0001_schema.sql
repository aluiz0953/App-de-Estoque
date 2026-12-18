-- Esquema inicial do estoque (Tico e Tica · Perfumaria). Gerado a partir da seção 1.2 de docs/spec-backend.md.

CREATE TABLE usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(username) BETWEEN 1 AND 50),
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(email) <= 100),
  full_name     TEXT NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100),
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('ADMIN','OPERATOR','MANAGER','AUDITOR')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  last_login    TEXT
);

CREATE TABLE sessoes (
  id           TEXT PRIMARY KEY,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  canal        TEXT NOT NULL CHECK (canal IN ('web','app')),
  persistente  INTEGER NOT NULL CHECK (persistente IN (0,1)),
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  ip           TEXT, user_agent TEXT
);
CREATE INDEX idx_sessoes_usuario ON sessoes(usuario_id);
CREATE INDEX idx_sessoes_expira  ON sessoes(expires_at);

CREATE TABLE tentativas_login (
  chave           TEXT PRIMARY KEY,
  falhas          INTEGER NOT NULL,
  ultima_falha_em INTEGER NOT NULL
);

CREATE TABLE marcas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(nome) BETWEEN 1 AND 100),
  descricao TEXT CHECK (length(descricao) <= 500),
  logo_url TEXT CHECK (length(logo_url) <= 255),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE linhas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  marca_id INTEGER NOT NULL REFERENCES marcas(id),
  nome TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 100),
  descricao TEXT CHECK (length(descricao) <= 500),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (marca_id, nome)
);
CREATE INDEX idx_linhas_marca ON linhas(marca_id);

CREATE TABLE produtos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  linha_id INTEGER NOT NULL REFERENCES linhas(id),
  sku TEXT NOT NULL UNIQUE CHECK (length(sku) BETWEEN 1 AND 50),
  nome TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  descricao TEXT CHECK (length(descricao) <= 1000),
  barcode_ean13 TEXT UNIQUE CHECK (length(barcode_ean13) = 13),
  barcode_upc   TEXT UNIQUE CHECK (length(barcode_upc) = 12),
  altura_cm REAL, largura_cm REAL, profundidade_cm REAL, peso_gramas REAL,
  preco_custo_centavos INTEGER NOT NULL CHECK (preco_custo_centavos >= 0),
  preco_venda_centavos INTEGER NOT NULL CHECK (preco_venda_centavos >= 0),
  tipo_produto TEXT CHECK (length(tipo_produto) <= 50),
  fragrancia   TEXT CHECK (length(fragrancia) <= 100),
  estoque_minimo INTEGER NOT NULL DEFAULT 0      CHECK (estoque_minimo >= 0),
  estoque_maximo INTEGER NOT NULL DEFAULT 999999 CHECK (estoque_maximo >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_produtos_linha  ON produtos(linha_id);
CREATE INDEX idx_produtos_ativo  ON produtos(is_active);
CREATE INDEX idx_produtos_nome   ON produtos(nome COLLATE NOCASE);

CREATE TABLE fornecedores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj TEXT UNIQUE CHECK (length(cnpj) <= 18),
  razao_social TEXT NOT NULL CHECK (length(razao_social) <= 200),
  nome_fantasia TEXT, contato_principal TEXT, telefone TEXT, email TEXT,
  endereco TEXT, cidade TEXT, estado TEXT CHECK (length(estado) <= 2), cep TEXT,
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE lotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  produto_id INTEGER NOT NULL REFERENCES produtos(id),
  numero_lote TEXT NOT NULL CHECK (length(numero_lote) BETWEEN 1 AND 50),
  quantidade INTEGER NOT NULL CHECK (quantidade >= 0),
  unidade_medida TEXT NOT NULL DEFAULT 'UNIDADE' CHECK (unidade_medida IN ('UNIDADE','CAIXA','FRASCO','ML','L','G','KG')),
  data_fabricacao TEXT,
  data_validade   TEXT NOT NULL,
  preco_custo_lote_centavos INTEGER CHECK (preco_custo_lote_centavos >= 0),
  fornecedor_id INTEGER REFERENCES fornecedores(id) ON DELETE SET NULL,
  localizacao_arquivo TEXT CHECK (length(localizacao_arquivo) <= 100),
  status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO','VENCIDO','RESERVADO','BLOQUEADO')),
  criado_por INTEGER NOT NULL REFERENCES usuarios(id),
  criado_em  TEXT NOT NULL,
  atualizado_por INTEGER REFERENCES usuarios(id),
  atualizado_em  TEXT NOT NULL
);
CREATE INDEX idx_lotes_fifo     ON lotes(produto_id, status, criado_em, id);
CREATE INDEX idx_lotes_fefo     ON lotes(produto_id, status, data_validade, id);
CREATE INDEX idx_lotes_validade ON lotes(data_validade);
CREATE INDEX idx_lotes_numero   ON lotes(numero_lote);

CREATE TABLE movimentacoes_estoque (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  produto_id INTEGER NOT NULL REFERENCES produtos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA','SAIDA')),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  estrategia TEXT CHECK (estrategia IN ('FIFO','FEFO','LIFO','MANUAL')),
  motivo TEXT CHECK (motivo IN ('COMPRA_RECEBIDA','ESTOQUE_INICIAL','VENDA','DEVOLUCAO','DANIFICADO','VENCIDO','PERDA','CORRECAO_CONTAGEM','OUTRO')),

  data_movimentacao TEXT NOT NULL,
  ocorrido_em TEXT,
  usuario_id INTEGER REFERENCES usuarios(id)
);
CREATE INDEX idx_mov_data    ON movimentacoes_estoque(data_movimentacao);
CREATE INDEX idx_mov_produto ON movimentacoes_estoque(produto_id);
CREATE INDEX idx_mov_tipo_data ON movimentacoes_estoque(tipo, data_movimentacao);
CREATE INDEX idx_mov_usuario ON movimentacoes_estoque(usuario_id);

CREATE TABLE clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  email TEXT CHECK (length(email) <= 100), telefone TEXT CHECK (length(telefone) <= 20),
  endereco TEXT CHECK (length(endereco) <= 255),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_clientes_nome ON clientes(nome COLLATE NOCASE);

CREATE TABLE pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id),
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE','CONFIRMADO','ENVIADO','ENTREGUE','CANCELADO')),
  valor_total_centavos INTEGER NOT NULL DEFAULT 0 CHECK (valor_total_centavos >= 0),
  observacoes TEXT CHECK (length(observacoes) <= 500),
  criado_por INTEGER REFERENCES usuarios(id),
  data_criacao TEXT NOT NULL, data_atualizacao TEXT
);
CREATE INDEX idx_pedidos_cliente ON pedidos(cliente_id);
CREATE INDEX idx_pedidos_status_data ON pedidos(status, data_criacao);
CREATE TABLE pedido_itens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id  INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  produto_id INTEGER NOT NULL REFERENCES produtos(id),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0)
);
CREATE INDEX idx_pedido_itens_pedido ON pedido_itens(pedido_id);
CREATE INDEX idx_pedido_itens_produto ON pedido_itens(produto_id);

CREATE TABLE revistas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  marca_id INTEGER NOT NULL REFERENCES marcas(id),
  titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 150),
  total_paginas INTEGER NOT NULL CHECK (total_paginas BETWEEN 1 AND 200),
  status TEXT NOT NULL DEFAULT 'PROCESSANDO' CHECK (status IN ('PROCESSANDO','PRONTA')),
  created_at TEXT NOT NULL
);
CREATE INDEX revistas_marca_id_idx ON revistas(marca_id);
CREATE TABLE revista_paginas (
  revista_id INTEGER NOT NULL REFERENCES revistas(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL CHECK (numero >= 0),
  r2_key TEXT NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY (revista_id, numero)
);

CREATE TABLE notificacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('ESTOQUE_CRITICO','VENCIMENTO_PROXIMO','VENCIDO')),
  titulo TEXT NOT NULL CHECK (length(titulo) <= 200),
  mensagem TEXT CHECK (length(mensagem) <= 1000),
  produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL,
  lote_id INTEGER,
  dados_adicionais TEXT,
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE','PROCESSADO','ENVIADO','FALHOU')),
  data_criacao TEXT NOT NULL, data_processamento TEXT, data_envio TEXT
);
CREATE INDEX idx_notif_tipo_status ON notificacoes(tipo, status);
CREATE INDEX idx_notif_data ON notificacoes(data_criacao);

CREATE UNIQUE INDEX uq_notif_critico_pendente ON notificacoes(produto_id) WHERE tipo='ESTOQUE_CRITICO' AND status='PENDENTE';
CREATE UNIQUE INDEX uq_notif_lote_pendente    ON notificacoes(lote_id, tipo) WHERE tipo IN ('VENCIMENTO_PROXIMO','VENCIDO') AND status='PENDENTE';

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  access_time TEXT NOT NULL,
  endpoint TEXT NOT NULL CHECK (length(endpoint) <= 500),
  method TEXT NOT NULL CHECK (length(method) <= 10),
  ip_address TEXT CHECK (length(ip_address) <= 45),
  user_agent TEXT CHECK (length(user_agent) <= 500),
  usuario_id INTEGER REFERENCES usuarios(id),
  status_code INTEGER
);
CREATE INDEX idx_audit_endpoint ON audit_logs(endpoint);
CREATE INDEX idx_audit_time ON audit_logs(access_time);
CREATE INDEX idx_audit_ip ON audit_logs(ip_address);

CREATE TABLE mutacoes_processadas (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  metodo TEXT NOT NULL, caminho TEXT NOT NULL,
  hash_corpo TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  resposta TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_mut_data ON mutacoes_processadas(created_at);

-- Guarda de lote (batch tudo-ou-nada): após cada UPDATE de estoque insere-se uma linha
-- cujo valor é 0 se o UPDATE não alterou nada; o CHECK aborta o batch inteiro (D1 desfaz tudo).
-- A tabela fica vazia fora de um batch (a última instrução do batch faz DELETE).
CREATE TABLE guarda_batch (ok INTEGER NOT NULL CHECK (ok = 1));
