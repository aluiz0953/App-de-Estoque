# Revisão Nemotron 3 Ultra — resposta bruta

> Enviado: resumo fiel das seções 1, 2, 3, 5, 6 e 7 da spec (a spec completa tem 84 KB; a 1ª tentativa com o resumo longo falhou com "fetch failed", a 2ª com resumo compacto passou). Resposta abaixo, sem edição. Decisões em `spec-backend.md`, seção "Revisão Nemotron".

### (a) Erros/Lacunas de Regra de Negócio

| Título | Gravidade | Correção Curta |
| :--- | :--- | :--- |
| FIFO/FEFO ignora `RESERVADO` em saída | Alta | Especifique se `RESERVADO` é elegível para saída. Se não, adicione `AND status = 'ATIVO'` no `WHERE` do `UPDATE` de saída; se sim, documente a transição. |
| Lote zerado vira `BLOQUEADO` sem auditoria de motivo | Média | No `UPDATE` que zera, `status = CASE WHEN quantidade - ? = 0 THEN 'BLOQUEADO' ELSE status END` e registre motivo em coluna nova ou tabela `lote_historico`. |
| Cron de vencimento usa `UTC-3 fixo` (ignora DST) | Alta | Use `datetime('now','America/Sao_Paulo')` no SQL ou calcule offset correto no Worker (`toLocaleString` com timeZone). |
| Dedupe de notificação: índice único parcial `PENDENTE + janela 7d` | Média | SQLite não suporta funções voláteis em índice parcial. Crie coluna `notif_window_start` e índice único `(lote_id, tipo, notif_window_start)`; cron insere `IGNORE`. |
| Confirmação de pedido: `UPDATE pedidos SET status='CONFIRMADO' WHERE status='PENDENTE'` | Crítica | Race condition massiva: confirma todos os pendentes. Corrija para `WHERE id = ? AND status = 'PENDENTE'`. |
| Itens repetidos do mesmo produto não agrupados na saída | Baixa | Gera N `UPDATE`s no mesmo lote e `quantidade=<lido>` falha no 2º item. Agrupe no plano em memória por lote antes de montar o batch. |
| Criação de pedido não reserva estoque | Média | Risco de overselling entre criar e confirmar. Adicione reserva com expiração. |
| Revista: `finalizar confere 0..N` páginas | Média | Permite fechar revista vazia. Exija `COUNT(paginas) > 0` e status `EM_ANDAMENTO`; valide tamanho/hash dos blobs no R2. |
| Cadastro público cria `OPERATOR` inativo | Baixa | Falta fluxo de ativação (token por e-mail?). |
| Permissão `MANAGER` "tudo menos usuários" vaza `AUDITOR`/`ADMIN` | Média | MANAGER poderia promover usuário a ADMIN sem check de hierarquia; valide `target_role <= actor_role`. |

### (b) Concorrência / Idempotência

| Título | Gravidade | Correção Curta |
| :--- | :--- | :--- |
| `UPDATE ... WHERE quantidade=<lido>` + "registro-guarda que viola CHECK" é frágil | Alta | Não roda atomicamente? Use apenas `UPDATE ... WHERE id=? AND quantidade >= ? RETURNING quantidade`; se `rows_affected=0` → retry. Sem tabela auxiliar. |
| Retry 3x cego (backoff zero) em Worker | Média | Adicione espera crescente entre tentativas; logue tentativa e lote. |
| Idempotency-Key: grava `mutacoes_processadas` no mesmo batch dos efeitos | Crítica | Se o batch falhar após gravar efeitos mas antes da idempotência, a chave fica livre → duplicação. Ordem obrigatória: 1) INSERT `mutacoes_processadas`, 2) efeitos. PK violada → SELECT e devolve cache. |
| `hash_corpo` no PK da idempotência | Alta | PK só `idempotency_key`; `hash_corpo` só para detectar replay com payload diferente (409). |
| `POST /sync/mutacoes` até 50 em ordem no mesmo batch | Alta | 50 mutações × N statements estoura limite de statements/batch do D1. Quebre em sub-batches de 10–15 ou use fila. |
| Concorrência Cron de vencimento vs saída simultânea | Média | Lost update de status. Adicione `version` em `lotes` e `WHERE version=?` em todo UPDATE. |
| Rate-limit sem janela deslizante | Baixa | Limpe linhas antigas no mesmo batch para evitar inchaço. |

### (c) Segurança

| Título | Gravidade | Correção Curta |
| :--- | :--- | :--- |
| PBKDF2 100k iterações no Edge | Alta | ~50–150 ms de CPU estoura o limite (10–50 ms grátis, 30 s pago). Use Argon2id WASM, ou 10k iterações + pepper; OWASP pede 600k. |
| Sessão `SHA-256(token)` + cookie `__Host-` | Média | `__Host-` exige Secure; Path=/; sem Domain. Em `*.workers.dev` o browser rejeita; use `__Secure-` ou domínio próprio. |
| CSRF: checagem de `Origin` apenas | Alta | `Origin` não é enviado em fetch same-origin nem em GET. Use double-submit cookie ou `SameSite=Strict`. |
| Rate-limit binding por IP + tabela D1 | Média | Tabela D1 por request adiciona latência. Use WAF Rate Limiting Rules ou Durable Object. |
| Bearer para app + Cookie para web | Baixa | Middleware deve aceitar um ou outro, nunca ambos. |
| JPEG upload direto para R2 (PUT por página) | Média | Use presigned URL; valide no `finalizar` com `HEAD` (tamanho, tipo, hash). |
| Auditoria via `ctx.waitUntil` sem garantia de entrega | Média | Escrever no mesmo batch D1 ou usar Queue. |
| `AUDITOR` só notificações e revistas | Baixa | Verifique se leitura de estoque está bloqueada; AUDITOR costuma precisar dela. |

### (d) O que não roda / quebra em Workers

| Título | Gravidade | Correção Curta |
| :--- | :--- | :--- |
| `datetime('now','America/Sao_Paulo')` no D1 | Alta | D1 não tem dados de fuso ICU. Calcule `hoje` no Worker e passe como parâmetro. |
| PBKDF2 100k iterações síncrono no request | Crítica | Estoura CPU limit (10 ms grátis / 30 s pago). Argon2id WASM, ou derivar no cliente. |
| `db.batch` com 50 mutações × N statements | Alta | Limite prático ~50–100 statements por batch. Use Queues. |
| `ctx.waitUntil` para e-mail 07:30 | Média | Cron de 10:00 UTC não espera 30 min. Agende segundo Cron `30 10 * * *`. |
| Sessão/rate-limit em D1 com alta escrita | Média | Latência de escrita 50–200 ms. Use KV e Durable Object. |
| `CHECK (quantidade >= 0)` + `UPDATE ... SET quantidade = quantidade - ?` | Baixa | Use `WHERE quantidade >= ?`. |
| Cookies `__Host-` em `*.workers.dev` | Alta | Não funciona; use domínio próprio ou `__Secure-`. |
| PBKDF2 em loop de retry | Média | 300–450 ms CPU → timeout. Ver PBKDF2. |
| R2 PUT direto do cliente sem CORS | Baixa | Configurar CORS no bucket. |

---

## 2026-12-18 — revisão do diff: FEFO por padrão (sync + confirmar pedido) e leitura do AUDITOR

**Resultado: o Nemotron Ultra não respondeu.** Três tentativas (prompt completo, compacto e mínimo, sem segredos) terminaram em `fetch failed`, o mesmo erro da primeira revisão com prompts longos. Nenhuma sugestão foi recebida nem aplicada. Repetir quando o serviço voltar, colando o diff dos itens abaixo.

Autorrevisão feita no lugar (pontos para o Nemotron confirmar depois):
- Mesma `Idempotency-Key` com estratégia diferente: o caminho e o hash mudam, então vira 422 (comportamento correto, coberto pelo desenho de `comIdem`).
- FEFO e `db.batch`: a ordem só muda o `ORDER BY`; o `UPDATE ... WHERE quantidade = lida AND status = 'ATIVO'` e a guarda `CHECK` seguem iguais, então tudo-ou-nada e a corrida entre duas saídas não mudaram (testes de concorrência e de 409 sem gravar passam).
- Permissão do AUDITOR: o middleware só abre GET/HEAD; POST/PUT/DELETE continuam em `LEITURA`/`GESTAO`. `clientes`, `usuarios` e `sync` continuam sem AUDITOR (testado).
- **Pendência real:** lote `ATIVO` com validade já passada (entre a virada do dia e o Cron das 07:00) ainda pode sair por FEFO/FIFO, porque a elegibilidade é por `status`, não por data. `disponibilidade` já ignora esse lote. Não mudei, para não alterar o que conta como saldo de saída; decidir com o dono.
