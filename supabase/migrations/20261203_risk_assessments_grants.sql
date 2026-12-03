-- ============================================================================
-- Nutriva Risk Assessments Grants & RLS Polish (2026-12-03)
-- Memastikan user yang login (authenticated) dapat membaca & menyimpan
-- riwayat asesmen risiko ke public.risk_assessments dengan aman lewat RLS.
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.risk_assessments TO authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'risk_assessments'
      AND policyname = 'Parents can manage own child risk assessments'
  ) THEN
    ALTER POLICY "Parents can manage own child risk assessments" ON public.risk_assessments
      TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.children c
        WHERE c.id = risk_assessments.child_id AND c.user_id = (select auth.uid())
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM public.children c
        WHERE c.id = risk_assessments.child_id AND c.user_id = (select auth.uid())
      ));
  END IF;
END $$;
