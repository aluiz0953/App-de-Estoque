# Fase 3c — Barra de abas em ilha flutuante (mobile)

Você é o designer/engenheiro do app Tico e Tica Estoque (pasta `app/`). Leia antes: `../../../brands/tico-e-tica/brand-guide.md` e `tokens.json` (só esses tokens), `docs/desempenho.md` (não pode regredir nada do que a fase 3b mediu).

## Pedido do dono
"Quero transformar isso em uma ilha no mobile" — a barra inferior (Hoje · Estoque · Revistas · Pedidos · Mais) hoje é uma faixa colada na borda, de ponta a ponta. Ela deve virar uma **ilha flutuante**.

## O que fazer
- Arquivos: `app/(tabs)/_layout.tsx` (nativo, hoje NativeTabs) e `app/(tabs)/_layout.web.tsx` (web). Um único componente de barra compartilhado (ex.: `theme/TabIsland.tsx`) usado pelos dois, via `Tabs` do expo-router com `tabBar={...}`. Se NativeTabs não permitir a forma de ilha no Android, troque para `Tabs` com barra própria nos dois.
- Forma: pílula/cápsula com cantos totalmente arredondados, afastada das bordas (margem lateral e inferior da escala `space`), respeitando a safe area inferior; sombra suave + borda fina `border`; fundo `surface` (escuro: equivalente do tema). Largura máxima ~440 px centralizada em telas largas.
- Aba ativa: indicador em pílula verde-tint (`#eaf7ee` / token) atrás de ícone+rótulo, ícone e rótulo verde-escuro; transição do indicador entre abas com Reanimated na UI thread (≤ 220 ms), e com reduced motion aparece pronto, sem animar.
- Inativas: ícone + rótulo `muted`, rótulo ≥ 13 px. Cada alvo ≥ 48 px. Foco visível (anel verde + halo). Toque: :active encolhe a 98%; hover só em `@media (hover:hover)` no web.
- Acessibilidade: `role="tablist"`/`tab`, `aria-selected`, rótulos lidos.
- Conteúdo: listas e telas ganham `paddingBottom` = altura da ilha + margem + safe area, para o último item nunca ficar escondido atrás dela (inclui FlashList, leitor de revista, formulários com teclado aberto — a ilha some quando o teclado abre).
- Telas empilhadas fora das abas (produto, pedido, leitor em tela cheia) não mostram a ilha.
- Desempenho: a barra não pode re-renderizar as telas; memoize; sem blur pesado no Android (use cor sólida com leve transparência se quiser).

## Entregue
- tsc sem erro, testes passando, `/telas` atualizada.
- Resumo curto em `docs/codex-fase3c.md`: arquivos tocados, decisões, rotas para conferir (claro, escuro, teclado aberto, 360 px).
