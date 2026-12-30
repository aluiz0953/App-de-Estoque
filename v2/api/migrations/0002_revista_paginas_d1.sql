-- Páginas das revistas guardadas no próprio D1 (o R2 não está ativado na conta).
-- Aditiva: revista_paginas (0001, com r2_key) fica intacta e sem uso; os bytes e a contagem vivem aqui.
-- Limite de ~2 MB por linha do D1 => 1.887.436 bytes (1,8 MiB) por página, validado também no banco.
CREATE TABLE revista_paginas_dados (
  revista_id INTEGER NOT NULL REFERENCES revistas(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL CHECK (numero >= 0),            -- 0 = capa
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
  dados BLOB NOT NULL,
  tamanho INTEGER NOT NULL CHECK (tamanho BETWEEN 1 AND 1887436 AND tamanho = length(dados)),
  etag TEXT NOT NULL,                                     -- sha256 hex dos bytes
  criado_em TEXT NOT NULL,
  PRIMARY KEY (revista_id, numero)
);
