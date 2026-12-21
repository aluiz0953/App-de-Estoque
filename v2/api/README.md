# API do estoque — Tico e Tica · Perfumaria

Cloudflare Worker (TypeScript, Hono) + D1 (SQLite; inclui as páginas das revistas). Especificação: `../docs/spec-backend.md` (a seção 10 registra a revisão cruzada com o Nemotron).

Nada aqui foi publicado nem criou recurso na Cloudflare: o `database_id` do `wrangler.jsonc` é um marcador.

## Rodar localmente

```bash
npm install
npm run db:migrar        # wrangler d1 migrations apply estoque --local
npm run db:seed          # catálogo de AMOSTRA (SKU "AMOSTRA-*"); não cria usuários
npm run db:seed-real   # 292 produtos reais (3 marcas), sem estoque; gerado por `npm run catalogo:gerar` a partir de ../app/data/catalogo-real.json
ADMIN_USER=dono ADMIN_EMAIL=dono@exemplo.com ADMIN_PASSWORD='<12+ com maiúscula, minúscula, dígito e símbolo>' \
  node scripts/criar-admin.mjs > .admin.sql
npx wrangler d1 execute estoque --local --file=.admin.sql
npx wrangler dev --local # http://127.0.0.1:8787/api/health
```

Login do app: `POST /api/auth/login` com `X-Client: app` devolve `token` (use `Authorization: Bearer`). Sem esse cabeçalho a sessão vai em cookie HttpOnly (web). Em `wrangler dev` a variável `AMBIENTE=local` tira o `Secure`/`__Host-` do cookie; em produção remova essa variável.

## Testes e tipos

```bash
npm test                 # vitest + @cloudflare/vitest-pool-workers (Workers + D1 + R2 locais em memória)
npx tsc --noEmit
```

Cobertura: saída FIFO/FEFO multilote e 409 sem gravar nada, corrida de duas saídas, entrada, vencimento + notificações + Cron, confirmar/cancelar/avançar pedido (e confirmação simultânea), matriz de permissões (403/401), CSRF por cookie, Idempotency-Key e `/sync/mutacoes`, bloqueio de login, catálogo, revistas no R2, e-mail. Observação: o pacote `@cloudflare/vitest-pool-workers` só suporta `vitest ^4.1`; por isso o `vitest` está fixado na 4.x.

## Como funciona (resumo)

- **Estoque tudo-ou-nada.** Saída lê os lotes `ATIVO` na ordem FIFO/FEFO (FEFO por padrão em sync e confirmar pedido), monta o plano e grava num único `db.batch`. Cada `UPDATE` exige `quantidade` lida e `status='ATIVO'`; logo depois entra uma guarda (`guarda_batch`, com `CHECK(ok=1)`) que aborta o lote inteiro se o `UPDATE` não alterou 1 linha. Relê e tenta de novo até 3 vezes; senão 409 `CONFLITO_CONCORRENCIA`.
- **Idempotência.** `Idempotency-Key` em `entrada`, `saida/*`, `POST /pedidos` e `PUT /pedidos/{id}/confirmar` (a linha de `mutacoes_processadas` vai no mesmo batch dos efeitos). Outros métodos ignoram o cabeçalho. `POST /sync/mutacoes` aceita até **20** mutações por chamada.
- **Cron (UTC)** — `0 10 * * *` rotina (vence lotes, gera notificações, 07:00 BRT), `30 10 * * *` e-mail (07:30 BRT), `0 6 * * *` limpeza (03:00 BRT). "Hoje" = dia em `America/Sao_Paulo`, calculado no Worker.
- **Auditoria** só de login e métodos que alteram (`/estoque`, `/produtos`, `/usuarios`), via `waitUntil`.
- **Revistas (no D1, sem R2).** O painel renderiza o PDF e envia imagens: `POST /revistas` → `PUT /revistas/{id}/paginas/{n}` (0 = capa) → `POST /revistas/{id}/finalizar`. Aceita JPEG, PNG e WebP; **máx. 1,8 MiB (1.887.436 bytes) por página** (limite de ~2 MB por linha do D1) — acima disso, `413 PAGINA_GRANDE`. Bytes em `revista_paginas_dados` (BLOB, ETag = sha256, `ON DELETE CASCADE`); a tabela antiga `revista_paginas` (r2_key) ficou sem uso. Leitura com `ETag`/`304` (no 304 o BLOB nem é lido). Uma revista de 30 páginas ≈ 20–40 MB; o plano gratuito do D1 tem 5 GB no total. **Migrar para R2 depois:** ativar R2, criar bucket, ler `revista_paginas_dados` e gravar no bucket (chave `revistas/{id}/{n}`), e trocar só `imagem()`/`PUT` em `src/rotas/revistas.ts`; o contrato HTTP não muda.

## Segredos e configuração (só os nomes)

| Nome | Onde | Para quê |
|---|---|---|
| `EMAIL_API_KEY` | `wrangler secret put` | chave do provedor de e-mail (sem ela o envio fica desligado) |
| `EMAIL_REMETENTE` | `wrangler secret put` ou `vars` | remetente de domínio verificado (SPF/DKIM) |
| `EMAIL_API_URL` | `vars` (opcional) | padrão `https://api.resend.com/emails` |
| `TZ_NEGOCIO` | `vars` | `America/Sao_Paulo` (informativo; o código usa esse fuso) |
| `AMBIENTE` | `vars` | `local` só em desenvolvimento |
| `CORS_ORIGENS` | `vars` | origens do app web, separadas por vírgula (padrão `http://localhost:8081,http://127.0.0.1:8081`); só o que estiver na lista recebe CORS. Inclua a origem publicada ao fazer o deploy |
| `DB` | binding | D1 (dados e páginas das revistas) |
| `RL_GERAL`, `RL_LOGIN` | bindings (opcionais) | Rate Limiting: 300/min geral e 10/min no login por IP. Declare em `wrangler.jsonc` (`ratelimits`) ao publicar |

Segredos locais ficam em `.dev.vars` (ignorado pelo git). Nunca coloque credenciais reais no repositório.

## Antes de publicar (a fazer pelo dono / com ele)

1. `wrangler login` feito pelo dono; criar o D1 (R2 não é necessário); trocar `database_id` no `wrangler.jsonc`.
2. `wrangler d1 migrations apply estoque --remote`; criar o primeiro ADMIN com o script (gera SQL, sem credencial padrão).
3. Definir `EMAIL_API_KEY`/`EMAIL_REMETENTE` e o domínio com SPF/DKIM.
4. Usar o **plano pago do Workers**: o login faz PBKDF2 de 100.000 iterações (máximo do runtime). No plano gratuito (10 ms de CPU) pode estourar.
5. Remover `AMBIENTE` das `vars` (cookie `__Host-` + `Secure`).

## Migração do catálogo real

Só o catálogo (marcas → linhas → produtos), usuários e, se houver, clientes/fornecedores precisam migrar (não há estoque nem pedidos reais). Plano completo na seção 7 da spec. Em resumo:

1. O dono exporta os dados do banco vivo (MySQL no Railway ou Postgres) com o comando que será fornecido, sem enviar senha de banco.
2. Script de transformação (a escrever quando os arquivos chegarem): dinheiro em centavos por parse de string, `TIMESTAMP` → ISO UTC com `Z`, `''` em barcode → `NULL`, ids preservados, sem usuários de teste.
3. Gerar `INSERT`s na ordem `usuarios, marcas, linhas, fornecedores, produtos, clientes`; atualizar `sqlite_sequence`; rodar primeiro num D1 de teste, conferir contagens/somas e `PRAGMA foreign_key_check`, depois no de produção.
4. Usuários: sem senha utilizável (`password_hash='sem-senha'`); o ADMIN define a senha de cada um por `PUT /api/usuarios/{id}/senha`.
5. Revistas: reenviar os PDFs pelo painel novo.

## Decisões pendentes do dono

O padrão da spec foi adotado em todas; trocar é mudança pequena.

| # | Pergunta | Padrão implementado |
|---|---|---|
| D-1 | OPERATOR pode ver produtos/marcas/linhas? | Sim (necessário para entrada, saída e pedido). |
| D-2 | AUDITOR vê histórico/relatórios de movimentação? | Sim, só leitura (GET) de catálogo, estoque, pedidos, histórico e revistas; sem escrita, usuários ou clientes (revisto 2026-12-18). |
| D-3 | Escala única de margem? | Endpoint: Baixa < 20 / Média 20–40 / Alta > 40; a web mostra Excelente/Boa/Regular/Baixa sobre o mesmo `margemLucroPercentual`. |
| D-4 | Reaproveitar bcrypt ou definir senha nova? | Senha nova definida pelo ADMIN (nenhum bcrypt entra no Worker). |
| D-5 | Saída padrão FIFO ou FEFO? | **FEFO** em `/sync/mutacoes` e confirmar pedido, por pedido do app (validade mais próxima; sem validade por último; desempate pela entrada); `estrategia: "FIFO"\|"FEFO"` opcional no corpo. `/estoque/saida/fifo` e `/fefo` inalterados. |
| D-6 | Provedor/remetente do e-mail e domínio SPF/DKIM | A definir; sem `EMAIL_API_KEY` o job gera notificações mas não envia. |
| D-7 | Gravar GET na auditoria? | Não (só gravações e login). |
| D-8 | Revistas: reenviar PDFs ou exportar imagens? | Reenviar. |
| D-9 | Origem dos dados vivos: MySQL Railway ou Postgres Supabase? | MySQL Railway (briefing). |

## Pontos de atenção

- Notificação `VENCIDO` é gerada a partir dos lotes que o job acabou de marcar (depois do `UPDATE` eles não casariam mais com `status <> 'VENCIDO'`); só lotes com saldo.
- `marcas.nome` é único sem diferenciar caixa (a spec tinha só `UNIQUE`).
- Ids de marcador (`database_id`, namespace de Rate Limiting) não são recursos reais.
