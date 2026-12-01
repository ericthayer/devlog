-- Baseline: copied verbatim from the live project's migration history. Do not edit.
-- (Both policies are dropped again in 20260128190428.)

-- Enable RLS on the view (if not already enabled)
ALTER VIEW public.users_with_emails SET (security_barrier = true);

-- Create RLS policies for the users_with_emails view
-- Super admins can see all users
CREATE POLICY "super_admins_view_all_users" ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'super_admin'
    )
  );

-- Allow users to see their own role (for user context)
CREATE POLICY "users_view_own_role" ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

COMMENT ON POLICY "super_admins_view_all_users" ON public.user_roles IS 'Super admins can view all user roles';
COMMENT ON POLICY "users_view_own_role" ON public.user_roles IS 'Users can view their own role';
