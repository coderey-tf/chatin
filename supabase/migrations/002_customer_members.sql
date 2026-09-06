-- =============================================
-- Migration 002: Customer Members (Team Sharing / RBAC)
-- =============================================

CREATE TABLE IF NOT EXISTS public.customer_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'agent', -- 'owner', 'admin', 'agent'
  status TEXT NOT NULL DEFAULT 'active', -- 'active', 'invited'
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (customer_id, user_email)
);

CREATE INDEX IF NOT EXISTS idx_customer_members_user_id ON public.customer_members(user_id);
CREATE INDEX IF NOT EXISTS idx_customer_members_email ON public.customer_members(user_email);
CREATE INDEX IF NOT EXISTS idx_customer_members_customer_id ON public.customer_members(customer_id);
