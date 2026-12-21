# Fase 3d — Skeleton no carregamento de todas as telas

Você é o designer/engenheiro do app Tico e Tica Estoque (pasta `app/`). Leia `../../../brands/tico-e-tica/brand-guide.md` e `tokens.json` (só esses tokens) e `docs/desempenho.md` (não pode regredir).

## Pedido do dono
"Quero skeleton no carregamento em todas as páginas."

## O que fazer
- Um componente base reutilizável (ex.: `theme/Skeleton.tsx`): blocos com cantos da escala da marca, cor derivada de `border`/`canvas` (claro e escuro), brilho (shimmer) suave em Reanimated na UI thread; com reduced motion fica estático, sem brilho.
- Em CADA tela, troque o estado "carregando" atual (spinner/texto) por um skeleton com a MESMA forma do conteúdo final, para nada pular quando os dados chegam: Hoje (3 cartões de alerta, ações rápidas, lista de movimentações), Estoque (busca + filtros + linhas da lista), Produto (cabeçalho, preço, lotes), Entrada/Retirar, Pedidos, Novo pedido, Pedido, Histórico, Movimentação, Revistas (grade de capas), Leitor (página), Nova revista, Mais, Login (só o botão/sessão, se houver espera).
- Listas: um número fixo de linhas-fantasma que caiba na tela (ex.: 8), no mesmo componente de lista (FlashList) para manter a rolagem.
- Troca skeleton → conteúdo com fade curto (≤ 150 ms), sem salto de layout. Imagens de revista: skeleton até a imagem carregar (expo-image placeholder/transition).
- Acessibilidade: o container de carregamento tem `accessibilityState={{busy:true}}` e um rótulo "Carregando…"; os blocos são ocultos para leitores de tela.
- Cada tela deve poder ser forçada em carregamento com `?estado=carregando` (algumas já têm) para conferir e capturar no Figma.

## Entregue
- tsc sem erro, testes passando, `/telas` com link para o estado carregando de cada tela.
- Resumo curto em `docs/codex-fase3d.md`: arquivos tocados, rotas `?estado=carregando` de cada tela.
