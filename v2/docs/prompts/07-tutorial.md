# Fase 3e — Tutorial de primeiro acesso

Você é o designer/engenheiro do app Tico e Tica Estoque (pasta `app/`). Leia `../../../brands/tico-e-tica/brand-guide.md` e `tokens.json` (só esses tokens), `../original/PRODUCT.md` (quem usa e por quê) e `docs/desempenho.md` (não pode regredir).

## Pedido do dono
"Coloca também um tutorial de funcionamento do app para o primeiro acesso dos usuários."

## Quem usa
Equipe de uma loja de perfumaria (revendedora Natura, O Boticário, Jequiti): pessoas que conferem estoque no balcão, dão entrada de romaneio, retiram produto e fazem pedidos. Pouca paciência para texto; celulares simples.

## O que fazer
- Mostrado UMA vez por usuário, logo depois do primeiro login (guardar por usuário, não por aparelho). Sempre dá para pular ("Pular") e rever depois em **Mais → Como usar o app**.
- Formato: 4 a 5 passos curtos em tela cheia com deslize horizontal + indicador de passos e botão dominante "Próximo" / "Começar" (um botão dominante; "Pular" vira link). Cada passo: título curto (≤ 6 palavras), uma frase (≤ 20 palavras) e uma miniatura da tela real do app (componente desenhado com os tokens, não imagem inventada nem ilustração decorativa).
- Conteúdo, nesta ordem, ajustado ao perfil:
  1. **Hoje** — o que vence, o que está acabando e o atalho para agir.
  2. **Entrada de romaneio** — registrar o que chegou, com lote e validade.
  3. **Retirar** — o app escolhe o lote que vence primeiro (FEFO) e sempre pede o motivo.
  4. **Pedidos** — só dá baixa no estoque quando é confirmado; cancelar só antes disso.
  5. **Revistas e sem internet** — revistas das marcas no app; sem internet o app guarda e sincroniza depois.
  OPERADOR não vê passos de ações que o perfil não pode fazer; AUDITOR vê a versão "só consulta" (Hoje, Estoque, Histórico).
- Depois do último passo, dicas pontuais leves (uma por tela, uma vez só) na primeira visita a Estoque e Retirar: um balão curto apontando a busca e o motivo. Fecham com toque fora.
- Acessibilidade: passos navegáveis por leitor de tela, rótulos "Passo 2 de 5", alvos ≥ 48 px, foco visível; com reduced motion, troca de passo sem animação.
- Rotas para conferir e capturar: `/tutorial` (com `?passo=1..5` e `?perfil=operador|auditor`), `?tema=escuro`.

## Entregue
- tsc sem erro, testes passando (inclua um teste de "mostrar só uma vez por usuário" e "Pular marca como visto"), `/telas` com links do tutorial.
- Resumo curto em `docs/codex-fase3e.md`: arquivos tocados e rotas.
