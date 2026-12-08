import { createClient } from '@/lib/supabase/server'
import { isSuperadmin } from '@/lib/superadmin'
import CustomerDetailClient from './CustomerDetailClient'

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  return <CustomerDetailClient customerId={id} isSuperadmin={isSuperadmin(user)} />
}
