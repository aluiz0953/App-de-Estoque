Phase 3a of the same Expo app in `app/`: the **Revistas** tab. The owner asked for it explicitly; it existed in the old app. Keep the same brand rules, design skills, design system and data rules as phases 1 and 2. Reread `docs/prompts/01-app-fase1.md`, `docs/prompts/02-app-fase2.md` and `docs/design-notas.md` first.

## What revistas are
The brands' sales catalogs (Natura, Boticário, Jequiti): PDFs turned into page images. The team opens them on the phone to show products to customers and to look up items. Read the old screens for behavior (not for looks): `../original/frontend/mobile/src/screens/RevistasScreen.js`, `RevistaViewerScreen.js`, `src/components/RevistaImagem.js`, and the web `../original/frontend/web/src/pages/RevistasPage.jsx`, `RevistaViewerPage.jsx`.

The new API contract is in `api/src/rotas/revistas.ts` (read it): `GET /revistas` (list with brand, title, total_paginas, status PROCESSANDO/PRONTA), `GET /revistas/:id/capa`, `GET /revistas/:id/paginas/:n`, and for ADMIN/MANAGER: create, upload pages, finalize, delete. Shape the app's data layer to match this contract (mock it locally, like the other screens).

## Build
1. **Revistas is a native tab.** Tabs become: Hoje, Estoque, Revistas, Pedidos, Mais. Update both `(tabs)/_layout.tsx` and `(tabs)/_layout.web.tsx`.
2. **Lista de revistas**: grouped or filterable by brand; the cover leads each item; title, brand, page count. A revista still PROCESSANDO shows that state honestly and can't be opened.
3. **Leitor (viewer)**: full-screen page reader. Swipe between pages, pinch/double-tap zoom, page indicator ("12 de 48"), jump to a page, close. Keep the page as the hero; chrome hides on tap. Works in portrait and landscape.
4. **Gestão (ADMIN/MANAGER only)**: add a revista (brand, title, pick a PDF), a processing/progress state, delete with confirmation. OPERATOR and AUDITOR only read.
5. States: empty (no revistas yet), loading, error, offline (show what's cached, say the rest needs connection), dark theme.

Covers and pages: there are no real catalog images in the repo. Do not invent brand artwork or fake product photos. Use an honest neutral placeholder page (brand color block + title + "Exemplo") and mark the demo data as example, the same way the other screens do.

Add every new screen and state to `/telas`. Before you finish, open `/telas` and the new routes in dev mode (`npx expo start --web`) and make sure they render with no runtime error.

When done:
- Run TypeScript, the tests and the web export.
- Append each new screen to `docs/design-notas.md`, same format.
- Your final message must be the list of new routes, one per line, as `/route — Nome da tela`, with their state params.
