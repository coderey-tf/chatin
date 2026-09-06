'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './Toast'

interface ImpersonationBannerProps {
  customerId: string
  customerName: string
}

export function ImpersonationBanner({
  customerId,
  customerName,
}: ImpersonationBannerProps) {
  const router = useRouter()
  const toast = useToast()
  const [exiting, setExiting] = useState(false)

  const handleExitImpersonation = async () => {
    setExiting(true)
    try {
      const res = await fetch('/api/superadmin/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: null }),
      })

      if (!res.ok) throw new Error('Gagal keluar dari mode pantau')

      toast.info('Keluar dari Mode Pantau Superadmin')
      router.push('/dashboard/customers')
      router.refresh()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal keluar dari mode pantau',
      )
    } finally {
      setExiting(false)
    }
  }

  return (
    <div className="sticky top-0 z-50 bg-gradient-to-r from-amber-600/90 via-orange-600/90 to-amber-600/90 text-zinc-950 px-4 py-2.5 shadow-lg backdrop-blur border-b border-amber-400/40 flex items-center justify-between gap-4 animate-fadeIn">
      <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
        <span className="text-base sm:text-lg animate-pulse">👁️</span>
        <div>
          <span className="font-extrabold uppercase tracking-wide">
            Mode Pantau Superadmin
          </span>
          <span className="mx-1.5 opacity-60">•</span>
          <span>
            Sedang melihat bisnis:{' '}
            <strong className="underline underline-offset-2">
              {customerName}
            </strong>{' '}
            <span className="font-mono text-[11px] opacity-80">
              ({customerId})
            </span>
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleExitImpersonation}
        disabled={exiting}
        className="bg-zinc-950 text-amber-300 hover:text-white hover:bg-zinc-900 border border-amber-400/40 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50 whitespace-nowrap cursor-pointer"
      >
        <span>✕</span>
        <span>{exiting ? 'Keluar...' : 'Keluar Mode Pantau'}</span>
      </button>
    </div>
  )
}
