# Especificação do backend — Estoque Tico e Tica · Perfumaria

Reescrita do zero: Cloudflare Worker (TypeScript, Hono) + D1 (SQLite; páginas das revistas também no D1, ver 0002_revista_paginas_d1.sql — o R2 não é usado). Clientes: app Expo (fila offline) e painel web.
Fonte: código antigo em `deliverables/app-estoque/original` (somente leitura). Este documento descreve o que o código antigo FAZ (não o que o Javadoc diz) e marca com **[DECISÃO]** onde o novo backend precisa escolher ou corrigir algo.

Convenções de citação: `Arquivo.java:linha` = `backend/java/src/main/java/com/perfumaria/estoque/**/Arquivo.java`; `schema.sql` = `backend/db/schema.sql`; `001_schema.sql`/`002_revistas.sql` = `backend/db/postgres/`; `m/…` = `frontend/mobile/src/…`; `w/…` = `frontend/web/src/…`.

Sumário: 0 Contexto · 1 Modelo de domínio · 2 Regras de negócio · 3 Matriz de permissões · 4 API REST · 5 Sincronização offline · 6 Autenticação · 7 Migração de dados · 8 Riscos · 9 Decisões pendentes do dono.

---

## 0. Contexto e achados que mudam o desenho

- Pedido/uso real (PRODUCT.md:11-37): dono + equipe pequena; ~290 produtos de 3 marcas (Natura, O Boticário, Jequiti); **não há estoque real nem pedidos reais lançados ainda** (PRODUCT.md:48, dados de teste apagados). O que precisa sobreviver à migração é o catálogo (marca → linha → produto), usuários e, se existirem, as revistas.
- O banco de produção citado no briefing é MySQL no Railway (PRODUCT.md:25; `application.properties:3-4` define `DB_URL` MySQL por padrão). O repositório também tem esquema Postgres/Supabase pronto (`backend/db/postgres/README.md:3`); o dono deve confirmar qual dos dois guarda os dados vivos (seção 7).
- **Dois fluxos "automáticos" do código antigo não funcionam sozinhos** (confirmado por busca de chamadas em todo o repositório):
  - Vencimento automático: `processarVencimentos()` só roda via `POST /api/estoque/processar-vencimentos` (`InventoryController.java:178-182`); não há `@Scheduled` nele e nenhuma tela chama `processVencimentos` (só definem o método em `m/services/api.js:227` e `w/services/api.js:140`). PRODUCT.md:28 ("lote vence sozinho") descreve intenção, não comportamento.
  - E-mail diário: `processarNotificacoesPendentes()` (PENDENTE→PROCESSADO) não tem nenhum chamador (`NotificacaoService.java:166-179`; só o teste). O e-mail das 07:30 só envia notificações PROCESSADO de hoje (`EmailService.java:62-63`), e o único caminho que cria PROCESSADO é o usuário clicar "marcar como lida" (`NotificacaoController.java:30-39`). Além disso as credenciais SMTP são placeholders (`application.properties:56-59`).
- `FEFO` existe como endpoint, mas **os dois clientes só usam FIFO** (`m/services/stockMutations.js:31`, `m/services/syncManager.js:52`; web `api.js:128-132` expõe os dois, nenhuma tela de estoque web chama; `LIFO` existe só no serviço, sem endpoint, `InventoryService.java:112-117`).

---

## 1. Modelo de domínio (D1 / SQLite)

### 1.1 Regras gerais de adaptação

| Antigo (MySQL/Postgres) | D1 |
|---|---|
| `DECIMAL(10,2)`, `DECIMAL(12,2)` (dinheiro) | `INTEGER` em **centavos**, coluna com sufixo `_centavos` (`CHECK (>= 0)`). Importar com parse de string, nunca `float`. |
| `DATE` (`data_validade`, `data_fabricacao`) | `TEXT` `'YYYY-MM-DD'` (ordenável como texto). Fuso civil: **America/Sao_Paulo** (ver 2.12). |
| `TIMESTAMP` sem fuso (`LocalDateTime`, JVM/`serverTimezone=UTC`) | `TEXT` ISO-8601 **UTC com `Z`** (`2026-12-17T13:04:05.123Z`). Dados antigos foram gravados em UTC (`application.properties:3-4` usa `serverTimezone=UTC`), então importam como UTC. |
| `BOOLEAN` | `INTEGER` 0/1 com `CHECK (x IN (0,1))`. |
| `ENUM`/`CHECK` | `TEXT` + `CHECK (x IN (...))` com os mesmos literais. |
| `BIGINT AUTO_INCREMENT` | `INTEGER PRIMARY KEY AUTOINCREMENT`; **ids antigos preservados** na importação. |
| `DECIMAL(5,2)` dimensões, `DECIMAL(8,3)` peso | `REAL` (não é dinheiro; nenhum cliente edita esses campos, `m/screens/AddEditProductScreen.js:123-134`). |
| `margem_lucro_percentual` (gerada no MySQL, `schema.sql:92`; coluna comum **nula** no Postgres, `001_schema.sql` produtos) | **Não armazenar.** Calcular na leitura (2.7). |
| Usuário/e-mail únicos sem caixa (`UsuarioRepository.java:20-31` compara `lower()`) | `COLLATE NOCASE` + `UNIQUE`. |

Nomes de tabela e colunas: mantidos como no banco antigo (facilita a importação), exceto os campos de dinheiro. Todas as FKs com `PRAGMA foreign_keys=ON` (D1 já liga).

### 1.2 Tabelas

```sql
-- Usuários e acesso -------------------------------------------------------
CREATE TABLE usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(username) BETWEEN 1 AND 50),
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(email) <= 100),
  full_name     TEXT NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100),
  password_hash TEXT NOT NULL,                       -- 'pbkdf2$sha256$100000$<salt b64>$<hash b64>' ou 'bcrypt$<hash legado>'
  role          TEXT NOT NULL CHECK (role IN ('ADMIN','OPERATOR','MANAGER','AUDITOR')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  last_login    TEXT
);  -- failed_login_attempts/locked_until existiam mas nunca eram usados (UserDetailsServiceImpl.java:36); saem. Ver tentativas_login.

CREATE TABLE sessoes (                               -- web (cookie) e app (token)
  id           TEXT PRIMARY KEY,                     -- SHA-256 hex do token opaco (o token nunca é gravado)
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  canal        TEXT NOT NULL CHECK (canal IN ('web','app')),
  persistente  INTEGER NOT NULL CHECK (persistente IN (0,1)),   -- "manter conectado"
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  ip           TEXT, user_agent TEXT
);
CREATE INDEX idx_sessoes_usuario ON sessoes(usuario_id);
CREATE INDEX idx_sessoes_expira  ON sessoes(expires_at);

CREATE TABLE tentativas_login (                      -- substitui o ConcurrentHashMap em memória (LoginAttemptService.java:24)
  chave           TEXT PRIMARY KEY,                  -- lower(trim(username)) || '|' || ip   (LoginAttemptService.java:35-37)
  falhas          INTEGER NOT NULL,
  ultima_falha_em INTEGER NOT NULL                   -- epoch ms
);

-- Catálogo ------------------------------------------------------------------
CREATE TABLE marcas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE CHECK (length(nome) BETWEEN 1 AND 100),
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
  UNIQUE (marca_id, nome)                            -- 001_schema.sql: ukex1yj1bhs3kavkgnmqbb7kc5d
);
CREATE INDEX idx_linhas_marca ON linhas(marca_id);

CREATE TABLE produtos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  linha_id INTEGER NOT NULL REFERENCES linhas(id),
  sku TEXT NOT NULL UNIQUE CHECK (length(sku) BETWEEN 1 AND 50),
  nome TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  descricao TEXT CHECK (length(descricao) <= 1000),
  barcode_ean13 TEXT UNIQUE CHECK (length(barcode_ean13) = 13),   -- '' vira NULL na importação
  barcode_upc   TEXT UNIQUE CHECK (length(barcode_upc) = 12),
  altura_cm REAL, largura_cm REAL, profundidade_cm REAL, peso_gramas REAL,
  preco_custo_centavos INTEGER NOT NULL CHECK (preco_custo_centavos >= 0),
  preco_venda_centavos INTEGER NOT NULL CHECK (preco_venda_centavos >= 0),
  tipo_produto TEXT CHECK (length(tipo_produto) <= 50),   -- Perfumaria, Cuidados Diários, Rosto e Proteção, Outros (Produto.java:65-69)
  fragrancia   TEXT CHECK (length(fragrancia) <= 100),
  estoque_minimo INTEGER NOT NULL DEFAULT 0      CHECK (estoque_minimo >= 0),   -- Produto.java:85-86
  estoque_maximo INTEGER NOT NULL DEFAULT 999999 CHECK (estoque_maximo >= 0),   -- Produto.java:88-89
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX idx_produtos_linha  ON produtos(linha_id);
CREATE INDEX idx_produtos_ativo  ON produtos(is_active);
CREATE INDEX idx_produtos_nome   ON produtos(nome COLLATE NOCASE);

CREATE TABLE fornecedores (                          -- só existe como FK de lotes; nenhum endpoint no sistema antigo
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj TEXT UNIQUE CHECK (length(cnpj) <= 18),
  razao_social TEXT NOT NULL CHECK (length(razao_social) <= 200),
  nome_fantasia TEXT, contato_principal TEXT, telefone TEXT, email TEXT,
  endereco TEXT, cidade TEXT, estado TEXT CHECK (length(estado) <= 2), cep TEXT,
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- Estoque -------------------------------------------------------------------
CREATE TABLE lotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  produto_id INTEGER NOT NULL REFERENCES produtos(id),
  numero_lote TEXT NOT NULL CHECK (length(numero_lote) BETWEEN 1 AND 50),   -- NÃO único (Lote.java:30)
  quantidade INTEGER NOT NULL CHECK (quantidade >= 0),                      -- schema.sql:106 (o Postgres perdeu esse CHECK)
  unidade_medida TEXT NOT NULL DEFAULT 'UNIDADE' CHECK (unidade_medida IN ('UNIDADE','CAIXA','FRASCO','ML','L','G','KG')),
  data_fabricacao TEXT,
  data_validade   TEXT NOT NULL,
  preco_custo_lote_centavos INTEGER CHECK (preco_custo_lote_centavos >= 0), -- nulável (schema.sql:110)
  fornecedor_id INTEGER REFERENCES fornecedores(id) ON DELETE SET NULL,
  localizacao_arquivo TEXT CHECK (length(localizacao_arquivo) <= 100),      -- prateleira/gaveta
  status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO','VENCIDO','RESERVADO','BLOQUEADO')),
  criado_por INTEGER NOT NULL REFERENCES usuarios(id),
  criado_em  TEXT NOT NULL,
  atualizado_por INTEGER REFERENCES usuarios(id),
  atualizado_em  TEXT NOT NULL
);
CREATE INDEX idx_lotes_fifo     ON lotes(produto_id, status, criado_em, id);       -- FIFO/LIFO
CREATE INDEX idx_lotes_fefo     ON lotes(produto_id, status, data_validade, id);   -- FEFO e listagem de lotes
CREATE INDEX idx_lotes_validade ON lotes(data_validade);                           -- idx_data_validade
CREATE INDEX idx_lotes_numero   ON lotes(numero_lote);                             -- idx_numero_lote

CREATE TABLE movimentacoes_estoque (                 -- livro-razão imutável (MovimentacaoEstoque.java:6-11)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  produto_id INTEGER NOT NULL REFERENCES produtos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA','SAIDA')),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),                 -- novo CHECK; antigo não tinha (ver R-02)
  estrategia TEXT CHECK (estrategia IN ('FIFO','FEFO','LIFO','MANUAL')), -- nulo na ENTRADA (MovimentacaoEstoque.java:34-35)
  motivo TEXT CHECK (motivo IN ('COMPRA_RECEBIDA','ESTOQUE_INICIAL','VENDA','DEVOLUCAO','DANIFICADO','VENCIDO','PERDA','CORRECAO_CONTAGEM','OUTRO')),
                                                                      -- nulável só por causa de linhas antigas; obrigatório na API
  data_movimentacao TEXT NOT NULL,                    -- hora do SERVIDOR ao registrar (igual ao antigo)
  ocorrido_em TEXT,                                   -- novo: hora no aparelho quando foi feito offline (só informativo)
  usuario_id INTEGER REFERENCES usuarios(id)
);
CREATE INDEX idx_mov_data    ON movimentacoes_estoque(data_movimentacao);
CREATE INDEX idx_mov_produto ON movimentacoes_estoque(produto_id);
CREATE INDEX idx_mov_tipo_data ON movimentacoes_estoque(tipo, data_movimentacao);
CREATE INDEX idx_mov_usuario ON movimentacoes_estoque(usuario_id);

-- Pedidos ---------------------------------------------------------------------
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
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0)   -- foto do preço na criação (PedidoItem.java:8)
);
CREATE INDEX idx_pedido_itens_pedido ON pedido_itens(pedido_id);
CREATE INDEX idx_pedido_itens_produto ON pedido_itens(produto_id);

-- Revistas (imagens no R2) ----------------------------------------------------------
CREATE TABLE revistas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  marca_id INTEGER NOT NULL REFERENCES marcas(id),
  titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 150),
  total_paginas INTEGER NOT NULL CHECK (total_paginas BETWEEN 1 AND 200),
  status TEXT NOT NULL DEFAULT 'PROCESSANDO' CHECK (status IN ('PROCESSANDO','PRONTA')),   -- novo: o antigo apagava tudo se falhasse (RevistaService.java:65-68)
  created_at TEXT NOT NULL
);
CREATE INDEX revistas_marca_id_idx ON revistas(marca_id);
CREATE TABLE revista_paginas (                       -- numero 0 = capa (RevistaPagina.java:13)
  revista_id INTEGER NOT NULL REFERENCES revistas(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL CHECK (numero >= 0),
  r2_key TEXT NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY (revista_id, numero)                   -- 002_revistas.sql: revista_paginas_revista_numero_key
);

-- Notificações, auditoria, idempotência ------------------------------------------------
CREATE TABLE notificacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('ESTOQUE_CRITICO','VENCIMENTO_PROXIMO','VENCIDO')),
  titulo TEXT NOT NULL CHECK (length(titulo) <= 200),
  mensagem TEXT CHECK (length(mensagem) <= 1000),
  produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL,   -- antigo: coluna solta sem FK
  lote_id INTEGER,                                                  -- sem FK (lotes nunca são apagados individualmente)
  dados_adicionais TEXT,                                            -- JSON em texto (mantido)
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE','PROCESSADO','ENVIADO','FALHOU')),
  data_criacao TEXT NOT NULL, data_processamento TEXT, data_envio TEXT
);
CREATE INDEX idx_notif_tipo_status ON notificacoes(tipo, status);
CREATE INDEX idx_notif_data ON notificacoes(data_criacao);
-- anti-duplicata (NotificacaoService.java:57-60, 96-99, 125-128), agora garantida pelo banco:
CREATE UNIQUE INDEX uq_notif_critico_pendente ON notificacoes(produto_id) WHERE tipo='ESTOQUE_CRITICO' AND status='PENDENTE';
CREATE UNIQUE INDEX uq_notif_lote_pendente    ON notificacoes(lote_id, tipo) WHERE tipo IN ('VENCIMENTO_PROXIMO','VENCIDO') AND status='PENDENTE';

CREATE TABLE audit_logs (                            -- AuditLog.java:11-15; só INSERT/SELECT (harden.mjs:24,55)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  access_time TEXT NOT NULL,
  endpoint TEXT NOT NULL CHECK (length(endpoint) <= 500),
  method TEXT NOT NULL CHECK (length(method) <= 10),
  ip_address TEXT CHECK (length(ip_address) <= 45),
  user_agent TEXT CHECK (length(user_agent) <= 500),
  usuario_id INTEGER REFERENCES usuarios(id),
  status_code INTEGER                                -- novo
);
CREATE INDEX idx_audit_endpoint ON audit_logs(endpoint);
CREATE INDEX idx_audit_time ON audit_logs(access_time);
CREATE INDEX idx_audit_ip ON audit_logs(ip_address);

CREATE TABLE mutacoes_processadas (                  -- idempotência (seção 5)
  id TEXT PRIMARY KEY,                               -- Idempotency-Key = id da mutação gerado no cliente (UUID v4)
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  metodo TEXT NOT NULL, caminho TEXT NOT NULL,
  hash_corpo TEXT NOT NULL,                          -- SHA-256 do corpo canônico
  http_status INTEGER NOT NULL,
  resposta TEXT NOT NULL,                            -- JSON devolvido na 1ª execução
  created_at TEXT NOT NULL
);
CREATE INDEX idx_mut_data ON mutacoes_processadas(created_at);   -- limpeza > 30 dias
```

### 1.3 Observações do modelo

- `Produto.quantidadeTotal`, `valorTotalEstoque`, `quantidadeVencida`, `quantidadeVencendoProximos30Dias` **não são colunas**: são campos calculados no JSON (`Produto.java:187-228`); no novo, vêm de um `LEFT JOIN`/subconsulta agregada sobre `lotes` numa única query (o antigo precisou de `JOIN FETCH` para evitar N+1, `ProdutoRepository.java:35-55`).
- Exclusão em cascata antiga (`Marca→Linha→Produto→Lote` por JPA `CascadeType.ALL`, `Marca.java:42`, `Linha.java:43`, `Produto.java:102`) **não vira `ON DELETE CASCADE`**: a regra "tenta apagar, senão arquiva" é feita no serviço (2.9).
- `revistas`/`revista_paginas`: no antigo as imagens eram `bytea` dentro do banco (`002_revistas.sql`); no novo ficam no R2, chave `revistas/{id}/capa.jpg` e `revistas/{id}/p/{n}.jpg`.
- Sem ORM: toda gravação com mais de uma tabela usa `db.batch([...])` (transação atômica do D1). D1 não tem transação interativa nem `SELECT … FOR UPDATE`; ver 2.1 (concorrência).

---

## 2. Regras de negócio (como o código antigo implementa)

### 2.1 Entrada de estoque (romaneio) e saída por lote

**Entrada** — `InventoryService.adicionarEstoque` (`InventoryService.java:55-84`), `POST /api/estoque/entrada` (`InventoryController.java:78-94`):
1. Produto precisa existir (`:61-62`, senão `IllegalArgumentException` → 500 hoje). Fornecedor, se informado, precisa existir (`:64-67`).
2. Sempre cria um **lote novo** (nunca soma em lote existente, mesmo com `numeroLote` igual — `numero_lote` não é único), status `ATIVO` (`:77`), `criado_por` = usuário da sessão (`InventoryController.java:59-63`; o id nunca vem do cliente), `criado_em` = agora.
3. Preço de custo do lote = parâmetro `precoCusto` (double → `BigDecimal.valueOf`, `:74`). **Não atualiza** `produtos.preco_custo`.
4. Grava `MovimentacaoEstoque(tipo=ENTRADA, estrategia=null, motivo, usuario)` (`:81-82`).
5. Parâmetros obrigatórios: `produtoId, numeroLote, quantidade, dataValidade (ISO), precoCusto, motivo`; opcionais: `fornecedorId, localizacaoArquivo` (`InventoryController.java:79-87`). **O servidor não valida** `quantidade > 0`, data futura, nem se o motivo é de entrada; só os clientes validam (`m/screens/EntradaRomaneioScreen.js:92-117`: lote preenchido, qtd > 0, data `AAAA-MM-DD`, custo > 0, motivo escolhido).
   **[DECISÃO]** novo servidor valida: `quantidade ≥ 1`, `precoCustoCentavos ≥ 1`, `dataValidade` data válida, e motivo ∈ {COMPRA_RECEBIDA, ESTOQUE_INICIAL, DEVOLUCAO, OUTRO} (lista dos clientes, `m/utils/motivos.js:4-9`). Data de validade no passado continua aceita (cria lote já vencido por data).
   Motivos de saída aceitos: VENDA, DEVOLUCAO, DANIFICADO, VENCIDO, PERDA, CORRECAO_CONTAGEM, OUTRO (`m/utils/motivos.js:11-19`; enum completo `MovimentacaoEstoque.java:93-103`).

**Saída** — três estratégias; só ATIVO entra: `status = 'ATIVO'` em todas as consultas de ordenação (`LoteRepository.java:36-45`).

| Estratégia | Ordem dos lotes | Endpoint | Usada por |
|---|---|---|---|
| FIFO | `criado_em ASC` (data de recebimento) (`LoteRepository.java:40-41`, `InventoryService.java:95-101`) | `POST /api/estoque/saida/fifo` | uso explícito (`estrategia:"FIFO"`) |
| FEFO | `data_validade ASC` (sem validade por último), desempate `criado_em ASC, id ASC` | `POST /api/estoque/saida/fefo` | **padrão (2026-12-18, pedido do app) em `/sync/mutacoes` e `PUT /pedidos/{id}/confirmar`**; ambos aceitam `estrategia:"FIFO"\|"FEFO"` opcional |
| LIFO | `criado_em DESC` (`LoteRepository.java:44-45`) | nenhum | — (some no novo) |

Consumo (`consumirLotes`, `InventoryService.java:154-180`), percorrendo os lotes na ordem:
- se `lote.quantidade <= restante`: consome tudo, `quantidade = 0` e **status vira `BLOQUEADO`** ("esgotado", `:164-168`; não existe status "ESGOTADO");
- senão: abate parcial e para (`:169-173`);
- sucesso = `restante == 0` (`:179`). **Só no sucesso** grava `MovimentacaoEstoque(SAIDA, estrategia='FIFO'|'FEFO'|'LIFO', motivo, usuario)` com a **quantidade total** pedida, uma linha por saída (não por lote) (`:139-148`).
- Resposta HTTP **200** sempre: `{sucesso:boolean, mensagem}`; mensagens `"Estoque retirado com sucesso usando FIFO|FEFO"` / `"Estoque insuficiente"` (`InventoryController.java:110-116, 133-139`).
- **Bug herdado (R-01):** se o estoque é insuficiente, os lotes já foram abatidos/zerados no loop (`:157-176`) e a transação **comita** (retorno `false`, sem exceção) — o estoque some sem movimentação. Só `PedidoService.confirmarPedido` converte `false` em exceção e desfaz tudo (`PedidoService.java:84-89`).
  **[DECISÃO — corrigir]** saída é tudo-ou-nada: calcular o plano em memória; se não cobre a quantidade, não grava nada e responde `409 ESTOQUE_INSUFICIENTE` (com `disponivel`). Estoque disponível para saída = soma de `quantidade` dos lotes `ATIVO` do produto (inclui lote cuja data já passou e que ainda não foi marcado VENCIDO — ver 2.3).
- Concorrência: o antigo não trava linhas (`@Transactional` simples) → duas saídas simultâneas podem consumir o mesmo lote. No D1 (um escritor por vez, sem transação interativa): ler lotes, montar o plano e gravar num `db.batch` com `UPDATE lotes SET quantidade = quantidade - ? ... WHERE id = ? AND quantidade = <valor lido>` + um registro-guarda que viola um `CHECK` se algum `UPDATE` não aplicou (aborta o lote inteiro); repetir até 3 vezes. Detalhe fechado na seção 10: o `UPDATE` também exige `status='ATIVO'`, o guarda lê `changes()` logo após cada `UPDATE`, e o plano agrupa por lote antes de montar o batch.

### 2.2 Disponibilidade, resumo e totais

- `Produto.quantidadeTotal` = soma de lotes com status `ATIVO` (inclui ATIVO já vencido por data) (`Produto.java:191-197`). `quantidadeVencida` = ATIVO com `data_validade < hoje` (`:211-217`). `quantidadeVencendoProximos30Dias` = ATIVO, não vencido e `data_validade < hoje+30` (`:222-228`, `Lote.java:158-161`). `valorTotalEstoque` = `precoVenda × quantidadeTotal` (`:202-205`).
- `GET /api/estoque/disponibilidade/{produtoId}` (`InventoryService.verificarDisponibilidade`, `:189-225`) usa definições **diferentes** (todas as linhas de lote, qualquer status):
  - `quantidadeTotal` = soma de **todos** os lotes (qualquer status); `quantidadeReservada` = lotes `RESERVADO`; `quantidadeVencida` = lotes com data < hoje (qualquer status); senão `quantidadeVencendoProximos30Dias` = não vencido e data < hoje+30;
  - `quantidadeDisponivel` = status `ATIVO` e não vencido por data (`:211-212`); `valorTotalCusto` soma `quantidade × preco_custo_lote` só desses (lote sem custo não contribui, `:215-217`); `valorTotalVenda` soma `quantidade × produto.precoVenda` dos mesmos.
  - Mantida igual no novo (campos de valor em centavos: `valorTotalCustoCentavos`, `valorTotalVendaCentavos`).
- `GET /api/estoque/resumo` (`InventoryController.java:189-209`): `totalProdutos` = `count()` de **todos** os produtos (inclusive arquivados); `totalLotesAtivos` = lotes ATIVO; `totalLotesVencidos` = lotes com status `VENCIDO`; `valorTotalEstoque` = Σ custo dos lotes ATIVO (`Lote.getValorTotal`, `Lote.java:167-169` — estoura `NullPointerException` se algum lote ATIVO tiver custo nulo); `lucroPotencial` = Σ (venda − custo) dos lotes ATIVO.
  **[DECISÃO]** `totalProdutos` passa a contar só ativos; custo nulo conta como 0 (documentar).
- Classificação "estoque baixo/sem estoque" nos clientes (`m/utils/stock.js:3-8`): `qtd <= 0` → sem estoque; `qtd < estoqueMinimo` → baixo; senão disponível. Filtros/ordenação do app são feitos no cliente sobre a lista completa de produtos (`m/utils/stock.js:12-60`); por isso `GET /api/produtos` continua devolvendo a lista inteira sem paginação.

### 2.3 Vencimento automático de lotes

- Regra implementada (`InventoryService.processarVencimentos`, `:233-245`, consulta `LoteRepository.java:68`): todo lote com `data_validade <= hoje` e `status <> 'VENCIDO'` passa a `VENCIDO` — inclui `RESERVADO` e `BLOQUEADO` (esgotados). Retorna a contagem. Idempotente.
- Gatilho antigo: **somente manual** (`POST /api/estoque/processar-vencimentos`, `InventoryController.java:178-182`, perfis ADMIN/OPERATOR/MANAGER). Ninguém chamava (seção 0).
- Efeitos: `VENCIDO` nunca é revertido pelo código; lote `VENCIDO` sai de `quantidadeTotal`, das saídas FIFO/FEFO, do resumo "ativos" e de `GET /estoque/lotes/{id}` (que só lista ATIVO, `InventoryController.java:164-170`). **Não gera movimentação** (a perda por vencimento não aparece no histórico).
- Limite de fronteira (R-12): o lote que vence **hoje** é "vencido" para este job e para a notificação (`<= hoje`), mas `Lote.isExpired()` só considera vencido a partir de **amanhã** (`dataValidade.isBefore(hoje)`, `Lote.java:150-152`).
- **[DECISÃO — implementar o que a intenção pede]** Cron diário (Cron Trigger, 2.10) executa `processarVencimentos` antes de gerar notificações; mantém também o endpoint manual. Mantém a regra `<= hoje` e **não** cria movimentação (para não poluir o gráfico de saídas). Dia civil = America/Sao_Paulo (2.12).

### 2.4 Limites de estoque (mínimo/máximo) e estoque crítico

- `estoque_minimo` (padrão 0) e `estoque_maximo` (padrão 999999) por produto (`Produto.java:85-89`; app cria produto com mínimo digitado e máximo fixo 999999, `m/screens/AddEditProductScreen.js:131-132`). **Máximo não é aplicado em nenhuma regra.**
- Estoque crítico (`NotificacaoService.verificarEstoqueCritico`, `:42-78`): para cada produto **ativo**, `Σ quantidade dos lotes ATIVO < estoque_minimo` (estrito; produto com mínimo 0 nunca alerta; produto sem lotes tem 0). Cria `Notificacao(ESTOQUE_CRITICO)` se não houver outra `PENDENTE` do mesmo produto (`:57-62`). Título `"Estoque Crítico: {nome}"`; mensagem `"O produto {nome} (SKU: {sku}) está com estoque crítico. Quantidade disponível: {q}, Estoque mínimo: {m}."`; `dados_adicionais` `{"quantidade_atual": q, "estoque_minimo": m}` (`:63-72`).

### 2.5 Notificações

| Tipo | Condição (NotificacaoService) | Dedupe |
|---|---|---|
| `ESTOQUE_CRITICO` | 2.4 | produto + tipo + status `PENDENTE` (`:57`) |
| `VENCIMENTO_PROXIMO` | lote com `hoje <= data_validade <= hoje+30` (BETWEEN inclusivo) e `status <> 'VENCIDO'` (`:91-92`) | lote + tipo + `PENDENTE` (`:96-99`) |
| `VENCIDO` | lote com `data_validade <= hoje` e `status <> 'VENCIDO'` (`:120-121`) | lote + tipo + `PENDENTE` (`:125-128`) |

- Mensagens e `dados_adicionais` de vencimento: `:104-113` (`dias_para_vencer`, `data_validade`, `quantidade`) e `:133-142` (`dias_vencido`, …). Texto inclui `{quantidade} {unidadeMedida}`.
- Como o filtro é `status <> 'VENCIDO'`, **lotes esgotados (`BLOQUEADO`, qtd 0) também notificam** (R-13). **[DECISÃO]** novo: só lotes com `quantidade > 0` e status `ATIVO`/`RESERVADO`.
- Ciclo de vida: `PENDENTE` → (`PUT /notificacoes/{id}/read`, `NotificacaoController.java:30-39`: marca `PROCESSADO` + `data_processamento`; ou job `processarNotificacoesPendentes`, `NotificacaoService.java:166-179`) → `ENVIADO` (e-mail) . `FALHOU` existe no enum e nunca é gravado. `DELETE /notificacoes/{id}` apaga (`:41-48`).
- Dedupe só contra `PENDENTE`: depois de "lida" (PROCESSADO) a próxima execução diária cria outra notificação igual (R-14). **[DECISÃO]** dedupe contra `PENDENTE` e contra `PROCESSADO/ENVIADO` criada nos últimos 7 dias (mesmo produto/lote+tipo).
- Execução diária: `@Scheduled(cron="0 0 7 * * *")` → crítico + vencimentos (`:153-158`), no fuso da JVM (Railway → UTC = 04:00 em Brasília).

### 2.6 E-mail diário

`EmailService.enviarRelatorioDiario` (`EmailService.java:55-97`), cron `0 30 7 * * *`:
1. Busca notificações `PROCESSADO` com `data_processamento` entre 00:00 e 23:59:59 **de hoje** (`:58-63`); se vazio, não envia (`:65-68`).
2. Destinatários: usuários **ativos** com papel ADMIN, MANAGER ou AUDITOR (`:71-72`; query `UsuarioRepository.java:33`); sem destinatário, não envia.
3. Um e-mail HTML por destinatário; assunto fixo `Relatório Diário de Estoque - Perfumaria`; remetente `estoque@perfumaria.com` (`:47-48`). Corpo agrupado: "🚨 Estoque Crítico", "⏰ Próximos do Vencimento (próximos 30 dias)", "☠️ Produtos Vencidos"; cada item: título, mensagem, `dados_adicionais` cru (`:205-256`). Saudação "Olá, {fullName}".
4. Após o 1º envio bem-sucedido marca **todas** as notificações `ENVIADO` + `data_envio` (`:82-89`); falha de um destinatário só faz `continue` (`:90-95`) — os demais ainda recebem, mas se o 1º falhar nada é marcado até alguém conseguir.
5. Não há tolerância a dia anterior: o que ficou PROCESSADO ontem nunca mais é enviado.
**[DECISÃO]** novo: cron de geração (07:00 BRT) cria notificações e já as marca `PROCESSADO`; cron de envio (07:30 BRT) envia as `PROCESSADO` dos últimos 3 dias; marca `ENVIADO` por notificação quando **ao menos um** destinatário recebeu, `FALHOU` se todos falharam e a janela de 3 dias esgotou. Provedor: fetch para um serviço de e-mail transacional (ex.: Cloudflare Email Service ou Resend), com remetente de domínio verificado (seção 9). Texto/estrutura do e-mail mantidos; cores do e-mail alinhadas à marca verde `#239e4b`/rosa `#dd6383` (o antigo usava roxo/dourado, `EmailService.java:164`).

### 2.7 Margem de lucro

- Fórmula (`ProfitMarginService.java:20-30`): se `precoVenda <= 0` → `0.0`; senão `((venda − custo) / venda)` com 4 casas, `HALF_UP`, `× 100` → percentual com 2 casas (ex.: custo 25,00 / venda 60,00 → 58.33). Pode ser negativa (custo > venda).
- Coluna `margem_lucro_percentual`: gerada no MySQL (`schema.sql:92`); no Postgres é coluna comum que o Hibernate nunca grava (`Produto.java:78-83`, `insertable=false`) → ficou **NULL** (R-07). Os clientes leem esse campo do JSON do produto (`w/pages/ProductDetailPage.jsx:82-83`: `?? 0`).
- **Novo:** não armazenar; calcular em inteiros: `margemBps = round_half_up((venda − custo) × 10000 / venda)` (0 se `venda ≤ 0`); `margemLucroPercentual = margemBps / 100` (número com 2 casas) em todo JSON de produto.
- `isMargemSaudavel`: `margem >= 30.0` (`:61-63`).
- Categoria do endpoint (`getCategoriaMargem`, `:72-81`): `< 20.0` → "Baixa"; `20.0 ≤ m ≤ 40.0` → "Média"; `> 40.0` → "Alta".
- **Divergência (R-07b):** a tela web de detalhe usa outra escala, calculada no cliente (`w/pages/ProductDetailPage.jsx:84-95`): `≥ 50` Excelente, `≥ 30` Boa, `≥ 15` Regular, senão Baixa; "Saudável" `≥ 30` (igual). O app não mostra categoria. Os endpoints `/margem-lucro`, `/margem-saudavel`, `/categoria-margem` existem nos dois `api.js` (`m/…:246-253`, `w/…:67-74`) mas nenhuma tela os chama.
  **[DECISÃO]** manter os 3 endpoints com a escala do backend; incluir no JSON do produto `margemLucroPercentual` e `categoriaMargem` (backend). O dono escolhe qual escala vale (9) — até lá a web nova mostra os rótulos atuais da web (Excelente/Boa/Regular/Baixa) calculados do mesmo `margemLucroPercentual`.
- `lucroUnitario` mostrado no web = `precoVenda − precoCusto` calculado no cliente (`w/pages/ProductDetailPage.jsx:96`). `ProfitMarginService.calcularLucroPotencial` (qtd × lucro unitário) não é exposto.

### 2.8 Pedidos

Estados: `PENDENTE → CONFIRMADO → ENVIADO → ENTREGUE`, e `CANCELADO` (somente a partir de `PENDENTE`) (`Pedido.java:78`, `PedidoService.java:115-116`).

| Operação | Regra | Estoque | Erros |
|---|---|---|---|
| Criar (`criarPedido`, `PedidoService.java:41-68`) | cliente existe; ≥ 1 item; cada `quantidade > 0`; cada produto existe. Itens com produto repetido são aceitos (sem agrupar). `precoUnitario` = `produto.precoVenda` **no momento** (foto); `valorTotal` = Σ `precoUnitario × quantidade`; status `PENDENTE`; `criadoPor` = usuário da sessão (`PedidoController.java:36-41`). | **não mexe** (e não verifica se há saldo) | 400 `{message}` (`PedidoController.java:85-87`) |
| Confirmar (`PUT /pedidos/{id}/confirmar`, `PedidoService.java:76-93`) | só se `PENDENTE`; para cada item faz saída **FIFO**, motivo `VENDA`, usuário da sessão; qualquer item sem saldo → exceção `"Estoque insuficiente para: {nome}"` e **rollback de todas as saídas do pedido**; sucesso → `CONFIRMADO`, `dataAtualizacao=agora`. | **única operação de pedido que mexe no estoque** | 409 se não-pendente ou sem saldo; 400 se não achou (`PedidoController.java:90-99`) |
| Cancelar (`PUT /pedidos/{id}/cancelar`, `PedidoService.java:101-113`) | só se `PENDENTE` → `CANCELADO` | nada a reverter | 409 `"Apenas pedidos pendentes podem ser cancelados. Este pedido já movimentou estoque - ajuste manualmente pela tela de Estoque se necessário."` |
| Avançar (`PUT /pedidos/{id}/status {status}`, `PedidoService.java:123-144`) | só `ENVIADO` (de `CONFIRMADO`) e `ENTREGUE` (de `ENVIADO`); alvo `CANCELADO` → 400 "Use o endpoint de cancelamento…"; alvo `CONFIRMADO` → 400 "Use o endpoint de confirmação (movimenta estoque)."; salto/retrocesso → 409 `"Transição de status inválida: X -> Y"` | nada | `status` ausente hoje dá 500 (NPE) → novo 400 |

- Listagem: `GET /api/pedidos?clienteId&status&page&size` ordenada por `data_criacao DESC`, `size` limitado a 1..100 (padrão 20), `page` mínimo 0 (`PedidoController.java:43-64`), formato `PageResponse` (`PageResponse.java`).
- Sem cancelamento depois de confirmado; reverter exige ajuste manual (entrada com motivo `DEVOLUCAO`/`CORRECAO_CONTAGEM`) — `PedidoService.java:95-100`.
- Cliente criado durante o pedido: o app cria o cliente (`POST /clientes`) e depois o pedido (`m/screens/AddEditPedidoScreen.js:93-102`) — duas chamadas, sem atomicidade. Pedidos **não** são enfileirados offline.
- Confirmar duas vezes ao mesmo tempo: o antigo não protege (R-22). Novo: `UPDATE pedidos SET status='CONFIRMADO' WHERE id=? AND status='PENDENTE'` dentro do mesmo `batch` das saídas.

### 2.9 Catálogo: produtos, linhas, marcas, clientes

- **Produto**: `GET /produtos` devolve só ativos, com marca/linha embutidos (`ProdutoController.java:34-41`; com `?search=` filtra por contém, sem caixa, em nome/SKU/linha/marca e depois remove inativos, `ProdutoRepository.java:40-45`). `GET /{id}` devolve mesmo arquivado. SKU/EAN13/UPC únicos (`Produto.java:17-21`).
  - `PUT /{id}` sobrescreve: nome, sku, descricao, precos, tipoProduto, fragrancia, estoqueMinimo, estoqueMaximo, **active**, e linha se enviada (`:84-107`). Campos omitidos viram o padrão do objeto (`active=true`, mínimo 0, máximo 999999) → **editar reativa um produto arquivado e zera o mínimo** (R-10); barcodes e dimensões **não** são atualizados pelo PUT. **[DECISÃO]** novo PUT só altera campos presentes no corpo.
  - Arquivar (`PUT /{id}/archive`) / restaurar (`/restore`): só mudam `is_active` (`:130-153`) — é o fluxo normal de "remover do catálogo" (`m/screens/ProductDetailScreen.js:65`). `DELETE /{id}` é exclusão física; com histórico viola FK e hoje responde 500 (sem tratamento) → novo: 409 `PRODUTO_COM_HISTORICO` e sugere arquivar. Lotes sem movimentação seriam apagados junto (cascata JPA); como toda entrada cria movimentação, na prática só produtos sem estoque nenhum são apagáveis.
  - Filtros `/api/produtos/filtrar/*` (14 variantes por tipo/linha/fragrância/marca, exatos ou "contém", `ProdutoController.java:196-392`) **não são usados por nenhum cliente**; não filtram por ativo. **[DECISÃO]** substituídos por query params em `GET /produtos`.
- **Linha**: `GET /linhas?marcaId` só ativas (`LinhaController.java:25-33`); `POST` exige `marca.id` existente, não checa duplicata (viola `UNIQUE(marca_id,nome)` → 500 hoje; novo 409). Não há editar/apagar linha.
- **Marca**: `GET /marcas` só ativas (`MarcaController.java:38-41`); `POST` → 409 se o nome já existe (`:50-56`).
  - `DELETE /marcas/{id}` (`:66-88`): tenta exclusão física (cascata marca→linhas→produtos→lotes); se violar FK (movimentação, `pedido_itens`, **ou `revistas.marca_id`**) arquiva a árvore inteira (`is_active=false` em produtos, linhas e marca) e responde `{status:'archived'}`, senão `{status:'deleted'}`. Consequência: marca com revista nunca é apagada, e arquivada **esconde** suas revistas (`RevistaRepository.java:findAllActive`, `m.active = true`).
  - `PUT /marcas/{id}/resync-archive` (`:98-121`) existia só para corrigir resíduo da sessão Hibernate; devolve `{fixedLinhas, fixedProdutos}`. Novo: mesma assinatura, idempotente, aplicando o arquivamento em lote.
  - **Novo:** decisão determinística no serviço — se nenhum produto da marca tem movimentação/pedido_itens e a marca não tem revista → apaga fisicamente; senão arquiva a árvore.
- **Cliente** (`ClienteController.java`): `GET ?search` (contém, sem caixa, em `nome`; devolve inativos também), `GET /{id}`, `POST` (só `nome` obrigatório), `PUT` (nome, email, telefone, endereco, active). Sem exclusão.

### 2.10 Agendamentos (Cron Triggers, UTC)

| Quando (Brasília, UTC−3 sem horário de verão) | Cron UTC | Faz |
|---|---|---|
| 07:00 diário | `0 10 * * *` | `processarVencimentos` → `verificarEstoqueCritico` → `verificarVencimentos` → marcar PENDENTE novas como PROCESSADO (2.5/2.6) |
| 07:30 diário | `30 10 * * *` | envio do e-mail (2.6) |
| 03:00 diário | `0 6 * * *` | limpeza: `sessoes` expiradas, `tentativas_login` > 15 min, `mutacoes_processadas` > 30 dias |

Antigo rodava 07:00/07:30 **no fuso do servidor** (provavelmente UTC → 04:00/04:30 em Brasília) (R-05).

### 2.11 Revistas (upload de PDF → páginas)

Antigo (`RevistaController.java`, `RevistaService.java`):
- `POST /api/revistas` multipart (`marcaId`, `titulo`, `arquivo`): título aparado, 1..150 caracteres senão 400 "Informe o nome da revista (até 150 caracteres)" (`:81-84`); marca precisa existir **e estar ativa** senão 400 "Marca não encontrada" (`:85-86`); limite de upload 60 MB (`application.properties:65-66`).
- Conversão (PDFBox): 0 páginas → 400 "O PDF não tem páginas"; > **200** páginas → 400 "O PDF tem mais de 200 páginas" (`RevistaService.java:38, 51-52`); PDF ilegível → 400 "Não foi possível ler o PDF" (`:70-72`). Cada página vira **JPEG qualidade 0,8**, **1000 px de largura**, altura máxima **3000 px** (escala = `min(1000/w, 3000/h)`, considera `CropBox` e rotação) (`:35-39, 81-88`); a **capa** é a página 1 em 360 px de largura, guardada como `numero = 0` (`:60-63`, `RevistaPagina.java:13`). Falha no meio → apaga a revista e as páginas já salvas (`:65-68`) (atomicidade).
- Leitura: `GET /revistas` (qualquer usuário logado) → `RevistaResumo {id, titulo, marcaId, marcaNome, totalPaginas, createdAt}` ordenado por nome da marca e título, só marcas ativas (`RevistaController.java:34-39, 53-56`); `GET /revistas/{id}/capa` e `/{id}/paginas/{n}` (n ≥ 1, senão 404) → `image/jpeg` com `Cache-Control: private, max-age=30 dias` (`:58-75`; "uma página nunca muda: novo upload ganha novo id"). `DELETE /revistas/{id}` apaga páginas e revista; 404 se não existe (`:99-104`). Upload/exclusão só ADMIN/MANAGER; o app só lê (`m/services/api.js:182`, PRODUCT.md:34).
- **Limite do Worker (R-15):** não há PDFBox no Worker e CPU/memória não comportam renderizar PDF de 20–50 MB. **[DECISÃO]** renderização **no navegador do painel web** (pdf.js + canvas → `toBlob('image/jpeg', 0.8)`, largura 1000, altura ≤ 3000, capa 360), com as mesmas regras (≤ 200 páginas, ≤ 60 MB). Fluxo: `POST /revistas` (cria registro `PROCESSANDO`, devolve `id`) → `PUT /revistas/{id}/paginas/{n}` (corpo = JPEG; grava no R2) para n = 0..N → `POST /revistas/{id}/finalizar` (confere que existem 0..N, marca `PRONTA`). Revista `PROCESSANDO` não aparece na lista e é apagada pelo cron de limpeza após 24 h (equivale ao rollback antigo).

### 2.12 Datas, fusos e "hoje"

- Antigo: `LocalDate.now()`/`LocalDateTime.now()` no fuso da JVM (UTC no contêiner); datas de validade são só data. JSON sai como `LocalDateTime` sem fuso (`"2026-12-17T13:04:05"`), e os clientes parseiam como horário local.
- **[DECISÃO]** "hoje" = data em `America/Sao_Paulo` (UTC−3 fixo desde 2019). Todos os timestamps no JSON saem em UTC com `Z`. Comparações de validade são por data (`YYYY-MM-DD`) contra "hoje" em São Paulo. Em `historico`, `dataFim` inclusivo vira `data_movimentacao < dataFim + 1 dia` (o antigo usava `23:59:59`, perdendo o último segundo, `InventoryController.java:283`); `dataInicio` = início do dia em São Paulo convertido para UTC.

### 2.13 Movimentações: consultas

- `GET /estoque/movimentacoes?dias=30&tipo=SAIDA` (`InventoryController.java:223-236`): janela `[agora − dias, agora]`, só do `tipo`, **descarta movimentações de produtos inativos** (gráfico "o que vende agora"). Os clientes pedem ENTRADA e SAIDA e agrupam no cliente (`m/utils/movimentacoes.js:12-29`: passo diário ≤ 14 dias, semanal ≤ 90, mensal acima; períodos 7/30/365).
- `GET /estoque/movimentacoes/historico` (`:254-291`): filtros opcionais `produtoId, usuarioId, tipo, motivo, dataInicio, dataFim`; mais recentes primeiro; `page` ≥ 0 (padrão 0), `size` 1..100 (padrão 20); inclui produtos inativos (livro-razão completo).

### 2.14 Usuários, cadastro e papéis

- `POST /auth/register` (`AuthController.java:154-176`): público; `username`/`email` já usados (sem diferenciar caixa) → 400 "Usuário já existe" / "E-mail já cadastrado"; senha < **8** caracteres → 400 "A senha deve ter pelo menos 8 caracteres."; papel **sempre OPERATOR**, `is_active=false` — admin precisa aprovar; resposta 201 `{message:"Conta criada. Aguarde um administrador liberar seu acesso."}`. Os clientes mandam a senha em texto no campo `passwordHash` (`m/screens/LoginScreen.js:79`, `w/pages/LoginPage.jsx:69`). Sem validação de formato de e-mail.
- Admin (`UsuarioController.java`): listar todos; `activate`/`deactivate` (só `is_active`; sessões existentes do antigo continuavam valendo); `PUT /{id}/role {role}` — **não pode mudar o próprio papel** (400 "Não é possível alterar seu próprio papel.", `:66-78`), único caminho para criar um 2º ADMIN; `DELETE /{id}` rejeita cadastro pendente com exclusão física, 409 se houver histórico (FK) (`:86-97`). Nada impede desativar a si mesmo nem o último ADMIN (R-16b) — **[DECISÃO]** bloquear ambos.
- Não existe troca/redefinição de senha no antigo. **[DECISÃO]** adicionar `PUT /auth/senha` (própria) e `PUT /usuarios/{id}/senha` (ADMIN define nova).
- Perfis (`Usuario.java:123-125`): ADMIN, OPERATOR, MANAGER, AUDITOR.

### 2.15 Tentativas de login e limite de requisições

- **Bloqueio por tentativas** (`LoginAttemptService`): chave = `lower(trim(username)) | ip` (`:35-37`); após **5** falhas (`:18`) a chave fica bloqueada por **15 min** contando da última falha (`:19, 39-47`); falha adicional dentro da janela soma, após 15 min sem falhar recomeça em 1 (`:54-55`); sucesso apaga o registro (`:58-60`). Bloqueado → **429** `{message:"Muitas tentativas. Tente novamente em alguns minutos."}` (`AuthController.java:71-75`), verificado **antes** de checar a senha. Em memória, perde-se a cada deploy.
- **Limite por IP** (`RateLimitFilter`): janela fixa de **60 s** (`:26`); geral **300/min** por IP em toda a API e **10/min** em `POST /api/auth/login` (`application.properties:25-26`, `RateLimitFilter.java:51-52`); excedeu → **429** + `Retry-After` (segundos até reiniciar a janela) + `{message:"Muitas requisições. Tente novamente em instantes."}` (`:53-58`); roda antes da autenticação e depois do CORS (`SecurityConfig.java:142`). IP = primeiro valor de `X-Forwarded-For`, senão o remoto (`AuditLogFilter.java:92-98`) — falsificável (R-18).
- **Novo:** `tentativas_login` no D1 (mesmas constantes) e Rate Limiting binding do Workers (`limit=300, period=60` geral; `limit=10, period=60` login), chave `CF-Connecting-IP`.

### 2.16 Auditoria

- `AuditLogFilter` (`AuditLogFilter.java:33-72`) grava **depois** da resposta uma linha em `audit_logs` para qualquer método em: `/api/auth/login`, `/api/estoque*`, `/api/produtos*`, `/api/usuarios*` — `endpoint` (path sem query), `method`, `ip_address`, `user_agent`, `access_time`, `usuario_id` (nulo se anônimo/login falho, `:80-87`). Não grava status HTTP, nem o username tentado, nem o corpo. Inclui GET (volume alto). Não há endpoint de leitura. No Postgres o papel do app só tem SELECT/INSERT (`harden.mjs:24, 55`).
- **Novo:** mesmos caminhos e colunas + `status_code`; gravação via `ctx.waitUntil` (não atrasa a resposta). **[DECISÃO]** para reduzir escritas no D1, GET em `/api/estoque*` e `/api/produtos*` ficam fora (só métodos que alteram + login); o dono pode reativar (9). Sem endpoint de leitura (consulta via `wrangler d1`); `audit_logs` sem `UPDATE`/`DELETE` no código.

---

## 3. Matriz de permissões

Fonte do antigo: `SecurityConfig.java:92-114` (regras por caminho; sem `@PreAuthorize` em lugar nenhum). Legenda: **sim** / **não** / **público** (sem login). `*` = diferente do antigo (justificativa na coluna Nota).

| Ação | ADMIN | MANAGER | OPERATOR | AUDITOR | Nota |
|---|---|---|---|---|---|
| Login, logout, registrar-se | público | público | público | público | `SecurityConfig.java:97` |
| Ver o próprio perfil (`/auth/profile`) | sim | sim | sim | sim | `:96` |
| Trocar a própria senha | sim* | sim* | sim* | sim* | novo |
| Listar/ver produtos, marcas, linhas | sim | sim | sim* | não | antigo: OPERATOR levava 403 (`:101`) apesar de o app precisar disso para entrada/saída/pedido; PRODUCT.md:12 diz que operador movimenta estoque e pedidos. **Decisão D-1** |
| Consultar produto por SKU e margem de lucro | sim* | sim* | sim* | não* | antigo: **público sem login** (`:94`); novo exige login |
| `margem-saudavel`, `categoria-margem` | sim | sim | sim* | não | antigo ADMIN/MANAGER (`:101`) |
| Criar/editar/arquivar/restaurar/excluir produto | sim | sim | não | não | `:101` |
| Criar marca/linha; excluir/arquivar marca | sim | sim | não | não | `:101` |
| Entrada de estoque (romaneio) | sim | sim | sim | não | `:100` |
| Saída FIFO/FEFO | sim | sim | sim | não | `:100` |
| Ver lotes, disponibilidade, resumo, movimentações, histórico | sim | sim | sim | **sim (só GET)** | **Decisão D-2 revista (2026-12-18)**: AUDITOR lê marcas, linhas, produtos, lotes, saldos, pedidos, movimentações e revistas; nunca escreve; sem usuários, clientes, auditoria interna. |
| Processar vencimentos (manual) | sim | sim | sim | não | `:100` |
| Criar/ver/listar pedidos; confirmar; cancelar; avançar status | sim | sim | sim | não | `:107` |
| Listar/criar/editar clientes | sim | sim | sim | não | `:107` |
| Ver revistas (lista, capa, páginas) | sim | sim | sim | sim | `:103` (qualquer logado) |
| Enviar/excluir revista | sim | sim | não | não | `:104` |
| Ver/marcar lida/excluir notificações | sim | sim | não | sim | `:105` |
| Receber e-mail diário | sim | sim | não | sim | `EmailService.java:71-72` |
| Listar usuários; aprovar, desativar, rejeitar; mudar papel; redefinir senha | sim | não | não | não | `:110` |
| Lista de nomes de operadores para o filtro do histórico (`GET /usuarios/nomes`) | sim* | sim* | sim* | não | antigo: telas chamavam `GET /usuarios` (ADMIN-only) e, para outros papéis, o 403 caía em lista vazia (`m/screens/HistoryScreen.js:49`, `w/pages/ReportsPage.jsx:137`) |
| Ler `audit_logs` | — | — | — | — | sem endpoint no antigo e no novo |

Regras adicionais: papel sempre lido do banco a cada requisição (sessão não carrega papel); conta `is_active=0` perde acesso imediatamente (antigo: só impedia novo login); ADMIN não altera o próprio papel nem se desativa (2.14).

---

## 4. API REST do novo backend

Base `/api` (mesma origem do painel web via Worker; o app aponta para o domínio do Worker). Mantidos os caminhos usados pelos clientes (`m/services/api.js`, `w/services/api.js`). JSON camelCase. Autenticação: cookie `estoque_sid` (web) ou `Authorization: Bearer <token>` (app). Exceto onde dito, 401 sem sessão, 403 sem papel.

### 4.1 Convenções

- **Dinheiro**: inteiro em centavos, campos `...Centavos` (rename em relação ao antigo, que mandava `precoCusto: 59.9`). Clientes formatam com `money(c/100)` (`m/utils/money.js`).
- **Datas**: `dataValidade`/`dataFabricacao` = `"YYYY-MM-DD"`; timestamps = ISO UTC com `Z`.
- **Erros**: `{ "message": string, "codigo": string, "detalhes"?: any }` (o antigo usava só `{message}`; os clientes leem `message`: `m/services/api.js:57-58`, `w/services/request.js:15`). Códigos HTTP: 400 validação, 401 sem sessão, 403 papel, 404, 409 conflito de regra (estoque insuficiente, SKU duplicado, transição inválida), 422 `Idempotency-Key` reutilizada com corpo diferente, 429 + `Retry-After`.
- **Idempotência**: todo método não-GET aceita `Idempotency-Key: <uuid>` (seção 5). Resposta repetida leva `Idempotency-Replayed: true`.
- **Paginação** (`PageResponse<T>`): `{content:T[], number, size, totalElements, totalPages, first, last}`.

### 4.2 Tipos comuns

```ts
type Role = 'ADMIN'|'MANAGER'|'OPERATOR'|'AUDITOR';
type UsuarioResumo = { id:number; username:string; fullName:string };            // antigo vazava e-mail e campos de lockout
type MarcaRef  = { id:number; nome:string };
type Marca     = MarcaRef & { descricao:string|null; logoUrl:string|null; active:boolean; createdAt:string; updatedAt:string };
type LinhaRef  = { id:number; nome:string; active:boolean; marca:MarcaRef };      // m/utils/stock.js:54 lê produto.linha.marca.nome
type Produto = {
  id:number; sku:string; nome:string; descricao:string|null; barcodeEan13:string|null; barcodeUpc:string|null;
  alturaCm:number|null; larguraCm:number|null; profundidadeCm:number|null; pesoGramas:number|null;
  precoCustoCentavos:number; precoVendaCentavos:number; tipoProduto:string|null; fragrancia:string|null;
  estoqueMinimo:number; estoqueMaximo:number; active:boolean; createdAt:string; updatedAt:string;
  linha: LinhaRef;
  // calculados (2.2, 2.7):
  quantidadeTotal:number; valorTotalEstoqueCentavos:number; quantidadeVencida:number; quantidadeVencendoProximos30Dias:number;
  margemLucroPercentual:number; categoriaMargem:'Baixa'|'Média'|'Alta';
};
type Lote = { id:number; produtoId:number; produto?:{id:number;sku:string;nome:string}; numeroLote:string; quantidade:number;
  unidadeMedida:'UNIDADE'|'CAIXA'|'FRASCO'|'ML'|'L'|'G'|'KG'; dataFabricacao:string|null; dataValidade:string;
  precoCustoLoteCentavos:number|null; fornecedorId:number|null; localizacaoArquivo:string|null;
  status:'ATIVO'|'VENCIDO'|'RESERVADO'|'BLOQUEADO'; criadoPor:UsuarioResumo; criadoEm:string; atualizadoEm:string };
type Movimentacao = { id:number; tipo:'ENTRADA'|'SAIDA'; quantidade:number; estrategia:'FIFO'|'FEFO'|'LIFO'|'MANUAL'|null;
  motivo:Motivo|null; dataMovimentacao:string; ocorridoEm:string|null; usuario:UsuarioResumo|null;
  produto:{ id:number; sku:string; nome:string; active:boolean; linha:{id:number;nome:string;marca:MarcaRef} } };   // HistoryScreen lê item.produto?.nome, item.usuario?.username
type Motivo = 'COMPRA_RECEBIDA'|'ESTOQUE_INICIAL'|'VENDA'|'DEVOLUCAO'|'DANIFICADO'|'VENCIDO'|'PERDA'|'CORRECAO_CONTAGEM'|'OUTRO';
type Cliente = { id:number; nome:string; email:string|null; telefone:string|null; endereco:string|null; active:boolean; createdAt:string; updatedAt:string };
type PedidoItem = { id:number; produto:Pick<Produto,'id'|'sku'|'nome'>; quantidade:number; precoUnitarioCentavos:number };
type Pedido = { id:number; cliente:Cliente; status:'PENDENTE'|'CONFIRMADO'|'ENVIADO'|'ENTREGUE'|'CANCELADO'; itens:PedidoItem[];
  valorTotalCentavos:number; observacoes:string|null; criadoPor:UsuarioResumo|null; dataCriacao:string; dataAtualizacao:string|null };
type Notificacao = { id:number; tipo:'ESTOQUE_CRITICO'|'VENCIMENTO_PROXIMO'|'VENCIDO'; titulo:string; mensagem:string|null;
  produtoId:number|null; loteId:number|null; dadosAdicionais:string|null; status:'PENDENTE'|'PROCESSADO'|'ENVIADO'|'FALHOU';
  dataCriacao:string; dataProcessamento:string|null; dataEnvio:string|null };
type RevistaResumo = { id:number; titulo:string; marcaId:number; marcaNome:string; totalPaginas:number; createdAt:string };
```

### 4.3 Autenticação

| Método e caminho | Papel | Requisição | Resposta |
|---|---|---|---|
| `POST /auth/login` | público | `{username, password, rememberMe?:boolean=true}`; cabeçalho `X-Client: app` pede token no corpo | 200 `{authenticated:true, user:string(username), role:Role, message:"Login realizado com sucesso", id, fullName, token?:string, expiresAt}` + `Set-Cookie` (web). 401 `{message:"Usuário ou senha inválidos"}`; 403 `{codigo:'CONTA_PENDENTE'}` (senha certa, conta inativa); 429 (2.15) |
| `POST /auth/logout` | qualquer | — | 200 `{message:"Logout realizado com sucesso"}`; apaga a sessão e o cookie |
| `GET /auth/profile` | logado | — | 200 `{id, username, email, fullName, role, active, createdAt, lastLogin}` |
| `POST /auth/register` | público | `{username, email, fullName, password}` (aceita `passwordHash` como apelido do antigo) | 201 `{message}`; 400 duplicado/senha curta (2.14) |
| `PUT /auth/senha` | logado | `{senhaAtual, novaSenha}` | 204 (novo) |

### 4.4 Produtos, marcas, linhas, clientes

| Método e caminho | Papel (novo) | Requisição | Resposta |
|---|---|---|---|
| `GET /produtos` | ADMIN, MANAGER, OPERATOR | query opcionais: `search`, `marcaId`, `linhaId`, `tipoProduto`, `fragrancia`, `incluirInativos=false` | `Produto[]` (lista completa, ativos) |
| `GET /produtos/{id}` | idem | — | `Produto` (mesmo arquivado) / 404 |
| `GET /produtos/sku/{sku}` | idem (antigo público) | — | `Produto` / 404 |
| `POST /produtos` | ADMIN, MANAGER | `{sku, nome, descricao?, tipoProduto?, fragrancia?, precoCustoCentavos, precoVendaCentavos, estoqueMinimo?=0, estoqueMaximo?=999999, barcodeEan13?, barcodeUpc?, linha:{id}}` (mobile manda `linha:{id}`, `AddEditProductScreen.js:133`; aceita também `linhaId`) | 201 `Produto`; 409 `SKU_DUPLICADO`/`EAN_DUPLICADO` |
| `PUT /produtos/{id}` | ADMIN, MANAGER | mesmos campos, **parciais** | 200 `Produto` |
| `PUT /produtos/{id}/archive` · `/restore` | ADMIN, MANAGER | — | 200 `Produto` |
| `DELETE /produtos/{id}` | ADMIN, MANAGER | — | 204; 409 `PRODUTO_COM_HISTORICO` |
| `GET /produtos/{id}/margem-lucro` | ADMIN, MANAGER, OPERATOR | — | número JSON (ex.: `58.33`) |
| `GET /produtos/{id}/margem-saudavel` | idem | — | `true`/`false` |
| `GET /produtos/{id}/categoria-margem` | idem | — | `"Baixa"`/`"Média"`/`"Alta"` |
| `GET /produtos/filtrar/*` (14 rotas) | — | **removidas** (sem uso; virou query de `GET /produtos`) | — |
| `GET /marcas` | ADMIN, MANAGER, OPERATOR | — | `Marca[]` ativas |
| `GET /marcas/{id}` | idem | — | `Marca` |
| `POST /marcas` | ADMIN, MANAGER | `{nome, descricao?, logoUrl?}` | 201 `Marca`; 409 se nome existe (antigo 200) |
| `DELETE /marcas/{id}` | ADMIN, MANAGER | — | 200 `{status:'deleted'|'archived'}` (2.9) |
| `PUT /marcas/{id}/resync-archive` | ADMIN, MANAGER | — | 200 `{fixedLinhas, fixedProdutos}` |
| `GET /linhas?marcaId=` | ADMIN, MANAGER, OPERATOR | — | `LinhaRef[]` ativas |
| `GET /linhas/{id}` | idem | — | `LinhaRef` |
| `POST /linhas` | ADMIN, MANAGER | `{nome, descricao?, marca:{id}}` (aceita `marcaId`) | 201 `LinhaRef`; 400 marca inexistente; 409 duplicada |
| `GET /clientes?search=` | ADMIN, MANAGER, OPERATOR | — | `Cliente[]` (contém, sem caixa, em `nome`) |
| `GET /clientes/{id}` | idem | — | `Cliente` / 404 |
| `POST /clientes` | idem | `{nome, email?, telefone?, endereco?}` | 201 `Cliente` |
| `PUT /clientes/{id}` | idem | `{nome, email, telefone, endereco, active}` | 200 `Cliente` |

### 4.5 Estoque

O antigo recebia parâmetros na **query string** (`m/services/api.js:197-210`) com `POST` sem corpo; o novo recebe **JSON no corpo** (e continua aceitando a query string durante a transição).

| Método e caminho | Papel | Requisição | Resposta |
|---|---|---|---|
| `POST /estoque/entrada` | ADMIN, MANAGER, OPERATOR | `{produtoId, numeroLote, quantidade, dataValidade, precoCustoCentavos, motivo, fornecedorId?, localizacaoArquivo?, ocorridoEm?}` | 201 `Lote` |
| `POST /estoque/saida/fifo` | idem | `{produtoId, quantidade, motivo, ocorridoEm?}` | 200 `{sucesso:true, mensagem:"Estoque retirado com sucesso usando FIFO", lotesConsumidos:[{loteId,quantidade}]}`; **409** `{sucesso:false, codigo:'ESTOQUE_INSUFICIENTE', mensagem:"Estoque insuficiente", disponivel:number}` (antigo: 200 com `sucesso:false`; clientes novos tratam os dois) |
| `POST /estoque/saida/fefo` | idem | idem | idem com "FEFO" |
| `GET /estoque/disponibilidade/{produtoId}` | idem | — | `{quantidadeTotal, quantidadeDisponivel, quantidadeReservada, quantidadeVencida, quantidadeVencendoProximos30Dias, valorTotalCustoCentavos, valorTotalVendaCentavos}` |
| `GET /estoque/lotes/{produtoId}` | idem | — | `Lote[]` `ATIVO` e `VENCIDO` com saldo > 0 (campo `status`), por `dataValidade` ASC; só `ATIVO` é elegível para saída |
| `POST /estoque/processar-vencimentos` | idem | — | 200 número (lotes marcados VENCIDO) |
| `GET /estoque/resumo` | idem | — | `{totalProdutos, totalLotesAtivos, totalLotesVencidos, valorTotalEstoqueCentavos, lucroPotencialCentavos}` |
| `GET /estoque/movimentacoes?dias=30&tipo=SAIDA` | idem | `dias` default 30; `tipo` default SAIDA | `Movimentacao[]` (produtos ativos) |
| `GET /estoque/movimentacoes/historico` | idem | `produtoId, usuarioId, tipo, motivo, dataInicio, dataFim (AAAA-MM-DD), page=0, size=20 (1..100)` | `PageResponse<Movimentacao>` |
| `POST /sync/mutacoes` | idem | seção 5.4 (lote de mutações) | 200 `{resultados:[…]}` (novo) |

`Idempotency-Key` obrigatório no app para `entrada` e `saida/*`; opcional para os demais.

### 4.6 Pedidos

| Método e caminho | Papel | Requisição | Resposta |
|---|---|---|---|
| `GET /pedidos?clienteId&status&page=0&size=20` | ADMIN, MANAGER, OPERATOR | — | `PageResponse<Pedido>` (mais novo primeiro) |
| `GET /pedidos/{id}` | idem | — | `Pedido` / 404 |
| `POST /pedidos` | idem | `{clienteId, observacoes?, itens:[{produtoId, quantidade}]}` | 201 `Pedido`; 400 `{message}` |
| `PUT /pedidos/{id}/confirmar` | idem | — | 200 `Pedido`; 409 (2.8); 404 (antigo 400) |
| `PUT /pedidos/{id}/cancelar` | idem | — | 200 `Pedido`; 409 |
| `PUT /pedidos/{id}/status` | idem | `{status:'ENVIADO'|'ENTREGUE'}` | 200 `Pedido`; 400/409 |

### 4.7 Revistas

| Método e caminho | Papel | Requisição | Resposta |
|---|---|---|---|
| `GET /revistas` | qualquer logado | — | `RevistaResumo[]` (só `PRONTA`, marcas ativas, ordem marca/título) |
| `GET /revistas/{id}/capa` | qualquer logado | — | `image/jpeg`; `Cache-Control: private, max-age=2592000, immutable`; `ETag` |
| `GET /revistas/{id}/paginas/{n}` | qualquer logado | n ≥ 1 | idem; 404 se n < 1 ou inexistente |
| `POST /revistas` | ADMIN, MANAGER | `{marcaId, titulo, totalPaginas}` (JSON; antigo era multipart com o PDF) | 201 `{id, status:'PROCESSANDO'}`; 400 título/marca/`totalPaginas > 200` |
| `PUT /revistas/{id}/paginas/{n}` | ADMIN, MANAGER | corpo `image/jpeg`, `image/png` ou `image/webp` (n = 0 capa, 1..N) ≤ 1,8 MiB (D1: ~2 MB/linha) | 204; 400 tipo/conteúdo; 413 `PAGINA_GRANDE` |
| `POST /revistas/{id}/finalizar` | ADMIN, MANAGER | — | 200 `RevistaResumo`; 409 se faltam páginas |
| `DELETE /revistas/{id}` | ADMIN, MANAGER | — | 204; apaga as páginas (CASCADE no D1); 404 |

### 4.8 Notificações e usuários

| Método e caminho | Papel | Requisição | Resposta |
|---|---|---|---|
| `GET /notificacoes?status=` | ADMIN, MANAGER, AUDITOR | — | `Notificacao[]` (mais novas primeiro; antigo sem ordem) |
| `PUT /notificacoes/{id}/read` | idem | — | 200 `Notificacao` (status PROCESSADO) |
| `DELETE /notificacoes/{id}` | idem | — | 204 |
| `GET /usuarios` | ADMIN | — | `{id, username, email, fullName, role, active, createdAt, lastLogin}[]` |
| `PUT /usuarios/{id}/activate` · `/deactivate` | ADMIN | — | 200 usuário; deactivate também apaga as sessões dele |
| `PUT /usuarios/{id}/role` | ADMIN | `{role}` | 200 usuário; 400 se for o próprio |
| `PUT /usuarios/{id}/senha` | ADMIN | `{novaSenha}` | 204 (novo) |
| `DELETE /usuarios/{id}` | ADMIN | — | 204; 409 se há histórico |
| `GET /usuarios/nomes` | ADMIN, MANAGER, OPERATOR | — | `UsuarioResumo[]` (ativos) (novo, para o filtro do histórico) |
| `GET /health` | público | — | `{ok:true}` |

---

## 5. Protocolo de sincronização offline

### 5.1 Como o app antigo funciona

- **Decisão de enfileirar** (`m/services/stockMutations.js:5-33`): antes de cada entrada/saída, `NetInfo.fetch()`; offline = `!(isConnected && isInternetReachable !== false)`. Offline → `enqueue(...)` e devolve `{queued:true}` (a tela mostra "será sincronizado"); online → chama a API direto. **Só entrada e saída entram na fila**; produto/cliente/pedido/notificações não (falham com erro). A saída sempre usa FIFO (`:31`).
- **Formato da fila** (`m/services/offlineQueue.js:3-31`, AsyncStorage, chave `offline_queue_v1`, array JSON):
  ```
  { id: "<Date.now()>_<6 chars aleatórios>", type: "ENTRADA"|"SAIDA", status: "pending"|"conflict",
    createdAt: ISO, payload: { …parâmetros do endpoint… }, productSnapshot: {id,nome,sku,quantidadeTotal}, conflictReason?: string }
  ```
  payload ENTRADA: `{produtoId, numeroLote, quantidade, dataValidade, precoCusto, motivo}` (`m/screens/EntradaRomaneioScreen.js:121-129`); SAIDA: `{produtoId, quantidade, motivo}` (`m/screens/InventoryScreen.js:104`). Operações da fila: `enqueue`, `removeFromQueue`, `markConflict(id, reason)`, `markPending(id)` (reenviar manualmente).
- **Quando sincroniza** (`m/services/syncManager.js:76-89`): ao abrir o app e a cada evento do NetInfo "online". Trava `syncing` (um fluxo por vez, `:15, 40`). Processa **em ordem de chegada**, pulando itens em `conflict` (`:44-47`).
- **Resultado por item** (`:47-69`): ENTRADA ok → remove. SAIDA com `sucesso:true` → remove; `sucesso:false` → `conflict` com a mensagem ("Estoque insuficiente"). Exceção "transitória" (`TypeError`, status 401, ou mensagem "Tempo de conexão esgotado") → **interrompe o ciclo** e mantém `pending` (`:28-30, 60-66`). **Qualquer outra exceção** (400, 403, 404, 409, 429, 5xx…) → `conflict` com a mensagem (`:69`).
- **"Bloqueia e pergunta"** (`:32-38`): item em conflito nunca é reenviado nem descartado sozinho; o usuário decide em Ajustes → Sincronização (`m/screens/SettingsScreen.js`): reenviar (`markPending`) ou descartar (`removeFromQueue`).
- **UI otimista** (`m/screens/InventoryScreen.js:90-117`): baixa a quantidade na lista na hora e reverte se o servidor recusar.
- **401** dispara logout central (`m/services/api.js:60-62`); a ação fica `pending` para depois do novo login.
- **Idempotência: nenhuma.** Não existe id de mutação enviado ao servidor. Timeout de 15 s (`m/services/api.js:12, 33-49`) vira "Tempo de conexão esgotado", tratado como transitório → reenvia uma requisição que o servidor **pode já ter processado** → entrada duplicada (lote em dobro) ou saída em dobro (R-02).
- **Conflito entre aparelhos/usuários:** sem versão/ETag; vale a ordem de chegada no servidor; o usuário gravado é o da sessão **no momento do envio** e `data_movimentacao`/`criado_em` = hora do envio (não a hora em que o balcão fez a operação).

### 5.2 Contrato novo (proposto)

1. **`mutationId` gerado no cliente** (UUID v4, via `crypto.randomUUID()`) no instante em que o usuário confirma, guardado na fila e enviado como `Idempotency-Key` (e igual a `id` do item da fila). Reenvio usa **sempre o mesmo** id.
2. **Servidor** (middleware para qualquer não-GET com a chave): 
   - procura `mutacoes_processadas.id`; se existe e `hash_corpo` bate → devolve o `http_status`/`resposta` gravados + `Idempotency-Replayed: true` (**sem reexecutar**); se existe e o corpo é diferente → 422 `IDEMPOTENCY_KEY_REUTILIZADA`;
   - se não existe → executa e grava a linha de `mutacoes_processadas` **no mesmo `db.batch`** dos efeitos (atômico). Corrida entre duas requisições iguais: a segunda viola a PK, aborta o batch, relê e devolve a resposta gravada. O id do recurso criado usa `last_insert_rowid()` dentro do batch.
   - Retenção 30 dias (cron 2.10). Respostas 4xx de regra de negócio (409 estoque insuficiente) **também** são gravadas, para que o reenvio devolva a mesma resposta e o cliente não fique em laço.
3. **Hora do evento:** o cliente envia `ocorridoEm` (ISO UTC do aparelho). Servidor guarda em `movimentacoes_estoque.ocorrido_em` (informativo); `data_movimentacao` e `lotes.criado_em` continuam sendo hora do servidor (preserva o antigo e a ordem FIFO por recebimento registrado). Servidor aceita `ocorridoEm` no máximo 30 dias no passado e não no futuro (senão ignora).
4. **Autoria:** sempre o usuário da sessão que envia. **[DECISÃO]** o app guarda `userId` em cada item e só envia itens do usuário logado; no logout com itens pendentes avisa (evita atribuir a outra pessoa).

### 5.3 Fila v2 (formato) e tratamento de erro

```
QueueItem v2 (chave offline_queue_v2): {
  id: <mutationId uuid>, type: "ENTRADA"|"SAIDA", userId, createdAt, ocorridoEm,
  payload: {…JSON do endpoint, dinheiro em centavos…}, productSnapshot: {id,nome,sku,quantidadeTotal},
  status: "pending"|"sending"|"conflict", attempts: number, nextAttemptAt?: ISO, lastError?: string,
  conflictCode?: "ESTOQUE_INSUFICIENTE"|"PRODUTO_NAO_ENCONTRADO"|"VALIDACAO"|"PERMISSAO", conflictReason?: string }
```
Classificação da resposta (substitui `syncManager.js:47-69`):

| Resposta | Ação |
|---|---|
| 2xx, ou replay (`Idempotency-Replayed`) | remove da fila |
| 409/404/400/422/403 (regra de negócio ou validação) | `conflict` + `conflictCode`/`reason` (continua "bloqueia e pergunta") |
| 401 | pausa a fila; após novo login retoma (igual ao antigo) |
| 408, 429 (respeita `Retry-After`), 5xx, falha de rede, timeout | **permanece `pending`** com backoff exponencial (1 s, 2 s, 4 s … até 5 min) — o antigo marcava 429/5xx como conflito definitivo (R-26) |
- Mantidos: ordem de chegada, um fluxo por vez, disparo ao abrir/ao voltar online, itens em conflito saem do fluxo até o usuário decidir, UI otimista.
- Fila antiga (`offline_queue_v1`) deve estar **vazia antes da virada** (R-26); se o app novo reutilizar o mesmo pacote, migrar itens `pending` atribuindo `mutationId` novo e convertendo `precoCusto` (reais) em centavos.

### 5.4 Envio em lote (opcional, mais barato no rádio)

`POST /api/sync/mutacoes` — corpo `{mutacoes:[{id, tipo:'ENTRADA'|'SAIDA', ocorridoEm, payload}]}` (máx. **20** — ver seção 10, executadas **em ordem**; cada uma com sua transação). Resposta `{resultados:[{id, estado:'APLICADA'|'DUPLICADA'|'CONFLITO'|'ERRO_TRANSITORIO', http, codigo?, mensagem?, recurso?}]}`. Equivale a chamar `entrada`/`saida/fifo` com `Idempotency-Key` = `id`. `ERRO_TRANSITORIO` nunca é gravado como mutação processada.

---

## 6. Autenticação no Worker

### 6.1 Sessão

- **Web:** cookie `__Host-estoque_sid` (em desenvolvimento HTTP: `estoque_sid`), `HttpOnly; Secure; SameSite=Lax; Path=/`, valor = token aleatório de 32 bytes (base64url). **Servidor guarda só SHA-256** do token em `sessoes`. Painel e API na **mesma origem** (Worker serve os assets e `/api/*`) → sem CORS no painel; o app web em outra origem usa o middleware CORS por lista (`CORS_ORIGENS`, Bearer, sem credenciais, preflight 204 sem auth) e sem `SameSite=None` (o antigo precisava, `application.properties:9-14`, com web e API em domínios diferentes). Se o painel ficar em outro domínio: `ALLOWED_ORIGINS` com credenciais (replicando `SecurityConfig.java:193-204`).
- **App:** `POST /auth/login` com `X-Client: app` devolve `token` no corpo (mesmo formato; sessão `canal='app'`); guardado em `expo-secure-store`; enviado como `Authorization: Bearer`. 401 → logout central (mesmo comportamento de `m/services/api.js:60-62`).
- **CSRF:** o antigo desligava (`SecurityConfig.java:83`). Novo: métodos não-GET por cookie exigem `Origin` igual ao host do Worker (ou cabeçalho `X-Requested-With: estoque`); Bearer isento.
- **Expiração e "manter conectado":**
  - `rememberMe=true` (padrão quando o cliente não manda, `AuthController.java:66-69`): sessão persistente, cookie com `Max-Age` 30 dias (antigo: 30 dias, `SecurityConfig.java:173` + `application.properties:20`), renovada no uso (deslizante), teto absoluto 90 dias.
  - `rememberMe=false`: cookie de sessão (sem `Max-Age`) e `expires_at` = 24 h deslizantes. O app e o painel **também** descartam o login salvo na próxima abertura (`m/store/index.js:27`, `w/store/index.js:29` + `sessionStorage`) — mantido nos clientes.
  - Sessões vivem no D1 → **sobrevivem a deploy** (o antigo as perdia a cada redeploy, `application.properties:17-19`; `REMEMBER_ME_KEY` aleatória por boot, `SecurityConfig.java:165-170`). Sem segredo de cookie a rotacionar.
  - Cada requisição relê `usuarios` (papel e `is_active`); desativar ou mudar papel vale na hora.
- **Login** (ordem): (1) Rate Limiting binding por IP (10/min); (2) `tentativas_login` bloqueada → 429; (3) busca usuário (sem caixa); **sempre** executa uma verificação de hash (contra hash fictício se o usuário não existe) para não vazar existência por tempo; (4) senha errada → registra falha, 401 genérico; (5) senha certa mas `is_active=0` → 403 `CONTA_PENDENTE` (só depois de provar a senha); (6) sucesso → apaga a falha, atualiza `last_login`, cria sessão, regrava hash se parâmetros antigos.

### 6.2 Hash de senha (WebCrypto)

- **PBKDF2-HMAC-SHA256** via `crypto.subtle.deriveBits`, **100.000 iterações** (máximo aceito pelo runtime do Workers; 600 mil recomendado pela OWASP não roda), salt aleatório 16 bytes, saída 32 bytes. Formato: `pbkdf2$sha256$100000$<salt b64>$<hash b64>`. Comparação em tempo constante (`crypto.subtle.timingSafeEqual`). Parâmetros no próprio hash → `needsRehash` migra quando mudarem.
  O limite de iterações do Workers deve ser confirmado na hora de implementar (documentação da Cloudflare); se mudar, só o valor muda. Compensação por iterações baixas: tamanho mínimo 8 já existente (`AuthController.java:34`) **[DECISÃO]** subir para 10 no cadastro, e bloqueio por tentativas (2.15).
- **Hashes legados do Spring** (`BCryptPasswordEncoder`, prefixo `$2a$`/`$2b$`, `SecurityConfig.java:159-161`; admin criado com custo 12, `create-admin.mjs:28`): não verificáveis por WebCrypto. Duas opções **[DECISÃO D-4]**: (a) importar como `bcrypt$<hash>` e validar uma vez com `bcryptjs` no 1º login, regravando em PBKDF2 (custa ~100–300 ms de CPU por login legado → exige plano pago do Workers); (b) **recomendado**: importar usuários sem senha utilizável e o ADMIN define senha nova de cada um (`PUT /usuarios/{id}/senha`) — equipe pequena, nenhum hash bcrypt entra no Worker.
- Primeiro ADMIN: script de linha de comando que lê usuário/e-mail/senha do **ambiente** (não de argumento) e exige 12+ caracteres com minúscula, maiúscula, dígito e símbolo (`create-admin.mjs:15-19`); nenhuma credencial padrão (o `schema.sql:129-132` tinha `admin123` — **não** importar esses usuários de teste).

### 6.3 Segredos e configuração (Worker)

`wrangler secret`: chave do provedor de e-mail. `vars`: `TZ_NEGOCIO=America/Sao_Paulo`, `ALLOWED_ORIGINS` (se aplicável), limites. Bindings: `DB` (D1), `REVISTAS` (R2), `RL_GERAL`, `RL_LOGIN` (Rate Limiting). Não há `REMEMBER_ME_KEY`.

---

## 7. Migração de dados

### 7.1 Estado conhecido

- O catálogo real (~290 produtos, marcas, linhas) **só existe no banco de produção** (MySQL no Railway segundo o briefing; PRODUCT.md:25 também cita esquema Postgres/Supabase "preparado"). O repositório só tem o esquema, 6 produtos de teste (`schema.sql:151-157`) e as ferramentas de cópia MySQL→Postgres (`migrate-data.mjs`, que lê todas as tabelas em ordem de FK e preserva ids).
- Segundo PRODUCT.md:48 **não há** estoque real, pedidos reais nem fotos; logo, na prática migram: `marcas`, `linhas`, `produtos`, `usuarios` e talvez `fornecedores`, `clientes`, `revistas`.
- Nada aqui conecta em banco nenhum; o plano abaixo é para executar depois que o dono entregar o material.

### 7.2 O que o dono precisa entregar

Preferência 1 (sem entregar senha a ninguém): o dono roda **um comando de exportação** (que eu forneço depois) na própria máquina, com as credenciais dele, e entrega só os arquivos:
- `.sql` de dados (`mysqldump --no-create-info --complete-insert --skip-extended-insert --hex-blob --default-character-set=utf8mb4`) **ou** CSV UTF-8 por tabela, das tabelas: `usuarios`, `marcas`, `linhas`, `produtos`, `fornecedores`, `clientes`, `lotes`, `movimentacoes_estoque`, `pedidos`, `pedido_itens`, `notificacoes`, `revistas`. `audit_logs`: opcional (sugestão: não migrar; começar vazio). `revista_paginas`: **não exportar**; o dono reenvia os PDFs pelo painel novo (alternativa abaixo).
- Confirmar qual banco é a fonte (MySQL Railway ou Postgres Supabase) e a data/hora do corte.
Preferência 2 (só se necessário): usuário MySQL **somente leitura** + endereço público do Railway, criado só para o export e removido logo depois. Nunca enviar `DB_PASSWORD`/`.env` por chat.
Para o ambiente novo (o dono faz o login na Cloudflare ou cria token): conta Cloudflare; domínio/subdomínio do painel; permissão para criar Worker, D1 e R2 (token com esses escopos, ou `wrangler login` feito por ele); domínio para e-mail (DNS: SPF/DKIM) e provedor de e-mail escolhido (9).

### 7.3 Passos

1. **Congelar o antigo** (dono para de lançar; fila offline dos celulares drenada — `Configurações > Sincronização` sem pendências). Anotar a hora do corte.
2. **Exportar** (7.2) e guardar os arquivos em pasta privada fora do repositório.
3. **Transformar** (script Node, sem rede): 
   - dinheiro → centavos por parse de string (`"59.90"` → `5990`; rejeitar mais de 2 casas);
   - `TIMESTAMP` → ISO UTC com `Z` (valores sem fuso tratados como UTC); `DATE` mantido;
   - booleano → 0/1; `''` em `barcode_*` → `NULL`;
   - dropar `margem_lucro_percentual`, `failed_login_attempts`, `locked_until`;
   - `usuarios.password_hash`: conforme D-4 (descartar ou prefixar `bcrypt$`); papéis validados contra o `CHECK`; **excluir** usuários de teste do `schema.sql` (`admin`, `operador1`, `gerente1`, senha conhecida `admin123`) se existirem;
   - violações de unicidade com caixa diferente (usuário/e-mail) → relatório para decisão manual.
4. **Gerar SQL** `INSERT` na ordem pai→filho: `usuarios, marcas, linhas, fornecedores, produtos, clientes, lotes, pedidos, pedido_itens, movimentacoes_estoque, revistas, notificacoes`; ids preservados; depois `UPDATE sqlite_sequence` com o máximo de cada tabela. Executar com `wrangler d1 execute <db> --remote --file=...` em **banco de teste primeiro**, depois no de produção.
5. **Conferir** (relatório comparando origem e destino): contagem por tabela; `Σ preco_venda`/`Σ preco_custo` de produtos em centavos; contagem de SKUs únicos; `PRAGMA foreign_key_check` vazio; amostra de 20 produtos lado a lado (SKU, nome, marca/linha, preços, mínimo); se houver lotes: `Σ quantidade` por status.
6. **Revistas:** (a) recomendado — o dono sobe os PDFs originais pelo painel novo (renderização no navegador, 2.11) e os registros antigos `revistas` não são importados; ou (b) exportar `revista_paginas.imagem` (bytea) para arquivos JPEG e enviar para o R2 nas chaves `revistas/{id}/p/{n}.jpg`/`capa.jpg` (mais trabalho e dados pesados).
7. **Virada:** publicar o Worker, criar o primeiro ADMIN com o script, apontar painel e app para o novo domínio (`BASE_URL` do app estava fixo no Railway, `m/services/api.js:6`), teste de fumaça (login, listar produtos, entrada, saída, pedido, revista, e-mail de teste).
8. **Reversão:** manter o Railway/MySQL antigo desligado para escrita, mas intacto, por 30 dias.

---

## 8. Lista de riscos (o que pode mudar em silêncio na reescrita)

Cada item: **o que acontecia → o que a reescrita faz → o que fazer**.

| # | Risco | Detalhe |
|---|---|---|
| R-01 | **Saída com estoque insuficiente drena lotes sem registrar** | Antigo: zera/abate lotes e responde `sucesso:false` com commit (`InventoryService.java:154-180`). Novo: tudo-ou-nada com 409. Teste obrigatório: saída 10 com 7 disponíveis não pode alterar nada. |
| R-02 | **Sem idempotência** | Timeout de 15 s + reenvio duplica lote/saída (5.1). Novo: `Idempotency-Key` + `CHECK(quantidade>0)`. O antigo aceitava `quantidade ≤ 0`/negativa no servidor. |
| R-03 | **Vencimento nunca foi automático** | Lote ATIVO com data passada continuava contando em `quantidadeTotal`, saindo na FIFO e na venda de pedido, até alguém chamar o endpoint (ninguém chamava). Novo: cron diário → números de estoque **caem** na manhã seguinte à virada (lote "vencido hoje" some). Avisar o dono. |
| R-04 | **E-mail diário nunca chegava** | Pipeline PENDENTE→PROCESSADO inexistente + SMTP placeholder. Novo envia de verdade: o primeiro dia pode trazer uma enxurrada de notificações. Definir provedor/remetente (9). |
| R-05 | **Fuso horário** | Antigo: "hoje" e crons em UTC. Novo: São Paulo. Muda: virada do dia do vencimento, horários 07:00/07:30 (antes 04:00/04:30 locais), bucket diário dos gráficos (cliente agrupa no fuso do aparelho, `m/utils/movimentacoes.js:4-8`), `dataFim`. Timestamps antigos importados como UTC. |
| R-06 | **Dinheiro em centavos** | Contrato muda (`59.9` → `5990`): clientes novos precisam converter; ver `m/utils/money.js` e formulários (`Number(form.precoCusto)`). Total do pedido = Σ inteiros (sem arredondamento). Preço do item = foto no ato da criação (mantido). Importação por string, nunca `float`. |
| R-07 | **Margem nula no Postgres / por 0** | Produção no Postgres teria `margemLucroPercentual = null` (coluna nunca gravada); a web mostrava `0.00%`. No MySQL era gerada (divisão por 0 → NULL). Novo calcula sempre, venda 0 → 0. |
| R-07b | **Duas escalas de margem** | Backend (Baixa <20 / Média 20–40 / Alta >40) ≠ web (Baixa <15 / Regular / Boa ≥30 / Excelente ≥50). "Saudável" ≥ 30 é igual nos dois. Dono decide (9). |
| R-08 | **OPERATOR não conseguia listar produtos** | `SecurityConfig.java:101` barra OPERATOR em `/api/produtos`, `/marcas`, `/linhas`, mas o app depende deles (Estoque, entrada, pedido). Provavelmente só ADMIN/MANAGER usavam. Novo libera leitura para OPERATOR (D-1). |
| R-09 | **Endpoints públicos** | `GET /produtos/sku/**` e `/{id}/margem-lucro` abertos sem login (`SecurityConfig.java:94`) expõem custo/venda por SKU. Novo exige login; qualquer integração externa que dependia disso quebra (não há cliente conhecido). |
| R-10 | **PUT de produto reativa e zera campos** | Ver 2.9. Novo é parcial. Barcodes/dimensões passam a ser editáveis. |
| R-11 | **Exclusões** | `DELETE` de produto/linha duplicada hoje dá 500; novo 409 com mensagem. Marca com revista nunca é apagada; arquivar marca esconde suas revistas — manter, e avisar na UI. |
| R-12 | **Fronteiras de data inconsistentes** | `isExpired`: `< hoje`; job e notificação: `<= hoje`; "vencendo em 30 dias": `Lote` usa `< hoje+30`, notificação usa `<= hoje+30`. Novo: padronizar nas funções de 2.3/2.5; os números do painel e as notificações podem diferir em 1 dia do que o dono viu antes. |
| R-13 | **Lotes esgotados geram alerta de vencimento** | Esgotado vira `BLOQUEADO` e depois `VENCIDO`; entra nas notificações. Novo: só `quantidade > 0`. |
| R-14 | **Notificação repetida todo dia** | Dedupe só contra PENDENTE. Novo: janela de 7 dias. Sem isso a caixa lota. |
| R-15 | **Revista: renderização no navegador** | Qualidade/tamanho podem diferir do PDFBox; navegadores móveis fracos podem falhar em PDF de 50 MB/200 páginas → upload só pelo painel em computador (já era o caso, PRODUCT.md:34). Revista `PROCESSANDO` abandonada é limpa em 24 h. Custo R2 de 200 páginas × ~200 KB por revista. |
| R-16 | **Senhas** | bcrypt não roda em WebCrypto; PBKDF2 limitado a 100 mil iterações (menor custo que bcrypt 10/12) → compensações em 6.2; usuários podem precisar de senha nova. Antigo não tinha troca de senha; novo adiciona. |
| R-16b | **Admin se desativa / último ADMIN** | Antigo permitia; novo bloqueia. |
| R-17 | **Sessões** | Antes: em memória, todo redeploy deslogava todos (e o cookie "manter conectado" mudava de chave a cada boot sem `REMEMBER_ME_KEY`). Novo: persistem; logout/desativação revogam. "Não manter conectado" agora também expira no servidor (24 h). |
| R-18 | **Rate limit e bloqueio** | Antes: contador em memória por instância e IP de `X-Forwarded-For` (falsificável); bloqueio por usuário+IP permite trancar a conta de outra pessoa a partir do próprio IP dela só se atacante usar o mesmo IP — baixo risco. Novo: IP do `CF-Connecting-IP`, bloqueio no D1, binding aproximado (por data center, janela 60 s). |
| R-19 | **Auditoria** | Antes logava todo GET em `/estoque`, `/produtos`, `/usuarios`; novo por padrão só gravações + login (reduz escritas no D1). Sem leitura pela API. Falha de login continua sem username. |
| R-20 | **Formato do JSON** | Datas antes sem fuso, agora UTC `Z`; `Usuario` embutido deixa de vazar e-mail/lockout; objetos aninhados mais enxutos (clientes só leem `produto.linha.marca.nome`, `item.usuario.username`, `item.produto.nome`, `p.quantidadeTotal`, `p.estoqueMinimo`, `p.precoVenda`); `active` continua o nome do booleano (não `isActive`). |
| R-21 | **Motivos sem validação** | Antes servidor aceitava motivo de saída em entrada e vice-versa; novo valida por tipo. Importar histórico antigo não passa por essa validação. |
| R-22 | **Concorrência no D1** | Sem transação interativa nem `FOR UPDATE`: implementar com `batch` + guardas (2.1). Confirmar pedido e saídas simultâneas são o cenário de teste. |
| R-23 | **CPU do Worker** | PBKDF2 100 mil iterações por login é nativo (rápido), mas bcryptjs não; JSON da lista de ~290 produtos com agregados deve vir de **uma** query agregada. |
| R-24 | **`historico.dataFim`** | Antes `23:59:59`; novo `< dia seguinte` (inclui o último segundo). |
| R-25 | **Resumo** | `totalProdutos` contava inativos; custo nulo derrubava o resumo (NPE). Novo conta só ativos e trata nulo como 0 → números do painel mudam. |
| R-26 | **Fila offline: 429/5xx viravam conflito definitivo e 401 não trocava usuário** | Novo faz backoff. Fila antiga `offline_queue_v1` precisa estar vazia na virada (itens com preço em reais e sem `mutationId`). |
| R-27 | **Paginação** | Só `pedidos` e `historico` são paginados (`PageResponse`); `produtos`, `clientes`, `marcas`, `notificacoes`, `usuarios` devolvem lista inteira — manter (os clientes filtram/ordenam localmente). Notificações sem limite crescem sem fim; novo ordena e aceita `?limit`. |
| R-28 | **Fornecedor sem CRUD** | Tabela só existe para FK; nenhum cliente envia `fornecedorId`. Migrar linhas; não criar tela. |
| R-29 | **Pedido pode ser criado sem saldo** | Só a confirmação falha (409 "Estoque insuficiente para: X"). Mantido de propósito; sem reserva de estoque (status `RESERVADO` de lote nunca é gravado pelo código). |
| R-30 | **Atribuição de autoria na fila** | Antes: usuário logado no envio; novo: item preso ao `userId` (5.2). |
| R-31 | **Estoque máximo sem efeito** | Campo existe e nenhuma regra o usa; não inventar alerta de excesso. |
| R-32 | **LIFO/filtros removidos** | Rotas sem cliente: `saida/lifo` (nunca existiu como endpoint) e `/produtos/filtrar/*`. Se alguma automação externa as usava, quebra. |

---

## 9. Decisões pendentes do dono (e padrão adotado se ele não responder)

| # | Pergunta | Padrão |
|---|---|---|
| D-1 | OPERATOR pode **ver** produtos/marcas/linhas? | Sim (necessário para entrada, saída e pedido). |
| D-2 | AUDITOR pode ver histórico/relatórios de movimentação? | **Sim, só leitura** (revisto 2026-12-18): catálogo, estoque, pedidos, histórico e revistas; sem escrita, usuários ou clientes. |
| D-3 | Escala única de margem (backend ou web)? | Web exibe Excelente/Boa/Regular/Baixa; endpoint mantém Baixa/Média/Alta. |
| D-4 | Usuários existentes: reaproveitar bcrypt (plano pago do Workers) ou **definir senha nova**? | Senha nova definida pelo ADMIN. |
| D-5 | Saída padrão: **FIFO** ou **FEFO**? | **FEFO** em `/sync/mutacoes` e confirmar pedido (revisto 2026-12-18, pedido do app); `estrategia` opcional no corpo; `/estoque/saida/fifo` e `/fefo` inalterados. |
| D-6 | Provedor/remetente do e-mail diário e domínio com SPF/DKIM | A definir; sem isso o envio fica desligado (job gera notificações, não envia). |
| D-7 | Gravar GET na auditoria? | Não (só gravações e login). |
| D-8 | Revistas: reenviar os PDFs pelo painel novo (recomendado) ou exportar as imagens? | Reenviar. |
| D-9 | Origem dos dados vivos: MySQL Railway ou Postgres Supabase? | MySQL Railway (briefing). |


---

## 10. Revisão Nemotron

Resposta bruta em `docs/revisao-nemotron.md`. Várias críticas partiram de um resumo da spec (faltava o `id` no `WHERE` do pedido, por exemplo) ou de premissas erradas sobre D1/Workers; cada ponto foi checado.

| # | Achado do Nemotron | Decisão | Razão |
|---|---|---|---|
| 1 | `RESERVADO` fora/dentro da saída | **Aceito (esclarecer)** | Saída só consome `ATIVO`; o `UPDATE` repete `status='ATIVO'` no guarda (protege também contra o cron de vencimento). Nenhum código grava `RESERVADO` (R-29). |
| 2 | `BLOQUEADO` ao zerar via `CASE` no UPDATE | **Aceito** | Faz a mudança de status atômica no mesmo `UPDATE`, sem leitura posterior. Sem coluna de motivo: a movimentação já registra a saída. |
| 3 | UTC-3 fixo ignora horário de verão | **Rejeitado** | Brasil não tem horário de verão desde 2019; "hoje" calculado no Worker com `Intl` (`America/Sao_Paulo`), então se a regra voltar o código acompanha. |
| 4 | Dedupe por janela de 7 dias não cabe em índice parcial | **Aceito (esclarecer)** | O índice parcial cobre só `PENDENTE`; a janela de 7 dias é uma consulta feita pelo job antes do `INSERT`. Já era o desenho; fica explícito. |
| 5 | `UPDATE pedidos ... WHERE status='PENDENTE'` sem `id` | **Rejeitado** | A spec (2.8) tem `WHERE id=? AND status='PENDENTE'`; o resumo enviado omitiu o `id`. |
| 6 | Itens repetidos do mesmo produto quebram o guarda | **Aceito** | Bug real: dois `UPDATE` no mesmo lote com `quantidade=<lido>`. O plano soma as quantidades por produto antes de consumir lotes (um plano por produto). |
| 7 | Reserva de estoque ao criar pedido | **Rejeitado** | Decisão de negócio mantida (R-29); só a confirmação verifica saldo. |
| 8 | `finalizar` aceita revista vazia | **Rejeitado** | `total_paginas >= 1` (CHECK) e exige objetos 0..N; status `PROCESSANDO→PRONTA` só a partir de `PROCESSANDO`. |
| 9 | Fluxo de ativação por token no cadastro | **Rejeitado** | O ADMIN aprova manualmente (equipe pequena, sem e-mail garantido, D-6). |
| 10 | MANAGER promove a ADMIN | **Rejeitado** | MANAGER não tem acesso a nenhum endpoint de `/usuarios` (matriz, seção 3); só ADMIN muda papéis. |
| 11 | "Registro-guarda" frágil; usar só `WHERE quantidade>=? RETURNING` | **Rejeitado, detalhado** | `db.batch` do D1 é uma transação: qualquer statement com erro desfaz o lote inteiro. Guarda concreto: após cada `UPDATE` um `INSERT INTO guarda_batch(ok) SELECT CASE WHEN changes()=1 THEN 1 ELSE 0 END` (tabela com `CHECK(ok=1)`), e um `DELETE FROM guarda_batch` ao final. Sem guarda, um `UPDATE` com 0 linhas passaria em silêncio e as outras saídas gravariam (viola tudo-ou-nada). |
| 12 | Backoff entre retries | **Aceito** | Espera curta (25 ms × tentativa) entre as 3 tentativas. |
| 13 | Ordem da idempotência (chave antes dos efeitos) | **Rejeitado** | A ordem dentro do batch é irrelevante: atômico, ou tudo grava ou nada. A chave é PK; a corrida é resolvida por violação de PK e releitura. |
| 14 | `hash_corpo` não deve estar na PK | **Rejeitado** | Já não está; PK é só `id`. Divergência de hash devolve 422 (spec 5.2). |
| 15 | `/sync/mutacoes` com 50 mutações estoura limites | **Aceito** | Cada mutação é um batch próprio, mas o plano gratuito limita queries por invocação. Teto reduzido de 50 para **20** mutações por chamada. O cliente envia em várias chamadas. |
| 16 | `version` otimista em `lotes` | **Rejeitado** | `WHERE id=? AND quantidade=<lido> AND status='ATIVO'` já é a checagem otimista. |
| 17 | Janela deslizante / limpeza do rate limit | **Rejeitado** | Cron de limpeza (2.10) já faz; a chave é única por usuário+IP, não cresce. |
| 18 | PBKDF2 100k estoura CPU / usar Argon2 | **Aceito em parte** | 100k é o máximo do runtime e PBKDF2 é nativo; Argon2 WASM aumenta superfície. Mantido, mas o README avisa: no plano gratuito (10 ms CPU) o login pode estourar; recomendado plano pago do Workers. |
| 19 | `__Host-` não funciona em `workers.dev` | **Rejeitado** | `__Host-` exige apenas `Secure; Path=/` sem `Domain`; vale em `workers.dev`. Em HTTP local usa-se o nome sem prefixo (já na spec). |
| 20 | Origin não basta para CSRF | **Rejeitado** | Navegadores enviam `Origin` em todo POST/PUT/DELETE (inclusive same-origin); requisição não-GET por cookie **sem** `Origin` e sem `X-Requested-With` é recusada. `SameSite=Lax` soma. |
| 21 | Rate limit só com WAF/DO | **Rejeitado** | Binding de Rate Limiting + tabela D1 bastam para a equipe pequena; custo de uma escrita só em falha de login. |
| 22 | Bearer e cookie ao mesmo tempo | **Aceito** | Se há `Authorization`, só ele vale; o cookie é ignorado. |
| 23 | Presigned URL para R2 | **Rejeitado** | Páginas ≤ 1,5 MB passam pelo Worker (PUT autenticado e validado); presigned exigiria credenciais S3 e CORS no bucket. |
| 24 | `waitUntil` na auditoria | **Rejeitado** | Auditoria de acesso, não livro-razão financeiro; perda eventual aceita. Movimentações (o que importa) estão no batch. |
| 25 | AUDITOR sem leitura de estoque | **Rejeitado** | Decisão D-2 do dono, padrão mantido. |
| 26 | `datetime('now','America/Sao_Paulo')` no D1 | **Aceito (já era)** | Nunca se usa fuso no SQL; "hoje" calculado no Worker e passado como parâmetro. |
| 27 | Cron do e-mail 07:30 com `waitUntil` | **Rejeitado** | Já são dois Cron Triggers distintos (2.10). |
| 28 | Mover sessões/rate limit para KV/DO | **Rejeitado** | KV é eventual (revogação de sessão não valeria na hora); D1 basta nessa escala. |
| 29 | CORS no bucket R2 | **Rejeitado** | Cliente nunca fala com o R2; só com o Worker. |
