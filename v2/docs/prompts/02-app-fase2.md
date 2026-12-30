Phase 2 of 3 of the same Expo app in `app/`. Keep the same brand rules, design skills, design system and data rules as phase 1. Reread `docs/prompts/01-app-fase1.md` and `docs/design-notas.md` first.

## Fix first (found by the orchestrator in the browser)
1. `/telas` crashes in dev (`npx expo start --web`) with: "[expo-router]: You are passing an array of styles to a child of <Slot>". The cause is `<Link asChild>` around a child that has an array `style`, in `app/telas.tsx` around lines 70-75. Flatten the styles with `StyleSheet.flatten`, or drop `asChild`. Then check that every `Link asChild` in the app has no array styles.
2. The initial "Carregando…" splash text has almost no contrast (light green on white). It must be AA.

## Build in this phase
1. **Entrada de romaneio**: a full flow, not a sheet. Pick or scan the product (search by SKU/name), then lot code, expiry date, quantity (numeric keypad) and cost. Several items can go on one slip ("romaneio") before confirming. End with a review screen.
2. **Retirar**: remove stock from a product. The system suggests lots by FEFO. The reason is required (venda, avaria, vencido, uso interno, brinde, ajuste). Insufficient stock is blocked with a clear message; nothing is half-applied.
3. **Pedidos**: an order list grouped by state (pendente, confirmado, cancelado).
4. **Novo pedido**: customer, items and total.
5. **Detalhe do pedido**: confirm (moves stock), or cancel (only before confirming).
6. **Histórico**: the movement history with filters by type, reason and period.
7. **Detalhe da movimentação**.

Add the new screens to the native tabs where it makes sense. The tabs are Hoje, Estoque, Pedidos and Mais; Histórico can live under Mais or Hoje.

Add every new screen and state (empty, error, loading, dark) to `/telas`. Before you finish, open `/telas` in dev mode (`npx expo start --web`) and make sure it renders with no runtime error. A clean export alone is not enough; dev mode throws errors that the export hides.

When done:
- Run TypeScript, the tests and the web export.
- Append each new screen to `docs/design-notas.md`, in the same format: route, what no-ai-design-slop flagged, what you changed.
- Your final message must be the list of new routes, one per line, as `/route — Nome da tela`, with their state params.
