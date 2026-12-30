| Metric | Before | After |
|---|---:|---:|
| Estoque — 1,141 active products | 768 ms | **721 ms** |
| Estoque — 2,000 products | 532 ms | **477 ms** |
| Histórico — 20,000 movements | 763 ms | **719 ms** |
| Reader — O Boticário, 176 pages | 712 ms | **685 ms** |
| Reader — Jequiti, 68 pages | 728 ms | **686 ms** |
| Simulated scroll — Estoque stress | 16 ms | 18 ms |
| Simulated scroll — Histórico stress | 19 ms | 20 ms |
| Stock save — median | 17.44 ms | **1.34 ms** |
| Stock save — p95 | 20.61 ms | **1.74 ms** |
| List re-renders per toast | 0 | **0** |
| Initial web JavaScript | 2.87 MB | **2.43 MB (−15.2%)** |
| Initial JavaScript, gzip | 627 KB | **587 KB** |
| Total exported JavaScript | 3.637 MB | 3.638 MB |
| Magazine cover images | 247 KB | **68 KB** |
| Adjacent pages prefetched | 4 | **2** |
| PDF library and reader in initial bundle | No | No |
| Automated tests | 17 passed | **19 passed** |
| TypeScript and web export | Passed | **Passed** |

The web baseline is the interrupted build. Render and scroll measurements used the production export in jsdom because browser access was blocked. Save measurements compare whole-file JSON with desktop SQLite. Physical low-end Android performance and visual smoothness remain unverified.

### Changed files

- **Documentation:** [docs/desempenho.md](docs/desempenho.md)
- **Configuration:** `app/app.json`, `app/package.json`, `app/package-lock.json`
- **Data:** `app/data/{context.tsx,database.ts,database.web.ts,fixtures.ts,inventory.ts,pdf.ts,pdf.web.ts,pdf.worker.ts,revistas.ts,seed.ts,selectors.ts,sql.ts,storage.ts,stress.ts}`
- **Shared UI:** `app/theme/{catalog.tsx,controls.tsx,flows.tsx,list.tsx,tokens.ts,ui.tsx}`
- **Screens:** `app/app/{_layout,entrada,historico,login,movimentacao,nova-revista,novo-pedido,pedido,produto,retirar,revista,telas}.tsx`
- **Tabs:** `app/app/(tabs)/{estoque,hoje,mais,pedidos,revistas}.tsx`
- **Tests and benchmarks:** `app/tests/{dados.cjs,inventory.test.cjs,performance.test.cjs,save.bench.cjs,web.bench.cjs}`
- **Thumbnails:** `app/public/revistas/{1001,1002}/capa-mini.jpg`
- **Web export:** `app/dist/`