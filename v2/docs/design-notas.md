# Fase 1 · Tico e Tica

Revisão com no-ai-design-slop em 17/12/2026. As quantidades, os códigos, os lotes, os preços e os movimentos são exemplos de `app/data/fixtures.ts`. O logo veio de `../original/frontend/web/public/logo-tico-e-tica.png`. Os frascos vetoriais são ilustrações de identificação, sem compromisso de reproduzir a embalagem comercial.

## Login — /login

A revisão apontou baixo contraste entre os campos em repouso e o fundo. Reforcei a borda nos dois temas, mantive rótulos acima dos campos e reservei a área ilustrada para o logo. O botão de demonstração preenche a conta de administração. As contas locais são `ana`, `gerente`, `operador` e `auditor`, todas com senha de demonstração `1234`. O app guarda a escolha de sessão sem salvar a senha digitada. A raiz `/` escolhe Login ou Hoje conforme a sessão.

## Hoje — /hoje

O risco era transformar os alertas em números decorativos sem destino e competir com os atalhos. Agrupei as pendências em linhas que abrem o filtro correspondente. A validade conta lotes, o estoque baixo conta produtos e inclui os zerados. Cada movimentação mostra sentido, quantidade e motivo. O painel completo acrescenta responsável e lotes. Sem movimentos, o texto explica o que aparecerá ali.

## Estoque — /estoque

O excesso de selos podia esconder o saldo. Reservei uma coluna à direita, alinhei a identificação à esquerda e mantive as situações simultâneas quando um mesmo item tem lotes com validades diferentes. A busca aceita SKU, marca e linha sem distinguir acentos. Separei estoque vazio de busca sem resultado e incluí uma ação para limpar os filtros.

## Produto — /produto?sku=76424

A revisão identificou risco de confundir o lote vencido no topo com aquele que deve sair primeiro. Mantive a ordem por validade, sinalizei o vencido, marquei o primeiro lote utilizável e repeti o código dele na retirada. No exemplo, 3 e 8 unidades compõem o saldo de 11. As 2 vencidas ficam de fora. Reforcei o contraste das tampas dos frascos no tema escuro. O painel de gestão só aparece para administração e gerência.

## Índice — /telas

Uma lista única de URLs dificultava separar variantes com nomes repetidos. Agrupei os links por tela e usei a linha inteira como alvo. As variantes usam `?estado=vazio`, `?estado=erro`, `?estado=carregando` e `?tema=escuro`. O login vazio corresponde ao formulário inicial. Em Hoje, `?sync=offline` simula a falta de rede. Para conferir permissões reais da demonstração ao navegar, entre com a conta correspondente.

## Escopo e verificação

- O app é uma demonstração local. As rotas diretas ficam abertas para captura. A autenticação e o aceite da sincronização são simulados. A fila e as alterações ficam no armazenamento do aparelho. Não há envio a uma API nem compartilhamento entre aparelhos.
- Entrada, retirada e pedido são painéis de um produto por lançamento. O pedido pendente fica no detalhe do produto. A confirmação consome os lotes e o cancelamento só é aceito antes dela.
- As abas usam a transição da plataforma. Os painéis entram em 280 ms com opacidade e deslocamento, sem deslocamento quando o movimento reduzido está ativo. Uma gravação concluída dá retorno visual e tátil no celular.
- TypeScript, exportação web e quatro testes de domínio passaram. O teste integrado no DOM da exportação passou por login, filtro, produto, confirmação, retirada com motivo obrigatório, fila offline e reconexão. O detector mecânico do Impeccable não apontou ocorrências.
- A execução do Chromium foi bloqueada neste ambiente. A revisão visual usou prévias reconstruídas com os estilos calculados do DOM. Elas não certificam o layout em navegador real, contraste integral, comportamento do teclado, abas nativas, resposta tátil ou transições em aparelhos físicos.

# Fase 2 · Tico e Tica

Revisão com no-ai-design-slop em 17/12/2026. As telas usam as variantes `?estado=vazio`, `?estado=erro`, `?estado=carregando` e `?tema=escuro`. Em URLs com parâmetros, use & para acrescentar a variante.

## Índice e abertura — /telas

O único Link com asChild recebia uma lista de estilos no filho. Apliquei StyleSheet.flatten antes de entregar o estilo ao roteador. Na abertura, o texto do tema escuro podia aparecer sobre o branco da página. A tela agora pinta o fundo do tema desde o primeiro quadro.

## Entrada de romaneio — /entrada

A busca competia com os campos do lote. Separei a escolha do produto e mantive o leitor junto à busca por nome ou SKU. A câmera só pede acesso ao tocar no leitor. O código lido deve ser igual ao SKU cadastrado.

## Dados do lote — /entrada?sku=76424

A revisão apontou risco de confundir custo unitário e valor da linha. Identifiquei a unidade e a moeda, preenchi o custo do cadastro para conferência e mantive a validade com máscara de dia, mês e ano.

## Revisar romaneio — /entrada?etapa=revisao

Um total isolado escondia erros de digitação. Cada linha mostra SKU, código do lote, validade, quantidade, custo unitário e subtotal. Tocar na linha permite corrigir ou excluir o lote em `/entrada?etapa=editar`. Ao sair da revisão, a tela pede confirmação antes de descartar os dados. A confirmação grava o conjunto de uma vez.

## Retirar — /retirar e /retirar?sku=76424

Mostrar só o primeiro lote deixava dúvidas quando a retirada atravessava dois lotes. A prévia mostra quantas unidades separar de cada lote, na mesma ordem usada na baixa. Vencido descarta apenas unidades vencidas. Os outros motivos usam o saldo válido. Sublinhei o motivo e os filtros ativos para que a seleção não dependa da cor. O aviso de saldo insuficiente informa o produto e o limite.

## Pedidos — /pedidos

Repetir selos em cada linha dificultava comparar clientes e valores. Agrupei os pedidos pela situação, começando pelos pendentes, com o total alinhado à direita.

## Novo pedido — /novo-pedido

O risco era perder de vista a soma ao incluir outro produto. Mantive o cliente e os itens juntos, agrupei SKUs repetidos e mostrei o preço de cada unidade. A tela avisa quando o estoque será alterado.

## Detalhe do pedido — /pedido?id=101

A confirmação e o cancelamento disputavam atenção. Dei prioridade à confirmação, indiquei o efeito no saldo e retirei ambas as ações dos pedidos encerrados. O pedido confirmado abre as saídas correspondentes.

## Mais — /mais

O histórico ficava escondido atrás da lista recente. Dei a ele uma linha própria com acesso aos filtros e mantive os atalhos de Hoje para quem pode movimentar estoque.

## Histórico — /historico

Exibir todos os motivos junto com os períodos afastava os registros da primeira tela. Mantive o tipo visível e agrupei motivo e período em um painel. A lista indica filtros ativos, oferece limpeza e distingue uma busca vazia da ausência de registros.

## Detalhe da movimentação — /movimentacao?id=EX2418

A cor sozinha não distinguia o sentido do lançamento. Combinei entrada ou saída com o sinal da quantidade. O registro reúne responsável, data, hora e lotes. As novas retiradas preservam a quantidade de cada lote mesmo quando o saldo chega a zero.

## Verificação da fase 2

O TypeScript e os oito testes de domínio passaram. O Expo gerou a exportação web em `app/dist`. Com `npx expo start --web`, o jsdom executou o pacote de desenvolvimento, abriu o índice com 131 links e renderizou as rotas da fase 2 sem erro de execução. O acesso ao Zen foi negado. A verificação não cobre o layout em navegador real, leitura pela câmera, gestos, teclado, abas e retorno tátil em aparelhos físicos. A fila continua local e a sincronização é simulada.

# Fase 3a · Tico e Tica

Revisão com no-ai-design-slop em 17/12/2026. O índice `/telas` inclui as três telas e as variantes `estado=vazio`, `estado=carregando`, `estado=erro`, `sync=offline` e `tema=escuro`. Os dados de exemplo ficam em `app/data/revistas.ts`.

## Revistas — /revistas

Capas inventadas poderiam passar por material oficial. Usei blocos de cor da loja com marca, título e a palavra “Exemplo”. Mantive a contagem junto ao título e separei o alvo de exclusão da área de leitura. O filtro `?marca=1` mostra a Natura. Em `?estado=processando`, a revista tem aviso e não abre. Sem rede, cada linha informa quantas páginas estão salvas ou se é preciso conectar. Os perfis de consulta não veem ações de gestão.

## Excluir revista — /revistas?excluir=1

Um ícone de lixeira sozinho deixava margem para remover a edição errada. O painel repete a marca e o título, explica que as páginas salvas também serão removidas e permite cancelar.

## Leitor de revista — /revista?id=1

Controles sobre a página prejudicavam a apresentação ao cliente. Reservei as bordas para fechar e folhear. Um toque oculta as duas barras, como em `&controles=0`. A página se ajusta à orientação. O gesto de pinça e o toque duplo ampliam a página. Quando ampliada, o arrasto move a página sem mudar de edição ou avançar por engano. As setas também funcionam pelo teclado na web.

## Ir para página — /revista?id=1&painel=pagina

O contador isolado não indicava que aceitava interação. Juntei o ícone de livro ao número e dei ao conjunto um alvo de 48 dp. O painel mostra o intervalo válido e, sem rede, enumera as páginas salvas. A variante `&pagina=12` abre uma página específica. Em `&sync=offline&pagina=48`, o exemplo inicial oferece acesso a uma página já salva.

## Nova revista — /nova-revista

O nome do arquivo sozinho dificultava conferir a edição. O formulário mostra o nome e o total lido do PDF, aceita de 1 a 200 páginas e permite trocar o arquivo antes de salvar. Administração e gerência podem cadastrar. O acesso direto dos demais perfis explica a restrição.

## Processamento — /nova-revista?estado=processando

Uma espera sem indicação de avanço dava a impressão de travamento. Mostrei o título, a contagem e uma barra de progresso. O cadastro simula o envio da capa e das páginas e só grava a edição completa. O aviso informa que sair interrompe a simulação.

## Dados e verificação da fase 3a

O GET real de revistas retorna resumos em camelCase apenas de edições prontas e omite o status. A demonstração acrescenta o estado local de processamento. O PDF fornece a contagem real. A conversão e o envio são simulados. O aparelho guarda os metadados e os números das páginas disponíveis para reconstruir os exemplos, incluindo a próxima página para leitura sem rede.

O TypeScript e os 11 testes passaram. Com o servidor de desenvolvimento do Expo, o jsdom abriu `/telas` e as 30 variantes novas sem erro de execução. O teste com um PDF de duas páginas cobriu cadastro, leitura da contagem, inclusão na lista e exclusão com confirmação. O navegador não estava disponível para inspeção visual. Gestos, rotação, abas nativas e retorno tátil ainda precisam de validação em aparelho físico.

# Fase 3f · Tico e Tica

## Revistas — /revistas

A indicação de capas ilustrativas confundia a equipe agora que as edições são reais. Retirei o aviso e mantive marca, edição e total ao lado da capa inteira. O filtro /revistas?marca=1 informa “Natura: revista ainda não adicionada”. Os filtros 2 e 3 abrem O Boticário e Jequiti. O exemplo em processamento só aparece com estado=processando.

## Excluir revista — /revistas?excluir=1001

O endereço antigo apontava para uma amostra removida. O painel agora identifica O Boticário e o Ciclo 17/2026 antes da confirmação.

## Leitor — /revista?id=1001 e /revista?id=1002

A moldura antiga de 3 por 4 deixava espaço nas bordas e alterava os limites do arrasto ampliado. Usei as dimensões dos JPEGs de cada edição, reservei o espaço durante a carga e mantive a resolução para a pinça e o toque duplo. Só entram no histórico de páginas salvas as imagens carregadas com sucesso.

## Ir para página — /revista?id=1001&painel=pagina e /revista?id=1002&painel=pagina

A edição mais longa exige três dígitos. Conferi a entrada de 176 e o contador final. A Jequiti mostra o limite de 68. O painel mantém os controles existentes.

## Índice — /telas

Atualizei os links de leitura, exclusão, filtros e salto. Mantive estado=vazio, estado=carregando, estado=erro, sync=offline e tema=escuro. A revisão em jsdom confirmou os textos e caminhos. O navegador real e os gestos em aparelho físico ficaram sem validação. Detalhes em docs/codex-fase3f.md.
