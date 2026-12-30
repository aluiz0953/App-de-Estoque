Phase 3f of the same Expo app in `app/`: put the **two real current revistas** into the existing Revistas tab. Same brand rules, design skills and design system as the earlier phases; reread `docs/prompts/03-app-revistas.md` and `docs/design-notas.md` first. Do not redesign the revistas screens: they are approved. Only wire real content in, and polish what real pages expose.

## What exists now
- `app/data/revistas.ts` holds 4 sample revistas (ids 1–4) with placeholder pages ("Exemplo"). `imagem(id, n)` returns `/revistas/<id>/capa` or `/revistas/<id>/paginas/<n>`.
- Real page images were prepared in `app/public/revistas/` (served by Expo web only; NOT part of the Android bundle):
  - `1001/` — **O Boticário, Ciclo 17/2026**, 176 pages: `capa.jpg` and `paginas/1.jpg … 176.jpg` (900 px wide).
  - `1002/` — **Jequiti, Episódio 17/2026 "Promos do Ano"**, 68 pages: same layout.
- Natura Ciclo 19 is not available yet (the brand site blocks automated download). Show no placeholder for it as if it existed.

## Build
1. In `data/revistas.ts` replace the 4 sample revistas with the two real ones: ids 1001 (marcaId 2, O Boticário, "Ciclo 17/2026", 176 pages) and 1002 (marcaId 3, Jequiti, "Episódio 17/2026 · Promos do Ano", 68 pages). Check `brands` order in `data/fixtures.ts` for the right marcaId. Keep one example revista in state PROCESSANDO only inside `/telas` state previews (`?estado=...`), not in the real list.
2. Images: on web, load `/revistas/<id>/capa.jpg` and `/revistas/<id>/paginas/<n>.jpg`. On native (no local files), keep the API contract path through the configured API base and show the honest "precisa de conexão" state when it can't load. Add `expo-image` caching/`contentFit="contain"` if not already used; lazy-load pages (current ±2), never all 176 at once.
3. Reader: the pages are portrait 1145×1614 (≈0.71). Make sure pinch/double-tap zoom stays sharp, page jump to 176 works, and the first page opens fast (show the Skeleton while loading, per `theme/Skeleton.tsx` if it exists).
4. List: covers are real now. Check the card layout with the real cover aspect ratio; no stretched or cropped covers. Show page count ("176 páginas") and cycle.
5. Natura: in the revistas list's empty-for-brand state, say "Natura: revista ainda não adicionada" only if the brand filter is on Natura; the ADMIN/MANAGER "Nova revista" flow stays as is.
6. Update `/telas` so the Revistas, Leitor and "ir para página" screens use the real revistas (ids 1001/1002); keep the empty, loading, error, offline and dark states.
7. Tests/TypeScript/web export must pass; `npm test` has revista tests that may reference ids 1–4: update them to the new ids with the same intent.

Do not copy files from `public/revistas` into native assets, do not add dependencies, and do not commit the images to git (they stay out of the public repository).

When done: run TypeScript, tests and web export; append the changed screens to `docs/design-notas.md`; final message = list of routes as `/route — Nome da tela` with state params. Write the report to `docs/codex-fase3f.md`.
