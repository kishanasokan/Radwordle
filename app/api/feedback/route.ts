import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const VALID_CATEGORIES = ['bug', 'suggestion', 'content', 'other']

function hashFingerprint(ip: string): string {
  return crypto.createHash('sha256').update(ip + 'radiordle-salt').digest('hex').slice(0, 16)
}

function getClientIP(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  const realIP = request.headers.get('x-real-ip')
  if (realIP) {
    return realIP
  }
  return 'unknown'
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { category, message, pageContext } = body

    // Validate required fields
    if (!category || !message) {
      return NextResponse.json(
        { error: 'Category and message are required' },
        { status: 400 }
      )
    }

    // Validate category
    if (!VALID_CATEGORIES.includes(category)) {
      return NextResponse.json(
        { error: 'Invalid category' },
        { status: 400 }
      )
    }

    // Validate message length
    if (message.length > 1000) {
      return NextResponse.json(
        { error: 'Message too long (max 1000 characters)' },
        { status: 400 }
      )
    }

    if (message.trim().length < 10) {
      return NextResponse.json(
        { error: 'Message too short (min 10 characters)' },
        { status: 400 }
      )
    }

    // Get fingerprint for rate limiting
    const ip = getClientIP(request)
    const fingerprint = hashFingerprint(ip)

    // The database counts and saves in one step. Its limits are in send_feedback()
    const { data: outcome, error } = await supabase.rpc('send_feedback', {
      p_category: category,
      p_message: message.trim(),
      p_page_context: pageContext || null,
      p_fingerprint: fingerprint,
    })

    if (error) {
      console.error('Feedback error:', error)
      return NextResponse.json(
        { error: 'Failed to submit feedback' },
        { status: 500 }
      )
    }

    if (outcome === 'limit') {
      return NextResponse.json(
        { error: 'Too many messages for now. Please try again tomorrow.' },
        { status: 429 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Feedback API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
