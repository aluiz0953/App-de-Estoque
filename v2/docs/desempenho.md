# Fase 3b · Desempenho

## Resultados de 17/12/2026

O ponto de partida é a exportação encontrada ao retomar a fase interrompida. Ela já continha FlashList, contextos separados, persistência por linha e divisão de código. A árvore do app estava sem histórico versionado para recuperar uma exportação anterior à fase com os mesmos produtos e revistas. Por isso, a comparação web mede só o trabalho após a retomada. Para a gravação, reproduzi separadamente a estratégia antiga com um arquivo JSON.

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Estoque real, 1.141 ativos, primeira linha | 768 ms | 721 ms |
| Estoque, 2.000 ativos, primeira linha | 532 ms | 477 ms |
| Histórico, 20.000 registros, primeira linha | 763 ms | 719 ms |
| Leitor O Boticário, 176 páginas, montagem da página 1 | 712 ms | 685 ms |
| Leitor Jequiti, 68 páginas, montagem da página 1 | 728 ms | 686 ms |
| Rolagem simulada, Estoque real | 19 ms | 21 ms |
| Rolagem simulada, Estoque com carga | 16 ms | 18 ms |
| Rolagem simulada, Histórico com carga | 19 ms | 20 ms |
| Renderizações adicionais de Estoque e Histórico ao mostrar e limpar um aviso | 0 em cada | 0 em cada |
| Entrada ou retirada, mediana em disco no computador | 17,44 ms | 1,34 ms |
| Entrada ou retirada, p95 | 20,61 ms | 1,74 ms |
| JS inicial indicado no HTML, bytes | 2.868.648 | 2.433.528 |
| JS inicial com gzip por arquivo, bytes | 627.161 | 586.779 |
| Todo o JS exportado, bytes | 3.636.599 | 3.638.489 |
| Duas capas usadas na lista web, bytes | 246.635 | 68.171 |
| Páginas antecipadas no meio da edição | 4 | 2 |

O JS inicial caiu 15,2%. A primeira instalação ainda precisa obter o catálogo de 436.292 bytes para popular o banco. Aberturas com dados locais dispensam essa carga. O tamanho total de JS subiu 1.890 bytes. O worker do PDF (535.661 bytes) e o leitor (8.656 bytes) continuam fora dos scripts iniciais.

## Como medir

- Em `app/`, execute `npx tsc --noEmit`, `npm test` e `npx expo export --platform web`. O TypeScript passou, os 19 testes passaram e a CLI informou `Exported: dist`. Os 248 JPEGs exportados conferem byte a byte com a pasta pública, incluindo 244 páginas, duas capas originais e duas miniaturas.
- Para medir o DOM, execute `node tests/web.bench.cjs dist 4` com jsdom 31.3 disponível via `NODE_PATH` fora do app. Use apenas uma exportação local confiável. O teste serve os arquivos em loopback e instrumenta as respostas em memória. Usa Node 26.15 no Windows, uma janela nova por rota, dimensões simuladas de 390 × 740 e as mesmas linhas pré-carregadas em ambas as versões, inclusive o conjunto de carga corrigido. Descartei a primeira rodada e usei a mediana das três seguintes. O tempo parte da criação da janela e vai até o primeiro SKU, motivo de movimento ou elemento da página no DOM. Inclui inicialização e roteamento, com consulta a cada 5 ms. A ordem fixa e o aquecimento do processo afetam os números. Compare cada rota com ela mesma.
- O teste desloca a lista em 3.300 px e mede até a troca de texto das linhas, consultando a cada 3 ms. Os resultados subiram de 1 a 2 ms, dentro da resolução da consulta. Há variação entre rodadas. Contadores nas funções de Estoque e Histórico registram o efeito isolado de um aviso, sem alterar o estoque. O teste confere se a mensagem aparece. Os contadores dependem da forma do código gerado pelo Metro.
- O Chromium não pôde iniciar e o acesso ao Zen foi negado. O jsdom simula fontes, medidas e leitura local. Não mede pintura, decodificação dos JPEGs, FPS nem fluidez visual. Em uma verificação separada com IndexedDB simulado por fake-indexeddb, abri o índice, listas, seletores de produto, Hoje, leitor de carga e as páginas 176 e 68 das edições reais. Nenhum pacote de medição entrou nas dependências do app.
- Execute `node tests/save.bench.cjs`. O teste usa a mesma operação de domínio e compara serialização integral com gravação e flush de arquivo contra o adaptador SQL da aplicação com SQLite em disco, WAL e transação. Foram seis aquecimentos e 60 operações alternadas, com 20.000 movimentos iniciais. O banco reabriu a leitura com 20.066 registros. O arquivo é uma aproximação do caminho antigo. O teste não inclui a ponte do AsyncStorage, o driver Android ou a atualização visual. O alvo de 100 ms foi atingido no computador.

## Mudanças e limites

1. **Listas.** Estoque, Histórico, Pedidos, Revistas, Telas e seletores de produto usam FlashList v2 como superfície principal. As linhas usam chaves estáveis e componentes memoizados. Pedidos separa cabeçalhos e pedidos por tipo. A v2 mede as células automaticamente, inclusive textos quebrados e fontes ampliadas. Não aceita a antiga propriedade de estimativa de altura. Coleções dentro de formulários passam a uma lista de altura limitada acima de 30 itens. Os quatro movimentos de Hoje continuam limitados.
2. **Atualizações.** Produtos, movimentos, pedidos, fila, revistas, sessão, rede, data e ações têm assinaturas separadas. Os objetos de sessão e rede são memoizados. O aviso fica fora das listas. A data só muda na virada do dia. O tema é resolvido uma vez na raiz, evitando que cada texto observe parâmetros de navegação e o esquema do sistema.
3. **Persistência.** O nativo usa expo-sqlite com tabelas por entidade, fila própria e índices de posição, SKU e data. A web usa IndexedDB transacional sem exigir isolamento de origem para WASM. A primeira abertura importa as chaves antigas, converte pedidos de um item e preserva saldos e fila. O marcador de inicialização participa da transação. A sessão continua no AsyncStorage. Uma baixa simples grava produto, movimento e evento. O aceite simulado limpa apenas a fila. As leituras usam lotes de 512 linhas e a gravação inicial usa blocos de 120 no SQLite e 256 na web. O estado ainda mantém o histórico completo em memória depois da leitura. O consumo de memória e a cópia do vetor ao inserir continuam crescendo com o histórico.
4. **Imagens.** Logo, capa e página usam expo-image. A lista web solicita capas de 240 px de largura. O leitor mantém a proporção de cada revista, reserva espaço durante a carga, permite redução na decodificação e usa chave de reciclagem. Só antecipa vizinhas imediatas após sucesso da página atual. O nativo usa cache em disco. A web depende do navegador e dos cabeçalhos HTTP. As edições reais ficam na prévia web. No nativo, imagens reais exigem uma URL da API. O registro de sucesso não impede a remoção posterior do cache.
5. **Busca.** Estoque e seletores adiam a filtragem com `useDeferredValue`. A chave sem acentos fica em WeakMap por produto. Hoje e Estoque compartilham um resumo por produto e dia. A contagem distingue lotes e produtos e ignora arquivados e lotes sem saldo. Histórico reaproveita o vetor sem filtros e usa um mapa para resolver nomes por SKU.
6. **PDF.** Na web a leitura ocorre em worker. No nativo o limite é 2 MB, com orientação para usar o computador, carga sob demanda e análise cooperativa do pdf-lib. O formulário sinaliza leitura e progresso. A demonstração lê a contagem e simula conversão e envio. O parser nativo ainda pode ocupar a thread JS entre pausas.
7. **Movimento.** Gestos e barra de progresso usam valores compartilhados e transformações do Reanimated. Avisos e painéis usam opacidade e deslocamento com redução de movimento. As listas não animam layout.
8. **Abertura.** Os quatro pesos usados são 400, 500, 700 e 800. O splash aguarda fontes e dados locais ou a tela de recuperação. O leitor e o cadastro têm arquivos de rota próprios na web. A câmera é importada ao tocar no leitor de código. O catálogo entra sob demanda ao inicializar o banco.

## Validação no aparelho

Abra `/telas` e escolha **Carga grande** ou acesse `/estoque?carga=grande`, `/historico?carga=grande`, `/pedidos?carga=grande`, `/revistas?carga=grande` e `/revista?carga=grande&id=1`. O banco isolado começa com 2.000 produtos ativos com saldo, 20.000 movimentos, 300 pedidos e dez revistas de 60 páginas. As edições de carga são sintéticas. A seleção persiste ao navegar dentro do fluxo. Voltar a `/telas` restaura o banco normal. Para conferir fotos reais na web, abra `/revista?id=1001` e `/revista?id=1002`.

Em Android de 2–3 GB, use uma compilação de produção. Compare instalação limpa e reabertura, memória após rolagem longa, quadros perdidos, busca com teclado aberto, gravação offline e reconexão. Confira a câmera, o PDF próximo ao limite, rotação, zoom, gestos, retorno tátil e redução de movimento. Teste as imagens com rede lenta e após expulsão do cache. A fluidez nesses aparelhos continua sem confirmação.
