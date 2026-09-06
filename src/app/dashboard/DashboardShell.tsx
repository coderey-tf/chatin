'use client'

import { useState, useEffect } from 'react'
import { Sidebar } from './Sidebar'

interface DashboardShellProps {
  userEmail?: string | null
  userName?: string | null
  avatarUrl?: string | null
  impersonationBanner?: React.ReactNode
  children: React.ReactNode
}

export function DashboardShell({
  userEmail,
  userName,
  avatarUrl,
  impersonationBanner,
  children,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false)

  // Restore collapsed state from localStorage on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('chatin_sidebar_collapsed')
      if (saved !== null) {
        setCollapsed(saved === 'true')
      }
    } catch {}
  }, [])

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('chatin_sidebar_collapsed', String(next))
      } catch {}
      return next
    })
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans antialiased selection:bg-emerald-500 selection:text-zinc-950">
      {/* Collapsible Desktop & Mobile Drawer Sidebar */}
      <Sidebar
        userEmail={userEmail}
        userName={userName}
        avatarUrl={avatarUrl}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
      />

      {/* Main Content Area with Dynamic Margin */}
      <div
        className={`transition-all duration-300 ease-in-out flex flex-col min-h-screen ${
          collapsed ? 'lg:ml-20' : 'lg:ml-64'
        }`}
      >
        {impersonationBanner}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 w-full mx-auto max-w-full">
          {children}
        </main>
      </div>
    </div>
  )
}
