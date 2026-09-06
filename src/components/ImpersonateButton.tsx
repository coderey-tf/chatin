'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './Toast'

export function ImpersonateButton({
  customerId,
  customerName,
}: {
  customerId: string
  customerName: string
}) {
  const router = useRouter()
  const toast = useToast()
  const [loading, setLoading] = useState(false)

  const handleImpersonate = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setLoading(true)

    try {
      const res = await fetch('/api/superadmin/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId }),
      })

      if (!res.ok) throw new Error('Gagal mengaktifkan mode pantau')

      toast.success(`Mode Pantau Aktif: Melihat dashboard ${customerName}`)
      router.push('/dashboard/inbox')
      router.refresh()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengaktifkan mode pantau',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleImpersonate}
      disabled={loading}
      className="text-xs bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 px-3 py-1.5 rounded-xl font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 z-10"
      title="Bypass login dan pantau dashboard customer ini langsung"
    >
      <span>👁️</span>
      <span>{loading ? 'Masuk...' : 'Pantau Dashboard'}</span>
    </button>
  )
}
