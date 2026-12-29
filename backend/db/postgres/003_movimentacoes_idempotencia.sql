-- Idempotency key of the app's offline queue (see MovimentacaoEstoque.chaveIdempotencia).
-- Run it BEFORE deploying the backend that uses it: with DDL_AUTO=validate it does not start without
-- the column. The previous backend keeps working with it. No grants needed: estoque_app already has
-- them on the whole table.
ALTER TABLE public.movimentacoes_estoque ADD COLUMN IF NOT EXISTS chave_idempotencia character varying(64);

CREATE UNIQUE INDEX IF NOT EXISTS movimentacoes_estoque_chave_idempotencia_key
    ON public.movimentacoes_estoque (chave_idempotencia);
