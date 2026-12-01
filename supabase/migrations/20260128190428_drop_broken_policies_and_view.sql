-- Baseline: copied verbatim from the live project's migration history. Do not edit.

-- Drop the broken policies
DROP POLICY IF EXISTS "super_admins_view_all_users" ON public.user_roles;
DROP POLICY IF EXISTS "users_view_own_role" ON public.user_roles;

-- Drop the view (not working with RLS)
DROP VIEW IF EXISTS public.users_with_emails;

-- Recreate the RPC function with proper grants
CREATE OR REPLACE FUNCTION public.get_all_users_with_emails()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  role TEXT,
  publisher_requested BOOLEAN,
  created_at TIMESTAMPTZ
)
SECURITY DEFINER
SET search_path = public, auth
LANGUAGE plpgsql
AS $$
BEGIN
  -- Check if caller is super_admin
  IF NOT EXISTS (
    SELECT 1 FROM user_roles
    WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'Only super_admin can view all users';
  END IF;

  RETURN QUERY
  SELECT 
    ur.user_id,
    u.email::TEXT,
    ur.role,
    ur.publisher_requested,
    ur.created_at
  FROM user_roles ur
  LEFT JOIN auth.users u ON ur.user_id = u.id
  ORDER BY ur.created_at DESC;
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.get_all_users_with_emails() TO authenticated;

COMMENT ON FUNCTION public.get_all_users_with_emails IS 'Returns all users with emails - super_admin only';
