-- DADOS DE AMOSTRA PARA DESENVOLVIMENTO LOCAL. NÃO SÃO O CATÁLOGO REAL (veja README, "Migração do catálogo real").
-- Tudo aqui tem SKU "AMOSTRA-*" e nome terminado em "(amostra)". Não cria usuários nem senhas.
-- Uso: npm run db:seed   (depois: crie o ADMIN com scripts/criar-admin.mjs)
INSERT OR IGNORE INTO marcas (id, nome, descricao, is_active, created_at, updated_at) VALUES
  (1, 'Natura (amostra)', 'Marca de amostra', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (2, 'O Boticário (amostra)', 'Marca de amostra', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (3, 'Jequiti (amostra)', 'Marca de amostra', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');

INSERT OR IGNORE INTO linhas (id, marca_id, nome, is_active, created_at, updated_at) VALUES
  (1, 1, 'Linha Perfumaria (amostra)', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (2, 1, 'Linha Corpo (amostra)', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (3, 2, 'Linha Perfumaria (amostra)', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (4, 3, 'Linha Rosto (amostra)', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');

INSERT OR IGNORE INTO produtos (id, linha_id, sku, nome, descricao, preco_custo_centavos, preco_venda_centavos, tipo_produto, fragrancia, estoque_minimo, is_active, created_at, updated_at) VALUES
  (1, 1, 'AMOSTRA-0001', 'Deo Parfum Floral 100 ml (amostra)', 'Produto fictício', 8990, 19990, 'Perfumaria', 'Floral', 5, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (2, 1, 'AMOSTRA-0002', 'Deo Colônia Cítrica 150 ml (amostra)', 'Produto fictício', 5490, 12990, 'Perfumaria', 'Cítrica', 5, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (3, 2, 'AMOSTRA-0003', 'Creme Hidratante Corpo 400 ml (amostra)', 'Produto fictício', 2590, 6990, 'Cuidados Diários', NULL, 10, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (4, 3, 'AMOSTRA-0004', 'Eau de Toilette Amadeirada 75 ml (amostra)', 'Produto fictício', 7490, 16990, 'Perfumaria', 'Amadeirada', 3, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
  (5, 4, 'AMOSTRA-0005', 'Protetor Facial FPS 50 (amostra)', 'Produto fictício', 3290, 8990, 'Rosto e Proteção', NULL, 4, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');

INSERT OR IGNORE INTO clientes (id, nome, email, telefone, is_active, created_at, updated_at) VALUES
  (1, 'Cliente de Amostra', NULL, NULL, 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
-- Lotes/estoque: lance pelo app ou pelo painel (exige um usuário, que a amostra não cria).
