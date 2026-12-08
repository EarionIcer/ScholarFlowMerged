-- Report export: allow Word (.docx) alongside PDF.
-- Applied automatically at server start as migration '064_report_history_docx_format'
-- in src/services/migration.service.ts (the runner uses that inline list, not these files).

DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'report_history'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%format%'
  LOOP
    EXECUTE format('ALTER TABLE report_history DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE report_history
  ADD CONSTRAINT report_history_format_check
  CHECK (format IN ('pdf', 'docx', 'google_doc'));
