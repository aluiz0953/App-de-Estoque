# Fase 3g — Animações com propósito (Reanimated + HIG)

Você é o designer/engenheiro do app Tico e Tica Estoque (pasta `app/`). Leia `../../../brands/tico-e-tica/brand-guide.md`, `docs/desempenho.md` (NÃO pode regredir: celulares fracos, lista de 1.141 produtos) e `docs/codex-fase3d.md` (skeleton, já feito).

## Pedido do dono
"Coloca mais animações." Direção: filosofia de animação do Emil Kowalski + Apple Human Interface Guidelines. GSAP NÃO serve (só anima DOM; o app é APK): use só **react-native-reanimated** (já instalado), que roda no nativo e na web.

## Regras (cada animação nova precisa passar em todas; as que reprovam NÃO são feitas)
1. **Porta de frequência.** Ação feita 100+ vezes/dia (digitar na busca, rolar a lista, trocar de aba, +/- de quantidade repetido) = sem animação nova. Dezenas/dia = quase imperceptível. Ocasional (sheets, toasts, salvar) = animação normal. Rara/primeira vez (tutorial, sucesso de salvar, estado vazio) = onde mora o "encanto".
2. **Propósito nomeado** em uma palavra: feedback, consistência espacial, indicação de estado, evitar mudança brusca, explicação. Sem propósito = não faça. Dados que a pessoa lê/age (números de estoque, listas) não se mexem por estilo.
3. **Só `transform` e `opacity`.** Nunca animar width/height/margin/padding/top/left. Nunca `scale(0)`: entradas partem de scale 0,95 + opacity 0.
4. **Curvas e tempos (valores fixos, não invente):** `Easing.bezier(0.23, 1, 0.32, 1)` para entradas/saídas; `Easing.bezier(0.77, 0, 0.175, 1)` para mover/morfar na tela; `Easing.bezier(0.32, 0.72, 0, 1)` para sheet/gaveta. Nunca ease-in. Toque (press) 100–160 ms; tooltip/pop pequeno 125–200 ms; sheet 200–300 ms; **nada de UI acima de 300 ms**. Mola só para gesto/indicador: `withSpring` equivalente a duration 0,5 / bounce 0,2 (sem quicar em UI comum).
5. **Interrompível:** nada de animação que reinicia do zero se tocada duas vezes (toast, alternância): use transição que parte do valor atual (`withTiming` sobre o valor corrente). A saída segue o caminho inverso da entrada.
6. **Entradas em lista: stagger 30–80 ms**, só na PRIMEIRA montagem da tela, limitado aos primeiros 8 itens; jamais durante rolagem/reciclagem da FlashList.
7. **Redução de movimento (`useReducedMotion`):** sem deslocamento/escala; fica só fade curto (≤ 150 ms) ou nada. Tudo aparece pronto.
8. **Web:** efeitos de hover só em `@media (hover:hover)` (no RN web use o estado hover do Pressable apenas quando `Platform.OS==='web'`); no toque, resposta em press.
9. **HIG:** o movimento reforça a relação espacial (o que abre de baixo sai por baixo), feedback imediato ao toque (press com escala 0,97–0,98, nunca menos), alvos ≥ 44/48 px mantidos, sem efeito de vidro/blur, sem decoração. Haptics leves (`expo-haptics`, já instalado) só em confirmações reais no nativo (salvar entrada/saída, confirmar pedido); nunca em rolagem ou toque comum.

## Candidatos (decida cada um pela porta de frequência; registre os que rejeitar)
- Feedback de toque central em `Tap`/`Button` (`theme/ui.tsx`): escala 0,97 + volta, 100–160 ms. Vale para o app todo.
- Sheet (`Sheet` em `theme/ui.tsx`): sobe com 250 ms (curva de gaveta) e véu com fade; sai pelo mesmo caminho.
- Toast: entra por baixo, sai por baixo, interrompível.
- Sucesso ao salvar entrada/retirada/pedido (`Operation`/fluxos): check que aparece com 0,95→1 + fade, uma vez por salvamento.
- Hoje e Pedidos: entrada escalonada dos cartões só na primeira montagem.
- Troca de estado de um `Pill` (ex.: rascunho → confirmado): crossfade curto.
- Tutorial: conteúdo do passo entra com fade + 8 px de deslocamento; indicador de passos já anima largura — troque por transform (scaleX) se for o caso.
- Skeleton → conteúdo: já tem fade de 130 ms; só confira.
NÃO animar: busca, rolagem, linhas da lista de Estoque, troca de abas (a ilha já tem indicador), números de estoque.

## Entregue
- `tsc` sem erro; testes passando (rode `npm test`); nenhum aumento relevante de JS (`docs/desempenho.md`): compare com `tests/web.bench.cjs` (Estoque, carga grande) e diga os números antes/depois.
- Resumo em `docs/codex-fase3g.md`: tabela com cada animação feita (tela, propósito, tier de frequência, duração, curva, arquivo) e a lista do que rejeitou e por quê.
