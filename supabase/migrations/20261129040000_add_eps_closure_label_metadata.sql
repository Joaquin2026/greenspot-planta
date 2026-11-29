ALTER TABLE public.corridas_extrusion
  ADD COLUMN IF NOT EXISTS fecha_cierre timestamptz,
  ADD COLUMN IF NOT EXISTS operario_cierre text;
