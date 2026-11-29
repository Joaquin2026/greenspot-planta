ALTER TABLE public.recepciones_guia
  ADD COLUMN IF NOT EXISTS patente_camion text,
  ADD COLUMN IF NOT EXISTS estado_recepcion text NOT NULL DEFAULT 'APROBADO',
  ADD COLUMN IF NOT EXISTS kilos_recibidos numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS kilos_rechazados numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS motivo_rechazo text,
  ADD COLUMN IF NOT EXISTS observacion_rechazo text,
  ADD COLUMN IF NOT EXISTS usuario_nombre text,
  ADD COLUMN IF NOT EXISTS notificado_proveedor boolean NOT NULL DEFAULT false;

UPDATE public.recepciones_guia
SET
  kilos_recibidos = COALESCE(kilos_teoricos_aceptados, 0),
  kilos_rechazados = COALESCE(kilos_teoricos_rechazados, 0)
WHERE kilos_recibidos = 0
  AND kilos_rechazados = 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'recepciones_guia_estado_recepcion_check'
      AND conrelid = 'public.recepciones_guia'::regclass
  ) THEN
    ALTER TABLE public.recepciones_guia
      ADD CONSTRAINT recepciones_guia_estado_recepcion_check
      CHECK (estado_recepcion IN ('APROBADO', 'RECHAZO_PARCIAL', 'RECHAZO_TOTAL'));
  END IF;
END;
$$;
