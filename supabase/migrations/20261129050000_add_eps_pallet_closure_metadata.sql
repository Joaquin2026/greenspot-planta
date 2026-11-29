DO $$
BEGIN
  IF to_regclass('public.pallets_eps') IS NOT NULL THEN
    ALTER TABLE public.pallets_eps
      ADD COLUMN IF NOT EXISTS fecha_cierre timestamptz,
      ADD COLUMN IF NOT EXISTS operario_cierre text;
  END IF;
END;
$$;
