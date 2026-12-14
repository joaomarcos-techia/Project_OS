-- Somente no PostgreSQL descartável aberto pelo executor.
-- CV é a clínica de volume. CT tem uma ocorrência distinta em cada conjunto.
SET LOCAL TIME ZONE 'America/Sao_Paulo';

CREATE TEMP TABLE massa_clinicas ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('CV', '00000000-0000-4000-8000-000000000777'::uuid, 12000, 5000, 100),
  ('CT', '00000000-0000-4000-8000-000000000778'::uuid, 1, 1, 7)
) AS clinicas(sigla, id, n_pagamentos, n_respostas, valor);

INSERT INTO public.clinics (id, slug, nome, status)
SELECT id, 'e0-' || lower(sigla), 'Clínica sintética ' || sigla, 'active'
FROM massa_clinicas;

INSERT INTO public.lancamentos (id, clinic_id, tipo, descricao, valor, created_via, due_date)
SELECT md5(c.sigla || '-l-' || i)::uuid, c.id, 'receber', 'Sintético', c.valor, 'manual',
       DATE '2026-11-01' + ((i-1) % 30)
FROM massa_clinicas c CROSS JOIN LATERAL generate_series(1, c.n_pagamentos) AS seq(i);

INSERT INTO public.payment_transactions (id,clinic_id,lancamento_id,kind,amount,payment_method,occurred_at)
SELECT md5(c.sigla || '-p-' || i)::uuid, c.id, md5(c.sigla || '-l-' || i)::uuid,
       'payment', c.valor, 'pix', TIMESTAMPTZ '2026-11-01 00:00:00-03' + (i-1) * INTERVAL '3 minutes'
FROM massa_clinicas c CROSS JOIN LATERAL generate_series(1, c.n_pagamentos) AS seq(i);

-- Fonte do futuro importador de formulários. A tabela temporária não representa o produto.
CREATE TEMP TABLE massa_respostas ON COMMIT DROP AS
SELECT c.sigla, c.id AS clinic_id, md5(c.sigla || '-form')::uuid AS form_id,
       md5(c.sigla || '-answer-' || i)::uuid AS response_id,
       TIMESTAMPTZ '2026-11-01 00:00:00-03' + (i-1) * INTERVAL '8 minutes' AS submitted_at,
       ((i-1) % 4) + 1 AS opcao_sintetica
FROM massa_clinicas c CROSS JOIN LATERAL generate_series(1, c.n_respostas) AS seq(i);
