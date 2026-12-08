import { createClient } from '@/lib/supabase/server'
import { isSuperadmin } from '@/lib/superadmin'
import BotSettingsClient from './BotSettingsClient'

export default async function BotSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  return <BotSettingsClient customerId={id} isSuperadmin={isSuperadmin(user)} />
}
