-- Baseline: copied verbatim from the live project's migration history. Do not edit.

-- Drop and recreate the function with better error messaging and debugging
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
DECLARE
  calling_user_id UUID;
  calling_user_role TEXT;
BEGIN
  -- Get the calling user's ID
  calling_user_id := auth.uid();
  
  -- If no authenticated user, reject immediately
  IF calling_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required. Please sign in to view users.'
      USING ERRCODE = 'P0001';
  END IF;
  
  -- Get the calling user's role
  SELECT ur.role INTO calling_user_role
  FROM user_roles ur
  WHERE ur.user_id = calling_user_id;
  
  -- If user has no role record, reject
  IF calling_user_role IS NULL THEN
    RAISE EXCEPTION 'User role not found. Please contact an administrator.'
      USING ERRCODE = 'P0001';
  END IF;
  
  -- Check if caller is super_admin
  IF calling_user_role != 'super_admin' THEN
    RAISE EXCEPTION 'Only super_admin users can view all users. Your role: %', calling_user_role
      USING ERRCODE = 'P0001';
  END IF;

  -- Return all users with their emails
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

COMMENT ON FUNCTION public.get_all_users_with_emails IS 'Returns all users with emails - super_admin only. Provides detailed error messages for debugging.';
