# Fase 3f · Revistas atuais

## Entrega

| Edição | Marca | Páginas | JPEG | Leitor |
| --- | --- | ---: | --- | --- |
| Ciclo 17/2026 | O Boticário (2) | 176 | 900 × 1269 | /revista?id=1001 |
| Episódio 17/2026 · Promos do Ano | Jequiti (3) | 68 | 900 × 1350 | /revista?id=1002 |

A lista mantém o desenho aprovado. O filtro `/revistas?marca=1` explica a ausência da Natura. A amostra em processamento aparece apenas com `estado=processando`. A gestão de PDFs continua simulada. A migração reconhece as amostras antigas pelo ID e total de páginas, conserva cadastros locais e respeita exclusões posteriores. Uma base já vazia permanece vazia.

## Imagens e leitura

- A web lê os arquivos em `/revistas/<id>/capa.jpg` e `/revistas/<id>/paginas/<n>.jpg`. O Metro preserva os parâmetros da rota diante da pasta pública homônima. Na hospedagem estática, encaminhe a rota da lista ao index da aplicação preservando a consulta e sirva os JPEGs diretamente.
- O projeto não tinha uma base de API definida. No nativo, usei `EXPO_PUBLIC_API_URL` com alternativa `EXPO_PUBLIC_API_BASE_URL`. Os caminhos seguem o contrato sem extensão. Sem base ou em falha de imagem, a interface informa “Precisa de conexão”.
- A imagem atual tem prioridade. Após o carregamento, o leitor antecipa até duas páginas de cada lado. O expo-image usa contain e cache em memória e disco no nativo. A web depende do cache do navegador e dos cabeçalhos do servidor. O Metro envia no-store. O registro local de sucesso não garante que a imagem continue em cache.
- Não havia theme/Skeleton.tsx. Um bloco estático do tamanho da página indica a carga. O zoom mantém a resolução disponível de 900 px e usa a proporção de cada edição. Pinça e toque duplo preservam os gestos e as transformações existentes, sem animação adicional.
- Nenhuma dependência nova. A pasta pública está ignorada pelo Git. Nenhuma imagem foi adicionada aos assets nativos ou enviada ao repositório.

## Verificação

- TypeScript sem erros. Os 17 testes passaram, incluindo migração SQLite, limites, caminhos e pré-carregamento.
- O servidor Expo entregou os 246 JPEGs idênticos aos originais. A comparação binária passou também em app/dist.
- A CLI informou `Exported: dist` e permaneceu ativa. A repetição pelo ponto de entrada expoExport com encerramento explícito após a resolução da operação concluiu a exportação web.
- Com Expo em desenvolvimento e jsdom, verifiquei o índice, as capas, o filtro Natura, processamento, exclusão, vazio, carga, erro, modo offline, tema escuro, os dois painéis de página e a página 68 da Jequiti. Digitar 176 e confirmar exibiu “176 de 176” e o endereço do JPEG correspondente. O teste usou armazenamento e medidas simulados.
- O navegador integrado estava indisponível. A inspeção visual em navegador real, gestos, rotação, cache persistente e conexão à API em aparelho físico ficaram sem validação.

