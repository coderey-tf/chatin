'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import ConfirmModal from '@/components/ConfirmModal'
import { useToast } from '@/components/Toast'

interface InboxContact {
  contact_phone: string
  contact_name: string | null
  customer_id: string
  customer_name: string
  last_message: string | null
  last_message_at: string
  last_inbound_at: string | null
  is_24h_open: boolean
  last_direction?: 'inbound' | 'outbound'
  last_status?: string
  lead_status?: string
  needs_reply?: boolean
}

interface MessageItem {
  id: string
  customer_id: string
  contact_phone: string
  direction: 'inbound' | 'outbound'
  type?: string
  content: string
  status: string
  created_at: string
}

interface LeadData {
  id: string
  customer_id: string
  contact_phone: string
  contact_name: string | null
  package: string | null
  status: string
  data_json: Record<string, unknown> | string | null
  source: string | null
  last_inbound_at: string | null
  created_at: string
}

const QUICK_REPLIES = [
  {
    title: '👋 Salam Pembuka',
    text: 'Halo Kak! Terima kasih sudah menghubungi kami. Ada yang bisa kami bantu seputar rencana acara Kakak? 😊',
  },
  {
    title: '📄 Info Katalog & Pricelist',
    text: 'Pricelist dan katalog lengkap sudah kami kirimkan ya Kak, silakan dicek terlebih dahulu. Jika ada bagian paket yang ingin disesuaikan dengan anggaran, silakan infokan ke kami ya! 🙏',
  },
  {
    title: '📅 Cek Jadwal & Lokasi',
    text: 'Untuk memastikan ketersediaan tanggal dan slot tim kami, boleh dibantu informasikan perkiraan tanggal acara dan lokasi venuenya (Gedung/Rumah) ya Kak? 🏛️',
  },
  {
    title: '💳 Info Rekening Pembayaran',
    text: 'Berikut nomor rekening resmi kami untuk keperluan pembayaran DP / booking tanggal:\n\nBank BCA: 1234-5678-90\na.n. Bisnis Kami\n\nMohon konfirmasi dan kirimkan bukti transfer setelah transaksi berhasil ya Kak. Terima kasih! ✨',
  },
  {
    title: '🌟 Penutup & Terima Kasih',
    text: 'Terima kasih banyak atas informasinya Kak! Data sudah kami catat dengan baik di sistem. Tim kami akan segera menindaklanjuti. Have a wonderful day! 🌸',
  },
]

const LEAD_STATUS_OPTIONS = [
  { value: 'Inquiry', label: 'Inquiry (Prospek Baru)' },
  { value: 'Contacted', label: 'Contacted (Sedang Dihubungi)' },
  { value: 'Booked', label: 'Booked (Tanggal Terkunci)' },
  { value: 'DP Paid', label: 'DP Paid (Uang Muka Diterima)' },
  { value: 'Completed', label: 'Completed (Acara Selesai)' },
  { value: 'Cancelled', label: 'Cancelled (Batal)' },
]

export default function InboxPage() {
  const [contacts, setContacts] = useState<InboxContact[]>([])
  const [selectedContact, setSelectedContact] = useState<InboxContact | null>(null)
  const [activeLead, setActiveLead] = useState<LeadData | null>(null)

  const [messages, setMessages] = useState<MessageItem[]>([])
  const [replyText, setReplyText] = useState('')
  const [loadingContacts, setLoadingContacts] = useState(true)
  const [loadingThread, setLoadingThread] = useState(false)
  const [sendingReply, setSendingReply] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_reply' | 'open' | 'closed'>('all')
  const [showRightPanel, setShowRightPanel] = useState<boolean>(false)
  const [showQuickReplies, setShowQuickReplies] = useState(false)
  const [contactsCollapsed, setContactsCollapsed] = useState(false)
  const [togglingBot, setTogglingBot] = useState(false)
  const [updatingLeadStatus, setUpdatingLeadStatus] = useState(false)
  const [internalNotes, setInternalNotes] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)

  const toast = useToast()
  const chatBottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const supabase = createClient()

  // Audio Chime notification using Web Audio API
  const playChime = useCallback(() => {
    if (!soundEnabled || typeof window === 'undefined') return
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(587.33, ctx.currentTime) // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12) // A5
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.35)
    } catch {}
  }, [soundEnabled])

  // Extract internal notes and bot status when activeLead changes
  useEffect(() => {
    if (activeLead) {
      const dataObj = typeof activeLead.data_json === 'object' && activeLead.data_json !== null
        ? activeLead.data_json as Record<string, unknown>
        : (() => { try { return JSON.parse(activeLead.data_json as string || '{}') } catch { return {} } })()
      setInternalNotes((dataObj?.internal_notes as string) || '')
    } else {
      setInternalNotes('')
    }
  }, [activeLead])

  // Calculate if bot is disabled for current active lead
  const isLeadBotDisabled = (() => {
    if (!activeLead) return false
    const dataObj = typeof activeLead.data_json === 'object' && activeLead.data_json !== null
      ? activeLead.data_json as Record<string, unknown>
      : (() => { try { return JSON.parse(activeLead.data_json as string || '{}') } catch { return {} } })()
    return dataObj?.bot_disabled === 'true' || dataObj?.bot_disabled === true || activeLead.status !== 'Inquiry'
  })()

  // Toggle Bot active/disabled for selected contact
  const handleToggleBot = async () => {
    if (!selectedContact || togglingBot) return

    const currentData = typeof activeLead?.data_json === 'object' && activeLead.data_json !== null
      ? activeLead.data_json as Record<string, unknown>
      : (() => { try { return JSON.parse(activeLead?.data_json as string || '{}') } catch { return {} } })()

    const currentlyDisabled = currentData?.bot_disabled === 'true' || currentData?.bot_disabled === true || (activeLead && activeLead.status !== 'Inquiry')
    const nextDisabled = !currentlyDisabled

    setTogglingBot(true)
    try {
      const res = await fetch(`/api/inbox/${selectedContact.contact_phone}/bot-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: selectedContact.customer_id,
          bot_disabled: nextDisabled,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal mengubah status bot')

      if (data.lead) {
        setActiveLead(data.lead)
      }

      if (nextDisabled) {
        toast.info('🛑 Bot dinonaktifkan untuk nomor ini. Chat ditangani manual oleh CS.')
      } else {
        toast.success('🤖 Bot diaktifkan kembali untuk nomor ini!')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status bot')
    } finally {
      setTogglingBot(false)
    }
  }

  // Update Lead Status directly from Sidebar
  const handleUpdateLeadStatus = async (newStatus: string) => {
    if (!activeLead || !selectedContact || updatingLeadStatus) return
    setUpdatingLeadStatus(true)
    try {
      const res = await fetch(`/api/customers/${selectedContact.customer_id}/leads/${activeLead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!res.ok) throw new Error('Gagal memperbarui status lead')

      setActiveLead(prev => prev ? { ...prev, status: newStatus } : null)
      setContacts(prev => prev.map(c => 
        c.contact_phone === selectedContact.contact_phone ? { ...c, lead_status: newStatus } : c
      ))
      toast.success(`Status lead berhasil diubah menjadi "${newStatus}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui status')
    } finally {
      setUpdatingLeadStatus(false)
    }
  }

  // Save Internal Notes for CS team
  const handleSaveInternalNotes = async () => {
    if (!activeLead || !selectedContact || savingNotes) return
    setSavingNotes(true)
    try {
      const currentData = typeof activeLead.data_json === 'object' && activeLead.data_json !== null
        ? activeLead.data_json as Record<string, unknown>
        : (() => { try { return JSON.parse(activeLead.data_json as string || '{}') } catch { return {} } })()

      const updatedData = {
        ...currentData,
        internal_notes: internalNotes.trim(),
      }

      const res = await fetch(`/api/customers/${selectedContact.customer_id}/leads/${activeLead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: updatedData }),
      })
      if (!res.ok) throw new Error('Gagal menyimpan catatan')

      setActiveLead(prev => prev ? { ...prev, data_json: updatedData } : null)
      toast.success('Catatan internal CS berhasil disimpan!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan catatan')
    } finally {
      setSavingNotes(false)
    }
  }

  // Fetch inbox contact list
  const fetchContacts = useCallback(async () => {
    try {
      const res = await fetch('/api/inbox')
      const data = await res.json()
      if (data.data) {
        setContacts(data.data)
      }
    } catch { }
    setLoadingContacts(false)
  }, [])

  useEffect(() => {
    fetchContacts()
  }, [fetchContacts])

  // Fetch conversation thread & lead data for selected contact
  const fetchThread = useCallback(async () => {
    if (!selectedContact) return
    setLoadingThread(true)
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/inbox/${selectedContact.contact_phone}?customer_id=${selectedContact.customer_id}`)
      const data = await res.json()
      if (data.data) {
        setMessages(data.data)
      }
      if (data.lead) {
        setActiveLead(data.lead)
      } else {
        setActiveLead(null)
      }
    } catch { }
    setLoadingThread(false)
  }, [selectedContact])

  useEffect(() => {
    fetchThread()
  }, [fetchThread])

  // Scroll chat thread to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Supabase Realtime Subscription for incoming / outgoing message logs
  useEffect(() => {
    const channel = supabase
      .channel('inbox-live-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_logs' },
        (payload) => {
          const newMsg = payload.new as MessageItem
          fetchContacts()
          if (newMsg.direction === 'inbound') {
            playChime()
          }
          if (selectedContact && newMsg.contact_phone === selectedContact.contact_phone) {
            setMessages((prev) => [...prev, newMsg])
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'message_logs' },
        (payload) => {
          const updatedMsg = payload.new as MessageItem
          if (selectedContact && updatedMsg.contact_phone === selectedContact.contact_phone) {
            setMessages((prev) => prev.map(m => m.id === updatedMsg.id ? { ...m, status: updatedMsg.status } : m))
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [selectedContact, fetchContacts, supabase, playChime])

  // Send direct reply from dashboard
  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!selectedContact || !replyText.trim() || sendingReply) return

    setSendingReply(true)
    setErrorMsg(null)

    try {
      const res = await fetch(`/api/inbox/${selectedContact.contact_phone}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: selectedContact.customer_id,
          message: replyText.trim(),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengirim balasan')
      }

      setReplyText('')
      setShowQuickReplies(false)
      toast.success('Pesan balasan berhasil terkirim via WhatsApp API')
      fetchThread()
      fetchContacts()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim balasan'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSendingReply(false)
    }
  }

  // Insert quick reply into textarea
  const handleInsertQuickReply = (text: string) => {
    setReplyText((prev) => (prev ? `${prev}\n${text}` : text))
    setShowQuickReplies(false)
    textareaRef.current?.focus()
  }

  // Copy phone number to clipboard
  const handleCopyPhone = () => {
    if (!selectedContact) return
    navigator.clipboard.writeText(selectedContact.contact_phone)
    toast.success(`Nomor ${selectedContact.contact_phone} berhasil disalin!`)
  }

  const [confirmResetOpen, setConfirmResetOpen] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)

  // Reset / Delete active lead to test bot flow again
  const confirmDeleteActiveLead = async () => {
    if (!activeLead || !selectedContact) return
    setResetLoading(true)

    try {
      await fetch(`/api/customers/${selectedContact.customer_id}/leads/${activeLead.id}`, {
        method: 'DELETE',
      })
      setActiveLead(null)
      setConfirmResetOpen(false)
      toast.success(`Data lead ${selectedContact.contact_phone} berhasil di-reset untuk tes ulang`)
      fetchThread()
      fetchContacts()
    } catch {
      setErrorMsg('Gagal menghapus lead')
      toast.error('Gagal mereset data lead')
    } finally {
      setResetLoading(false)
    }
  }

  // Format 24h window left time
  const getWindowTimeLeft = (lastInboundAt: string | null): string | null => {
    if (!lastInboundAt) return null
    const last = new Date(lastInboundAt).getTime()
    const now = new Date().getTime()
    const diff = 24 * 60 * 60 * 1000 - (now - last)
    if (diff <= 0) return null
    const hours = Math.floor(diff / (60 * 60 * 1000))
    const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000))
    return `${hours}j ${mins}m`
  }

  // Format date headers (Hari Ini, Kemarin, DD MMMM YYYY)
  const formatDateHeader = (dateStr: string): string => {
    const d = new Date(dateStr)
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    if (d.toDateString() === today.toDateString()) {
      return 'Hari Ini'
    }
    if (d.toDateString() === yesterday.toDateString()) {
      return 'Kemarin'
    }
    return d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  }

  // Filter contacts by search query & status filter
  const needsReplyCount = contacts.filter((c) => c.needs_reply).length

  const filteredContacts = contacts.filter((c) => {
    const q = searchQuery.toLowerCase()
    const matchesSearch =
      (c.contact_name && c.contact_name.toLowerCase().includes(q)) ||
      c.contact_phone.includes(q)

    const isOpen = Boolean(getWindowTimeLeft(c.last_inbound_at))
    if (statusFilter === 'needs_reply') return matchesSearch && c.needs_reply
    if (statusFilter === 'open') return matchesSearch && isOpen
    if (statusFilter === 'closed') return matchesSearch && !isOpen
    return matchesSearch
  })

  // Render WhatsApp Markdown (*bold*, _italic_, etc.)
  const renderWhatsAppText = (text: string) => {
    if (!text) return ''
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|_.*?_|~.*?~)/g)
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={i} className="font-bold text-white">{part.slice(2, -2)}</strong>
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return <strong key={i} className="font-bold text-white">{part.slice(1, -1)}</strong>
      }
      if (part.startsWith('_') && part.endsWith('_')) {
        return <em key={i} className="italic text-zinc-200">{part.slice(1, -1)}</em>
      }
      if (part.startsWith('~') && part.endsWith('~')) {
        return <del key={i} className="line-through opacity-70">{part.slice(1, -1)}</del>
      }
      return part
    })
  }

  // Render WhatsApp tick marks
  const renderTickMarks = (status: string) => {
    if (status === 'read') {
      return <span className="text-[#53bdeb] font-bold text-xs" title="Dibaca">✓✓</span>
    }
    if (status === 'delivered') {
      return <span className="text-[#8696a0] font-bold text-xs" title="Diterima">✓✓</span>
    }
    if (status === 'failed') {
      return <span className="text-red-400 font-bold text-xs" title="Gagal Terkirim">!</span>
    }
    return <span className="text-[#8696a0] font-bold text-xs" title="Terkirim">✓</span>
  }

  return (
    <div className="h-[calc(100vh-6.5rem)] flex flex-col space-y-3 max-w-full overflow-hidden">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <span>💬</span> Live Conversation Inbox
            <span className="text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
              Realtime WS
            </span>
          </h1>
          <p className="text-zinc-400 text-xs mt-0.5">
            Pantau dan balas pesan pelanggan secara real-time dengan pengalaman setara KirimDev
          </p>
        </div>

        {/* Global Sound Alert Toggle */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setSoundEnabled(!soundEnabled)
              toast.info(soundEnabled ? '🔕 Notifikasi suara pesan dimatikan' : '🔔 Notifikasi suara pesan diaktifkan')
            }}
            className={`text-xs px-2.5 py-1.5 rounded-xl border transition flex items-center gap-1.5 cursor-pointer ${
              soundEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
            }`}
            title="Toggle notifikasi audio pesan baru"
          >
            <span>{soundEnabled ? '🔔' : '🔕'}</span>
            <span className="font-semibold">{soundEnabled ? 'Suara On' : 'Suara Off'}</span>
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 min-h-0 bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden flex shadow-2xl relative">
        
        {/* COLUMN 1: Left Contact List & Filters (Collapsible on Desktop) */}
        <div className={`${contactsCollapsed ? 'hidden' : 'w-full md:w-64 lg:w-72 border-r border-zinc-800 flex flex-col bg-zinc-900/80 shrink-0'} ${selectedContact ? 'hidden md:flex' : 'flex'}`}>
          
          {/* Search & Status Filters */}
          <div className="p-3 border-b border-zinc-800 space-y-2">
            <input
              type="text"
              placeholder="🔍 Cari kontak, pesan, nomor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-700 font-sans"
            />

            <div className="grid grid-cols-4 bg-zinc-950 p-1 rounded-xl border border-zinc-800 text-[10px] font-semibold gap-1">
              <button
                onClick={() => setStatusFilter('all')}
                className={`py-1 rounded-lg transition text-center truncate cursor-pointer ${
                  statusFilter === 'all' ? 'bg-zinc-800 text-white font-bold' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Semua ({contacts.length})
              </button>
              <button
                onClick={() => setStatusFilter('needs_reply')}
                className={`py-1 rounded-lg transition text-center truncate relative cursor-pointer ${
                  statusFilter === 'needs_reply'
                    ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Pesan pelanggan yang perlu dibalas"
              >
                Balas ({needsReplyCount})
              </button>
              <button
                onClick={() => setStatusFilter('open')}
                className={`py-1 rounded-lg transition text-center truncate cursor-pointer ${
                  statusFilter === 'open'
                    ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Jendela 24 jam Meta terbuka"
              >
                Terbuka ({contacts.filter(c => Boolean(getWindowTimeLeft(c.last_inbound_at))).length})
              </button>
              <button
                onClick={() => setStatusFilter('closed')}
                className={`py-1 rounded-lg transition text-center truncate cursor-pointer ${
                  statusFilter === 'closed'
                    ? 'bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Jendela 24 jam Meta tertutup"
              >
                Closed ({contacts.filter(c => !getWindowTimeLeft(c.last_inbound_at)).length})
              </button>
            </div>
          </div>

          {/* Contact Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/40">
            {loadingContacts ? (
              <div className="p-6 text-center text-zinc-500 text-xs">Memuat percakapan...</div>
            ) : filteredContacts.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="w-10 h-10 bg-zinc-800/60 text-zinc-400 rounded-2xl flex items-center justify-center text-lg mx-auto border border-zinc-700/50">
                  💬
                </div>
                <h4 className="text-xs font-bold text-zinc-300">Tidak Ada Percakapan</h4>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  Kirim pesan WhatsApp ke nomor bisnis Anda untuk memulai percakapan.
                </p>
              </div>
            ) : (
              filteredContacts.map((contact) => {
                const isSelected =
                  selectedContact?.contact_phone === contact.contact_phone &&
                  selectedContact?.customer_id === contact.customer_id
                const windowLeft = getWindowTimeLeft(contact.last_inbound_at)

                return (
                  <button
                    key={`${contact.customer_id}_${contact.contact_phone}`}
                    onClick={() => setSelectedContact(contact)}
                    className={`w-full p-3 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-zinc-800/90 border-l-4 border-emerald-500' : 'hover:bg-zinc-800/40'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div className="w-9 h-9 bg-emerald-600/30 text-emerald-300 rounded-full flex items-center justify-center font-bold text-xs border border-emerald-500/30 shadow">
                        {(contact.contact_name || contact.contact_phone)[0]?.toUpperCase() || '?'}
                      </div>
                      {contact.needs_reply && (
                        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full ring-2 ring-zinc-900 animate-pulse" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-xs truncate text-white">
                          {contact.contact_name || contact.contact_phone}
                        </span>
                        <span className="text-[10px] text-zinc-500 shrink-0 font-mono">
                          {new Date(contact.last_message_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="text-[11px] text-zinc-400 truncate mt-0.5 flex items-center gap-1">
                        {contact.last_direction === 'outbound' && (
                          <span className="shrink-0">{renderTickMarks(contact.last_status || 'sent')}</span>
                        )}
                        <span className="truncate">{contact.last_message || 'Pesan terkirim'}</span>
                      </div>

                      <div className="flex items-center justify-between gap-1 mt-1 text-[10px]">
                        {contact.lead_status ? (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 font-semibold truncate max-w-[85px]">
                            {contact.lead_status}
                          </span>
                        ) : <span />}

                        {windowLeft ? (
                          <span className="text-emerald-400 font-medium bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                            ● {windowLeft}
                          </span>
                        ) : (
                          <span className="text-amber-400 font-medium bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded">
                            ⏰ Closed
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* COLUMN 2: Middle Active Chat Thread */}
        {selectedContact ? (
          <div className={`flex-1 flex flex-col min-w-0 min-h-0 bg-[#0b141a] ${!selectedContact ? 'hidden md:flex' : 'flex'}`}>
            
            {/* Thread Header (Clean Responsive Design with KirimDev Action Buttons) */}
            <div className="p-2.5 sm:p-3 border-b border-zinc-800 bg-[#202c33] shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  onClick={() => setSelectedContact(null)}
                  className="md:hidden p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs shrink-0 cursor-pointer"
                  title="Kembali ke daftar kontak"
                >
                  ←
                </button>

                <div className="w-9 h-9 bg-emerald-600 text-white rounded-full flex items-center justify-center font-bold text-xs border border-emerald-400/40 shrink-0 shadow">
                  {(selectedContact.contact_name || selectedContact.contact_phone)[0]?.toUpperCase() || '?'}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="font-bold text-xs sm:text-sm text-white truncate leading-tight">
                      {selectedContact.contact_name || selectedContact.contact_phone}
                    </h2>
                    {selectedContact.contact_name && selectedContact.contact_name !== selectedContact.contact_phone && (
                      <span className="text-xs text-zinc-400 font-mono hidden lg:inline shrink-0">
                        ({selectedContact.contact_phone})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[10px] sm:text-[11px] mt-0.5 flex-wrap">
                    {getWindowTimeLeft(selectedContact.last_inbound_at) ? (
                      <span className="text-emerald-400 font-semibold truncate">
                        ✅ 24j Terbuka ({getWindowTimeLeft(selectedContact.last_inbound_at)})
                      </span>
                    ) : (
                      <span className="text-amber-400 font-semibold truncate">
                        ⏰ Jendela 24j Closed
                      </span>
                    )}

                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        isLeadBotDisabled
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {isLeadBotDisabled ? '👤 CS Manual' : '🤖 Bot Aktif'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons: Toggle Contacts Sidebar, Copy Phone, WhatsApp Web, Detail Panel Toggle */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setContactsCollapsed((p) => !p)}
                  className={`hidden md:flex p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-semibold border transition items-center gap-1 cursor-pointer ${
                    contactsCollapsed
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-zinc-700'
                  }`}
                  title={contactsCollapsed ? "Tampilkan daftar percakapan kontak" : "Ciutkan daftar percakapan kontak"}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    {contactsCollapsed ? (
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                    ) : (
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                    )}
                  </svg>
                  <span className="hidden lg:inline">{contactsCollapsed ? "Buka Kontak" : "Tutup Kontak"}</span>
                </button>

                <button
                  onClick={handleCopyPhone}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                  title="Salin nomor WhatsApp"
                >
                  <span>📋</span>
                  <span className="hidden md:inline">Salin</span>
                </button>

                <a
                  href={`https://wa.me/${selectedContact.contact_phone.replace(/[^\d]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border border-zinc-700 rounded-xl text-xs font-semibold transition flex items-center gap-1"
                  title="Buka percakapan di WhatsApp Web"
                >
                  <span>💬</span>
                  <span className="hidden md:inline">WA Web</span>
                </a>

                <button
                  onClick={() => setShowRightPanel(p => !p)}
                  className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1 cursor-pointer ${
                    showRightPanel ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                  }`}
                  title="Detail Pelanggan & Lead"
                >
                  <span>👤</span>
                  <span className="hidden sm:inline">{showRightPanel ? 'Tutup' : 'Detail'}</span>
                </button>
              </div>
            </div>

            {/* WhatsApp Canvas Chat Thread */}
            <div className="flex-1 p-3 sm:p-4 overflow-y-auto space-y-3 bg-[radial-gradient(#1f2c34_1px,transparent_1px)] [background-size:16px_16px]">
              {loadingThread ? (
                <div className="text-center text-zinc-400 text-xs py-8">Memuat riwayat percakapan...</div>
              ) : messages.length === 0 ? (
                <div className="text-center text-zinc-500 text-xs py-8">Belum ada riwayat pesan</div>
              ) : (
                messages.map((msg, index) => {
                  const isInbound = msg.direction === 'inbound' || msg.status === 'received'
                  
                  // Date separator header check
                  const prevMsg = messages[index - 1]
                  const currentDate = new Date(msg.created_at).toDateString()
                  const prevDate = prevMsg ? new Date(prevMsg.created_at).toDateString() : null
                  const showDateHeader = currentDate !== prevDate

                  return (
                    <div key={msg.id} className="space-y-3">
                      {/* Centered WhatsApp Date Badge */}
                      {showDateHeader && (
                        <div className="flex justify-center my-2">
                          <span className="bg-[#182229] border border-zinc-800 text-zinc-400 text-[10px] sm:text-[11px] font-semibold px-3 py-1 rounded-full shadow-sm">
                            {formatDateHeader(msg.created_at)}
                          </span>
                        </div>
                      )}

                      {/* Chat Bubble */}
                      <div className={`flex flex-col ${isInbound ? 'items-start' : 'items-end'}`}>
                        <div
                          className={`max-w-[85%] sm:max-w-md rounded-2xl px-3.5 py-2 text-xs shadow-md whitespace-pre-wrap leading-relaxed break-words overflow-hidden ${
                            isInbound
                              ? 'bg-[#202c33] text-zinc-100 rounded-tl-none border border-zinc-700/40'
                              : 'bg-[#005c4b] text-zinc-100 rounded-tr-none border border-emerald-500/30'
                          }`}
                        >
                          {/* Sender Type Label on Outbound Messages */}
                          {!isInbound && (
                            <div className="flex items-center gap-1 mb-1 opacity-90">
                              {msg.type === 'bot_reply' ? (
                                <span className="text-[9px] bg-emerald-950/90 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.2 rounded font-semibold flex items-center gap-1">
                                  <span>🤖</span> Bot Auto-Reply
                                </span>
                              ) : (
                                <span className="text-[9px] bg-teal-950/90 text-teal-200 border border-teal-400/30 px-1.5 py-0.2 rounded font-semibold flex items-center gap-1">
                                  <span>👤</span> Admin CS
                                </span>
                              )}
                            </div>
                          )}

                          <div className="break-words">{renderWhatsAppText(msg.content)}</div>
                          
                          <div
                            className={`text-[10px] text-right mt-1.5 flex items-center justify-end gap-1 ${
                              isInbound ? 'text-zinc-400' : 'text-emerald-200/80'
                            }`}
                          >
                            <span>{new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                            {!isInbound && renderTickMarks(msg.status)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Error Banner */}
            {errorMsg && (
              <div className="px-4 py-2 bg-red-500/10 border-t border-red-500/20 text-red-400 text-xs flex items-center justify-between shrink-0">
                <span>⚠️ {errorMsg}</span>
                <button onClick={() => setErrorMsg(null)} className="hover:text-white cursor-pointer">✕</button>
              </div>
            )}

            {/* Quick Replies Drawer / Popover */}
            {showQuickReplies && (
              <div className="p-3 bg-[#111b21] border-t border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>⚡</span> Template Balasan Cepat (Quick Replies)
                  </span>
                  <button onClick={() => setShowQuickReplies(false)} className="text-xs text-zinc-400 hover:text-white cursor-pointer">✕</button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  {QUICK_REPLIES.map((qr, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertQuickReply(qr.text)}
                      className="text-left p-2 rounded-xl bg-[#202c33] hover:bg-zinc-800 border border-zinc-700/60 transition group cursor-pointer"
                    >
                      <div className="text-xs font-bold text-emerald-400 group-hover:text-emerald-300">{qr.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5 leading-snug">{qr.text}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Reply Bar */}
            <form onSubmit={handleSendReply} className="p-2.5 sm:p-3 border-t border-[#222d34] bg-[#202c33] space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickReplies(p => !p)}
                  className={`p-2 rounded-xl text-xs font-bold border transition flex items-center gap-1 shrink-0 cursor-pointer ${
                    showQuickReplies
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-[#111b21] text-zinc-300 border-zinc-700 hover:bg-zinc-800'
                  }`}
                  title="Gunakan Balasan Cepat"
                >
                  <span>⚡</span>
                  <span className="hidden sm:inline">Balasan Cepat</span>
                </button>

                <textarea
                  ref={textareaRef}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSendReply()
                    }
                  }}
                  rows={1}
                  placeholder={
                    getWindowTimeLeft(selectedContact.last_inbound_at)
                      ? 'Ketik balasan langsung (Enter kirim, Shift+Enter baris baru)...'
                      : 'Jendela 24j tertutup. Pelanggan harus membalas dulu...'
                  }
                  disabled={!getWindowTimeLeft(selectedContact.last_inbound_at) || sendingReply}
                  className="flex-1 bg-[#111b21] border border-zinc-700/60 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50 font-sans resize-none max-h-24 leading-relaxed"
                />

                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply || !getWindowTimeLeft(selectedContact.last_inbound_at)}
                  className="bg-emerald-500 text-zinc-950 font-bold px-3.5 py-2 rounded-xl text-xs hover:bg-emerald-400 transition disabled:opacity-40 shrink-0 shadow flex items-center gap-1 cursor-pointer"
                >
                  <span>{sendingReply ? 'Mengirim...' : 'Kirim'}</span>
                  <span>🚀</span>
                </button>
              </div>
            </form>

          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#0b141a] hidden md:flex">
            <div className="w-16 h-16 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-3xl flex items-center justify-center text-3xl mb-4 shadow-lg">
              💬
            </div>
            <h3 className="text-lg font-bold text-white mb-1">Pilih Percakapan</h3>
            <p className="text-zinc-400 text-xs max-w-sm leading-relaxed">
              Pilih kontak dari daftar di sebelah kiri untuk melihat riwayat percakapan realtime dan mengirim balasan via WhatsApp KirimDev API.
            </p>
          </div>
        )}

        {/* COLUMN 3: Right Customer & Lead Detail Sidebar (Responsive Drawer on < xl, Static on >= xl) */}
        {selectedContact && showRightPanel && (
          <div className="w-80 max-w-[85vw] border-l border-zinc-800 bg-[#111b21] flex flex-col shrink-0 overflow-y-auto absolute right-0 top-0 bottom-0 z-30 shadow-2xl xl:static">
            {/* Panel Header */}
            <div className="p-3.5 border-b border-zinc-800 text-xs font-bold text-white flex items-center justify-between bg-[#202c33]">
              <span>👤 Pelanggan & Lead Info</span>
              <button onClick={() => setShowRightPanel(false)} className="text-zinc-400 hover:text-white p-1 cursor-pointer">✕</button>
            </div>

            {/* Profile Avatar Card */}
            <div className="p-4 text-center border-b border-zinc-800 space-y-2 bg-zinc-900/40">
              <div className="w-14 h-14 bg-gradient-to-tr from-emerald-600 to-teal-400 text-zinc-950 font-black text-lg rounded-full flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20 border-2 border-emerald-400/40">
                {(selectedContact.contact_name || selectedContact.contact_phone)[0]?.toUpperCase() || 'P'}
              </div>
              <div>
                <h3 className="font-bold text-white text-sm leading-tight truncate px-2">
                  {selectedContact.contact_name || 'Pelanggan WhatsApp'}
                </h3>
                <p className="text-xs font-mono text-emerald-400 mt-0.5">{selectedContact.contact_phone}</p>
              </div>

              {/* Live Lead Status Dropdown (Ubah Status Langsung) */}
              <div className="pt-2">
                <label className="text-[10px] text-zinc-400 font-semibold block mb-1">Status Prospek / Lead:</label>
                <select
                  value={activeLead?.status || 'Inquiry'}
                  onChange={(e) => handleUpdateLeadStatus(e.target.value)}
                  disabled={!activeLead || updatingLeadStatus}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-xs text-emerald-300 font-bold focus:outline-none focus:border-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {LEAD_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-zinc-900 text-white font-normal">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Bot Status & Handover Control Card */}
            <div className="p-3.5 border-b border-zinc-800 bg-zinc-950/40">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🤖</span> Status Chatbot
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    isLeadBotDisabled
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {isLeadBotDisabled ? '👤 Manual CS' : '🤖 Bot Aktif'}
                </span>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed mb-2.5">
                {isLeadBotDisabled
                  ? 'Bot dinonaktifkan untuk nomor ini. Pesan ditangani penuh oleh admin CS secara manual.'
                  : 'Bot aktif dan akan otomatis membalas sapaan & mengumpulkan form data.'}
              </p>

              <button
                onClick={handleToggleBot}
                disabled={togglingBot}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border shadow-sm cursor-pointer ${
                  isLeadBotDisabled
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-zinc-950 border-emerald-400/40 shadow-emerald-500/10'
                    : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                } disabled:opacity-50`}
              >
                <span>{togglingBot ? 'Memproses...' : isLeadBotDisabled ? '▶️ Aktifkan Kembali Bot' : '🛑 Matikan Bot (Ambil Alih CS)'}</span>
              </button>
            </div>

            {/* Internal CS Notes (Catatan Internal Tim) */}
            <div className="p-3.5 border-b border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span>📝</span> Catatan Internal CS
                </h4>
                <span className="text-[10px] text-zinc-500">Hanya staf</span>
              </div>
              <textarea
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Tulis catatan khusus (misal: nego harga 10%, minta survei Sabtu)..."
                rows={3}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-700 resize-none font-sans leading-relaxed"
              />
              <button
                onClick={handleSaveInternalNotes}
                disabled={savingNotes || !activeLead}
                className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-semibold py-1.5 rounded-xl transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>{savingNotes ? 'Menyimpan...' : '💾 Simpan Catatan'}</span>
              </button>
            </div>

            {/* Extracted Lead Data */}
            <div className="p-3.5 space-y-4">
              <div>
                <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <span>📊</span> Data Form Lead Terkumpul
                </h4>

                {activeLead ? (
                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
                    {activeLead.package && (
                      <div className="pb-2 border-b border-zinc-800 flex justify-between items-center gap-2">
                        <span className="text-zinc-400 shrink-0">Paket Rekomendasi:</span>
                        <span className="font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 truncate">{activeLead.package}</span>
                      </div>
                    )}

                    {(() => {
                      const dataObj = typeof activeLead.data_json === 'object' && activeLead.data_json !== null
                        ? activeLead.data_json as Record<string, unknown>
                        : (() => { try { return JSON.parse(activeLead.data_json as string || '{}') } catch { return {} } })()

                      const entries = Object.entries(dataObj).filter(([k]) => !k.startsWith('_') && k !== 'internal_notes')
                      if (entries.length === 0) {
                        return <div className="text-zinc-500 italic text-[11px]">Belum ada data pertanyaan terisi</div>
                      }

                      return entries.map(([key, val]) => (
                        <div key={key} className="flex justify-between items-center text-xs gap-2">
                          <span className="text-zinc-400 capitalize font-medium shrink-0">{key.replace(/_/g, ' ')}:</span>
                          <span className="font-semibold text-white bg-zinc-800/80 px-2 py-0.5 rounded text-[11px] border border-zinc-700/60 truncate max-w-[130px]">
                            {String(val || '')}
                          </span>
                        </div>
                      ))
                    })()}
                  </div>
                ) : (
                  <div className="p-4 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-500">
                    Belum ada record data lead terkumpul.
                  </div>
                )}
              </div>

              {/* Direct Link to Leads Page & Reset Lead Button */}
              <div className="pt-1 space-y-2">
                <Link
                  href="/dashboard/leads"
                  className="w-full bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2 rounded-xl text-xs transition border border-zinc-700 text-center block"
                >
                  📊 Kelola di Menu Data Leads
                </Link>

                {activeLead && (
                  <button
                    onClick={() => setConfirmResetOpen(true)}
                    className="w-full bg-red-500/10 hover:bg-red-500/20 text-red-400 font-semibold py-2 rounded-xl text-xs transition border border-red-500/20 text-center block cursor-pointer"
                  >
                    🗑️ Reset Lead (Tes Ulang Bot)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Confirm Reset Lead Modal */}
      <ConfirmModal
        isOpen={confirmResetOpen}
        title="Reset Data Lead Pelanggan?"
        message={`Apakah Anda yakin ingin mereset data lead untuk nomor ${selectedContact?.contact_phone}? Bot WhatsApp akan dapat memproses pertanyaan & form lead dari awal lagi.`}
        confirmText="Ya, Reset Data"
        cancelText="Batal"
        variant="danger"
        loading={resetLoading}
        onConfirm={confirmDeleteActiveLead}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  )
}
