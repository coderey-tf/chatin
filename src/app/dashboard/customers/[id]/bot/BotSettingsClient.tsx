'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import Link from 'next/link'
import { INDUSTRY_TEMPLATES, type BotField } from '@/lib/industry-templates'
import { handleChat, findMatchingPricelistLink } from '@/lib/chat-engine'
import type { Lead } from '@/lib/db'
import { useToast } from '@/components/Toast'
import { createClient } from '@/lib/supabase/client'

interface BotConfigData {
  industry_preset: string
  enabled: boolean
  fields: BotField[]
  templates: { greeting: string; followup: string; completion?: string }
  pricelist_links: Record<string, string>
}

const TEMPLATES = INDUSTRY_TEMPLATES

export default function BotSettingsClient({ customerId, hideBackButton, isSuperadmin = false }: { customerId: string; hideBackButton?: boolean; isSuperadmin?: boolean }) {
  const id = customerId
  const [cfg, setCfg] = useState<BotConfigData | null>(null)
  const [customerName, setCustomerName] = useState('Flowku')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [editingFields, setEditingFields] = useState<BotField[]>([])

  // Modal State for Adding/Editing Field
  const [showFieldModal, setShowFieldModal] = useState(false)
  const [editFieldIndex, setEditFieldIndex] = useState<number | null>(null)
  const [fieldLabel, setFieldLabel] = useState('')
  const [fieldEmoji, setFieldEmoji] = useState('📝')
  const [fieldType, setFieldType] = useState<'text' | 'date' | 'select' | 'keyword' | 'location'>('text')
  const [fieldRequired, setFieldRequired] = useState(true)
  const [fieldPlaceholder, setFieldPlaceholder] = useState('')

  const [greeting, setGreeting] = useState('')
  const [followup, setFollowup] = useState('')
  const [completion, setCompletion] = useState('')
  const [pricelistLinks, setPricelistLinks] = useState<Record<string, string>>({})
  const [preset, setPreset] = useState('wedding_decor')
  const [enabled, setEnabled] = useState(true)
  const [testModeEnabled, setTestModeEnabled] = useState(false)
  const [testPhoneNumbers, setTestPhoneNumbers] = useState('')
  const [ignoredPhoneNumbers, setIgnoredPhoneNumbers] = useState('')
  const [triggerFilterEnabled, setTriggerFilterEnabled] = useState(false)
  const [triggerKeywords, setTriggerKeywords] = useState('')
  const [newContactsOnly, setNewContactsOnly] = useState(true)
  const [botEnabledAt, setBotEnabledAt] = useState<string | null>(null)

  // Custom Bot Logic (Webhook Forwarder) State
  const [botMode, setBotMode] = useState<'template' | 'custom'>('template')
  const [customWebhookUrl, setCustomWebhookUrl] = useState('')
  const [customWebhookSecret, setCustomWebhookSecret] = useState('')
  const [customWebhookTimeoutMs, setCustomWebhookTimeoutMs] = useState(15000)
  const [testingWebhook, setTestingWebhook] = useState(false)
  const [webhookTestResult, setWebhookTestResult] = useState<{ ok: boolean; reply?: string; error?: string } | null>(null)
  const [showDevSettings, setShowDevSettings] = useState(false)

  // Auth User Email & Superadmin Role Check
  const [userEmail, setUserEmail] = useState<string | null>(null)
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user?.email) {
        setUserEmail(data.user.email)
      }
    })
  }, [])

  const isAdmin = isSuperadmin

  // Dynamic Pricelist Link Rule State
  const [newLinkKey, setNewLinkKey] = useState('')
  const [newLinkKeywords, setNewLinkKeywords] = useState('')
  const [newLinkUrl, setNewLinkUrl] = useState('')
  const [generatingShortlink, setGeneratingShortlink] = useState(false)

  const handleGenerateShortlink = async () => {
    if (!newLinkUrl.trim()) {
      toast.error('Masukkan URL tujuan terlebih dahulu (misal link Google Drive / Canva / Website)!')
      return
    }

    setGeneratingShortlink(true)
    try {
      const res = await fetch('/api/shortlinks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: id,
          destination_url: newLinkUrl.trim(),
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal membuat shortlink')
      }

      setNewLinkUrl(data.data.short_url)
      toast.success(`Shortlink Chatin berhasil dibuat: ${data.data.short_url}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat shortlink')
    } finally {
      setGeneratingShortlink(false)
    }
  }

  // Simulator Preview State (Static vs Interactive Sandbox)
  const [simMode, setSimMode] = useState<'interactive' | 'static'>('interactive')
  const [previewTab, setPreviewTab] = useState<'greeting' | 'followup' | 'completion'>('greeting')

  // Interactive Simulator Live State
  const [simHistory, setSimHistory] = useState<Array<{ role: string; content: string }>>([])
  const [simInput, setSimInput] = useState('')
  const [simLeadValues, setSimLeadValues] = useState<Record<string, string>>({})
  const [simIsComplete, setSimIsComplete] = useState(false)
  const [simIsTyping, setSimIsTyping] = useState(false)
  const [simTriggerActivated, setSimTriggerActivated] = useState(false)
  const [simTriggerFailed, setSimTriggerFailed] = useState(false)
  const chatCanvasRef = useRef<HTMLDivElement>(null)

  const applyLoadedConfig = useCallback((d: {
    industry_preset?: string
    enabled?: boolean
    config?: Record<string, unknown> | null
    config_json?: Record<string, unknown> | null
    fields?: BotField[]
    templates?: { greeting?: string; followup?: string; completion?: string }
    pricelist_links?: Record<string, string>
  }) => {
    const presetKey = d.industry_preset || 'generic'
    const t = TEMPLATES[presetKey] || TEMPLATES.generic

    const configJson = (typeof d.config === 'object' && d.config !== null)
      ? d.config
      : (typeof d.config_json === 'object' && d.config_json !== null)
        ? d.config_json
        : {}

    setCfg(d as BotConfigData)
    setPreset(presetKey)
    setEnabled(d.enabled ?? true)
    setTestModeEnabled(configJson.test_mode_enabled === true)
    setTestPhoneNumbers((configJson.test_phone_numbers as string) || '')
    setIgnoredPhoneNumbers((configJson.ignored_phone_numbers as string) || '')
    setTriggerFilterEnabled(configJson.trigger_filter_enabled === true)
    setTriggerKeywords((configJson.trigger_keywords as string) || '')
    setNewContactsOnly(configJson.new_contacts_only !== false)
    setBotEnabledAt(configJson.bot_enabled_at ? String(configJson.bot_enabled_at) : null)
    setBotMode((configJson.bot_mode as 'template' | 'custom') || 'template')
    setCustomWebhookUrl((configJson.custom_webhook_url as string) || '')
    setCustomWebhookSecret((configJson.custom_webhook_secret as string) || '')
    setCustomWebhookTimeoutMs((configJson.custom_webhook_timeout_ms as number) || 15000)
    setEditingFields(d.fields && d.fields.length > 0 ? d.fields : [...t.fields])

    setGreeting(d.templates?.greeting || t.default_greeting)
    setFollowup(d.templates?.followup || t.default_followup)
    setCompletion(d.templates?.completion || t.default_completion)
    setPricelistLinks(d.pricelist_links && Object.keys(d.pricelist_links).length > 0 ? d.pricelist_links : { ...t.default_pricelist_links })
  }, [])

  const fetchConfig = useCallback(async () => {
    try {
      fetch(`/api/customers/${id}`)
        .then(r => r.json())
        .then(d => { if (d.data?.name) setCustomerName(d.data.name) })
        .catch(() => {})

      const res = await fetch(`/api/customers/${id}/chat-settings`)
      const data = await res.json()
      if (data.data) {
        applyLoadedConfig(data.data)
      }
    } catch { } finally { setLoading(false) }
  }, [id, applyLoadedConfig])

  useEffect(() => {
    let active = true

    fetch(`/api/customers/${id}`)
      .then(r => r.json())
      .then(d => { if (active && d.data?.name) setCustomerName(d.data.name) })
      .catch(() => {})

    fetch(`/api/customers/${id}/chat-settings`)
      .then(res => res.json())
      .then(data => {
        if (!active) return
        if (data.data) {
          applyLoadedConfig(data.data)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [id, applyLoadedConfig])

  // Scroll ONLY the inner chat canvas div to bottom (without scrolling the browser page)
  useEffect(() => {
    if (simMode === 'interactive' && chatCanvasRef.current) {
      chatCanvasRef.current.scrollTop = chatCanvasRef.current.scrollHeight
    }
  }, [simHistory, simMode])

  const handleResetBotEnabledAt = () => {
    const now = new Date().toISOString()
    setBotEnabledAt(now)
    toast.info(`Waktu aktivasi bot diatur ulang ke saat ini. Klik "Simpan Konfigurasi Bot" untuk menyimpan.`)
  }

  const applyTemplate = (key: string) => {
    const t = TEMPLATES[key]
    if (!t) return
    setPreset(key)
    setEditingFields([...t.fields])
    setGreeting(t.default_greeting)
    setFollowup(t.default_followup)
    setCompletion(t.default_completion)
    if (t.default_pricelist_links && Object.keys(t.default_pricelist_links).length > 0) {
      setPricelistLinks({ ...t.default_pricelist_links })
    }
    setMsg(`✅ Preset "${t.name}" diterapkan. Klik "Simpan Konfigurasi Bot" untuk mengaktifkan.`)
    handleResetSim()
  }

  const toast = useToast()

  const save = async () => {
    setSaving(true)
    setMsg(null)
    try {
      const effectiveBotEnabledAt = botEnabledAt || (enabled ? new Date().toISOString() : null)
      const res = await fetch(`/api/customers/${id}/chat-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industry_preset: preset,
          enabled,
          test_mode_enabled: testModeEnabled,
          test_phone_numbers: testPhoneNumbers,
          ignored_phone_numbers: ignoredPhoneNumbers,
          trigger_filter_enabled: triggerFilterEnabled,
          trigger_keywords: triggerKeywords,
          new_contacts_only: newContactsOnly,
          bot_enabled_at: effectiveBotEnabledAt,
          bot_mode: botMode,
          custom_webhook_url: customWebhookUrl,
          custom_webhook_secret: customWebhookSecret,
          custom_webhook_timeout_ms: customWebhookTimeoutMs,
          fields: editingFields,
          templates: { greeting, followup, completion },
          pricelist_links: pricelistLinks,
        }),
      })
      if (!res.ok) throw new Error('Gagal menyimpan konfigurasi')
      setMsg('✅ Konfigurasi bot berhasil disimpan!')
      toast.success('Konfigurasi chatbot & link pricelist berhasil disimpan!')
      fetchConfig()
    } catch (err) {
      const errorText = err instanceof Error ? err.message : 'Error'
      setMsg(`❌ ${errorText}`)
      toast.error(`Gagal menyimpan: ${errorText}`)
    } finally { setSaving(false) }
  }

  // Send message in Interactive Sandbox Chat with Typing Mode simulation & MiMo Guardrail v2
  const handleSendSimMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const userText = simInput.trim()
    if (!userText || simIsTyping) return

    setSimInput('')
    const nextHistory = [...simHistory, { role: 'user', content: userText }]
    setSimHistory(nextHistory)

    // Check if Trigger Filter is active in Simulator
    if (triggerFilterEnabled && triggerKeywords.trim() && !simIsComplete) {
      const keywords = triggerKeywords
        .split(/[\n,;]+/)
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean)
      const userTextLower = userText.toLowerCase()
      const hasTrigger = keywords.some((kw) => userTextLower.includes(kw))

      // 1. Jika percakapan sudah ditandai gagal pemicu di pesan pertama (Manual Chat):
      if (simTriggerFailed) {
        setSimIsTyping(false)
        setSimHistory(prev => [
          ...prev,
          {
            role: 'assistant',
            content: `🔇 _[Simulasi Filter Pemicu]_: Percakapan ini telah **dialihkan ke Admin CS** karena pesan awal tidak mengandung link/kata kunci pemicu.\n\nPesan baru ini tetap dicatat di Live Inbox tanpa auto-reply bot (bot tidak akan menyela percakapan manual).`,
          },
        ])
        return
      }

      // 2. Jika ini adalah pesan pertama dan bot belum aktif:
      if (!simTriggerActivated) {
        if (hasTrigger) {
          // Kata kunci pemicu berhasil di pesan pertama!
          setSimTriggerActivated(true)
          setSimTriggerFailed(false)
        } else {
          // Pesan pertama GAGAL memuat kata kunci pemicu -> Kunci percakapan ini untuk Admin CS
          setSimIsTyping(false)
          setSimTriggerActivated(false)
          setSimTriggerFailed(true)
          setSimHistory(prev => [
            ...prev,
            {
              role: 'assistant',
              content: `🔇 _[Simulasi Filter Pemicu]_: Pesan awal ini **tidak memicu bot** karena tidak mengandung link/kata kunci pemicu (\`${keywords.join(', ')}\`).\n\nPercakapan ini dialihkan sepenuhnya ke Admin CS di Live Inbox. Seluruh pesan lanjutan dari kontak ini tidak akan memicu bot.`,
            },
          ])
          return
        }
      }
    }

    setSimIsTyping(true)

    try {
      // 1. Run local Chat Engine draft generator using current UI state (fields, templates, pricelist_links)
      const simExistingLead: Lead | null = simIsComplete
        ? {
            id: 'sim_lead',
            customer_id: id,
            contact_phone: '628000000000',
            contact_name: simLeadValues.name || null,
            package: null,
            status: 'Booked',
            data_json: simLeadValues,
            source: 'sandbox',
            last_inbound_at: null,
            created_at: '',
            updated_at: '',
          }
        : null
      const result = handleChat(
        userText,
        nextHistory,
        simExistingLead,
        {
          fields: editingFields,
          templates: { greeting, followup, completion },
          pricelist_links: pricelistLinks,
          business_name: customerName || 'Bisnis Anda',
        }
      )

      let finalReply = result.reply
      let currentLeadData = { ...simLeadValues, ...(result.leadData?.field_values || {}) }

      // 2. Call Guardrail v2 / MiMo Layer for deep intent check and anti-hallucination
      try {
        const grController = new AbortController()
        const grTimeout = setTimeout(() => grController.abort(), 20000)

        const guardrailRes = await fetch('/api/guardrail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_message: userText,
            draft_reply: result.reply,
            chat_history: nextHistory,
            lead_data: currentLeadData,
            bot_rules: {
              business_name: customerName || 'Bisnis Anda',
              fields: editingFields,
              pricelist_links: pricelistLinks,
            },
          }),
          signal: grController.signal,
        })
        clearTimeout(grTimeout)

        if (guardrailRes.ok) {
          const gr = await guardrailRes.json()
          if (gr.extracted_entities && Object.keys(gr.extracted_entities).length > 0) {
            currentLeadData = { ...currentLeadData, ...gr.extracted_entities }
          }
          if (gr.valid === false) {
            if (gr.intent === 'cancel') {
              finalReply = gr.corrected_reply || `Baik Kak, tidak apa-apa 😊\nKalau butuh info lagi nanti, silakan chat kembali ya!`
              setSimIsComplete(true)
            } else if (gr.intent === 'admin_handoff') {
              finalReply = `Baik Kak, percakapan ini akan dilanjutkan langsung oleh tim Admin kami. Mohon ditunggu ya! 🙏`
              setSimIsComplete(true)
            } else if (gr.corrected_reply) {
              finalReply = gr.corrected_reply
            }
          }
        }
      } catch (grErr) {
        console.warn('[sandbox] Guardrail API call fallback:', grErr)
      }

      setSimLeadValues(currentLeadData)
      if (result.leadData?.is_complete) {
        setSimIsComplete(true)
      }

      if (finalReply) {
        setSimHistory(prev => [...prev, { role: 'assistant', content: finalReply }])
      }
    } catch (err) {
      console.error('[sandbox] Error handling chat simulation:', err)
    } finally {
      setSimIsTyping(false)
    }
  }

  // Reset Sandbox Chat
  const handleResetSim = () => {
    setSimHistory([])
    setSimInput('')
    setSimLeadValues({})
    setSimIsComplete(false)
    setSimTriggerActivated(false)
    setSimTriggerFailed(false)
  }

  // Open modal for Adding new field
  const handleOpenAddField = () => {
    setEditFieldIndex(null)
    setFieldLabel('')
    setFieldEmoji('📝')
    setFieldType('text')
    setFieldRequired(true)
    setFieldPlaceholder('')
    setShowFieldModal(true)
  }

  // Open modal for Editing existing field
  const handleOpenEditField = (idx: number) => {
    const f = editingFields[idx]
    if (!f) return
    setEditFieldIndex(idx)
    setFieldLabel(f.label)
    setFieldEmoji(f.emoji || '📝')
    setFieldType(f.type || 'text')
    setFieldRequired(f.required ?? true)
    setFieldPlaceholder(f.placeholder || '')
    setShowFieldModal(true)
  }

  // Save field from modal
  const handleSaveFieldModal = (e: React.FormEvent) => {
    e.preventDefault()
    if (!fieldLabel.trim()) return

    const originalField = editFieldIndex !== null ? editingFields[editFieldIndex] : null
    const existingKey = originalField?.key
    const generatedKey = existingKey || fieldLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `field_${Date.now()}`

    const newField: BotField = {
      ...(originalField || {}),
      key: generatedKey,
      label: fieldLabel.trim(),
      emoji: fieldEmoji.trim() || '📝',
      type: fieldType,
      required: fieldRequired,
      placeholder: fieldPlaceholder.trim() || undefined,
    }

    if (editFieldIndex !== null) {
      setEditingFields(prev => {
        const next = [...prev]
        next[editFieldIndex] = newField
        return next
      })
    } else {
      setEditingFields(prev => [...prev, newField])
    }

    setShowFieldModal(false)
  }

  // Remove field
  const removeField = (idx: number) => {
    setEditingFields(f => f.filter((_, i) => i !== idx))
  }

  // Dynamic Pricelist Link Rule Adder
  const addPricelistLink = () => {
    if (!newLinkKey.trim() || !newLinkUrl.trim()) return
    
    let storedKey = newLinkKey.trim()
    if (newLinkKeywords.trim()) {
      storedKey = `${newLinkKey.trim()} [${newLinkKeywords.trim()}]`
    }

    setPricelistLinks(prev => ({
      ...prev,
      [storedKey]: newLinkUrl.trim(),
    }))
    setNewLinkKey('')
    setNewLinkKeywords('')
    setNewLinkUrl('')
  }

  const removePricelistLink = (key: string) => {
    setPricelistLinks(prev => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const getTypeNameInIndonesian = (type: string) => {
    switch (type) {
      case 'date': return 'Tanggal / Jadwal'
      case 'location': return 'Lokasi / Alamat'
      case 'keyword': return 'Deteksi Kata Kunci (Keyword)'
      default: return 'Teks Bebas'
    }
  }

  // Evaluate template variables for static live preview
  const evaluatePreviewMessage = (templateText: string, mode: 'greeting' | 'followup' | 'completion') => {
    const bName = customerName || 'Nama Bisnis Anda'
    
    const fieldFormsText = editingFields
      .map(f => `${f.emoji} *${f.label}* ${f.required ? '(wajib)' : '(opsional)'}:`)
      .join('\n')

    const missingFieldsText = editingFields
      .filter((_, i) => i >= 1)
      .map(f => `${f.emoji} *${f.label}* ${f.required ? '(wajib)' : '(opsional)'}:`)
      .join('\n') || (editingFields[0] ? `${editingFields[0].emoji} *${editingFields[0].label}*:` : '')

    // Simulated answers for sample preview
    const sampleFieldValues: Record<string, string> = {
      name: 'Reynaldi',
      event_type: 'Wedding',
      venue_type: 'Gedung',
      service: 'Perawatan Gigi',
      item_type: 'Mobil MPV',
    }

    const fieldSummaryText = editingFields
      .map(f => {
        const val = sampleFieldValues[f.key] || 'Contoh Jawaban'
        return `${f.emoji} *${f.label}*: ${val}`
      })
      .join('\n')

    let result = templateText
      .replace(/\{\{\s*business_name\s*\}\}/g, bName)
      .replace(/\{\{\s*name\s*\}\}/g, 'Reynaldi')

    if (mode === 'completion') {
      result = result.replace(/\{\{\s*field_summary\s*\}\}/g, fieldSummaryText)
      
      const matched = findMatchingPricelistLink(sampleFieldValues, pricelistLinks)
      if (matched && matched.url && !result.includes(matched.url)) {
        result += `\n\n📄 *Link Katalog (${matched.title}):*\n${matched.url}`
      }
    } else if (mode === 'followup') {
      result = result.replace(/\{\{\s*missing_fields\s*\}\}/g, missingFieldsText)
    } else {
      result = result.replace(/\{\{\s*field_forms\s*\}\}/g, fieldFormsText)
    }

    return result
  }

  // Render WhatsApp markdown (*bold*)
  const renderWhatsAppText = (text: string) => {
    const parts = text.split(/(\*[^*]+\*)/g)
    return parts.map((part, i) => {
      if (part.startsWith('*') && part.endsWith('*')) {
        return <strong key={i} className="font-bold text-white">{part.slice(1, -1)}</strong>
      }
      return part
    })
  }

  if (loading) return <div className="text-zinc-500 p-8">Memuat konfigurasi bot...</div>

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div>
        {!hideBackButton && (
          <Link href={`/dashboard/customers/${id}`} className="text-zinc-400 hover:text-white text-xs mb-2 inline-block">← Kembali ke Detail Customer</Link>
        )}
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          🤖 Bot & Chatbot Settings
        </h1>
        <p className="text-zinc-400 text-xs mt-1">
          Atur preset industri, pesan greeting, pertanyaan lead, dan link katalog produk otomatis untuk WhatsApp Anda.
        </p>
      </div>

      {msg && (
        <div className={`px-4 py-3 rounded-xl text-xs font-medium ${msg.startsWith('✅') ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border border-red-500/20 text-red-400'}`}>
          {msg}
        </div>
      )}

      {/* Enable toggle */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0 pr-4">
          <h2 className="font-semibold text-white text-sm">Status Auto-Reply Chatbot</h2>
          <p className="text-zinc-400 text-xs mt-0.5">Aktifkan untuk merespon pesan WhatsApp masuk secara otomatis</p>
        </div>
        <button
          onClick={() => setEnabled(e => !e)}
          className={`w-14 h-8 rounded-full relative transition-colors shrink-0 ${enabled ? 'bg-emerald-500' : 'bg-zinc-700'}`}
        >
          <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform shadow ${enabled ? 'translate-x-7' : 'translate-x-1'}`} />
        </button>
      </div>

      {/* New Contacts Only & Activation Time Protection Card (Solusi 3) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0 pr-4">
            <h2 className="font-semibold text-white text-sm flex items-center gap-2">
              <span>🕒 Perlindungan Percakapan Berjalan (Hanya Balas Kontak Baru)</span>
            </h2>
            <p className="text-zinc-400 text-xs mt-0.5 leading-relaxed">
              Mencegah bot menyapa ulang atau mengganggu percakapan WhatsApp yang <strong>sudah berjalan sebelum bot diaktifkan</strong>. Bot hanya akan menyapa kontak baru yang pertama kali masuk setelah jam aktivasi bot.
            </p>
          </div>
          <button
            onClick={() => setNewContactsOnly(e => !e)}
            className={`w-14 h-8 rounded-full relative transition-colors shrink-0 ${newContactsOnly ? 'bg-emerald-500' : 'bg-zinc-700'}`}
          >
            <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform shadow ${newContactsOnly ? 'translate-x-7' : 'translate-x-1'}`} />
          </button>
        </div>

        {newContactsOnly && (
          <div className="pt-3 border-t border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-zinc-950/50 p-3 rounded-xl border border-zinc-800/80">
            <div className="space-y-0.5">
              <span className="text-zinc-400 block text-[11px]">Waktu Bot Diaktifkan:</span>
              <span className="font-mono font-bold text-emerald-400">
                {botEnabledAt
                  ? new Date(botEnabledAt).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }) + ' WIB'
                  : 'Belum diatur (akan menggunakan waktu saat Anda klik Simpan)'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetBotEnabledAt}
              className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-semibold px-3 py-1.5 rounded-lg transition self-start sm:self-auto shrink-0 flex items-center gap-1"
            >
              <span>🔄</span>
              <span>Reset Waktu ke Sekarang</span>
            </button>
          </div>
        )}
      </div>

      {/* Live WhatsApp Testing Whitelist Mode Card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0 pr-4">
            <h2 className="font-semibold text-white text-sm flex items-center gap-2">
              <span>🧪 Mode Testing WhatsApp Live (Whitelisted Testers)</span>
            </h2>
            <p className="text-zinc-400 text-xs mt-0.5 leading-relaxed">
              Aktifkan mode testing agar Bot <strong>hanya membalas pesan dari nomor HP tester/pribadi Anda</strong>. Chat dari pelanggan asli lainnya tidak akan dibalas bot dan langsung masuk ke Live Inbox.
            </p>
          </div>
          <button
            onClick={() => setTestModeEnabled(e => !e)}
            className={`w-14 h-8 rounded-full relative transition-colors shrink-0 ${testModeEnabled ? 'bg-amber-500' : 'bg-zinc-700'}`}
          >
            <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform shadow ${testModeEnabled ? 'translate-x-7' : 'translate-x-1'}`} />
          </button>
        </div>

        {testModeEnabled && (
          <div className="pt-2 space-y-2 border-t border-zinc-800">
            <label className="block text-xs font-semibold text-amber-400">
              Nomor WhatsApp Tester (pisahkan dengan koma jika lebih dari 1):
            </label>
            <input
              type="text"
              value={testPhoneNumbers}
              onChange={(e) => setTestPhoneNumbers(e.target.value)}
              placeholder="Contoh: 085156266871, 08123456789"
              className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
            />
            <p className="text-[11px] text-zinc-400">
              💡 *Catatan: Masukkan nomor HP pribadi Anda (misal 085156266871). Bot WhatsApp di nomor bisnis akan membalas otomatis <strong>KHUSUS</strong> ketika Anda mengirim pesan dari nomor tersebut.*
            </p>
          </div>
        )}
      </div>

      {/* Ignored / Blacklisted Phone Numbers Card (Abaikan Bot) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-white text-sm flex items-center gap-2">
            <span>🚫 Nomor HP Dikecualikan (Abaikan Bot / Blacklist)</span>
          </h2>
          <p className="text-zinc-400 text-xs mt-0.5 leading-relaxed">
            Nomor-nomor WhatsApp di bawah ini <strong>tidak akan pernah dibalas oleh chatbot</strong> (misalnya nomor pemilik, staf, keluarga, vendor, atau nomor internal). Pesan tetap masuk ke Live Inbox agar Anda bisa membalasnya secara manual.
          </p>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-300">
            Daftar Nomor HP (pisahkan dengan koma jika lebih dari 1):
          </label>
          <input
            type="text"
            value={ignoredPhoneNumbers}
            onChange={(e) => setIgnoredPhoneNumbers(e.target.value)}
            placeholder="Contoh: 081234567890, 085156266871, 628998877665"
            className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500 font-mono"
          />
          <p className="text-[11px] text-zinc-400">
            🛡️ *Semua pesan masuk dari nomor di atas tidak akan memicu auto-reply atau mengubah status lead, sehingga aman untuk percakapan langsung antar manusia.*
          </p>
        </div>
      </div>

      {/* Trigger Keyword / Source Link Filter (Hanya Balas Chat Tertentu) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-white text-sm flex items-center gap-2">
              <span>🎯 Filter Link / Kata Kunci Pemicu (Bio Link / Ads Filter)</span>
            </h2>
            <p className="text-zinc-400 text-xs mt-0.5 leading-relaxed">
              Bot hanya akan otomatis membalas jika pesan pertama pelanggan <strong>memuat link atau kata kunci tertentu</strong> (misalnya pesan bawaan dari bio Instagram/TikTok seperti <code className="text-emerald-400 bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-500/20">bioqu.id/sebelasdecor</code>). Chat lain dari teman, vendor, atau pelanggan lama tetap masuk ke Live Inbox tanpa auto-reply bot.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTriggerFilterEnabled(!triggerFilterEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              triggerFilterEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                triggerFilterEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {triggerFilterEnabled && (
          <div className="space-y-3 pt-2 border-t border-zinc-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <label className="block text-xs font-semibold text-zinc-300">
                Kata Kunci / Link Pemicu:
              </label>
              <span className="text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 w-fit">
                <span>💡</span> Pisahkan dengan tanda koma ( <strong className="text-emerald-300 font-bold">,</strong> ) atau baris baru (Enter)
              </span>
            </div>
            <textarea
              rows={3}
              value={triggerKeywords}
              onChange={(e) => setTriggerKeywords(e.target.value)}
              placeholder="Contoh: bioqu.id/sebelasdecor, https://bioqu.id/sebelasdecor, info pricelist, halo admin"
              className="w-full bg-zinc-950 border border-zinc-700 rounded-xl p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 font-mono"
            />
            {triggerKeywords.trim() && (
              <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800">
                <span className="text-[11px] text-zinc-400 font-medium mr-1">
                  🎯 Keyword Terdeteksi ({triggerKeywords.split(/[\n,;]+/).map((k) => k.trim()).filter(Boolean).length}):
                </span>
                {triggerKeywords
                  .split(/[\n,;]+/)
                  .map((k) => k.trim())
                  .filter(Boolean)
                  .map((kw, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono shadow-xs"
                    >
                      <span className="text-[10px]">✓</span> {kw}
                    </span>
                  ))}
              </div>
            )}
            <div className="bg-emerald-950/20 border border-emerald-500/20 rounded-xl p-3 text-[11px] text-zinc-400 space-y-1.5">
              <p className="text-emerald-400 font-semibold flex items-center gap-1.5">
                <span>💡</span> Cara Kerja Filter Pemicu:
              </p>
              <ul className="list-disc list-inside space-y-1 text-zinc-400 pl-1">
                <li>
                  <strong className="text-zinc-200">Dukungan Banyak Kata Kunci:</strong> Anda dapat memasukkan beberapa kata kunci atau tautan sekaligus dengan memisahkannya menggunakan tanda koma (<code className="text-emerald-300 font-bold bg-emerald-950/80 px-1 py-0.2 rounded border border-emerald-500/30">,</code>) atau baris baru (Enter). Bot akan aktif jika pesan pertama memuat <strong>salah satu</strong> kata kunci tersebut.
                </li>
                <li>Pencocokan bersifat fleksibel (<em>substring match</em>), mengabaikan huruf besar/kecil dan parameter link tambahan (seperti <code className="text-zinc-300">?utm_source=ig</code>).</li>
                <li>Pesan pertama yang memuat salah satu kata kunci di atas akan langsung mengaktifkan sesi lead bot.</li>
                <li>Setelah terpicu, percakapan balasan berikutnya dari pelanggan tersebut tetap dijawab bot hingga data form lengkap.</li>
                <li>Pesan biasa tanpa kata kunci di atas tidak akan dibalas oleh bot, sehingga staf/admin dapat membalas chat secara manual di Live Inbox atau WhatsApp HP.</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Bot Mode Toggle */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-white text-sm flex items-center gap-2">⚙️ Mode Bot</h2>
          <p className="text-zinc-400 text-xs mt-0.5">Pilih cara bot Anda merespon pesan masuk WhatsApp</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={() => setBotMode('template')}
            className={`p-4 rounded-xl border text-left transition-all hover:scale-[1.01] ${
              botMode === 'template'
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                : 'border-zinc-800 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-2xl">🤖</span>
              {botMode === 'template' && (
                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">Aktif</span>
              )}
            </div>
            <div className="font-semibold text-sm text-white">Template Mode</div>
            <div className="text-xs text-zinc-400 mt-1">Chatbot otomatis menggunakan template greeting, lead collector, dan pricelist bawaan Chatin</div>
          </button>

          <button
            onClick={() => setBotMode('custom')}
            className={`p-4 rounded-xl border text-left transition-all hover:scale-[1.01] ${
              botMode === 'custom'
                ? 'border-violet-500 bg-violet-500/10 ring-1 ring-violet-500/30'
                : 'border-zinc-800 bg-zinc-950/40 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-2xl">⚡</span>
              {botMode === 'custom' && (
                <span className="text-[10px] font-bold bg-violet-500/20 text-violet-400 border border-violet-500/30 px-2 py-0.5 rounded-full">Aktif</span>
              )}
            </div>
            <div className="font-semibold text-sm text-white">Custom Logic</div>
            <div className="text-xs text-zinc-400 mt-1">Dikelola langsung oleh Admin Chatin untuk alur bot kustom (integrasi sistem/AI)</div>
          </button>
        </div>
      </div>

      {/* Custom Webhook Configuration & Client Contact Banner (when mode = custom) */}
      {botMode === 'custom' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div>
            <h2 className="font-semibold text-white text-base flex items-center gap-2">
              <span>⚡</span> Custom Bot Logic
            </h2>
            <p className="text-zinc-400 text-xs mt-1 leading-relaxed">
              Bot WhatsApp Anda berjalan menggunakan logika bisnis kustom yang disesuaikan khusus dengan kebutuhan operasional Anda.
            </p>
          </div>

          {/* Status Box */}
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs font-semibold text-zinc-300">Status Integrasi Logic Bot:</span>
              {customWebhookUrl ? (
                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-full flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  Custom Engine Terhubung & Aktif
                </span>
              ) : (
                <span className="text-xs font-bold text-amber-400 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-full flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                  Menunggu Setup dari Admin
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Seluruh alur percakapan, integrasi sistem (seperti pencatatan otomatis, rekomendasi AI, sistem kasir, dll.), dan balasan bot ditangani langsung oleh server kustom bisnis Anda.
            </p>
          </div>

          {/* Client Call-To-Action Banner */}
          <div className="bg-gradient-to-r from-violet-950/40 via-zinc-900 to-violet-950/20 border border-violet-500/30 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>💬</span> Ingin Mengubah Logic / Konsultasi Fitur Custom Baru?
              </h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Klien tidak perlu repot melakukan setup teknis atau webhook. Tim Admin Chatin yang akan membantu mengatur seluruh alur & koneksi sistem untuk Anda.
              </p>
            </div>

            <div className="pt-1">
              <a
                href="https://wa.me/6285156266871?text=Halo%20Admin%20Chatin,%20saya%20ingin%20konsultasi%20pembuatan/perubahan%20Custom%20Logic%20Bot%20untuk%20bisnis%20saya."
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-3 rounded-xl text-xs transition shadow-lg shadow-emerald-600/20 hover:scale-[1.02] active:scale-[0.98]"
              >
                <span className="text-base">💬</span>
                <span>Hubungi Admin Chatin via WhatsApp (+6285156266871)</span>
              </a>
            </div>
          </div>

          {/* Admin-Only Developer Settings */}
          {isAdmin && (
            <div className="pt-2 border-t border-zinc-800/80">
              <div className="flex items-center justify-between gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setShowDevSettings(s => !s)}
                  className="text-xs text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1.5 transition py-1"
                >
                  <span>{showDevSettings ? '🔽' : '⚙️'}</span>
                  <span className="underline underline-offset-4">
                    {showDevSettings ? 'Sembunyikan Pengaturan Webhook (Admin View)' : 'Pengaturan Webhook & Developer (Khusus Superadmin)'}
                  </span>
                </button>
                <span className="text-[10px] font-bold font-mono bg-violet-500/20 text-violet-300 border border-violet-500/30 px-2.5 py-0.5 rounded-full">
                  🛡️ Superadmin ({userEmail})
                </span>
              </div>

              {showDevSettings && (
              <div className="mt-4 p-5 bg-zinc-950/90 border border-zinc-800 rounded-2xl space-y-5">
                <div>
                  <h3 className="font-semibold text-white text-xs flex items-center gap-2">🔧 Developer Webhook Setup</h3>
                  <p className="text-zinc-500 text-[11px] mt-0.5">Konfigurasi URL server eksternal (misal: Flowku bot API pada port 8700)</p>
                </div>

                <div className="space-y-4">
                  {/* Webhook URL */}
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">🔗 Webhook URL <span className="text-red-400">*</span></label>
                    <input
                      type="url"
                      value={customWebhookUrl}
                      onChange={(e) => setCustomWebhookUrl(e.target.value)}
                      placeholder="https://your-api.com/chatin/process"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 font-mono"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1">Endpoint API yang menerima POST request dengan payload {'{"phone": "62xxx", "text": "...", "type": "text"}'}</p>
                  </div>

                  {/* Webhook Secret */}
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">🔑 Webhook Secret</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customWebhookSecret}
                        onChange={(e) => setCustomWebhookSecret(e.target.value)}
                        placeholder="chsec_your_secret_here"
                        className="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
                          const secret = 'chsec_' + Array.from({ length: 24 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
                          setCustomWebhookSecret(secret)
                          toast.success('Secret key baru di-generate!')
                        }}
                        className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-xl border border-zinc-700 transition shrink-0"
                      >
                        🔄 Generate
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(customWebhookSecret)
                          toast.success('Secret key disalin ke clipboard!')
                        }}
                        className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-xl border border-zinc-700 transition shrink-0"
                      >
                        📋 Copy
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">Dikirim sebagai header <code className="text-violet-400">X-Chatin-Secret</code> ke endpoint Anda untuk verifikasi keamanan</p>
                  </div>

                  {/* Timeout */}
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">⏱️ Timeout (ms)</label>
                    <input
                      type="number"
                      value={customWebhookTimeoutMs}
                      onChange={(e) => setCustomWebhookTimeoutMs(Number(e.target.value) || 15000)}
                      min={3000}
                      max={60000}
                      step={1000}
                      className="w-40 bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500 font-mono"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1">Waktu maksimum menunggu respons dari server Anda (default: 15000ms = 15 detik)</p>
                  </div>
                </div>

                {/* Test Webhook Button */}
                <div className="pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    disabled={!customWebhookUrl || testingWebhook}
                    onClick={async () => {
                      setTestingWebhook(true)
                      setWebhookTestResult(null)
                      try {
                        const res = await fetch(`/api/customers/${id}/chat-settings/test-webhook`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            url: customWebhookUrl,
                            secret: customWebhookSecret,
                            phone: '6285156266871',
                            text: '50rb makan siang',
                          }),
                        })
                        const data = await res.json()
                        setWebhookTestResult(data)
                        if (data.ok) {
                          toast.success('Webhook test berhasil! Koneksi OK.')
                        } else {
                          toast.error(`Webhook test gagal: ${data.error || 'Status ' + data.status}`)
                        }
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : 'Test failed'
                        setWebhookTestResult({ ok: false, error: msg })
                        toast.error(`Webhook test error: ${msg}`)
                      } finally {
                        setTestingWebhook(false)
                      }
                    }}
                    className="flex items-center gap-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-5 py-2.5 rounded-xl text-xs transition shadow-md shadow-violet-500/10"
                  >
                    {testingWebhook ? (
                      <><span className="animate-spin">⏳</span> Testing...</>
                    ) : (
                      <>🧪 Test Webhook Connection</>
                    )}
                  </button>

                  {webhookTestResult && (
                    <div className={`mt-3 p-3 rounded-xl text-xs border ${
                      webhookTestResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                        : 'bg-red-500/10 border-red-500/20 text-red-400'
                    }`}>
                      {webhookTestResult.ok ? (
                        <div className="space-y-1">
                          <div className="font-semibold">✅ Koneksi berhasil!</div>
                          {webhookTestResult.reply && (
                            <div className="mt-1 p-2 bg-zinc-900 rounded-lg text-zinc-300 font-mono text-[11px] whitespace-pre-wrap">
                              Reply: {webhookTestResult.reply}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="font-semibold">❌ Gagal: {webhookTestResult.error || 'Unknown error'}</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Payload Preview */}
                <div className="pt-3 border-t border-zinc-800">
                  <h4 className="text-xs font-semibold text-zinc-400 mb-2">📦 Format Payload JSON:</h4>
                  <pre className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-[11px] text-zinc-300 font-mono overflow-x-auto">{JSON.stringify({
                    phone: '6285156266871',
                    text: '50rb makan siang',
                    type: 'text',
                    contact_name: 'Reynaldi',
                    customer_id: 'cus_xxx',
                    message_id: 'wamid.xxx',
                    timestamp: '2026-08-18T10:00:00Z',
                  }, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* Industry Template Selector (Template Mode Only) */}
      {botMode === 'template' && (<>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-white text-sm flex items-center gap-2">📋 Industry Preset & Template</h2>
            <p className="text-zinc-400 text-xs mt-0.5">Pilih industri Anda untuk mengisi otomatis Pertanyaan, Greeting, Follow-up, & Handover yang paling cocok</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.values(TEMPLATES)
            .filter((t) => ['wedding_decor', 'generic', 'agency_digital'].includes(t.key))
            .map((t) => {
            const isSelected = preset === t.key
            return (
              <button
                key={t.key}
                onClick={() => applyTemplate(t.key)}
                className={`p-4 rounded-xl border text-left transition-all hover:scale-[1.01] ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                    : 'border-zinc-800 bg-zinc-950/40 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-2xl">{t.icon}</span>
                  {isSelected && (
                    <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      Aktif
                    </span>
                  )}
                </div>
                <div className="font-semibold text-sm text-white">{t.name}</div>
                <div className="text-xs text-zinc-400 mt-1 line-clamp-2">{t.description}</div>
                <div className="text-[11px] text-emerald-400 mt-2 font-medium">
                  ⚡ Klik untuk terapkan preset
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Fields Editor */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h2 className="font-semibold text-white text-sm">🏷️ Data Pertanyaan Lead Collector</h2>
            <p className="text-zinc-400 text-xs mt-0.5">Daftar pertanyaan yang akan diajukan chatbot secara otomatis kepada calon pembeli.</p>
          </div>
          <button
            onClick={handleOpenAddField}
            className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-3.5 py-2 rounded-xl text-xs transition shadow-md shadow-emerald-500/10 shrink-0"
          >
            <span>+ Tambah Pertanyaan</span>
          </button>
        </div>

        {editingFields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-zinc-800 rounded-xl space-y-3">
            <div className="text-2xl">📝</div>
            <p className="text-zinc-400 text-xs">Belum ada pertanyaan field. Klik tombol di bawah atau pilih preset industri di atas.</p>
            <button
              onClick={handleOpenAddField}
              className="bg-zinc-800 hover:bg-zinc-700 text-white font-semibold px-4 py-2 rounded-xl text-xs transition inline-block border border-zinc-700"
            >
              + Tambah Pertanyaan Baru
            </button>
          </div>
        ) : (
          <div className="space-y-2 mt-4">
            {editingFields.map((f, idx) => (
              <div key={f.key + idx} className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800/80 rounded-xl px-4 py-3 group hover:border-zinc-700 transition">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xl shrink-0">{f.emoji}</span>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white flex items-center gap-2 truncate">
                      {f.label}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className="text-zinc-300 bg-zinc-800/60 px-2 py-0.5 rounded text-[10px]">Tipe: {getTypeNameInIndonesian(f.type)}</span>
                      {f.required ? (
                        <span className="text-amber-400 font-medium bg-amber-500/10 px-2 py-0.5 rounded text-[10px]">Wajib</span>
                      ) : (
                        <span className="text-zinc-500 bg-zinc-800/40 px-2 py-0.5 rounded text-[10px]">Opsional</span>
                      )}
                      {f.placeholder && (
                        <span className="text-zinc-500 truncate max-w-[200px]">Hint: {f.placeholder}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleOpenEditField(idx)}
                    className="text-xs text-zinc-400 hover:text-white bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 rounded-lg transition border border-zinc-700/60"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    onClick={() => removeField(idx)}
                    className="text-xs text-zinc-500 hover:text-red-400 p-1 transition"
                    title="Hapus Pertanyaan"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Greeting & Followup & Completion Templates */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-white text-sm">💬 Template Pesan Otomatis</h2>
            <p className="text-zinc-400 text-xs mt-0.5">Pesan yang otomatis dikirim chatbot ke WhatsApp calon pembeli di setiap tahapan</p>
          </div>
          {TEMPLATES[preset] && (
            <button
              onClick={() => {
                const t = TEMPLATES[preset]
                setGreeting(t.default_greeting)
                setFollowup(t.default_followup)
                setCompletion(t.default_completion)
                setMsg(`🔄 Template pesan di-reset ke preset "${t.name}".`)
              }}
              className="text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 px-3 py-1.5 rounded-xl transition"
            >
              🔄 Reset Pesan ke Preset {TEMPLATES[preset].name}
            </button>
          )}
        </div>

        <div className="space-y-5">
          <div>
            <label className="text-xs font-semibold text-zinc-300 mb-1 block">1. Greeting (Awal Chat Masuk)</label>
            <p className="text-[11px] text-zinc-500 mb-2">Variabel otomatis: <code className="text-emerald-400">{'{'}{'{'}business_name{'}'}{'}'}</code> dan <code className="text-emerald-400">{'{'}{'{'}field_forms{'}'}{'}'}</code></p>
            <textarea
              value={greeting}
              onChange={e => setGreeting(e.target.value)}
              rows={5}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-xs text-white placeholder-zinc-600 font-mono leading-relaxed focus:outline-none focus:border-zinc-700"
              placeholder="Halo Kak! 👋 Selamat datang di {{business_name}}..."
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-300 mb-1 block">2. Follow-up (Jika Data Belum Lengkap)</label>
            <p className="text-[11px] text-zinc-500 mb-2">Variabel otomatis: <code className="text-emerald-400">{'{'}{'{'}business_name{'}'}{'}'}</code> dan <code className="text-emerald-400">{'{'}{'{'}missing_fields{'}'}{'}'}</code></p>
            <textarea
              value={followup}
              onChange={e => setFollowup(e.target.value)}
              rows={4}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-xs text-white placeholder-zinc-600 font-mono leading-relaxed focus:outline-none focus:border-zinc-700"
              placeholder="Terima kasih infonya Kak! 😊 Boleh dilengkapi lagi ya Kak..."
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-emerald-400 mb-1 block">
              3. Completion & Handover Admin (Jika Data Terkumpul Semua ✨)
            </label>
            <p className="text-[11px] text-zinc-500 mb-2">
              Pesan saat data lengkap & memberi tahu pelanggan bahwa percakapan akan dilanjutkan langsung oleh Admin.{' '}
              Variabel: <code className="text-emerald-400">{'{'}{'{'}business_name{'}'}{'}'}</code>, <code className="text-emerald-400">{'{'}{'{'}name{'}'}{'}'}</code>, dan <code className="text-emerald-400">{'{'}{'{'}field_summary{'}'}{'}'}</code>
            </p>
            <textarea
              value={completion}
              onChange={e => setCompletion(e.target.value)}
              rows={5}
              className="w-full bg-zinc-950 border border-emerald-500/40 rounded-xl p-4 text-xs text-white placeholder-zinc-600 font-mono leading-relaxed focus:outline-none focus:border-emerald-500 shadow-inner"
              placeholder="Terima kasih banyak Kak {{name}}! Data sudah kami catat..."
            />
          </div>
        </div>
      </div>

      {/* DYNAMIC INTERACTIVE WHATSAPP SANDBOX & PREVIEW */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div>
            <h2 className="font-semibold text-white text-sm flex items-center gap-2">
              <span>📱</span> Simulasi Chat Interaktif (WhatsApp Sandbox)
            </h2>
            <p className="text-zinc-400 text-xs mt-0.5">
              Uji coba bot secara langsung seolah Anda adalah calon pelanggan yang sedang berkirim pesan ke WhatsApp {customerName}.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex bg-zinc-950 border border-zinc-800 p-1 rounded-xl gap-1 shrink-0">
            <button
              onClick={() => setSimMode('interactive')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                simMode === 'interactive'
                  ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>🧪 Live Chat Sandbox</span>
            </button>
            <button
              onClick={() => setSimMode('static')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${
                simMode === 'static'
                  ? 'bg-zinc-800 text-white font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>👁️ Preview Template</span>
            </button>
          </div>
        </div>

        {/* MODE 1: INTERACTIVE LIVE SANDBOX CHAT */}
        {simMode === 'interactive' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* WhatsApp Mobile Frame Mockup */}
            <div className="lg:col-span-2 bg-[#0b141a] border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[520px]">
              {/* WhatsApp Header */}
              <div className="bg-[#202c33] px-4 py-3 flex items-center justify-between border-b border-[#222d34] shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 bg-emerald-600 text-white rounded-full flex items-center justify-center font-bold text-sm border border-emerald-400/40 shrink-0">
                    {customerName[0]?.toUpperCase() || 'W'}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                      {customerName || 'Bisnis Anda'}
                      <span className="text-[10px] text-emerald-400">✓</span>
                    </div>
                    <div className="text-[10px] text-emerald-400 flex items-center gap-1.5 flex-wrap">
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
                        Bot Active (Live Sandbox)
                      </span>
                      {triggerFilterEnabled && triggerKeywords.trim() && (
                        <span
                          className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${
                            simTriggerActivated
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : simTriggerFailed
                                ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {simTriggerActivated
                            ? '🎯 Pemicu Aktif'
                            : simTriggerFailed
                              ? '👤 Dialihkan ke Admin CS'
                              : '⏳ Menunggu Keyword di Pesan Pertama'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetSim}
                  className="text-[11px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 px-2.5 py-1 rounded-xl transition flex items-center gap-1 shrink-0"
                  title="Mulai Ulang Percakapan Tes"
                >
                  <span>🔄 Reset Chat</span>
                </button>
              </div>

              {/* Interactive Chat Canvas Container (Scrolled internally only) */}
              <div ref={chatCanvasRef} className="flex-1 p-4 space-y-3 bg-[radial-gradient(#1f2c34_1px,transparent_1px)] [background-size:16px_16px] overflow-y-auto">
                {simHistory.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 my-auto">
                    <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-2xl">
                      💬
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Mulai Percakapan Tes</div>
                      <p className="text-[11px] text-zinc-400 mt-1 max-w-xs leading-relaxed">
                        Ketik pesan pertama sebagai pembeli (contoh: <code className="text-emerald-400">&ldquo;Halo min mau tanya info&rdquo;</code>) di kotak pesan di bawah untuk menguji respon bot secara langsung!
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 justify-center pt-2">
                      {[
                        'Halo kak, mau tanya pricelist',
                        'Halo min',
                        'Mau boking buat bulan depan',
                      ].map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => {
                            setSimInput(sample)
                          }}
                          className="text-[10px] bg-[#202c33] hover:bg-zinc-700 text-emerald-300 border border-zinc-700 px-2.5 py-1 rounded-full transition"
                        >
                          &ldquo;{sample}&rdquo;
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  simHistory.map((item, idx) => {
                    const isCustomerUser = item.role === 'user'
                    const isSystemSimNotice = item.content.startsWith('🔇')

                    if (isSystemSimNotice) {
                      return (
                        <div key={idx} className="my-2 flex justify-center px-2">
                          <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-3 text-xs max-w-[95%] text-left shadow-lg">
                            <div className="text-amber-400 font-bold flex items-center gap-1.5 text-[11px] mb-1">
                              <span>🔇</span>
                              <span>Info Simulator: Bot Diam / Hening (Filter Pemicu Aktif)</span>
                            </div>
                            <div className="text-zinc-300 text-[11px] leading-relaxed">
                              {renderWhatsAppText(item.content.replace(/^🔇\s*(_\[.*?\]_:)?\s*/, ''))}
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-amber-500/20 text-[10px] text-emerald-400 font-medium flex items-center gap-1">
                              <span>🛡️</span>
                              <span>Di WhatsApp asli: <strong>Pelanggan TIDAK menerima pesan apa pun</strong> (chat masuk ke Live Inbox).</span>
                            </div>
                          </div>
                        </div>
                      )
                    }

                    return (
                      <div
                        key={idx}
                        className={`flex ${isCustomerUser ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-xs max-w-[88%] shadow-md whitespace-pre-wrap leading-relaxed ${
                            isCustomerUser
                              ? 'bg-[#005c4b] text-zinc-100 rounded-tr-none border border-emerald-500/30'
                              : 'bg-[#202c33] text-zinc-200 rounded-tl-none border border-zinc-700/40'
                          }`}
                        >
                          <div>{renderWhatsAppText(item.content)}</div>
                          <div
                            className={`text-[9px] text-right mt-1 flex items-center justify-end gap-1 ${
                              isCustomerUser ? 'text-emerald-200/70' : 'text-zinc-400'
                            }`}
                          >
                            <span>10:45</span>
                            {isCustomerUser && <span className="text-emerald-300">✓✓</span>}
                          </div>
                        </div>
                      </div>
                    )
                  })
                )}
                {simIsTyping && (
                  <div className="flex justify-start">
                    <div className="bg-[#202c33] text-emerald-400 rounded-2xl rounded-tl-none px-4 py-2 text-xs border border-zinc-700/40 flex items-center gap-1.5 shadow">
                      <span className="font-semibold text-[11px]">sedang mengetik</span>
                      <span className="flex gap-1 items-center">
                        <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce"></span>
                        <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                        <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.4s]"></span>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Textarea Bar (Supports Enter to send, Shift+Enter for new line) */}
              <form onSubmit={handleSendSimMessage} className="bg-[#202c33] px-3 py-2.5 border-t border-[#222d34] flex items-center gap-2 shrink-0">
                <textarea
                  value={simInput}
                  onChange={e => setSimInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSendSimMessage()
                    }
                  }}
                  rows={1}
                  placeholder="Ketik pesan pelanggan (Enter untuk kirim, Shift+Enter untuk baris baru)..."
                  className="flex-1 bg-[#111b21] border border-zinc-700/60 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 resize-none max-h-24 leading-relaxed"
                />
                <button
                  type="submit"
                  disabled={!simInput.trim()}
                  className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-4 py-2.5 rounded-xl text-xs transition disabled:opacity-40 shrink-0 flex items-center gap-1 shadow"
                >
                  <span>Kirim</span>
                  <span>🚀</span>
                </button>
              </form>
            </div>

            {/* Live Extracted Lead Inspection Panel */}
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <div>
                <div className="text-xs font-bold text-white flex items-center justify-between">
                  <span>📊 Lead Collector State</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    simIsComplete
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : Object.keys(simLeadValues).length > 0
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {simIsComplete ? '✅ LENGKAP & HANDOVER' : Object.keys(simLeadValues).length > 0 ? '⏳ Mengumpulkan Data' : 'Belum Ada Chat'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  Data calon pembeli yang berhasil dideteksi dan diekstrak secara otomatis oleh parser:
                </p>
              </div>

              <div className="space-y-2">
                {editingFields.map(f => {
                  const val = simLeadValues[f.key]
                  return (
                    <div key={f.key} className="bg-zinc-900/80 border border-zinc-800 rounded-xl px-3 py-2 text-xs flex items-center justify-between">
                      <span className="text-zinc-300 font-medium flex items-center gap-1.5 truncate">
                        <span>{f.emoji}</span>
                        <span>{f.label}</span>
                      </span>
                      {val ? (
                        <span className="text-emerald-400 font-semibold truncate max-w-[140px] text-right bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                          {val}
                        </span>
                      ) : (
                        <span className="text-zinc-600 text-[11px] italic">Belum terisi</span>
                      )}
                    </div>
                  )
                })}
              </div>

              {simIsComplete && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-300 space-y-1">
                  <div className="font-bold flex items-center gap-1">
                    <span>✨ Handover to Admin</span>
                  </div>
                  <p className="text-[11px] text-emerald-200/80 leading-relaxed">
                    Seluruh pertanyaan wajib telah terjawab. Status percakapan ini kini dialihkan ke Admin CS di Live Inbox.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* MODE 2: STATIC PREVIEW MODE */
          <div className="space-y-4">
            <div className="flex justify-end">
              <div className="flex bg-zinc-950 border border-zinc-800 p-1 rounded-xl gap-1 shrink-0 flex-wrap">
                <button
                  onClick={() => setPreviewTab('greeting')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    previewTab === 'greeting' ? 'bg-emerald-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Greeting
                </button>
                <button
                  onClick={() => setPreviewTab('followup')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    previewTab === 'followup' ? 'bg-emerald-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Follow-up
                </button>
                <button
                  onClick={() => setPreviewTab('completion')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    previewTab === 'completion' ? 'bg-emerald-500 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Handover Admin ✨
                </button>
              </div>
            </div>

            <div className="max-w-md mx-auto bg-[#0b141a] border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
              <div className="bg-[#202c33] px-4 py-3 flex items-center gap-3 border-b border-[#222d34]">
                <div className="w-9 h-9 bg-emerald-600 text-white rounded-full flex items-center justify-center font-bold text-sm border border-emerald-400/40">
                  {customerName[0]?.toUpperCase() || 'W'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {customerName || 'Bisnis Anda'}
                    <span className="text-[10px] text-emerald-400">✓</span>
                  </div>
                  <div className="text-[10px] text-emerald-400">Official WhatsApp Business Bot</div>
                </div>
              </div>

              <div className="p-4 space-y-3 bg-[radial-gradient(#1f2c34_1px,transparent_1px)] [background-size:16px_16px] min-h-[300px]">
                <div className="flex justify-start">
                  <div className="bg-[#202c33] text-zinc-200 rounded-2xl rounded-tl-none px-3.5 py-2 text-xs max-w-[85%] border border-zinc-700/40">
                    <p>
                      {previewTab === 'completion'
                        ? 'Sudah saya isi semua kak datanya...'
                        : previewTab === 'followup'
                        ? 'Nama saya Reynaldi kak...'
                        : 'Halo kak, mau tanya info dan harganya...'}
                    </p>
                    <div className="text-[9px] text-zinc-400 text-right mt-0.5">10:45</div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="bg-[#005c4b] text-zinc-100 rounded-2xl rounded-tr-none px-3.5 py-2.5 text-xs max-w-[88%] shadow-md border border-emerald-500/30">
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {renderWhatsAppText(
                        evaluatePreviewMessage(
                          previewTab === 'greeting' ? greeting : previewTab === 'followup' ? followup : completion,
                          previewTab
                        )
                      )}
                    </div>
                    <div className="text-[9px] text-emerald-200/70 text-right mt-1.5 flex items-center justify-end gap-1">
                      <span>10:45</span>
                      <span className="text-emerald-300">✓✓</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* DYNAMIC PRICELIST LINKS & RULES MANAGER */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-white text-sm mb-1 flex items-center gap-2">
            <span>🔗</span> Link Katalog & Rule Pricelist Otomatis (Dinamis untuk Semua Industri)
          </h2>
          <p className="text-zinc-400 text-xs leading-relaxed">
            Atur link katalog yang dikirimkan ke pembeli. Anda dapat menentukan **kata kunci kondisi** untuk setiap link (misal: kata kunci <code className="text-emerald-400">wedding, gedung</code> atau <code className="text-emerald-400">alphard</code> atau <code className="text-emerald-400">gigi</code>) sehingga link dikirim secara otomatis sesuai jawaban pembeli.
          </p>
        </div>

        {/* Added Links Table */}
        <div className="space-y-2.5">
          {Object.entries(pricelistLinks).length === 0 ? (
            <div className="text-center py-6 border border-dashed border-zinc-800 rounded-xl text-zinc-500 text-xs">
              Belum ada link katalog. Tambahkan link katalog produk/jasa Anda di bawah.
            </div>
          ) : (
            Object.entries(pricelistLinks).map(([storedKey, url]) => {
              const kwMatch = storedKey.match(/\[(.*?)\]/)
              const cleanTitle = storedKey.replace(/\[.*?\]/, '').trim()
              const keywordsList = kwMatch ? kwMatch[1].split(',').map(k => k.trim()) : []

              const isShortlink = url.includes('/l/')
              return (
                <div key={storedKey} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3.5 hover:border-zinc-700 transition">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-white font-semibold">{cleanTitle}</span>
                      {isShortlink && (
                        <span className="text-[10px] font-mono bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded-md">
                          🔗 Shortlink Chatin
                        </span>
                      )}
                      {keywordsList.map(kw => (
                        <span key={kw} className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                          🔑 {kw}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs text-zinc-400 font-mono truncate">{url}</div>
                  </div>

                  <button
                    onClick={() => removePricelistLink(storedKey)}
                    className="text-xs text-zinc-500 hover:text-red-400 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1 rounded-lg transition self-end sm:self-center"
                  >
                    ✕ Hapus
                  </button>
                </div>
              )
            })
          )}
        </div>

        {/* Dynamic Link Add Form */}
        <div className="bg-zinc-950/40 border border-zinc-800/80 rounded-xl p-4 space-y-3">
          <div className="text-xs font-semibold text-white">➕ Tambah Link Katalog Baru:</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block">Judul Paket / Katalog</label>
              <input
                type="text"
                placeholder="Contoh: Katalog Wedding Gedung / Paket Mobil Alphard"
                value={newLinkKey}
                onChange={e => setNewLinkKey(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-700"
              />
            </div>

            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block">Kata Kunci Kondisi (Opsional)</label>
              <input
                type="text"
                placeholder="Contoh: wedding, gedung (kosongkan jika berlaku untuk semua / link umum)"
                value={newLinkKeywords}
                onChange={e => setNewLinkKeywords(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-700"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-zinc-400 block">URL Link Katalog (PDF / Canva / Website / Google Drive)</label>
              <button
                type="button"
                onClick={handleGenerateShortlink}
                disabled={generatingShortlink}
                className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium hover:underline disabled:opacity-50 transition"
              >
                <span>{generatingShortlink ? '⏳ Membuat Shortlink...' : '✨ Buat Shortlink Chatin'}</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="https://drive.google.com/... atau https://canva.com/..."
                value={newLinkUrl}
                onChange={e => setNewLinkUrl(e.target.value)}
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-zinc-700"
              />
              <button
                type="button"
                onClick={addPricelistLink}
                className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs transition border border-emerald-400/40 shrink-0"
              >
                + Simpan Link
              </button>
            </div>
            <p className="text-[10px] text-zinc-500 mt-1.5">
              💡 *Jika tidak memiliki domain sendiri, masukkan link Canva/Google Drive lalu klik <strong>&ldquo;✨ Buat Shortlink Chatin&rdquo;</strong> untuk mengubahnya menjadi link pendek resmi <code className="text-emerald-400">chatin.coderey.dev/l/...</code>*
            </p>
          </div>
        </div>
      </div>
      </>)}

      {/* Save Button */}
      <div className="flex justify-end pt-2">
        <button
          onClick={save}
          disabled={saving}
          className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-6 py-3 rounded-xl text-xs transition shadow-lg shadow-emerald-500/20 disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : '💾 Simpan Konfigurasi Bot'}
        </button>
      </div>

      {/* MODAL DIALOG FOR ADDING / EDITING FIELD */}
      {showFieldModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 relative">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="font-bold text-white text-base">
                {editFieldIndex !== null ? '✏️ Edit Pertanyaan' : '➕ Tambah Pertanyaan Baru'}
              </h3>
              <button
                onClick={() => setShowFieldModal(false)}
                className="text-zinc-500 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveFieldModal} className="space-y-4">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-3">
                  <label className="text-xs font-semibold text-zinc-300 mb-1 block">Label Pertanyaan</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Tanggal Acara / Ukuran Sepatu / Budget"
                    value={fieldLabel}
                    onChange={e => setFieldLabel(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-zinc-700"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-zinc-300 mb-1 block text-center">Emoji</label>
                  <input
                    type="text"
                    placeholder="📅"
                    value={fieldEmoji}
                    onChange={e => setFieldEmoji(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none text-center"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 mb-1 block">Tipe Jawaban</label>
                <select
                  value={fieldType}
                  onChange={e => setFieldType(e.target.value as BotField['type'])}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none"
                >
                  <option value="text">Teks Bebas (Nama, Catatan, Keterangan)</option>
                  <option value="date">Tanggal / Jadwal (Contoh: 20 Oktober / Besok)</option>
                  <option value="location">Lokasi / Alamat (Pengiriman / Venue)</option>
                  <option value="keyword">Pilihan Kata Kunci / Keyword (Deteksi Otomatis)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 mb-1 block">Status Pertanyaan</label>
                <select
                  value={fieldRequired ? 'true' : 'false'}
                  onChange={e => setFieldRequired(e.target.value === 'true')}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none"
                >
                  <option value="true">Wajib Diisi (Required)</option>
                  <option value="false">Opsional (Boleh Dikosongi Customer)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 mb-1 block">Petunjuk Contoh Isian (Opsional)</label>
                <input
                  type="text"
                  placeholder="Contoh: 20 Oktober 2026 / Gedung / Rumah"
                  value={fieldPlaceholder}
                  onChange={e => setFieldPlaceholder(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none placeholder-zinc-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowFieldModal(false)}
                  className="px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs transition"
                >
                  {editFieldIndex !== null ? 'Simpan Perubahan' : 'Tambah Pertanyaan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  )
}
