ALTER TABLE public.recepciones_guia
  ADD COLUMN IF NOT EXISTS estado_patio_rechazo text,
  ADD COLUMN IF NOT EXISTS ubicacion_patio_rechazo text,
  ADD COLUMN IF NOT EXISTS fecha_retiro_vertedero timestamptz,
  ADD COLUMN IF NOT EXISTS patente_camion_vertedero text;

UPDATE public.recepciones_guia
SET
  estado_patio_rechazo = 'EN_PATIO_ESPERANDO_VERTEDERO',
  ubicacion_patio_rechazo = COALESCE(NULLIF(BTRIM(ubicacion_patio_rechazo), ''), 'Zona Cuarentena Patio')
WHERE estado_recepcion IN ('RECHAZO_PARCIAL', 'RECHAZO_TOTAL')
  AND estado_patio_rechazo IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'recepciones_guia_estado_patio_rechazo_check'
      AND conrelid = 'public.recepciones_guia'::regclass
  ) THEN
    ALTER TABLE public.recepciones_guia
      ADD CONSTRAINT recepciones_guia_estado_patio_rechazo_check
      CHECK (
        estado_patio_rechazo IS NULL
        OR estado_patio_rechazo IN ('EN_PATIO_ESPERANDO_VERTEDERO', 'RETIRADO_A_VERTEDERO')
      );
  END IF;
END;
$$;
