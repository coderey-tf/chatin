import { NextRequest, NextResponse } from 'next/server'
import { kirim } from '@/lib/kirimdev'
import { getCustomer, insertMessageLog, listCustomers } from '@/lib/db'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

// GET /api/messages - List message logs with pagination, filter, and search
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const customerId = searchParams.get('customer_id')
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20')))
    const search = searchParams.get('search')?.trim() || ''
    const status = searchParams.get('status')?.trim() || ''
    const direction = searchParams.get('direction')?.trim() || ''
    const type = searchParams.get('type')?.trim() || ''
    const startDate = searchParams.get('start_date')?.trim() || ''
    const endDate = searchParams.get('end_date')?.trim() || ''

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // Determine target customerId based on user session if logged in
    let targetCustomerId = customerId
    if (user) {
      const userCustomers = await listCustomers(undefined, user.id, user.email ?? undefined)
      const allowedIds = userCustomers.map((c) => c.id)
      if (allowedIds.length > 0) {
        if (!targetCustomerId || !allowedIds.includes(targetCustomerId)) {
          targetCustomerId = allowedIds[0]
        }
      }
    }

    const sb = createAdminClient()

    let query = sb
      .from('message_logs')
      .select('*, customers(name)', { count: 'exact' })
      .order('created_at', { ascending: false })

    if (targetCustomerId) {
      query = query.eq('customer_id', targetCustomerId)
    }

    if (status && status !== 'all') {
      query = query.eq('status', status)
    }

    if (direction && direction !== 'all') {
      query = query.eq('direction', direction)
    }

    if (type && type !== 'all') {
      query = query.eq('type', type)
    }

    if (startDate) {
      query = query.gte('created_at', `${startDate}T00:00:00`)
    }

    if (endDate) {
      query = query.lte('created_at', `${endDate}T23:59:59.999`)
    }

    if (search) {
      const cleanSearch = search.replace(/[%_,()]/g, '')
      if (cleanSearch) {
        query = query.or(
          `to_number.ilike.%${cleanSearch}%,contact_phone.ilike.%${cleanSearch}%,content.ilike.%${cleanSearch}%,wamid.ilike.%${cleanSearch}%`
        )
      }
    }

    const offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)

    const { data: messagesData, count, error: msgError } = await query
    if (msgError) throw new Error(msgError.message)

    const messages = (messagesData || []).map((m) => ({
      ...m,
      customer_name: (m.customers as { name: string } | null)?.name || null,
    }))

    // Calculate stats scoped to targetCustomerId
    const [
      { count: totalCount },
      { count: receivedCount },
      { count: sentCount },
      { count: deliveredCount },
      { count: readCount },
      { count: pendingCount },
      { count: failedCount },
    ] = await Promise.all([
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId)
        : sb.from('message_logs').select('*', { count: 'exact', head: true }),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'received')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'received'),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'sent')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'sent'),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'delivered')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'delivered'),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'read')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'read'),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'pending')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      targetCustomerId
        ? sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('customer_id', targetCustomerId).eq('status', 'failed')
        : sb.from('message_logs').select('*', { count: 'exact', head: true }).eq('status', 'failed'),
    ])

    const totalRows = count || 0
    const totalPages = Math.max(1, Math.ceil(totalRows / limit))

    return NextResponse.json({
      data: messages,
      pagination: {
        page,
        limit,
        total: totalRows,
        totalPages,
      },
      stats: {
        total: totalCount || 0,
        received: receivedCount || 0,
        sent: sentCount || 0,
        delivered: deliveredCount || 0,
        read: readCount || 0,
        pending: pendingCount || 0,
        failed: failedCount || 0,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list messages' },
      { status: 500 }
    )
  }
}

// POST /api/messages - Send message on behalf of tenant
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { customer_id, to, type, text, template } = body

    if (!customer_id) {
      return NextResponse.json({ error: 'customer_id is required' }, { status: 400 })
    }
    if (!to) {
      return NextResponse.json({ error: 'to is required' }, { status: 400 })
    }

    const customer = await getCustomer(customer_id)
    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    if (customer.status !== 'active') {
      return NextResponse.json({ error: 'Customer is not active' }, { status: 400 })
    }

    if (!customer.phone_number_id) {
      return NextResponse.json({ error: 'Customer has no connected WhatsApp number' }, { status: 400 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payload: any = {
      messaging_product: 'whatsapp',
      to,
      type: type || 'text',
    }

    if (type === 'template' && template) {
      payload.template = template
    } else {
      payload.text = text || { body: 'Test message from dashboard' }
    }

    const res = await fetch(
      `https://api.kirimdev.com/v1/${customer.phone_number_id}/messages`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.KIRIMDEV_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    )

    const data = await res.json()

    if (!res.ok) {
      return NextResponse.json({ error: data.error || 'Failed to send message' }, { status: res.status })
    }

    await insertMessageLog({
      id: data.messages?.[0]?.id || data.data?.id || `msg_${Date.now()}`,
      customer_id,
      phone_number_id: customer.phone_number_id,
      to_number: to,
      contact_phone: to,
      direction: 'outbound',
      type: type || 'text',
      status: data.data?.status || 'sent',
      content: typeof text === 'string' ? text : JSON.stringify(text || template),
    })

    return NextResponse.json({ data })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send message' },
      { status: 500 }
    )
  }
}

// PUT /api/messages - Send using SDK directly
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { customer_id, to, text } = body

    if (!customer_id || !to || !text) {
      return NextResponse.json({ error: 'customer_id, to, and text required' }, { status: 400 })
    }

    const customer = await getCustomer(customer_id)
    if (!customer?.phone_number_id) {
      return NextResponse.json({ error: 'Customer not found or no WA connected' }, { status: 404 })
    }

    const phone = kirim.phoneNumbers(customer.phone_number_id)
    const result = await phone.messages.send({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    })

    await insertMessageLog({
      id: result.id,
      customer_id,
      phone_number_id: customer.phone_number_id,
      to_number: to,
      contact_phone: to,
      direction: 'outbound',
      type: 'text',
      status: result.status || 'pending',
      content: text,
    })

    return NextResponse.json({ data: result })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send message' },
      { status: 500 }
    )
  }
}
