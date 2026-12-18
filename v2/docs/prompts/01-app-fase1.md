You are the design lead and builder of a brand-new mobile app, built from scratch. Write all UI copy in Brazilian Portuguese.

## What the app is
Stock control for **Tico e Tica · Perfumaria**, a small shop that resells Natura, O Boticário and Jequiti. The owner and a small team use it standing at the counter, product in hand. They receive delivery slips ("romaneio"), check expiry dates, take stock out with a reason, register customer orders, and read the brands' catalogs ("revistas", PDF pages).

The old app is in `../original` (read-only reference; do NOT copy its UI). Read these files first:
- `../original/PRODUCT.md`: users, roles, principles
- `../original/frontend/mobile/src/screens/*`: the behaviour to keep
- `../original/backend/java/src/main/java/com/perfumaria/estoque/service/InventoryService.java`: FEFO rules

Business rules that must stay:
- Stock is tracked per lot ("lote") with an expiry date. Stock leaves by FEFO (first to expire, first out), and every removal records a reason.
- Expired lots are flagged automatically.
- An order ("pedido") only moves stock once it is **confirmed**. It can be cancelled only before that.
- Roles: ADMIN and MANAGER manage the catalog; OPERATOR moves stock and orders; AUDITOR only reads.
- The phone app works offline with a sync queue, and shows its sync state.

Show what needs attention first: low stock, expiring soon, expired.

## Stack
- Expo (latest SDK) with expo-router and TypeScript, in a new folder `app/` inside the current directory.
- Use **native tabs** (expo-router NativeTabs) for the liquid-glass effect on iOS and the native bar on Android.
- The app MUST also run on web (`npx expo start --web`) with a visible tab bar fallback. I capture every screen from the web build into Figma for the client to review.
- For now use hardcoded data in `app/data/` with typed fixtures. Use real product names from these brands (e.g. Natura Essencial, Kaiak, Ekos; O Boticário Malbec, Lily, Floratta; Jequiti), with SKU, line ("linha"), lots, expiry dates and cost/sale prices. Quantities are sample values; keep them in one file so the API can replace them later. Every list also needs an honest empty state.

## Brand (binding)
Colors and logo are fixed. Brand wins over any skill.
- Green `#239e4b` (primary), dark `#147a37`, tint `#eaf7ee`.
- Pink `#dd6383` (secondary), dark `#ba4566`.
- Canvas `#f7f9f7`, surface `#ffffff`, ink `#17201b`, muted `#6f7872`, border `#e7ebe8`.
- Status pairs (bg/fg): success `#eaf7ee`/`#147a37`, warning `#fdf0d9`/`#8a5a12`, danger `#fbe3e1`/`#a13f3f`, neutral `#eceeed`/`#5f6762`.
- Derive a dark theme.
- Logo: copy `../original/frontend/web/public/logo-tico-e-tica.png` into `app/assets/`.
- Typography is free: pick Google Fonts that fit (not Inter, not Roboto).

## Design skills
These are installed in `~/.agents/skills`: impeccable, ui-ux-pro-max, animate-expo, no-ai-design-slop. Read each SKILL.md fully before writing any UI code. Each one has one job:
- **ui-ux-pro-max:** only the type pairing and spacing/radius scale. The colors already exist; keep them.
- **impeccable:** design and build every screen and component (hierarchy, layout, typography, spacing, UX copy).
- **animate-expo:** all motion, gestures, sheets, transitions and haptics. Animate only where it has a purpose, and respect reduced motion.
- **no-ai-design-slop:** the final check. Audit every screen before calling it done.

Rules:
- One design system for the whole app (`app/theme/`). No one-off colors, sizes or fonts.
- Touch targets are at least 48 dp. Text contrast is AA in both themes. Use tabular numbers for SKU, quantities and prices.
- Loading, empty and error are real screens.

## This phase (phase 1 of 3): build only this, then stop
1. The design system: tokens, type, and components (button, input, list row, status pill, metric, sheet, toast, sync indicator).
2. **Login** (redone from zero; logo + brand colors).
3. **Hoje** (home): attention first (expiring, expired, low stock), quick actions (Entrada de romaneio, Retirar, Novo pedido), and recent movements.
4. **Estoque**: searchable list with brand filter, sort and status.
5. **Produto**: detail with its lots ordered by expiry, and the actions.

Also create a route `/telas` that links to every screen and state built so far, including empty and error variants via query params, so I can open each one by URL.

When done:
- Run `npx expo export --platform web` or start the web server once to make sure it compiles. Fix all errors.
- Append to `docs/design-notas.md`, for each screen: its route, what no-ai-design-slop flagged, and what you changed.
- Your final message must be the list of routes, one per line, in the form `/route — Nome da tela`.
