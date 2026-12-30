---
name: Tico e Tica · Perfumaria
description: Controle de estoque para uso com uma mão no balcão.
colors:
  accent: "#147a37"
  on: "#ffffff"
  tint: "#eaf7ee"
  rose: "#ba4566"
  green: "#239e4b"
  pink: "#dd6383"
  canvas: "#f7f9f7"
  surface: "#ffffff"
  ink: "#17201b"
  secondary: "#5f6762"
  border: "#e7ebe8"
  field: "#79857d"
  accent-dark: "#81df9d"
  on-dark: "#102116"
  tint-dark: "#1b3928"
  rose-dark: "#ff9db6"
  canvas-dark: "#101713"
  surface-dark: "#1a251e"
  ink-dark: "#f5faf6"
  secondary-dark: "#b4c3ba"
  border-dark: "#33443a"
  field-dark: "#778e80"
typography:
  title: {fontFamily: "Plus Jakarta Sans", fontSize: "32px", fontWeight: 800, lineHeight: "41px", letterSpacing: "-1px"}
  heading: {fontFamily: "Plus Jakarta Sans", fontSize: "21px", fontWeight: 700, lineHeight: "29px", letterSpacing: "-0.55px"}
  metric: {fontFamily: "Plus Jakarta Sans", fontSize: "24px", fontWeight: 800, lineHeight: "32px", letterSpacing: "-0.6px"}
  body: {fontFamily: "Plus Jakarta Sans", fontSize: "16px", fontWeight: 400, lineHeight: "24px"}
  strong: {fontFamily: "Plus Jakarta Sans", fontSize: "16px", fontWeight: 700, lineHeight: "23px", letterSpacing: "-0.25px"}
  label: {fontFamily: "Plus Jakarta Sans", fontSize: "14px", fontWeight: 700, lineHeight: "20px"}
  meta: {fontFamily: "Plus Jakarta Sans", fontSize: "14px", fontWeight: 500, lineHeight: "21px"}
  small: {fontFamily: "Plus Jakarta Sans", fontSize: "12px", fontWeight: 500, lineHeight: "18px"}
  badge: {fontFamily: "Plus Jakarta Sans", fontSize: "12px", fontWeight: 700, lineHeight: "18px"}
rounded:
  small: "8px"
  button: "12px"
  panel: "16px"
  sheet: "24px"
  round: "100px"
spacing:
  sm: "8px"
  md: "12px"
  lg: "16px"
  page: "20px"
  xl: "24px"
  section: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on}"
    typography: "{typography.strong}"
    rounded: "{rounded.button}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.button}"
---

## Overview

No balcão, a equipe precisa identificar o produto, ler o saldo e conferir qual lote sai primeiro. Os frascos ilustrados ajudam a reconhecer a família de produtos. O nome e o SKU confirmam a escolha.

## Colors

O verde destaca ações e o rosa identifica saídas. Exiba o sinal junto à quantidade para que o sentido do movimento fique claro mesmo sem cor. Use os pares de fundo e texto de cada tema em [tokens.ts](app/theme/tokens.ts). O tema acompanha o aparelho.

## Typography

Reserve o peso mais forte para títulos de tela e números em destaque. Use negrito em ações e títulos de seção. Datas e códigos ficam em peso médio.

## Layout

Centralize a coluna de conteúdo até 620 dp e limite formulários a 420 dp. Alinhe saldos e quantidades à direita. Em telas estreitas, permita que o nome ocupe mais linhas. As medidas em px no cabeçalho representam unidades lógicas do React Native.

## Elevation & Depth

Agrupe linhas sobre uma superfície contínua com divisórias finas. Escureça o fundo quando uma folha modal estiver aberta.

## Shapes

Os ovais da marca reaparecem nas pétalas da tela de entrada. Botões e campos compartilham o mesmo raio. Os painéis têm cantos mais abertos.

## Components

- Preserve as proporções do [logo fornecido](app/assets/logo-tico-e-tica.png), copiado de `../original/frontend/web/public/logo-tico-e-tica.png`.
- Em [art.tsx](app/theme/art.tsx), `Garden` emoldura a marca e `Bottle` desenha sete embalagens em SVG. Use miniaturas de 52 dp na lista e ilustrações de 96 dp no detalhe.
- Campos e botões têm altura mínima de 54 dp. A borda verde indica o campo em foco.

## Do's and Don'ts

- Garanta alvos de pelo menos 48 × 48 dp, contraste AA e respeito à preferência por movimento reduzido.
- Destaque o primeiro lote disponível. Exclua vencidos do saldo e diferencie pedidos pendentes de baixas confirmadas.
- Não apresente os desenhos como fotos reais do catálogo.
