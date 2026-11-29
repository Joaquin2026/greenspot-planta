ALTER TABLE public.corridas_extrusion
  ADD COLUMN IF NOT EXISTS tipo_empaque text NOT NULL DEFAULT 'MAXISACO',
  ADD COLUMN IF NOT EXISTS cantidad_pallets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS codigo_vale text;

ALTER TABLE public.corridas_extrusion
  ALTER COLUMN numero_vale DROP NOT NULL;

UPDATE public.corridas_extrusion AS corrida
SET
  tipo_empaque = 'PALLET_EPS',
  codigo_vale = NULL
FROM public.tipos_residuo AS tipo
WHERE corrida.id_tipo_residuo = tipo.id_tipo_residuo
  AND (
    UPPER(COALESCE(tipo.codigo, '')) LIKE '%EPS%'
    OR UPPER(COALESCE(tipo.nombre, '')) LIKE '%EPS%'
    OR UPPER(COALESCE(tipo.nombre, '')) LIKE '%PLUMAVIT%'
  );

UPDATE public.corridas_extrusion
SET codigo_vale = numero_vale
WHERE tipo_empaque = 'MAXISACO'
  AND codigo_vale IS NULL
  AND numero_vale IS NOT NULL;
