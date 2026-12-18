Phase 3b of the same Expo app in `app/`: **performance**. The owner requires the app to feel fluid on any smartphone, including cheap Android phones (2–3 GB RAM, slow storage, older CPUs). Do not change the visual design, copy or behavior; this phase is only about speed and smoothness. Reread `docs/design-notas.md` first so you keep what was decided.

## What the orchestrator found (verify each, then fix the root cause)
1. **No list is virtualized.** Every screen wraps its content in `Page` (`theme/ui.tsx`, a `ScrollView`) and renders lists with `.map`. Estoque has ~290 real products and will grow; Histórico grows forever; Revistas will have many pages. On a low-end phone this means slow first render, high memory and dropped frames while scrolling. Use a virtualized list (`@shopify/flash-list` v2, installed with `npx expo install`) for Estoque, Histórico, Pedidos, Revistas list and any list that can pass ~30 rows. Stable `keyExtractor`, memoized row components, no inline closures recreated per row where it matters, fixed or estimated item size.
2. **One context holds everything** (`data/context.tsx`): store, catalogs, toast message, `today` ticking every 30 s, offline flag. Any toast or tick re-renders every screen that calls `useData()`. Split it so a screen only re-renders when the slice it reads changes (separate contexts, or a small external store read with `useSyncExternalStore` and selectors). Memoize the provider value.
3. **Every save rewrites the whole database as one JSON string** in AsyncStorage (`save()` → `JSON.stringify(next)`), and movements grow without bound. On slow storage this blocks the JS thread on every stock movement. Move local data to `expo-sqlite` (one table per entity, writes per row, indexes on sku/date, the offline sync queue as its own table), keeping the same behavior and the existing migration of phase-1 data. If you judge SQLite too big for this phase, at minimum split keys so a movement does not rewrite products and catalogs, and say so.
4. **Images.** The logo uses React Native `Image`; use `expo-image` everywhere. Revista pages/covers: `expo-image` with disk cache, `recyclingKey`, sized to the screen (never decode a full-size page into a thumbnail), prefetch only the next and previous page, placeholder while loading.
5. **Search and filters.** Filtering runs on every keystroke over the whole list. Use `useDeferredValue` (or a short debounce) and precompute a normalized search key per product once.
6. **PDF processing on the phone** (`app/nova-revista.tsx`, `pdf-lib`). Turning a catalog PDF into page images is heavy for a cheap phone. Keep it lazy-loaded (it already is) and make it clearly the web/desktop path; on a phone, either limit it or show that it's better done from the computer. Never block the UI thread; show progress.
7. **Animations.** Everything that moves must run on the UI thread (Reanimated), animate only transform and opacity, and respect reduced motion. No layout animations on long lists.
8. **Startup.** Load only the font weights actually used; keep the splash until fonts and local data are ready (already done); lazy-load heavy screens that aren't on the first path (revista viewer, PDF import, camera/scanner).

## Targets (measure before and after, report the numbers)
- Build a stress fixture behind a param (e.g. `?carga=grande`): 2,000 products, 20,000 movements, 300 orders, 10 revistas of 60 pages. All screens must stay usable with it.
- Estoque and Histórico with the stress fixture: first render and scroll with no visible jank; report render time measured in the web build.
- A stock movement (entrada/retirada) with the stress fixture: report how long the save takes; target well under 100 ms.
- Count re-renders (React Profiler or a dev counter): a toast must not re-render the lists.
- Report the web export bundle size before and after; pdf-lib and the viewer must stay out of the initial chunk.

Do not add libraries beyond what these fixes need. Keep `/telas` working and add the stress-fixture entries to it.

When done:
- Run TypeScript, the tests (add tests for the storage layer and the selectors) and the web export.
- Write `docs/desempenho.md`: each problem, what you changed, the before/after numbers, and what can only be confirmed on a real low-end Android device.
- Your final message must be the before/after table and the list of changed files.
