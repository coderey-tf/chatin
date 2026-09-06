'use client'

import { useState, useMemo } from 'react'
import {
  LeadExportData,
  filterLeadsForExport,
  exportLeadsToExcel,
  exportLeadsToCSV,
  STATUS_MAP,
} from '@/lib/export-leads'
import { useToast } from '@/components/Toast'

interface ExportLeadsModalProps {
  isOpen: boolean
  onClose: () => void
  leads: LeadExportData[]
  customerName: string
  initialStatus?: string
  initialSearch?: string
}

type DatePreset = 'all' | 'today' | 'last7' | 'last30' | 'thisMonth' | 'custom'

const ALL_STATUS_KEYS = ['Inquiry', 'Contacted', 'Booked', 'DP Paid', 'Completed', 'Cancelled']

function toISODate(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function ExportLeadsModal({
  isOpen,
  onClose,
  leads,
  customerName,
  initialStatus = '',
  initialSearch = '',
}: ExportLeadsModalProps) {
  const toast = useToast()

  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [startDate, setStartDate] = useState<string>('')
  const [endDate, setEndDate] = useState<string>('')
  const [selectedStatus, setSelectedStatus] = useState<string>(initialStatus)
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx')
  const [isExporting, setIsExporting] = useState<boolean>(false)

  // Handle Preset Clicks
  const handlePresetChange = (preset: DatePreset) => {
    setDatePreset(preset)
    const now = new Date()

    if (preset === 'all') {
      setStartDate('')
      setEndDate('')
    } else if (preset === 'today') {
      const todayStr = toISODate(now)
      setStartDate(todayStr)
      setEndDate(todayStr)
    } else if (preset === 'last7') {
      const past = new Date(now)
      past.setDate(past.getDate() - 6)
      setStartDate(toISODate(past))
      setEndDate(toISODate(now))
    } else if (preset === 'last30') {
      const past = new Date(now)
      past.setDate(past.getDate() - 29)
      setStartDate(toISODate(past))
      setEndDate(toISODate(now))
    } else if (preset === 'thisMonth') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1)
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0)
      setStartDate(toISODate(firstDay))
      setEndDate(toISODate(lastDay))
    }
  }

  // Hitung data yang cocok secara real-time
  const matchedLeads = useMemo(() => {
    return filterLeadsForExport(leads, {
      startDate: startDate || null,
      endDate: endDate || null,
      status: selectedStatus || null,
      searchQuery: initialSearch,
    })
  }, [leads, startDate, endDate, selectedStatus, initialSearch])

  if (!isOpen) return null

  const handleExecuteExport = async () => {
    if (matchedLeads.length === 0) {
      toast.warning('Tidak ada data lead yang cocok dengan filter yang dipilih')
      return
    }

    setIsExporting(true)
    const suffixParts: string[] = []
    if (selectedStatus) suffixParts.push(selectedStatus.toLowerCase().replace(/\s+/g, '_'))
    if (startDate && endDate) {
      suffixParts.push(`${startDate}_sd_${endDate}`)
    } else if (startDate) {
      suffixParts.push(`mulai_${startDate}`)
    } else if (endDate) {
      suffixParts.push(`sd_${endDate}`)
    }
    const dateSuffix = suffixParts.join('_')

    try {
      if (format === 'xlsx') {
        toast.info(`Menyiapkan file Excel untuk ${matchedLeads.length} data lead...`)
        await exportLeadsToExcel(matchedLeads, customerName, dateSuffix)
        toast.success(`Berhasil mengunduh file Excel (${matchedLeads.length} lead)`)
      } else {
        toast.info(`Menyiapkan file CSV untuk ${matchedLeads.length} data lead...`)
        exportLeadsToCSV(matchedLeads, customerName, dateSuffix)
        toast.success(`Berhasil mengunduh file CSV (${matchedLeads.length} lead)`)
      }
      onClose()
    } catch (err) {
      console.error('Failed to export leads:', err)
      toast.error('Gagal mengekspor data leads')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-xl">
              📥
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Ekspor Data Leads</h3>
              <p className="text-xs text-zinc-400">Pilih rentang tanggal chat awal & format file</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Rentang Tanggal Chat Awal */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <span>📅</span>
                <span>Rentang Tanggal Chat Awal Pelanggan</span>
              </label>
              <span className="text-[11px] text-zinc-500">Berdasarkan waktu pesan masuk</span>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {[
                { id: 'all', label: 'Semua Waktu' },
                { id: 'today', label: 'Hari Ini' },
                { id: 'last7', label: '7 Hari Terakhir' },
                { id: 'last30', label: '30 Hari Terakhir' },
                { id: 'thisMonth', label: 'Bulan Ini' },
                { id: 'custom', label: 'Kustom' },
              ].map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePresetChange(p.id as DatePreset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    datePreset === p.id
                      ? 'bg-emerald-500 text-zinc-950 font-semibold shadow-sm'
                      : 'bg-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date Pickers */}
            <div className="grid grid-cols-2 gap-3 bg-zinc-950/60 p-3 rounded-xl border border-zinc-800">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Dari Tanggal (Awal)</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => {
                    setStartDate(e.target.value)
                    setDatePreset('custom')
                  }}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 [color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Sampai Tanggal (Akhir)</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => {
                    setEndDate(e.target.value)
                    setDatePreset('custom')
                  }}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 [color-scheme:dark]"
                />
              </div>
            </div>
          </div>

          {/* Filter Status Prospek */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-2">
              🏷️ Filter Status Prospek
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedStatus('')}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  !selectedStatus
                    ? 'bg-white text-zinc-900 font-semibold'
                    : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                Semua Status
              </button>
              {ALL_STATUS_KEYS.map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedStatus(selectedStatus === st ? '' : st)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    selectedStatus === st
                      ? 'bg-white text-zinc-900 font-semibold'
                      : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Format Pilihan File */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-2">
              📄 Pilih Format Dokumen
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Option 1: Excel (.xlsx) */}
              <div
                onClick={() => setFormat('xlsx')}
                className={`p-3 rounded-xl border cursor-pointer transition relative flex flex-col justify-between ${
                  format === 'xlsx'
                    ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/30'
                    : 'bg-zinc-800/50 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                      <span>📊</span> Excel (.xlsx)
                    </span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-medium px-1.5 py-0.5 rounded">
                      Rekomendasi
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Kolom otomatis pas (tidak terpotong), header hijau WhatsApp rapi & format teks WA aman.
                  </p>
                </div>
              </div>

              {/* Option 2: CSV (.csv) */}
              <div
                onClick={() => setFormat('csv')}
                className={`p-3 rounded-xl border cursor-pointer transition relative flex flex-col justify-between ${
                  format === 'csv'
                    ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/30'
                    : 'bg-zinc-800/50 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                      <span>📑</span> CSV (.csv)
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    File teks standar pemisah koma dengan UTF-8 BOM untuk kompatibilitas spreadsheet.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Live Preview Bar */}
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
              matchedLeads.length > 0
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <span>{matchedLeads.length > 0 ? '✅' : '⚠️'}</span>
              <span>
                {matchedLeads.length > 0
                  ? `Siap mengekspor ${matchedLeads.length} data lead`
                  : 'Tidak ada data lead yang cocok dengan filter'}
              </span>
            </div>
            <span className="font-bold text-white bg-zinc-800/80 px-2.5 py-0.5 rounded-full border border-zinc-700">
              {matchedLeads.length} Baris
            </span>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-zinc-800 bg-zinc-900/90">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={matchedLeads.length === 0 || isExporting}
            onClick={handleExecuteExport}
            className={`px-5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              matchedLeads.length > 0 && !isExporting
                ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/20 cursor-pointer'
                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
            }`}
          >
            {isExporting ? (
              <>
                <svg className="animate-spin h-3.5 w-3.5 text-zinc-950" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                <span>Memproses Dokumen...</span>
              </>
            ) : (
              <>
                <span>📥</span>
                <span>Unduh {format === 'xlsx' ? 'Excel (.xlsx)' : 'CSV (.csv)'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
