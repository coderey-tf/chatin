/**
 * export-leads.ts — Professional Excel (.xlsx) and CSV Leads Exporter
 * Features:
 * - Dynamic auto-fitted column widths (no more clipped text or '#########' dates)
 * - Styled header with WhatsApp Dark Emerald brand color (#005C4B) & white bold text
 * - Human-friendly Indonesian source & status translations
 * - Excel text-safe phone numbers and clickable WhatsApp wa.me links
 * - Date range filtering based on when the customer first chatted (created_at)
 */

import ExcelJS from 'exceljs'

export interface LeadExportData {
  id: string
  customer_id?: string
  contact_phone: string
  contact_name: string | null
  package: string | null
  status: string
  source: string | null
  created_at: string
  updated_at: string
  data?: Record<string, unknown>
}

export interface ExportFilterOptions {
  startDate?: string | null // YYYY-MM-DD
  endDate?: string | null   // YYYY-MM-DD
  status?: string | null    // 'Inquiry', 'Booked', etc., or empty for all
  searchQuery?: string      // keyword search
  format: 'xlsx' | 'csv'
}

export const STATUS_MAP: Record<string, string> = {
  Inquiry: 'Inquiry (Prospek Baru)',
  Contacted: 'Contacted (Sudah Dihubungi)',
  Booked: 'Booked (Terkonfirmasi)',
  'DP Paid': 'DP Paid (Sudah Bayar DP)',
  Completed: 'Completed (Selesai)',
  Cancelled: 'Cancelled (Batal)',
}

/**
 * Terjemahkan kode sumber lead teknis menjadi label bahasa Indonesia yang mudah dipahami admin
 */
export const formatLeadSource = (source: string | null | undefined): string => {
  if (!source) return 'Pesan WhatsApp'
  const s = source.toLowerCase().trim()
  if (s === 'whatsapp_inbound' || s === 'inbound') return 'Pesan WhatsApp Masuk'
  if (s === 'whatsapp_bot' || s === 'bot') return 'Chatbot WhatsApp'
  if (s === 'web' || s === 'website') return 'Formulir Website'
  if (s === 'manual') return 'Input Manual Admin'
  if (s.includes('whatsapp') || s.includes('wa')) return 'WhatsApp'
  return s.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * Format tanggal ke format standar Indonesia (WIB)
 */
export const formatDateIndo = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '-'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return (
      new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta',
      }).format(d) + ' WIB'
    )
  } catch {
    return dateStr
  }
}

// Daftar key internal / sistem yang harus dikecualikan dari kolom dinamis
const INTERNAL_SYSTEM_KEYS = new Set([
  'name',
  'contact_name',
  'event_date',
  'date',
  'rental_date',
  'visit_date',
  'event_type',
  'service',
  'service_type',
  'item_wanted',
  'venue_type',
  'venue',
  'kota',
  'city',
  'location',
  'package',
  '_package',
  '_trigger_activated',
  '_cancelled',
  'bot_disabled',
  'admin_takeover',
  'pre_bot_contact',
  'notes',
  'catatan',
  'keterangan',
  'admin_replied_at',
  'admin_reply',
  'admin_replied',
  'takeover_at',
  'last_inbound_at',
  'assigned_to',
  'user_id',
  'customer_id',
  'contact_phone',
  'status',
  'source',
  'created_at',
  'updated_at',
  'id',
])

const formatHeaderTitle = (key: string): string => {
  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * Filter daftar leads berdasarkan rentang tanggal chat awal (created_at), status, dan pencarian
 */
export function filterLeadsForExport(
  leads: LeadExportData[],
  options: {
    startDate?: string | null
    endDate?: string | null
    status?: string | null
    searchQuery?: string
  }
): LeadExportData[] {
  const { startDate, endDate, status, searchQuery } = options
  const query = (searchQuery || '').toLowerCase().trim()

  const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null
  const endMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null

  return leads.filter(lead => {
    // 1. Filter Status
    if (status && lead.status !== status) {
      return false
    }

    // 2. Filter Tanggal Masuk Chat (created_at)
    if (startMs !== null || endMs !== null) {
      const createdAtMs = new Date(lead.created_at).getTime()
      if (isNaN(createdAtMs)) return false
      if (startMs !== null && createdAtMs < startMs) return false
      if (endMs !== null && createdAtMs > endMs) return false
    }

    // 3. Filter Kata Kunci Pencarian (Nama / No WA)
    if (query) {
      const d = lead.data || {}
      const name = String(d.name || lead.contact_name || '').toLowerCase()
      const phone = (lead.contact_phone || '').toLowerCase()
      if (!name.includes(query) && !phone.includes(query)) {
        return false
      }
    }

    return true
  })
}

/**
 * Ekspor leads ke file Excel (.xlsx) dengan kolom pas otomatis dan header WhatsApp Emerald Green
 */
export async function exportLeadsToExcel(
  leads: LeadExportData[],
  businessName: string = 'leads',
  dateSuffix: string = ''
): Promise<void> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Chatin WhatsApp Platform'
  workbook.created = new Date()

  const worksheet = workbook.addWorksheet('Data Leads', {
    views: [{ showGridLines: true }],
  })

  // Kumpulkan custom keys unik dari lead.data yang bukan key sistem
  const extraKeys = new Set<string>()
  leads.forEach(l => {
    const d = l.data || {}
    Object.keys(d).forEach(k => {
      if (!k.startsWith('_') && !INTERNAL_SYSTEM_KEYS.has(k.toLowerCase())) {
        extraKeys.add(k)
      }
    })
  })
  const extraKeysArr = Array.from(extraKeys)

  // Definisikan struktur kolom
  interface ColumnDef {
    header: string
    key: string
    minWidth: number
  }

  const columns: ColumnDef[] = [
    { header: 'No.', key: 'no', minWidth: 6 },
    { header: 'Nama Pelanggan', key: 'name', minWidth: 20 },
    { header: 'No. WhatsApp', key: 'phone', minWidth: 18 },
    { header: 'Link Chat WhatsApp', key: 'link', minWidth: 32 },
    { header: 'Status Prospek', key: 'status', minWidth: 24 },
    { header: 'Paket / Estimasi', key: 'package', minWidth: 22 },
    { header: 'Tanggal Acara', key: 'event_date', minWidth: 20 },
    { header: 'Jenis Acara', key: 'event_type', minWidth: 16 },
    { header: 'Tempat / Venue', key: 'venue_type', minWidth: 16 },
    { header: 'Kota / Lokasi', key: 'location', minWidth: 18 },
    { header: 'Catatan / Keterangan', key: 'notes', minWidth: 25 },
    ...extraKeysArr.map(k => ({
      header: formatHeaderTitle(k),
      key: `custom_${k}`,
      minWidth: 16,
    })),
    { header: 'Sumber Lead', key: 'source', minWidth: 22 },
    { header: 'Waktu Masuk Chat', key: 'created_at', minWidth: 22 },
    { header: 'Terakhir Update', key: 'updated_at', minWidth: 22 },
    { header: 'ID Lead', key: 'id', minWidth: 24 },
  ]

  worksheet.columns = columns.map(c => ({
    header: c.header,
    key: c.key,
    width: c.minWidth,
  }))

  // Style Header Row (Baris 1)
  const headerRow = worksheet.getRow(1)
  headerRow.height = 28
  headerRow.eachCell((cell) => {
    cell.font = {
      name: 'Segoe UI',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' }, // Putih
    }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF005C4B' }, // WhatsApp Dark Emerald Green
    }
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: false,
    }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF004336' } },
      bottom: { style: 'medium', color: { argb: 'FF003328' } },
      left: { style: 'thin', color: { argb: 'FF006E5A' } },
      right: { style: 'thin', color: { argb: 'FF006E5A' } },
    }
  })

  // Tambahkan Data Baris
  leads.forEach((l, index) => {
    const d = l.data || {}
    const rawPhone = (l.contact_phone || '').replace(/[^0-9]/g, '')
    const waNumber = rawPhone.startsWith('0') ? '62' + rawPhone.slice(1) : rawPhone
    const phoneDisplay = waNumber ? `+${waNumber}` : '-'
    const waLink = waNumber ? `https://wa.me/${waNumber}` : '-'

    const customerName = String(d.name || l.contact_name || 'Tanpa Nama')
    const statusLabel = STATUS_MAP[l.status] || l.status
    const packageLabel = String(l.package || d.package || d._package || '-')
    const eventDate = String(d.event_date || d.date || d.rental_date || d.visit_date || '-')
    const eventType = String(d.event_type || d.service || d.service_type || d.item_wanted || '-')
    const venueType = String(d.venue_type || d.venue || '-')
    const location = String(d.kota || d.city || d.location || '-')
    const notes = String(d.notes || d.catatan || d.keterangan || '-')
    const sourceLabel = formatLeadSource(l.source)

    const rowData: Record<string, unknown> = {
      no: index + 1,
      name: customerName,
      phone: phoneDisplay,
      link: waLink !== '-' ? { text: waLink, hyperlink: waLink } : '-',
      status: statusLabel,
      package: packageLabel,
      event_date: eventDate,
      event_type: eventType,
      venue_type: venueType,
      location: location,
      notes: notes,
      source: sourceLabel,
      created_at: formatDateIndo(l.created_at),
      updated_at: formatDateIndo(l.updated_at),
      id: l.id,
    }

    // Custom fields
    extraKeysArr.forEach(k => {
      const val = d[k]
      rowData[`custom_${k}`] = val !== undefined && val !== null && val !== ''
        ? (typeof val === 'object' ? JSON.stringify(val) : String(val))
        : '-'
    })

    const newRow = worksheet.addRow(rowData)
    newRow.height = 22

    // Zebra striping untuk baris ganjil & genap
    const isEven = index % 2 === 0
    const rowBgColor = isEven ? 'FFFFFFFF' : 'FFF8FAFC'

    newRow.eachCell((cell, colNumber) => {
      cell.font = {
        name: 'Segoe UI',
        size: 10,
        color: { argb: 'FF1E293B' },
      }
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowBgColor },
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFF1F5F9' } },
        left: { style: 'thin', color: { argb: 'FFF1F5F9' } },
      }

      // Kolom Nomor urut: Center
      if (colNumber === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' }
      }
      // Kolom Link WhatsApp: Biru bergaris bawah
      else if (columns[colNumber - 1]?.key === 'link' && waLink !== '-') {
        cell.font = {
          name: 'Segoe UI',
          size: 10,
          color: { argb: 'FF0284C7' },
          underline: true,
        }
        cell.alignment = { vertical: 'middle', horizontal: 'left' }
      }
      // Kolom No. WhatsApp: Pastikan format teks (tanpa notasi ilmiah)
      else if (columns[colNumber - 1]?.key === 'phone') {
        cell.numFmt = '@'
        cell.alignment = { vertical: 'middle', horizontal: 'left' }
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' }
      }
    })
  })

  // Otomatis lebarkan setiap kolom sesuai panjang isi teks (Auto-fit Column Width)
  worksheet.columns.forEach((column, colIdx) => {
    const minW = columns[colIdx]?.minWidth || 12
    let maxLen = 0

    column.eachCell?.({ includeEmpty: true }, (cell) => {
      let cellText = ''
      if (cell.value !== null && cell.value !== undefined) {
        if (typeof cell.value === 'object') {
          cellText = String((cell.value as { text?: string }).text || '')
        } else {
          cellText = String(cell.value)
        }
      }
      if (cellText.length > maxLen) {
        maxLen = cellText.length
      }
    })

    // Beri ruang bernafas (+ 4 karakter) agar pas dan tidak mepet
    column.width = Math.min(Math.max(maxLen + 4, minW), 60)
  })

  // Generate buffer dan trigger download file
  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const safeName = businessName.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'leads'
  const todayStr = new Date().toISOString().slice(0, 10)
  const filename = `leads_${safeName}${dateSuffix ? `_${dateSuffix}` : ''}_${todayStr}.xlsx`

  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Ekspor leads ke file CSV (.csv) dengan UTF-8 BOM dan formula nomor WA aman untuk Excel
 */
export function exportLeadsToCSV(
  leads: LeadExportData[],
  businessName: string = 'leads',
  dateSuffix: string = ''
): void {
  const extraKeys = new Set<string>()
  leads.forEach(l => {
    const d = l.data || {}
    Object.keys(d).forEach(k => {
      if (!k.startsWith('_') && !INTERNAL_SYSTEM_KEYS.has(k.toLowerCase())) {
        extraKeys.add(k)
      }
    })
  })
  const extraKeysArr = Array.from(extraKeys)

  const escapeCSV = (value: unknown): string => {
    if (value === null || value === undefined) return '""'
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value).trim()
    return `"${str.replace(/"/g, '""')}"`
  }

  const headers = [
    'No.',
    'Nama Pelanggan',
    'No. WhatsApp',
    'Link Chat WhatsApp',
    'Status Prospek',
    'Paket / Estimasi',
    'Tanggal Acara',
    'Jenis Acara',
    'Tempat / Venue',
    'Kota / Lokasi',
    'Catatan / Keterangan',
    ...extraKeysArr.map(formatHeaderTitle),
    'Sumber Lead',
    'Waktu Masuk Chat',
    'Terakhir Update',
    'ID Lead',
  ]

  const rows = leads.map((l, index) => {
    const d = l.data || {}
    const rawPhone = (l.contact_phone || '').replace(/[^0-9]/g, '')
    const waNumber = rawPhone.startsWith('0') ? '62' + rawPhone.slice(1) : rawPhone
    const phoneFormulaCell = waNumber ? `"=""${'+' + waNumber}"""` : '""'
    const waLink = waNumber ? `https://wa.me/${waNumber}` : '-'

    const customerName = d.name || l.contact_name || 'Tanpa Nama'
    const statusLabel = STATUS_MAP[l.status] || l.status
    const packageLabel = l.package || d.package || d._package || '-'
    const eventDate = d.event_date || d.date || d.rental_date || d.visit_date || '-'
    const eventType = d.event_type || d.service || d.service_type || d.item_wanted || '-'
    const venueType = d.venue_type || d.venue || '-'
    const location = d.kota || d.city || d.location || '-'
    const notes = d.notes || d.catatan || d.keterangan || '-'
    const sourceLabel = formatLeadSource(l.source)

    const extraVals = extraKeysArr.map(k => escapeCSV(d[k] ?? '-'))

    return [
      index + 1,
      escapeCSV(customerName),
      phoneFormulaCell,
      escapeCSV(waLink),
      escapeCSV(statusLabel),
      escapeCSV(packageLabel),
      escapeCSV(eventDate),
      escapeCSV(eventType),
      escapeCSV(venueType),
      escapeCSV(location),
      escapeCSV(notes),
      ...extraVals,
      escapeCSV(sourceLabel),
      escapeCSV(formatDateIndo(l.created_at)),
      escapeCSV(formatDateIndo(l.updated_at)),
      escapeCSV(l.id),
    ]
  })

  const csvContent = [headers.map(h => escapeCSV(h)).join(','), ...rows.map(r => r.join(','))].join('\r\n')

  // Prefix UTF-8 BOM (\uFEFF) untuk kompatibilitas Windows Excel
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const safeName = businessName.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'leads'
  const todayStr = new Date().toISOString().slice(0, 10)
  const filename = `leads_${safeName}${dateSuffix ? `_${dateSuffix}` : ''}_${todayStr}.csv`

  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
