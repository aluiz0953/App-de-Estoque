`/revistas` — Revistas atuais  
`/revistas?marca=1` — Natura · Revista ainda não adicionada  
`/revistas?marca=2` — O Boticário  
`/revistas?marca=3` — Jequiti  
`/revistas?estado=processando` — Revista em processamento  
`/revistas?excluir=1001` — Excluir revista  
`/revista?id=1001` — O Boticário · Ciclo 17/2026  
`/revista?id=1002` — Jequiti · Episódio 17/2026 · Promos do Ano  
`/revista?id=1001&pagina=176` — Última página do Boticário  
`/revista?id=1002&pagina=68` — Última página da Jequiti  
`/revista?id=1001&painel=pagina` — Ir para página  
`/revista?id=1002&painel=pagina` — Ir para página · Jequiti  
`/revista?id=1001&controles=0` — Leitura sem controles  
`/telas` — Índice atualizado

**Estados preservados:** `estado=vazio`, `estado=carregando`, `estado=erro`, `sync=offline` e `tema=escuro`.

TypeScript, 17 testes e exportação web concluídos. Os 246 JPEGs foram verificados e permanecem fora do Git.

A validação das rotas ocorreu em jsdom. A inspeção visual e os gestos em aparelho físico permanecem pendentes.

[Relatório da fase 3f](docs/codex-fase3f.md) · [Notas de design](docs/design-notas.md)