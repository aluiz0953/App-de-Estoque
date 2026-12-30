-- Complemento opcional do motivo ("Uso interno", "Brinde", "Pedido confirmado"). Aditiva: o Worker anterior continua funcionando.
ALTER TABLE movimentacoes_estoque ADD COLUMN detalhe TEXT CHECK (length(detalhe) <= 50);
