import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { isSuperadmin as checkIsSuperadmin } from '@/lib/superadmin'
import { getUserProfile, listCustomers, getCustomer, setOnboardedStatus } from '@/lib/db'
import { DashboardShell } from './DashboardShell'
import { ImpersonationBanner } from '@/components/ImpersonationBanner'
import { ToastProvider } from '@/components/Toast'

export const metadata: Metadata = {
  title: 'Chatin — Multi-Tenant WhatsApp Business API Dashboard',
  description: 'Manage WABA clients, lead collection chatbot, and live inbox',
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login?redirect=/dashboard')
  }

  const isSuperadmin = checkIsSuperadmin(user)
  const cookieStore = await cookies()
  const impersonatedCustomerId = isSuperadmin
    ? (cookieStore.get('chatin_impersonate_tenant')?.value || undefined)
    : undefined

  const impersonatedCustomer = impersonatedCustomerId
    ? await getCustomer(impersonatedCustomerId)
    : null

  // Check onboarding status scoped to user ID & team membership
  const profile = await getUserProfile(user.id)
  const userCustomers = await listCustomers(
    undefined,
    user.id,
    user.email ?? undefined,
    impersonatedCustomerId,
  )

  if (userCustomers.length > 0) {
    // If user already has customer(s) (either as owner or invited team member), ensure is_onboarded is true so they stay logged in
    if (!profile || profile.is_onboarded === false) {
      await setOnboardedStatus(user.id, true)
    }
  } else if (!profile || profile.is_onboarded === false) {
    // Only redirect to /onboarding if user has 0 customers and hasn't onboarded
    redirect('/onboarding')
  }

  const userEmail = user?.email
  const userName = profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name
  const avatarUrl = profile?.avatar_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture

  return (
    <ToastProvider>
      <DashboardShell
        userEmail={userEmail}
        userName={userName}
        avatarUrl={avatarUrl}
        isSuperadmin={isSuperadmin}
        impersonationBanner={
          impersonatedCustomer ? (
            <ImpersonationBanner
              customerId={impersonatedCustomer.id}
              customerName={impersonatedCustomer.name}
            />
          ) : undefined
        }
      >
        {children}
      </DashboardShell>
    </ToastProvider>
  )
}
