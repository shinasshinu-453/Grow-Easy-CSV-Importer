import { NextResponse } from 'next/server'
import {
  SYSTEM_PROMPT,
  ALLOWED_STATUS,
  ALLOWED_SOURCE,
  normalizeRecord,
  CRM_FIELDS,
} from '@/lib/crm'

export const runtime     = 'nodejs'
export const maxDuration = 300

// ─── Cloudflare Workers AI configuration ──────────────────────────────────────

const LLM_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
const CF_ACCOUNT_ID = process.env.CF_ACCOUNT_ID
const CF_API_TOKEN  = process.env.CF_API_TOKEN

// ─── CORS helpers ─────────────────────────────────────────────────────────────

function withCORS(response) {
  response.headers.set('Access-Control-Allow-Origin',  process.env.CORS_ORIGINS || '*')
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  return response
}

export async function OPTIONS() {
  return withCORS(new NextResponse(null, { status: 200 }))
}

// ─── Cloudflare Workers AI call (OpenAI-compatible) ─────────────────────────

/**
 * Call Cloudflare Workers AI via the OpenAI-compatible /v1/chat/completions endpoint.
 * Returns raw text from the first choice.
 */
async function callLLM(userPrompt) {
  const token = CF_API_TOKEN
  if (!token) throw new Error('CF_API_TOKEN environment variable is not set')
  if (!CF_ACCOUNT_ID) throw new Error('CF_ACCOUNT_ID environment variable is not set')

  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/v1/chat/completions`

  const res = await fetch(url, {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user',   content: userPrompt },
      ],
      temperature: 0.1,
      max_tokens:  8192,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`)
    throw new Error(`Cloudflare AI API error ${res.status}: ${errText}`)
  }

  const data = await res.json()
  const text = data?.choices?.[0]?.message?.content
  if (!text) throw new Error('Empty or unexpected response from Cloudflare AI')
  return text
}

// ─── Batch extraction ─────────────────────────────────────────────────────────

const BATCH_SIZE    = 10
const MAX_RETRIES   = 3
const RETRY_BASE_MS = 1500

/**
 * Call LLM for one batch of rows with exponential back-off retry.
 * @param {object[]} rows
 * @param {number}   batchIndex  (for logging only)
 * @returns {Promise<object[]>}
 */
async function extractBatch(rows, batchIndex) {
  const userPrompt =
    `Extract CRM records from the following ${rows.length} raw CSV row(s).\n` +
    `Return a JSON object with a single key "records" whose value is an array of exactly ` +
    `${rows.length} objects, one per input row, IN THE SAME ORDER.\n\n` +
    `Input rows:\n` +
    JSON.stringify(rows, null, 2)

  let lastErr
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      let text    = await callLLM(userPrompt)
      // Strip markdown code fences if the model wrapped the JSON
      text = text.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?\s*```\s*$/m, '').trim()
      const parsed  = JSON.parse(text)
      const records = Array.isArray(parsed?.records)
        ? parsed.records
        : Array.isArray(parsed)
          ? parsed
          : []
      return records
    } catch (e) {
      lastErr = e
      console.error(`[extract] Batch ${batchIndex} attempt ${attempt + 1} failed:`, e?.message || e)
      if (attempt < MAX_RETRIES - 1) {
        await new Promise((r) => setTimeout(r, RETRY_BASE_MS * Math.pow(2, attempt)))
      }
    }
  }
  throw lastErr
}

/**
 * Process all rows in batches; calls onBatchDone after each batch.
 */
async function processAllBatches(rows, onBatchDone) {
  const batches = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    batches.push(rows.slice(i, i + BATCH_SIZE))
  }

  const results = []
  const skipped = []

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx]

    // Pause between batches to avoid rate limits
    if (batchIdx > 0) await new Promise((r) => setTimeout(r, 500))

    try {
      const llmRecords = await extractBatch(batch, batchIdx)
      for (let i = 0; i < batch.length; i++) {
        const rec = llmRecords[i] || {}
        const { record, skip, skipReason, rawRow } = normalizeRecord(rec, batch[i])
        if (skip) {
          skipped.push({ raw: rawRow, reason: skipReason || 'Missing both email and mobile' })
        } else {
          results.push(record)
        }
      }
    } catch (e) {
      for (const rawRow of batch) {
        skipped.push({ raw: rawRow, reason: 'AI extraction failed: ' + (e?.message || 'unknown error') })
      }
    }

    onBatchDone?.({
      batchIndex:    batchIdx,
      totalBatches:  batches.length,
      importedSoFar: results.length,
      skippedSoFar:  skipped.length,
    })
  }

  return { results, skipped }
}

// ─── Route dispatcher ─────────────────────────────────────────────────────────

async function handleRoute(request, { params }) {
  const { path = [] } = await params
  const route  = `/${path.join('/')}`
  const method = request.method

  try {
    // ── GET / — API info ──────────────────────────────────────────────────
    if (method === 'GET' && (route === '/' || route === '')) {
      return withCORS(NextResponse.json({
        message:       'GrowEasy CSV Importer API — healthy',
        version:       '2.0.0',
        model:         LLM_MODEL,
        endpoints:     ['POST /api/extract', 'POST /api/extract-stream'],
        crmFields:     CRM_FIELDS,
        allowedStatus: ALLOWED_STATUS,
        allowedSource: ALLOWED_SOURCE,
      }))
    }

    // ── GET /api/health ───────────────────────────────────────────────────
    if (method === 'GET' && route === '/health') {
      const hasKey = !!process.env.CF_API_TOKEN
      return withCORS(NextResponse.json({
        status:    hasKey ? 'ok' : 'degraded',
        model:     LLM_MODEL,
        llmKeySet: hasKey,
        timestamp: new Date().toISOString(),
      }, { status: hasKey ? 200 : 503 }))
    }

    // ── POST /api/extract — synchronous batch extraction ──────────────────
    if (method === 'POST' && route === '/extract') {
      const body = await request.json().catch(() => ({}))
      const rows = Array.isArray(body?.rows) ? body.rows : []

      if (rows.length === 0) {
        return withCORS(NextResponse.json({ error: 'No rows provided' }, { status: 400 }))
      }

      const { results, skipped } = await processAllBatches(rows)

      return withCORS(NextResponse.json({
        total:         rows.length,
        imported:      results.length,
        skipped_count: skipped.length,
        records:       results,
        skipped,
      }))
    }

    // ── POST /api/extract-stream — SSE streaming extraction ───────────────
    if (method === 'POST' && route === '/extract-stream') {
      const body = await request.json().catch(() => ({}))
      const rows = Array.isArray(body?.rows) ? body.rows : []

      if (rows.length === 0) {
        return withCORS(NextResponse.json({ error: 'No rows provided' }, { status: 400 }))
      }

      const totalBatches = Math.ceil(rows.length / BATCH_SIZE)
      const encoder      = new TextEncoder()

      const sseEvent = (event, data) =>
        encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)

      const stream = new ReadableStream({
        async start(controller) {
          try {
            controller.enqueue(sseEvent('start', {
              total:       rows.length,
              totalBatches,
              batchSize:   BATCH_SIZE,
            }))

            const { results, skipped } = await processAllBatches(rows, (progress) => {
              controller.enqueue(sseEvent('batch', {
                batchIndex:    progress.batchIndex + 1,
                totalBatches:  progress.totalBatches,
                importedSoFar: progress.importedSoFar,
                skippedSoFar:  progress.skippedSoFar,
                percentDone:   Math.round(((progress.batchIndex + 1) / progress.totalBatches) * 100),
              }))
            })

            controller.enqueue(sseEvent('done', {
              total:         rows.length,
              imported:      results.length,
              skipped_count: skipped.length,
              records:       results,
              skipped,
            }))
          } catch (e) {
            controller.enqueue(sseEvent('error', { message: e?.message || 'Unknown error' }))
          } finally {
            controller.close()
          }
        },
      })

      const response = new NextResponse(stream, {
        headers: {
          'Content-Type':      'text/event-stream',
          'Cache-Control':     'no-cache, no-transform',
          'Connection':        'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      })
      return withCORS(response)
    }

    // ── 404 ───────────────────────────────────────────────────────────────
    return withCORS(NextResponse.json(
      { error: `Route ${method} ${route} not found` },
      { status: 404 }
    ))
  } catch (error) {
    console.error('[API] Unhandled error:', error)
    return withCORS(NextResponse.json(
      { error: 'Internal server error', details: String(error?.message || error) },
      { status: 500 }
    ))
  }
}

export const GET    = handleRoute
export const POST   = handleRoute
export const PUT    = handleRoute
export const DELETE = handleRoute
export const PATCH  = handleRoute
