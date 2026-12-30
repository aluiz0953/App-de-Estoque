# Fase 3g · Movimento no balcão

Os caminhos da tabela partem de `app/`. As curvas usam `Easing.bezier`. Entrada usa (0.23, 1, 0.32, 1), gaveta usa (0.32, 0.72, 0, 1) e movimento usa (0.77, 0, 0.175, 1).

| Tela e efeito | Propósito | Frequência | Duração | Curva | Arquivo |
| --- | --- | --- | --- | --- | --- |
| Button, ícone e texto a 0,97 no toque e retorno a 1 | Feedback | Dezenas/dia | 110 ms por trecho | Entrada | theme/ui.tsx |
| Sheet, painel sobe 40 px e véu aparece, ambos voltam ao fechar | Orientação | Ocasional | 250 ms | Gaveta | theme/ui.tsx, theme/tokens.ts |
| Toast, sobe 16 px e volta para baixo | Feedback | Ocasional | 160 ms | Entrada | theme/ui.tsx, data/context.tsx |
| Check após gravar entrada, romaneio, retirada, criação ou confirmação de pedido | Confirmação | Ocasional, uma vez por gravação | 160 ms | Entrada | theme/ui.tsx, data/context.tsx |
| Tutorial, apresentação do conteúdo na abertura, 8 px | Explicação | Rara | 180 ms | Entrada | app/tutorial.tsx |
| Tutorial, indicador ativo com scaleX em espaço fixo | Estado | Rara | 160 ms | Movimento | app/tutorial.tsx |

Painel, aviso, check e apresentação entram com opacidade de 0 a 1 e escala de 0,95 a 1. O véu usa apenas opacidade. A redução de movimento entrega os estados finais imediatamente. O indicador troca de estado sem interpolação nesse modo. A área de toque permanece fixa. O hover de Tap fica restrito à web.

`Presence` conserva o conteúdo durante a saída. O progresso volta do valor corrente com `withTiming`. Substituir o aviso atual troca o texto sem reiniciar o painel. Os 2.600 ms são o tempo de leitura. A vibração leve só ocorre no nativo após persistir entrada, romaneio, retirada ou confirmação de pedido. Criar rascunho e gerenciar revistas não vibram.

## Decisões de frequência

- Tap genérico inclui linhas e controles repetidos. Só Button ativa a escala. Busca, rolagem, linhas de Estoque, quantidades, números e troca de abas continuam sem novos efeitos.
- Hoje exibe contagens e movimentos para consulta imediata. Pedidos recicla células na FlashList. Descartei o escalonamento nas duas telas para manter os dados visíveis desde o primeiro quadro.
- Pill também aparece em linhas recicladas. Um crossfade poderia misturar estados de pedidos distintos. A confirmação já tem feedback no aviso.
- O tutorial já pagina horizontalmente por gesto. A apresentação ocorre só na abertura para evitar uma segunda entrada sobre a página que já apareceu durante o gesto. O indicador antes trocava a largura diretamente.
- Mantive o fade de 130 ms do skeleton em `theme/Skeleton.tsx`. Com redução de movimento, o conteúdo aparece pronto.

## Verificação

TypeScript sem erros com `tsc --noEmit`. Passaram 21 de 21 testes de `npm test` e as 15 rotas de `node tests/web.bench.cjs dist-after3g --skeleton`.

Exportações web locais antes e depois, Node 26.15 e jsdom externo via NODE_PATH. Executei `node tests/web.bench.cjs dist-before3g 4` e o mesmo comando com `dist-after3g`. Descartei a primeira rodada e usei a mediana das três seguintes.

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Primeira linha, 1.141 produtos | 463 ms | 448 ms |
| Primeira linha, 2.000 produtos | 510 ms | 495 ms |
| Rolagem simulada, 1.141 produtos | 28 ms | 27 ms |
| Rolagem simulada, 2.000 produtos | 25 ms | 22 ms |
| Renderizações extras por aviso, Estoque e Histórico | 0 | 0 |
| JS inicial do HTML, bytes | 2.441.075 | 2.444.311 |
| JS inicial com gzip por arquivo, bytes | 588.833 | 589.822 |
| JS total exportado, bytes | 3.597.988 | 3.602.798 |

O JS inicial comprimido cresceu 989 bytes (0,17%). Na carga grande, a primeira linha variou de 464 a 558 ms antes e de 451 a 546 ms depois. As medianas não indicam regressão, mas a variação impede afirmar ganho de velocidade. O jsdom mede mudanças no DOM. Pintura, FPS, resposta tátil e interrupção visual em Android de 2–3 GB ainda precisam de validação em aparelho.
