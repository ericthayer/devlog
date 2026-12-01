-- Baseline: copied verbatim from the live project's migration history. Do not edit.
-- (The view is dropped again in 20260128190428.)

-- Create a view that joins user_roles with auth.users email
CREATE OR REPLACE VIEW public.users_with_emails AS
SELECT 
  ur.user_id,
  u.email,
  ur.role,
  ur.publisher_requested,
  ur.created_at
FROM user_roles ur
LEFT JOIN auth.users u ON ur.user_id = u.id;

-- Grant access to authenticated users
GRANT SELECT ON public.users_with_emails TO authenticated;

-- Enable RLS (views inherit security from base tables, but being explicit)
ALTER VIEW public.users_with_emails SET (security_invoker = on);

COMMENT ON VIEW public.users_with_emails IS 'Provides user_roles data with emails from auth.users for user management';
