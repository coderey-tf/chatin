import { listCustomers } from '@/lib/db'
import { createClient } from '@/lib/supabase/server'
import MessagesClient from './MessagesClient'

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ customer_id?: string }>
}) {
  const { customer_id: paramCustomerId } = await searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const userCustomers = await listCustomers(undefined, user?.id, user?.email ?? undefined)
  const activeCustomer = userCustomers[0]
  const customerId = paramCustomerId || activeCustomer?.id

  return (
    <MessagesClient
      customerId={customerId}
      customerName={activeCustomer?.name}
    />
  )
}
