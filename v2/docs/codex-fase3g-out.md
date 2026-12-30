Fase 3g implementada com Reanimated.

- Feedback de toque nos botões.
- Painéis e toasts com entrada e saída interrompíveis.
- Check de sucesso e vibração leve nas confirmações reais.
- Tutorial com apresentação animada e indicador usando `scaleX`.
- Redução de movimento respeitada.

Mantive listas, busca, números, abas e controles repetitivos sem novas animações.

### Desempenho

| Estoque | Antes | Depois |
|---|---:|---:|
| 1.141 produtos | 463 ms | 448 ms |
| 2.000 produtos | 510 ms | 495 ms |
| Rolagem com carga grande | 25 ms | 22 ms |
| JS inicial gzip | 588.833 B | 589.822 B |

**Aumento de apenas 0,17% no JS comprimido.**

TypeScript sem erros, 21 testes aprovados e 15 rotas de skeleton verificadas.

A fluidez e a resposta tátil em Android de baixo desempenho ainda precisam de validação em aparelho físico.

[Documentação completa da fase 3g](docs/codex-fase3g.md), incluindo as animações rejeitadas e suas justificativas.