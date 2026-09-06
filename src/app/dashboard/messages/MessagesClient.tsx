'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useToast } from '@/components/Toast'

export interface MessageLog {
  id: string
  customer_id: string
  phone_number_id?: string
  to_number: string
  contact_phone?: string | null
  direction: 'inbound' | 'outbound' | string
  wamid?: string | null
  type: string
  status: string
  content: string
  error: string | null
  created_at: string
  customer_name: string | null
}

interface MessagesStats {
  total: number
  received: number
  sent: number
  delivered: number
  read: number
  pending: number
  failed: number
}

interface MessagesClientProps {
  customerId?: string
  customerName?: string
}

export default function MessagesClient({ customerId, customerName }: MessagesClientProps) {
  const toast = useToast()

  const [messages, setMessages] = useState<MessageLog[]>([])
  const [stats, setStats] = useState<MessagesStats>({
    total: 0,
    received: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    pending: 0,
    failed: 0,
  })
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)

  // Filters & Pagination State
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [debouncedSearch, setDebouncedSearch] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [directionFilter, setDirectionFilter] = useState<string>('all')
  const [startDate, setStartDate] = useState<string>('')
  const [endDate, setEndDate] = useState<string>('')
  const [page, setPage] = useState<number>(1)
  const [limit, setLimit] = useState<number>(20)
  const [totalRows, setTotalRows] = useState<number>(0)
  const [totalPages, setTotalPages] = useState<number>(1)

  // Modal Detail State
  const [selectedMessage, setSelectedMessage] = useState<MessageLog | null>(null)

  // Debounce search query 350ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery)
      setPage(1)
    }, 350)
    return () => clearTimeout(handler)
  }, [searchQuery])

  // Reset page to 1 when filters change
  const handleStatusChange = (newStatus: string) => {
    setStatusFilter(newStatus)
    setPage(1)
  }

  const handleDirectionChange = (newDirection: string) => {
    setDirectionFilter(newDirection)
    setPage(1)
  }

  const handleStartDateChange = (val: string) => {
    setStartDate(val)
    setPage(1)
  }

  const handleEndDateChange = (val: string) => {
    setEndDate(val)
    setPage(1)
  }

  const handleResetFilters = () => {
    setSearchQuery('')
    setDebouncedSearch('')
    setStatusFilter('all')
    setDirectionFilter('all')
    setStartDate('')
    setEndDate('')
    setPage(1)
  }

  // Fetch Message Logs from API
  const fetchMessages = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)

    try {
      const params = new URLSearchParams()
      if (customerId) params.set('customer_id', customerId)
      params.set('page', String(page))
      params.set('limit', String(limit))
      if (debouncedSearch) params.set('search', debouncedSearch)
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter)
      if (directionFilter && directionFilter !== 'all') params.set('direction', directionFilter)
      if (startDate) params.set('start_date', startDate)
      if (endDate) params.set('end_date', endDate)

      const res = await fetch(`/api/messages?${params.toString()}`)
      const json = await res.json()

      if (json.data) {
        setMessages(json.data)
      }
      if (json.pagination) {
        setTotalRows(json.pagination.total)
        setTotalPages(json.pagination.totalPages)
      }
      if (json.stats) {
        setStats(json.stats)
      }
    } catch (err) {
      console.error('Failed to fetch message logs:', err)
      toast.error('Gagal memuat riwayat pesan log')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [customerId, page, limit, debouncedSearch, statusFilter, directionFilter, startDate, endDate, toast])

  useEffect(() => {
    fetchMessages()
  }, [fetchMessages])

  // Format Datetime
  const formatTimeIndo = (isoStr: string) => {
    if (!isoStr) return '-'
    try {
      const d = new Date(isoStr)
      if (isNaN(d.getTime())) return isoStr
      return (
        new Intl.DateTimeFormat('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
          timeZone: 'Asia/Jakarta',
        }).format(d) + ' WIB'
      )
    } catch {
      return isoStr
    }
  }

  // Copy to clipboard helper
  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    toast.success(`${label} disalin ke clipboard`)
  }

  // Calculate row number range
  const startRow = totalRows === 0 ? 0 : (page - 1) * limit + 1
  const endRow = Math.min(page * limit, totalRows)

  const isFilterActive =
    searchQuery !== '' ||
    statusFilter !== 'all' ||
    directionFilter !== 'all' ||
    startDate !== '' ||
    endDate !== ''

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold mb-1 flex items-center gap-2">
            <span>📜</span> Audit Log Pesan
          </h1>
          <p className="text-zinc-400 text-sm">
            Audit trail semua pesan WhatsApp yang dikirim & diterima oleh bisnis Anda (
            <span className="text-white font-medium">{customerName || 'Bisnis Anda'}</span>)
          </p>
        </div>

        <button
          onClick={() => fetchMessages(true)}
          disabled={refreshing || loading}
          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-medium px-4 py-2.5 rounded-xl border border-zinc-700 transition flex items-center gap-2 self-start sm:self-auto shrink-0 cursor-pointer disabled:opacity-50"
        >
          <span className={refreshing ? 'animate-spin' : ''}>🔄</span>
          <span>{refreshing ? 'Menyegarkan...' : 'Segarkan Data'}</span>
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Pesan', value: stats.total, color: 'text-white', filter: 'all' },
          { label: 'Masuk (Received)', value: stats.received, color: 'text-emerald-400', filter: 'received' },
          { label: 'Sampai (Delivered)', value: stats.delivered, color: 'text-teal-400', filter: 'delivered' },
          { label: 'Terkirim (Sent)', value: stats.sent, color: 'text-blue-400', filter: 'sent' },
          { label: 'Tertunda (Pending)', value: stats.pending, color: 'text-yellow-400', filter: 'pending' },
          { label: 'Gagal (Failed)', value: stats.failed, color: 'text-red-400', filter: 'failed' },
        ].map(s => {
          const isSelected = statusFilter === s.filter
          return (
            <div
              key={s.label}
              onClick={() => handleStatusChange(s.filter)}
              className={`p-3.5 rounded-2xl border transition cursor-pointer ${
                isSelected
                  ? 'bg-zinc-800/90 border-zinc-600 ring-1 ring-zinc-500'
                  : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="text-zinc-500 text-[11px] mb-1 font-medium">{s.label}</div>
              <div className={`text-xl font-bold ${s.color}`}>{s.value}</div>
            </div>
          )
        })}
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
        {/* Row 1: Search Input */}
        <div className="relative">
          <input
            type="text"
            placeholder="🔍 Cari nomor WhatsApp, isi pesan, atau WAMID..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-600 pr-10"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white text-xs p-1"
            >
              ✕
            </button>
          )}
        </div>

        {/* Row 2: Status & Direction Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-zinc-800/80">
          {/* Status Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-zinc-500 font-medium mr-1">Status:</span>
            {[
              { id: 'all', label: 'Semua Status' },
              { id: 'received', label: 'Received' },
              { id: 'delivered', label: 'Delivered' },
              { id: 'sent', label: 'Sent' },
              { id: 'read', label: 'Read' },
              { id: 'pending', label: 'Pending' },
              { id: 'failed', label: 'Failed' },
            ].map(st => (
              <button
                key={st.id}
                onClick={() => handleStatusChange(st.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  statusFilter === st.id
                    ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                    : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* Direction Toggle */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500 font-medium mr-1">Arah:</span>
            {[
              { id: 'all', label: 'Semua' },
              { id: 'inbound', label: '📥 Masuk' },
              { id: 'outbound', label: '📤 Keluar' },
            ].map(dir => (
              <button
                key={dir.id}
                onClick={() => handleDirectionChange(dir.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  directionFilter === dir.id
                    ? 'bg-emerald-500 text-zinc-950 font-semibold shadow-sm'
                    : 'bg-zinc-800/60 text-zinc-400 hover:text-white hover:bg-zinc-800'
                }`}
              >
                {dir.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Date Filter & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-zinc-500 font-medium">📅 Rentang Tanggal:</span>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={e => handleStartDateChange(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-zinc-600 [color-scheme:dark]"
              />
              <span className="text-zinc-500 text-xs">s/d</span>
              <input
                type="date"
                value={endDate}
                onChange={e => handleEndDateChange(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-zinc-600 [color-scheme:dark]"
              />
            </div>
            {(startDate || endDate) && (
              <button
                onClick={() => {
                  setStartDate('')
                  setEndDate('')
                  setPage(1)
                }}
                className="text-[11px] text-zinc-400 hover:text-red-400 px-2 py-1 rounded hover:bg-zinc-800 transition"
              >
                ✕ Hapus Tanggal
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {isFilterActive && (
              <button
                onClick={handleResetFilters}
                className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 hover:underline cursor-pointer"
              >
                <span>↺</span>
                <span>Reset Semua Filter</span>
              </button>
            )}

            {/* Per Page Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-500">Tampilkan:</span>
              <select
                value={limit}
                onChange={e => {
                  setLimit(Number(e.target.value))
                  setPage(1)
                }}
                className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-white focus:outline-none cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Messages Table Container */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
        {loading ? (
          <div className="p-8 space-y-4">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="flex items-center gap-4 animate-pulse">
                <div className="h-4 bg-zinc-800 rounded w-24"></div>
                <div className="h-4 bg-zinc-800 rounded w-28"></div>
                <div className="h-4 bg-zinc-800 rounded w-20"></div>
                <div className="h-4 bg-zinc-800 rounded flex-1"></div>
                <div className="h-4 bg-zinc-800 rounded w-32"></div>
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="p-12 text-center text-zinc-500 space-y-3">
            <div className="text-4xl">📭</div>
            <p className="text-base text-zinc-300 font-medium">
              {isFilterActive ? 'Tidak ada pesan yang cocok dengan filter' : 'Belum ada riwayat pesan'}
            </p>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              {isFilterActive
                ? 'Coba ganti kata kunci pencarian, status, arah pesan, atau hapus rentang tanggal.'
                : 'Pesan WhatsApp yang dikirim atau diterima melalui WhatsApp Business API akan otomatis tercatat di sini.'}
            </p>
            {isFilterActive && (
              <button
                onClick={handleResetFilters}
                className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs px-4 py-2 rounded-xl transition inline-block mt-2 cursor-pointer"
              >
                Reset Filter
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-zinc-400 border-b border-zinc-800 bg-zinc-950/60 font-medium">
                  <th className="text-left py-3.5 px-4">Arah</th>
                  <th className="text-left py-3.5 px-4">Kontak / No WA</th>
                  <th className="text-left py-3.5 px-4">Tipe</th>
                  <th className="text-left py-3.5 px-4">Status</th>
                  <th className="text-left py-3.5 px-4">Isi Pesan</th>
                  <th className="text-left py-3.5 px-4">Waktu</th>
                  <th className="text-center py-3.5 px-4">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {messages.map(msg => {
                  const phone = msg.to_number || msg.contact_phone || '-'
                  const isInbound = msg.direction === 'inbound'

                  return (
                    <tr
                      key={msg.id}
                      onClick={() => setSelectedMessage(msg)}
                      className="hover:bg-zinc-800/30 transition cursor-pointer group"
                    >
                      {/* Direction */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            isInbound
                              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50'
                              : 'bg-blue-950/60 text-blue-400 border-blue-800/50'
                          }`}
                        >
                          {isInbound ? '📥 Masuk' : '📤 Keluar'}
                        </span>
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-white font-medium">{phone}</div>
                        {msg.customer_name && (
                          <div className="text-[10px] text-zinc-500 mt-0.5">{msg.customer_name}</div>
                        )}
                      </td>

                      {/* Type */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="bg-zinc-800 text-zinc-300 border border-zinc-700/60 px-2 py-0.5 rounded-md text-[11px]">
                          {msg.type}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            msg.status === 'received'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : msg.status === 'delivered'
                              ? 'bg-teal-500/15 text-teal-400 border-teal-500/30'
                              : msg.status === 'read'
                              ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                              : msg.status === 'sent'
                              ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                              : msg.status === 'pending'
                              ? 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30'
                              : msg.status === 'failed'
                              ? 'bg-red-500/15 text-red-400 border-red-500/30'
                              : 'bg-zinc-500/15 text-zinc-400 border-zinc-700'
                          }`}
                        >
                          {msg.status === 'received' && '📥 '}
                          {msg.status === 'delivered' && '✓✓ '}
                          {msg.status === 'read' && '✓✓ '}
                          {msg.status === 'sent' && '✓ '}
                          {msg.status === 'pending' && '⏳ '}
                          {msg.status === 'failed' && '⚠️ '}
                          {msg.status}
                        </span>
                      </td>

                      {/* Content Preview */}
                      <td className="py-3 px-4 max-w-xs md:max-w-md">
                        <div className="text-zinc-200 line-clamp-1 font-normal group-hover:text-white">
                          {msg.content || '-'}
                        </div>
                        {msg.error && (
                          <div className="text-red-400 text-[11px] mt-0.5 line-clamp-1 flex items-center gap-1">
                            <span>⚠️ Error:</span>
                            <span>{msg.error}</span>
                          </div>
                        )}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-4 whitespace-nowrap text-zinc-400 text-[11px]">
                        {formatTimeIndo(msg.created_at)}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          onClick={e => {
                            e.stopPropagation()
                            setSelectedMessage(msg)
                          }}
                          className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-[11px] transition"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {totalRows > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-t border-zinc-800 bg-zinc-950/40 text-xs text-zinc-400">
            <div>
              Menampilkan <span className="text-white font-medium">{startRow}</span> s/d{' '}
              <span className="text-white font-medium">{endRow}</span> dari{' '}
              <span className="text-white font-semibold">{totalRows}</span> pesan
            </div>

            <div className="flex items-center gap-1.5">
              {/* First Page */}
              <button
                disabled={page <= 1}
                onClick={() => setPage(1)}
                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:hover:bg-zinc-800 transition"
                title="Halaman Pertama"
              >
                «
              </button>

              {/* Prev Page */}
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:hover:bg-zinc-800 transition flex items-center gap-1"
              >
                ‹ Prev
              </button>

              {/* Page Number Chips */}
              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  // Calculate dynamic page window
                  let pageNum = i + 1
                  if (totalPages > 5) {
                    if (page > 3 && page < totalPages - 2) {
                      pageNum = page - 2 + i
                    } else if (page >= totalPages - 2) {
                      pageNum = totalPages - 4 + i
                    }
                  }

                  const isCurrent = page === pageNum
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      className={`min-w-[28px] h-7 px-1.5 rounded-lg text-xs font-medium transition ${
                        isCurrent
                          ? 'bg-emerald-500 text-zinc-950 font-bold'
                          : 'bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300'
                      }`}
                    >
                      {pageNum}
                    </button>
                  )
                })}
              </div>

              {/* Next Page */}
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:hover:bg-zinc-800 transition flex items-center gap-1"
              >
                Next ›
              </button>

              {/* Last Page */}
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(totalPages)}
                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:hover:bg-zinc-800 transition"
                title="Halaman Terakhir"
              >
                »
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Message Detail Modal */}
      {selectedMessage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setSelectedMessage(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/90">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">
                  {selectedMessage.direction === 'inbound' ? '📥' : '📤'}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-white">Detail Pesan WhatsApp</h3>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    ID: {selectedMessage.id}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedMessage(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
                  <div className="text-[11px] text-zinc-500">Nomor WhatsApp</div>
                  <div className="font-mono text-white font-semibold mt-0.5 flex items-center justify-between">
                    <span>{selectedMessage.to_number || selectedMessage.contact_phone || '-'}</span>
                    {(selectedMessage.to_number || selectedMessage.contact_phone) && (
                      <button
                        onClick={() =>
                          copyText(
                            selectedMessage.to_number || selectedMessage.contact_phone || '',
                            'Nomor telepon'
                          )
                        }
                        className="text-[10px] text-zinc-400 hover:text-white"
                      >
                        Salin
                      </button>
                    )}
                  </div>
                </div>

                <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
                  <div className="text-[11px] text-zinc-500">Arah & Tipe</div>
                  <div className="text-white font-medium mt-0.5 capitalize">
                    {selectedMessage.direction === 'inbound' ? '📥 Pesan Masuk' : '📤 Pesan Keluar'}{' '}
                    • <span className="font-mono text-zinc-400">{selectedMessage.type}</span>
                  </div>
                </div>

                <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
                  <div className="text-[11px] text-zinc-500">Status Delivery</div>
                  <div className="mt-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        selectedMessage.status === 'delivered'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : selectedMessage.status === 'read'
                          ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                          : selectedMessage.status === 'sent'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                          : selectedMessage.status === 'pending'
                          ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'
                          : selectedMessage.status === 'failed'
                          ? 'bg-red-500/10 text-red-400 border-red-500/30'
                          : 'bg-zinc-500/10 text-zinc-400 border-zinc-700'
                      }`}
                    >
                      {selectedMessage.status}
                    </span>
                  </div>
                </div>

                <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
                  <div className="text-[11px] text-zinc-500">Waktu Dikirim / Diterima</div>
                  <div className="text-zinc-300 font-medium mt-0.5">
                    {formatTimeIndo(selectedMessage.created_at)}
                  </div>
                </div>
              </div>

              {/* WAMID */}
              {selectedMessage.wamid && (
                <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
                  <div className="text-[11px] text-zinc-500 mb-1 flex items-center justify-between">
                    <span>WhatsApp Message ID (wamid)</span>
                    <button
                      onClick={() => copyText(selectedMessage.wamid || '', 'WAMID')}
                      className="text-[10px] text-emerald-400 hover:underline"
                    >
                      Salin WAMID
                    </button>
                  </div>
                  <div className="font-mono text-zinc-300 text-[11px] break-all select-all">
                    {selectedMessage.wamid}
                  </div>
                </div>
              )}

              {/* Full Content */}
              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-1.5 flex items-center justify-between">
                  <span>💬 Isi Pesan Lengkap</span>
                  <button
                    onClick={() => copyText(selectedMessage.content, 'Isi pesan')}
                    className="text-[11px] text-emerald-400 hover:underline font-normal cursor-pointer"
                  >
                    Salin Isi Pesan
                  </button>
                </div>
                <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 text-zinc-200 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto select-text font-sans">
                  {selectedMessage.content || '(Pesan kosong)'}
                </div>
              </div>

              {/* Error Details if Failed */}
              {selectedMessage.error && (
                <div className="bg-red-950/30 border border-red-500/30 p-3.5 rounded-xl text-red-300 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-xs text-red-400">
                    <span>⚠️ Informasi Error Delivery</span>
                  </div>
                  <div className="font-mono text-[11px] break-all leading-relaxed">
                    {selectedMessage.error}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-3.5 border-t border-zinc-800 bg-zinc-900/90 text-xs">
              {(selectedMessage.to_number || selectedMessage.contact_phone) && (
                <Link
                  href={`/dashboard/inbox`}
                  className="text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1"
                >
                  <span>💬 Buka di Live Inbox</span>
                </Link>
              )}
              <button
                onClick={() => setSelectedMessage(null)}
                className="px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition ml-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
