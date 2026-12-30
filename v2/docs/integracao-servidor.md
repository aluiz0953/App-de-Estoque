# Integração app ↔ servidor (login real + sincronização)

Estado: implementado e testado contra a API local (`wrangler dev --local`). Não foi testado contra a API publicada (ainda não há usuário nela) nem em aparelho/emulador.

## Como alternar demo / servidor

| Situação | Modo |
|---|---|
| Build de produção (APK, `expo export`) sem variáveis | **Servidor real** |
| `expo start` (`__DEV__`) | Demonstração (ana/gerente/operador/auditor, senha 1234) |
| `EXPO_PUBLIC_DEMO=1` (qualquer build) | Demonstração (testes e capturas do Figma) |
| `EXPO_PUBLIC_DEMO=0` | Servidor real mesmo em desenvolvimento |
| `EXPO_PUBLIC_API_URL=http://127.0.0.1:8787` | Aponta para a API local (padrão: `https://estoque-tico-tica-api.aluiz0953.workers.dev`) |

Regras do modo demo: `?estado=…`, `?perfil=…`, `?sync=offline`, `/telas`, os exemplos por parâmetro (`?exemplo=1`, `?etapa=…`), o botão "Usar dados de demonstração" e a "sincronização simulada" só existem com `DEMO`. O banco local é separado (`tico-v2` na demo, `tico-srv-v1` no servidor), então os dois modos nunca se misturam. No modo real o papel vem sempre do servidor; nenhuma conta local concede acesso.

Observação: o interruptor é de execução (`data/config.ts`). Os textos de demonstração continuam dentro do bundle, só ficam inalcançáveis (não há tree-shaking entre módulos no Metro).

## Arquivos

- `data/config.ts` — `API_URL`, `DEMO`.
- `data/api.ts` — cliente HTTP único (puro, testável): `fetch` com timeout de 10 s, `X-Client: app`, `Authorization: Bearer`, `Idempotency-Key`, erros tipados (`ApiError.kind`: network, timeout, unauthorized, forbidden, notfound, conflict, invalid, ratelimit, server), 2 reenvios (rede/5xx/timeout) em GET e em gravações com chave.
- `data/server.ts` — instância do cliente + token em memória + gancho de 401.
- `data/token.ts` / `token.web.ts` — token no `expo-secure-store` (Keychain/Keystore); na web, `localStorage`. "Manter conectado" desligado = token só em memória.
- `data/sync.ts` — lógica pura: `push`, `applyOutcome`, `pull`, `applyPull`, `correct`, `discardAttention`.
- `data/account.ts` — `openSession`: entra e decide o que fazer com a fila de outra pessoa.
- `data/context.tsx` — sessão, `signIn`/`logout`, laço de sincronização, gravação serializada (`save`).
- `data/storage.ts`, `sql.ts`, `database.web.ts` — `write(…, reset)` (esvazia tabelas antes de gravar), fila regravada quando encolhe/ganha marca de atenção, `reseed`.
- `app/login.tsx`, `theme/controls.tsx` — mensagens e indicador.
- `tests/sync.test.cjs`, `tests/account.test.cjs` — fetch simulado; `tests/acessibilidade.test.cjs` — contraste e papéis para o leitor de tela.

## Login

`POST /api/auth/login {username,password,rememberMe}` com `X-Client: app` → `{token,user,role,id,fullName,expiresAt}`. Guarda: token (cofre), perfil + validade (`sessao-srv` no AsyncStorage). Ao abrir, a sessão só é restaurada se houver token e `expiresAt` futuro. Qualquer 401 (fora o login) limpa a sessão, avisa "Sessão expirada" e volta ao login **sem apagar os dados locais** (a fila continua).

Troca de usuário: o id do último dono fica em `dono-srv`. Se outro usuário entra e a fila está vazia, o banco local é apagado e volta à semente (`reseed`), então nada da conta anterior fica. Se ainda há lançamentos da outra pessoa (para enviar ou recusados), o app diz quantos e de quem (`dono-srv-nome`), encerra a sessão recém-aberta e só apaga se a pessoa escolher "Descartar lançamentos e entrar". Sair da conta (`POST /api/auth/logout`) primeiro tenta enviar a fila; se sobrar lançamento pendente (sem internet), **não sai** e avisa, para não perder dado.

Mensagens do login: 401 "Usuário ou senha incorretos", rede/timeout "Sem conexão com o servidor", offline "Sem conexão. Conecte-se à internet para entrar.", 429 "Muitas tentativas", e "Entrando…" enquanto envia.

## Sincronização

Quando roda (`runSync`, uma por vez; pedidos durante a execução reagendam uma nova): ao entrar, ao voltar o primeiro plano (`AppState`), quando a conexão volta, 0,8 s depois de um lançamento novo, e a cada 30 s enquanto houver falha. Nunca bloqueia a UI: a rede acontece fora do `save`; a trava de gravação só cobre a escrita local (o lançamento do usuário espera até 3 s se a sincronização estiver gravando).

1. **Enviar** (`push`, só eventos sem marca de atenção, em ordem):
   - `entrada`/`romaneio`/`retirar` → `POST /api/sync/mutacoes` (≤ 20 por chamada). Cada linha do romaneio é uma mutação, id estável `at-tipo-sku#i`, `ocorridoEm` = instante do lançamento. Estado `APLICADA`/`DUPLICADA` = feito; `CONFLITO` = atenção (num romaneio, só as linhas recusadas ficam na fila); `ERRO_TRANSITORIO` = para e tenta depois.
   - Retirada com motivo "Uso interno" ou "Brinde" vai como `motivo: "OUTRO"` + `detalhe`. Se um lançamento que a 2.1.0 já tinha enviado sem `detalhe` voltar com `IDEMPOTENCY_KEY_REUTILIZADA`, ele é reenviado sem o campo.
   - `novo`/`pedido` → cliente por nome (`GET /api/clientes?search=`, senão `POST /api/clientes`) e `POST /api/pedidos` com `Idempotency-Key` estável; guarda o id do servidor no pedido (`sid`).
   - `confirmar` → `PUT /api/pedidos/{sid}/confirmar` (com chave); `cancelar` → `PUT …/cancelar` (409 de transição já cancelada = feito).
   - `editar` → `PUT /api/produtos/{id}` (preço, mínimo); `arquivar` → `PUT /api/produtos/{id}/archive`.
   - Produto sem id do servidor: `GET /api/produtos/sku/{sku}` na hora.
2. **Resultado** (`applyOutcome`): o que foi aceito sai da fila (fila regravada no SQLite/IndexedDB). O que o servidor recusou (409 estoque insuficiente, produto inexistente, 403) **fica na fila com `attention`** e a mensagem; não é reenviado e nada é perdido. O indicador mostra "Precisa de atenção", a folha lista o motivo e oferece, para cada um, "Corrigir" (retirada, entrada, romaneio e novo pedido: baixa o saldo do servidor e abre a tela já preenchida; ao salvar, o novo lançamento substitui o recusado na mesma transação) e "Descartar", com confirmação.
3. **Baixar** (`pull`, só se a fila de pendentes está vazia, para não apagar o que ainda não subiu; no máximo a cada 15 s por gatilho, 60 s sem gatilho, e sempre depois de enviar algo): `GET /api/produtos?incluirInativos=true`, `GET /api/estoque/lotes` (todos os lotes com saldo numa chamada, `ATIVO` e `VENCIDO`; exige a API com essa rota), `GET /api/pedidos` (até 5×100), `GET /api/estoque/movimentacoes/historico` (até 3×100, para ao reconhecer um já conhecido). 403 em pedidos/movimentações (perfil) é ignorado.
4. **Aplicar** (`applyPull`) numa única transação: reconcilia por SKU (SKU local de 60 caracteres casa com o do servidor cortado em 50); o servidor manda em nome, preço, custo, mínimo, marca, linha, arquivado e lotes; o `kind` da semente é preservado (o servidor não guarda volume); produtos novos entram no fim. Objetos sem mudança mantêm a mesma referência, então só linhas alteradas são regravadas. Pedidos e movimentações são trocados por inteiro (tabelas com `reset`); ficam no topo os pedidos sem `sid` e os movimentos otimistas de eventos ainda na fila. Se alguém lançou algo durante o download, o resultado é descartado e a sincronização refaz.

Indicador (tela Hoje / folha de sincronização): "Sem conexão" (offline), "Sincronizando", "Precisa de atenção", "Falha ao sincronizar" (com "Tentar de novo"), "Sincronizado".

## Fluxo de erro

| Resposta | O que o app faz |
|---|---|
| rede / timeout | para o envio, mantém a fila, tenta de novo (volta da conexão, 30 s) |
| 5xx / 429 / `ERRO_TRANSITORIO` | idem, estado "Falha ao sincronizar" |
| 401 | sessão expirada: login; dados e fila ficam |
| 403 | evento vira atenção ("Seu perfil não permite"); no pull é ignorado |
| 409 `ESTOQUE_INSUFICIENTE` e outros 4xx de regra | evento vira atenção, mensagem do servidor |
| erro inesperado no código | nunca descarta: trata como transitório |

## Regras de negócio mantidas

Saída local continua planejada por lote com validade (FEFO) e entrada por romaneio; pedidos só mexem no estoque ao confirmar (no servidor também: `PUT /confirmar` dá a baixa); permissões por papel (local + servidor); "estoque baixo" só conta produto com mínimo definido (corrigido também o filtro "Estoque baixo", que contava todo produto zerado com mínimo 0).

## Teste real (API local, 2026-12-18)

`wrangler dev --local` com D1 em pasta temporária, `db:migrar`, `db:seed-real` e um admin de teste (senha inventada, fora do repositório). Script de ciclo usando os mesmos módulos do app: login com senha errada (401 tipado) → login → baixou 1.433 produtos (337 ms local) e reconciliou todos por SKU, sem duplicar → 2 entradas + 1 saída offline → `push` (3 aceitas, fila vazia) → saída de 50 com saldo 11 (atenção, evento mantido) → pedido criado + confirmado → `pull`: saldo 9 = 14 − 3 − 2, lotes, pedido e 4 movimentações visíveis → logout invalida o token. Conferido direto no D1: lotes 5 e 4, 4 movimentações, pedido `CONFIRMADO`. O processo do `wrangler dev` foi encerrado.

## Limitações conhecidas

- A ligação com a interface (login, indicador, Provider) foi verificada por tipos e por um build web de produção que abre o login real e mostra o erro de rede; não foi exercitada em emulador/aparelho.
- **Web (resolvido na API, 2026-12-18):** a API agora responde CORS pelas origens da var `CORS_ORIGENS` (padrão `http://localhost:8081`, `http://127.0.0.1:8081`); ao publicar, inclua a origem real do app web nessa var. Sem credenciais (Bearer).
- **FIFO x FEFO (resolvido na API, 2026-12-18):** `/api/sync/mutacoes` (saídas) e `PUT /pedidos/{id}/confirmar` baixam por FEFO por padrão (validade mais próxima; sem validade por último; desempate pela entrada); aceitam `estrategia: "FIFO"|"FEFO"` opcional. Os endpoints `/estoque/saida/fifo` e `/fefo` não mudaram.
- O histórico baixado não traz código de lote (`lots: []`). Movimentações antigas, sem `detalhe`, aparecem pela tradução do motivo ("Outro", "Venda").
- O servidor não guarda o volume do produto (só `tipoProduto`/`fragrancia`): produtos novos vindos do servidor têm `kind` sem volume.
- `produtos` não tem filtro incremental: cada baixada traz o catálogo inteiro (≈ 1.433 itens).
- **Lotes vencidos (resolvido na API, 2026-12-18):** `GET /estoque/lotes/{produtoId}` devolve `ATIVO` e `VENCIDO` com saldo > 0, com o campo `status`. O app deve filtrar por `status` ao somar o disponível (vencido nunca sai por FIFO/FEFO).
- **AUDITOR (resolvido na API, 2026-12-18):** lê (só GET) marcas, linhas, produtos, lotes/disponibilidade/resumo, movimentações/histórico, pedidos e revistas; nenhuma escrita; 403 em usuários, clientes e sync.
- Pedidos baixados: só as 500 mais recentes; movimentações: as 300 mais recentes por baixada (mantém até 500 no aparelho).
- Confirmar ou cancelar pedido, editar e arquivar produto, quando recusados, só podem ser descartados e refeitos na própria tela.
- Romaneios recusados na 2.1.0 ainda guardam todas as linhas, inclusive as aceitas; ao corrigir, remova as que já entraram no estoque.
- Revistas continuam 100% locais (fora do escopo desta integração). As adicionadas no app guardam só título e quantidade de páginas; a tela diz isso.
- Sair sem internet com a fila vazia remove o token do aparelho, mas a sessão no servidor só expira com o tempo.
- Dois aparelhos criando o mesmo cliente ao mesmo tempo podem duplicá-lo (`POST /api/clientes` não é idempotente).

## Revistas no servidor (D1)

O servidor já guarda as páginas das revistas no D1 (tabela `revista_paginas_dados`, migração `0002`; JPEG/PNG/WebP, até 1,8 MiB por página, `ETag`/`304`). O app **ainda mantém as revistas locais**; sincronizá-las com o servidor é trabalho futuro (o contrato HTTP não muda).
