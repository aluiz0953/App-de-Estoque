# Fase 3d · Skeletons

Em `/telas`, abra **Carregando** em cada seção. Para conferir o tema escuro, acrescente `&tema=escuro`. O brilho e a transição de 130 ms respeitam a redução de movimento. Revistas conserva o formato da lista atual, com capa e detalhes lado a lado.

| Tela | Prévia |
| --- | --- |
| Hoje | `/hoje?estado=carregando` |
| Estoque | `/estoque?estado=carregando` |
| Produto | `/produto?estado=carregando` |
| Entrada | `/entrada?estado=carregando` |
| Retirar | `/retirar?estado=carregando` |
| Pedidos | `/pedidos?estado=carregando` |
| Novo pedido | `/novo-pedido?estado=carregando` |
| Pedido | `/pedido?estado=carregando` |
| Histórico | `/historico?estado=carregando` |
| Movimentação | `/movimentacao?estado=carregando` |
| Revistas | `/revistas?estado=carregando` |
| Leitor | `/revista?estado=carregando&id=1001` |
| Nova revista | `/nova-revista?estado=carregando` |
| Mais | `/mais?estado=carregando` |
| Login | `/login?estado=carregando` |

## Arquivos em app/

- `theme/{Skeleton,ui,flows,controls,catalog}.tsx` reúne os blocos, estados de página, linhas na FlashList e imagens.
- `data/context.tsx` e `app/_layout.tsx` iniciam fontes e dados em paralelo. A web mostra a espera após 120 ms. O nativo mantém o splash.
- `app/{(tabs)/estoque,login,revista,telas}.tsx` integra as exceções e a navegação.
- `tests/web.bench.cjs` ganhou a opção `--skeleton`. Rode `node tests/web.bench.cjs dist-skeleton --skeleton` com jsdom no NODE_PATH após exportar a web para `dist-skeleton`.

TypeScript sem erros, 19 testes passaram e as 15 rotas exibiram o rótulo, o estado ocupado e blocos ocultos no DOM. O jsdom não mede pintura, FPS nem deslocamento visual em aparelho.

Comparando `dist-island` com `dist-skeleton` na mesma máquina, a mediana das três rodadas após aquecimento foi de 453 para 489 ms no Estoque, 473 para 498 ms na carga grande, 770 para 772 ms no Histórico e 761/713 para 702/703 ms nos leitores. A rolagem passou de 23/26/16 para 24/28/16 ms. Avisos mantiveram zero renderizações extras. O JS inicial cresceu 2.472 bytes com gzip. Não foi possível descartar regressão na abertura do Estoque.
