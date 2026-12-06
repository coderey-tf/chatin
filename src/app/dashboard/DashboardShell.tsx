'use client'

import { useSyncExternalStore } from 'react'
import { Sidebar } from './Sidebar'

const SIDEBAR_STORAGE_EVENT = 'chatin-sidebar-collapsed-change'

function subscribeSidebarCollapsed(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener(SIDEBAR_STORAGE_EVENT, callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener(SIDEBAR_STORAGE_EVENT, callback)
  }
}

function getSidebarCollapsedSnapshot() {
  try {
    return localStorage.getItem('chatin_sidebar_collapsed') === 'true'
  } catch {
    return false
  }
}

function getSidebarCollapsedServerSnapshot() {
  return false
}

interface DashboardShellProps {
  userEmail?: string | null
  userName?: string | null
  avatarUrl?: string | null
  isSuperadmin?: boolean
  impersonationBanner?: React.ReactNode
  children: React.ReactNode
}

export function DashboardShell({
  userEmail,
  userName,
  avatarUrl,
  isSuperadmin = false,
  impersonationBanner,
  children,
}: DashboardShellProps) {
  const collapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getSidebarCollapsedServerSnapshot,
  )

  const handleToggleCollapse = () => {
    const next = !collapsed
    try {
      localStorage.setItem('chatin_sidebar_collapsed', String(next))
      window.dispatchEvent(new Event(SIDEBAR_STORAGE_EVENT))
    } catch {}
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans antialiased selection:bg-emerald-500 selection:text-zinc-950">
      {/* Collapsible Desktop & Mobile Drawer Sidebar */}
      <Sidebar
        userEmail={userEmail}
        userName={userName}
        avatarUrl={avatarUrl}
        isSuperadmin={isSuperadmin}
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
