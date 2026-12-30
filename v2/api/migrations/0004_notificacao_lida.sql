-- "Lido" separado do status: a rotina diária já deixa todo aviso PROCESSADO.
ALTER TABLE notificacoes ADD COLUMN lida_em TEXT;
