# Fase 3c · Ilha de abas

Os dois layouts em `app/app/(tabs)/_layout{,.web}.tsx` usam `Tabs` e a mesma barra em `app/theme/TabIsland.tsx`. A cápsula tem 68 px de altura, até 440 px de largura, fundo sólido e indicador de 180 ms pelo Reanimated. Com movimento reduzido, a seleção muda imediatamente.

Em `app/theme/`, `tokens.ts`, `ui.tsx` e `list.tsx` reservam 80 px mais a área segura no fim da rolagem das abas. Essa reserva permanece durante a digitação para evitar redimensionar as listas. Apenas a barra acompanha o teclado. Na web, a detecção usa foco em campo de texto e ponteiro de toque ou redução da área visível.

## Conferência

- Em `/telas` (`app/app/telas.tsx`), abra Hoje em tema claro e Estoque em tema escuro. A 360 px, percorra as cinco abas e confira o foco e os rótulos.
- Em `/estoque?carga=grande`, toque na busca, feche o teclado e role até o último produto. Repita a rolagem em `/pedidos` e `/revistas`.
- Abra um produto ou pedido e o leitor em `/revista?id=1001`. A ilha deve desaparecer e voltar ao retornar.
- Em `app/`, com jsdom 31.3 disponível, execute `node tests/web.bench.cjs dist-island 1 --island` após exportar a web em `dist-island`. O teste simula medidas do DOM e não verifica a pintura nem o teclado do aparelho.

## Resultado

A ilha comunica sua altura ao navegador na montagem. O layout nativo evita incluir a barra duas vezes no grafo web. Em `app/metro.config.js`, duas passagens de minificação e saída UTF-8 reduziram o JS inicial para 2.429.438 bytes (585.772 com gzip) e o total para 3.580.615 bytes.

TypeScript, 19 testes e verificação da ilha passaram. Com o Metro encerrado, em quatro rodadas de `node tests/web.bench.cjs dist-island 4`, descartando a primeira, as medianas foram 420/451 ms em Estoque real/com carga, 723 ms em Histórico e 686/679 ms nos leitores. Histórico e O Boticário ficaram 4 e 1 ms acima da fase 3b, dentro do intervalo de consulta de 5 ms. Rolagem em 18/15/12 ms, sem renderizações extras por aviso ou ao focar a barra em Estoque. Falta validar em aparelho.
