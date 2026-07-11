'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import Papa from 'papaparse'
import { toast } from 'sonner'
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
} from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Upload, FileSpreadsheet, Sparkles, Download, CheckCircle2, XCircle,
  RefreshCw, ArrowRight, FileText, X, ChevronLeft, ChevronRight,
  AlertCircle, Loader2, Moon, Sun, Monitor, Braces,
  TrendingUp, Clock, Users, SkipForward,
} from 'lucide-react'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(seconds) {
  if (seconds == null || seconds < 0) return null
  if (seconds < 60) return `~${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return s > 0 ? `~${m}m ${s}s` : `~${m}m`
}

// ─── Constants ───────────────────────────────────────────────────────────────

const CRM_FIELDS = [
  'created_at', 'name', 'email', 'country_code', 'mobile_without_country_code',
  'company', 'city', 'state', 'country', 'lead_owner', 'crm_status',
  'crm_note', 'data_source', 'possession_time', 'description',
]

const PAGE_SIZE     = 50   // rows per paginated table page
const VIRTUAL_ROWS  = 15   // visible rows in virtualized preview

// ─── Tiny helpers ─────────────────────────────────────────────────────────────

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

function isCsvFile(f) {
  if (!f) return false
  return /\.csv$/i.test(f.name || '')
}

function csvEscape(v) {
  const s = v == null ? '' : String(v)
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
  return s
}

function downloadCsv(records, filename = 'crm_export.csv') {
  const header = CRM_FIELDS.join(',')
  const rows   = records.map((r) => CRM_FIELDS.map((f) => csvEscape(r[f])).join(','))
  triggerDownload(header + '\n' + rows.join('\n'), filename, 'text/csv;charset=utf-8;')
}

function downloadJson(records, filename = 'crm_export.json') {
  triggerDownload(JSON.stringify(records, null, 2), filename, 'application/json')
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType })
  const url  = URL.createObjectURL(blob)
  const a    = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// ─── Dark-mode toggle ────────────────────────────────────────────────────────

function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null

  const cycles = ['light', 'dark', 'system']
  const current = theme || 'system'
  const next    = cycles[(cycles.indexOf(current) + 1) % cycles.length]

  const Icon  = current === 'dark' ? Moon : current === 'light' ? Sun : Monitor
  const label = current === 'dark' ? 'Dark' : current === 'light' ? 'Light' : 'System'

  return (
    <button
      onClick={() => setTheme(next)}
      title={`Theme: ${label} — click to switch to ${next}`}
      className="h-9 w-9 rounded-lg flex items-center justify-center border border-border
                 bg-background hover:bg-accent text-foreground transition-all duration-200
                 hover:scale-105 active:scale-95 shadow-sm"
      id="theme-toggle-btn"
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepIndicator({ current }) {
  const steps = [
    { id: 1, label: 'Upload' },
    { id: 2, label: 'Preview' },
    { id: 3, label: 'Results' },
  ]
  return (
    <div className="hidden md:flex items-center gap-2 text-sm">
      {steps.map((s, i) => (
        <div key={s.id} className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 transition-all duration-300 ${
            current >= s.id ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : 'text-muted-foreground'
          }`}>
            <span className={`h-6 w-6 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300 ${
              current > s.id
                ? 'bg-indigo-600 text-white dark:bg-indigo-500 shadow-md'
                : current === s.id
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300 ring-2 ring-indigo-400 animate-pulse-glow'
                  : 'bg-muted text-muted-foreground'
            }`}>
              {current > s.id ? <CheckCircle2 className="h-3.5 w-3.5" /> : s.id}
            </span>
            {s.label}
          </div>
          {i < steps.length - 1 && (
            <ArrowRight className={`h-3 w-3 transition-colors duration-300 ${
              current > s.id ? 'text-indigo-500' : 'text-muted-foreground/40'
            }`} />
          )}
        </div>
      ))}
    </div>
  )
}

// ─── Main App ────────────────────────────────────────────────────────────────

export default function App() {
  const [step,       setStep]       = useState(1)
  const [file,       setFile]       = useState(null)
  const [parsedRows, setParsedRows] = useState([])
  const [headers,    setHeaders]    = useState([])
  const [dragActive, setDragActive] = useState(false)
  const [parsing,    setParsing]    = useState(false)
  const [loading,    setLoading]    = useState(false)
  const [progress,   setProgress]   = useState(0)
  const [batchInfo,  setBatchInfo]  = useState(null)  // { done, total }
  const [error,      setError]      = useState('')
  const [result,     setResult]     = useState(null)
  const [page,       setPage]       = useState(1)
  const [eta,        setEta]         = useState(null)       // estimated remaining seconds
  const inputRef = useRef(null)
  const abortRef = useRef(null)
  const startTimeRef = useRef(null)
  const lastBatchTimeRef = useRef(null)

  // ── File handling ──────────────────────────────────────────────────────────

  const handleFile = useCallback((f) => {
    if (!f) return
    setError('')
    if (!isCsvFile(f)) {
      setError(`Invalid file: "${f.name}". Please upload a .csv file.`)
      return
    }
    setFile(f)
    setParsing(true)
    setPage(1)

    Papa.parse(f, {
      header:         true,
      skipEmptyLines: 'greedy',
      complete: (res) => {
        const rows = (res.data || []).filter((r) =>
          Object.values(r).some((v) => String(v || '').trim() !== '')
        )
        const hdrs = res.meta?.fields || (rows[0] ? Object.keys(rows[0]) : [])
        if (rows.length === 0) {
          setError('CSV appears to be empty or has no valid rows.')
          setParsing(false)
          return
        }
        setParsedRows(rows)
        setHeaders(hdrs)
        setStep(2)
        setParsing(false)
        toast.success(`Parsed ${rows.length} rows across ${hdrs.length} columns`, {
          description: f.name,
          duration: 3000,
        })
      },
      error: (err) => {
        setError('CSV parse error: ' + err.message)
        setParsing(false)
      },
    })
  }, [])

  const removeFile = () => {
    setFile(null); setParsedRows([]); setHeaders([])
    setError(''); setParsing(false); setPage(1)
    if (inputRef.current) inputRef.current.value = ''
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragActive(false)
    handleFile(e.dataTransfer.files?.[0])
  }

  // ── AI Extraction via SSE streaming ───────────────────────────────────────

  const onConfirm = async () => {
    setError('')
    setLoading(true)
    setProgress(0)
    setBatchInfo(null)

    const ctrl = new AbortController()
    abortRef.current = ctrl

    try {
      const resp = await fetch('/api/extract-stream', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ rows: parsedRows }),
        signal:  ctrl.signal,
      })

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}))
        throw new Error(data?.error || `Server error ${resp.status}`)
      }

      const reader  = resp.body.getReader()
      const decoder = new TextDecoder()
      let   buffer  = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        // Parse SSE events from the buffer
        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''   // last incomplete chunk stays in buffer

        for (const raw of events) {
          if (!raw.trim()) continue
          const lines     = raw.split('\n')
          const eventLine = lines.find((l) => l.startsWith('event:'))
          const dataLine  = lines.find((l) => l.startsWith('data:'))
          if (!eventLine || !dataLine) continue

          const event = eventLine.replace('event:', '').trim()
          let   data
          try { data = JSON.parse(dataLine.replace('data:', '').trim()) } catch { continue }

          if (event === 'start') {
            setBatchInfo({ done: 0, total: data.totalBatches })
            startTimeRef.current = Date.now()
            lastBatchTimeRef.current = Date.now()
            setEta(null)
          } else if (event === 'batch') {
            setBatchInfo({ done: data.batchIndex, total: data.totalBatches })
            setProgress(data.percentDone)
            // Compute ETA
            const now = Date.now()
            const elapsed = (now - startTimeRef.current) / 1000
            const batchesDone = data.batchIndex
            const batchesRemaining = data.totalBatches - data.batchIndex
            if (batchesDone > 0 && batchesRemaining > 0) {
              const avgPerBatch = elapsed / batchesDone
              setEta(Math.ceil(avgPerBatch * batchesRemaining))
            }
            lastBatchTimeRef.current = now
          } else if (event === 'done') {
            setProgress(100)
            setResult(data)
            setStep(3)
            toast.success(
              `✅ Import complete — ${data.imported} records extracted`,
              { description: `${data.skipped_count} rows skipped`, duration: 5000 }
            )
          } else if (event === 'error') {
            throw new Error(data.message || 'Streaming extraction failed')
          }
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') return
      setError(e.message || 'Something went wrong')
      toast.error('Extraction failed', { description: e.message })
    } finally {
      setLoading(false)
      abortRef.current = null
    }
  }

  const cancelExtraction = () => {
    abortRef.current?.abort()
    setLoading(false)
    setProgress(0)
    setBatchInfo(null)
    setEta(null)
    toast.info('Extraction cancelled')
  }

  const reset = () => {
    abortRef.current?.abort()
    setFile(null); setParsedRows([]); setHeaders([])
    setResult(null); setStep(1); setProgress(0); setEta(null)
    setError(''); setPage(1); setBatchInfo(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  // ── Paginated preview rows ─────────────────────────────────────────────────

  const totalPages = Math.max(1, Math.ceil(parsedRows.length / PAGE_SIZE))
  const pageRows   = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return parsedRows.slice(start, start + PAGE_SIZE)
  }, [parsedRows, page])

  const confirmDisabled = loading || parsing || parsedRows.length === 0 || !!error

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/40
                    dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 transition-colors duration-300">

      {/* ─── Header ──────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="relative h-10 w-10 flex-shrink-0">
              <div className="absolute inset-0 rounded-xl bg-gradient-to-tr from-indigo-500 to-fuchsia-500 animate-pulse-glow" />
              <div className="relative h-10 w-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-fuchsia-500 grid place-items-center shadow-lg">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight leading-tight">
                <span className="text-gradient">GrowEasy</span>
                <span className="text-foreground"> AI CSV Importer</span>
              </h1>
              <p className="text-[11px] text-muted-foreground">Any CSV → structured CRM leads · Gemini 2.5 Flash</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <StepIndicator current={step} />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* ─── Main ────────────────────────────────────────────────────────── */}
      <main className="container mx-auto px-4 py-8">

        {/* Error banner */}
        {error && (
          <div className="mb-5 rounded-xl border border-destructive/30 bg-destructive/10
                          text-destructive px-4 py-3 text-sm flex items-start gap-2
                          animate-fade-slide-up shadow-sm">
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError('')} className="hover:opacity-70 transition-opacity">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ── Step 1: Upload ────────────────────────────────────────────── */}
        {step === 1 && (
          <div className="max-w-3xl mx-auto animate-fade-slide-up">
            <Card className="shadow-xl border-border overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-indigo-500 to-fuchsia-500" />
              <CardHeader className="pb-4">
                <CardTitle className="text-2xl font-bold">Upload your CSV</CardTitle>
                <CardDescription className="text-sm text-muted-foreground leading-relaxed">
                  Facebook Lead Ads, Google Ads, IndiaMART, 99acres, Excel dumps, broker sheets —
                  our AI figures out the column mapping automatically.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Drop zone */}
                {!file && !parsing && (
                  <div
                    id="csv-drop-zone"
                    onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={onDrop}
                    onClick={() => inputRef.current?.click()}
                    className={`cursor-pointer rounded-2xl border-2 border-dashed transition-all duration-300
                                p-12 text-center group select-none
                                ${dragActive
                                  ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-900/30 scale-[1.01] shadow-inner'
                                  : 'border-muted-foreground/25 hover:border-indigo-400 hover:bg-muted/30 hover:shadow-sm'}`}
                  >
                    <div className={`mx-auto h-16 w-16 rounded-2xl grid place-items-center mb-4
                                    transition-all duration-300
                                    ${dragActive
                                      ? 'bg-indigo-200 dark:bg-indigo-800 scale-110'
                                      : 'bg-indigo-100 dark:bg-indigo-900/60 group-hover:scale-105'}`}>
                      <Upload className={`h-8 w-8 text-indigo-600 dark:text-indigo-400 transition-transform duration-300
                                        ${dragActive ? '-translate-y-1' : 'group-hover:-translate-y-0.5'}`} />
                    </div>
                    <p className="text-base font-semibold text-foreground">
                      {dragActive ? 'Drop it! 🎯' : 'Drag & drop your CSV here'}
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">or click to browse from your computer</p>
                    <p className="text-xs text-muted-foreground/70 mt-3">Accepts .csv files of any size</p>
                    <input
                      ref={inputRef}
                      type="file"
                      id="csv-file-input"
                      accept=".csv,text/csv"
                      hidden
                      onChange={(e) => handleFile(e.target.files?.[0])}
                    />
                  </div>
                )}

                {/* Parsing spinner */}
                {parsing && (
                  <div className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-700
                                  bg-indigo-50/40 dark:bg-indigo-900/20 p-12 text-center animate-fade-slide-up">
                    <Loader2 className="h-10 w-10 text-indigo-500 mx-auto animate-spin mb-3" />
                    <p className="text-base font-medium text-foreground">Parsing CSV…</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      {file?.name} · {formatBytes(file?.size || 0)}
                    </p>
                  </div>
                )}

                {/* Selected file card */}
                {file && !parsing && step === 1 && (
                  <SelectedFileCard file={file} onRemove={removeFile} />
                )}

                {/* Feature pills */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                  <FeaturePill icon={<FileSpreadsheet className="h-4 w-4" />} text="Any column layout" />
                  <FeaturePill icon={<Sparkles className="h-4 w-4" />}        text="AI field mapping"  />
                  <FeaturePill icon={<Download className="h-4 w-4" />}        text="Export CSV & JSON"  />
                </div>

                {/* Sample CSV download links */}
                <div className="rounded-xl bg-muted/40 border border-border p-4 text-sm space-y-1">
                  <p className="font-semibold text-foreground mb-2">📁 Try a sample CSV:</p>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href="/sample/sample_crm.csv"
                      download
                      className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400
                                 hover:underline font-medium"
                      id="download-sample-crm"
                    >
                      <FileText className="h-3.5 w-3.5" /> sample_crm.csv
                    </a>
                    <a
                      href="/sample/sample_messy.csv"
                      download
                      className="inline-flex items-center gap-1.5 text-fuchsia-600 dark:text-fuchsia-400
                                 hover:underline font-medium"
                      id="download-sample-messy"
                    >
                      <FileText className="h-3.5 w-3.5" /> sample_messy.csv <Badge variant="secondary" className="text-[10px] ml-0.5">AI challenge</Badge>
                    </a>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    sample_crm.csv — exact CRM format · sample_messy.csv — messy real-world data to showcase AI mapping
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Step 2: Preview ───────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-4 animate-fade-slide-up">
            <Card className="shadow-lg overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-indigo-500 to-fuchsia-500" />
              <CardHeader className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FileText className="h-5 w-5 text-indigo-600 dark:text-indigo-400 flex-shrink-0" />
                    <span className="truncate">{file?.name}</span>
                  </CardTitle>
                  <CardDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
                    <MetaBadge>{parsedRows.length} rows</MetaBadge>
                    <MetaBadge>{headers.length} columns</MetaBadge>
                    <MetaBadge>{formatBytes(file?.size || 0)}</MetaBadge>
                    <button
                      onClick={removeFile}
                      className="inline-flex items-center gap-1 text-xs text-destructive hover:underline ml-1"
                    >
                      <X className="h-3 w-3" /> Remove
                    </button>
                  </CardDescription>
                </div>

                <div className="flex gap-2 flex-shrink-0">
                  <Button variant="outline" size="sm" onClick={reset} disabled={loading} id="change-file-btn">
                    <RefreshCw className="h-4 w-4 mr-1.5" /> Change file
                  </Button>
                  {loading ? (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={cancelExtraction}
                      id="cancel-extract-btn"
                    >
                      <X className="h-4 w-4 mr-1.5" /> Cancel
                    </Button>
                  ) : (
                    <Button
                      id="confirm-import-btn"
                      onClick={onConfirm}
                      disabled={confirmDisabled}
                      className="bg-gradient-to-r from-indigo-600 to-fuchsia-600
                                 hover:from-indigo-700 hover:to-fuchsia-700 text-white
                                 shadow-md hover:shadow-indigo-300 dark:hover:shadow-indigo-900
                                 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <Sparkles className="h-4 w-4 mr-1.5" /> Confirm Import
                    </Button>
                  )}
                </div>
              </CardHeader>

              {/* Progress bar during loading */}
              {loading && (
                <CardContent className="pt-0 pb-4">
                  <div className="space-y-2">
                    <div className="flex justify-between items-center text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {batchInfo
                          ? `Processing batch ${batchInfo.done} of ${batchInfo.total}…`
                          : 'Sending rows to AI…'}
                      </span>
                      <span className="font-medium tabular-nums">{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-2" />
                    {batchInfo && (
                      <p className="text-[11px] text-muted-foreground">
                        Batch size: 10 rows · {batchInfo.total} total batches ·&nbsp;
                        <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                          {Math.round((batchInfo.done / batchInfo.total) * 100)}% complete
                        </span>
                      </p>
                    )}
                    {eta != null && startTimeRef.current && (
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        Elapsed: {formatDuration(Math.round((Date.now() - startTimeRef.current) / 1000)) || '0s'}
                        · Estimated remaining: <span className="font-medium text-indigo-600 dark:text-indigo-400">{formatDuration(eta) || '~0s'}</span>
                      </p>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>

            {/* Virtualized preview table */}
            <Card className="shadow-md overflow-hidden">
              <CardContent className="p-0">
                <VirtualPreviewTable headers={headers} pageRows={pageRows} />
                {parsedRows.length > PAGE_SIZE && (
                  <Pagination
                    page={page}
                    totalPages={totalPages}
                    total={parsedRows.length}
                    onChange={setPage}
                  />
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Step 3: Results ───────────────────────────────────────────── */}
        {step === 3 && result && (
          <ResultsView result={result} onReset={reset} />
        )}
      </main>

      {/* ─── Footer ─────────────────────────────────────────────────────── */}
      <footer className="container mx-auto px-4 py-6 text-center text-xs text-muted-foreground border-t border-border mt-4">
        <span className="text-gradient font-semibold">GrowEasy</span>
        {' '}AI CSV Importer · Built with Next.js 15 + Google Gemini 2.5 Flash ·{' '}
        <a
          href="/api/health"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-foreground transition-colors"
        >
          API health
        </a>
      </footer>
    </div>
  )
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function SelectedFileCard({ file, onRemove }) {
  return (
    <div className="mt-1 rounded-xl border border-border bg-card p-4 flex items-center gap-3
                    animate-fade-slide-up shadow-sm">
      <div className="h-11 w-11 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 grid place-items-center flex-shrink-0">
        <FileSpreadsheet className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-foreground truncate">{file.name}</div>
        <div className="text-xs text-muted-foreground">{formatBytes(file.size)} · CSV</div>
      </div>
      <button
        onClick={onRemove}
        className="h-8 w-8 rounded-full grid place-items-center text-muted-foreground
                   hover:text-destructive hover:bg-destructive/10 transition-colors"
        title="Remove file"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function FeaturePill({ icon, text }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2
                    hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm
                    transition-all duration-200">
      <span className="text-indigo-600 dark:text-indigo-400">{icon}</span>
      <span className="text-foreground text-sm">{text}</span>
    </div>
  )
}

function MetaBadge({ children }) {
  return (
    <Badge variant="secondary" className="bg-muted text-muted-foreground font-normal text-xs">
      {children}
    </Badge>
  )
}

// ─── Virtualized Preview Table ────────────────────────────────────────────────

function VirtualPreviewTable({ headers, pageRows }) {
  const columns = useMemo(() => [
    {
      id:     '#',
      header: '#',
      cell:   ({ row }) => (
        <span className="tabular-nums text-muted-foreground">{row.index + 1}</span>
      ),
      size: 48,
    },
    ...headers.map((h) => ({
      accessorKey: h,
      header:      h || '(unnamed)',
      cell:        ({ getValue }) => {
        const v     = getValue()
        const empty = v == null || String(v).trim() === ''
        return (
          <span
            className={`block max-w-[240px] truncate ${
              empty ? 'text-muted-foreground/40 italic' : 'text-foreground'
            }`}
            title={String(v ?? '')}
          >
            {empty ? '—' : String(v)}
          </span>
        )
      },
    })),
  ], [headers])

  const table = useReactTable({
    data:            pageRows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <div className="relative max-h-[65vh] overflow-auto">
      <table className="w-full text-sm border-collapse">
        <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm shadow-sm">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => (
                <th
                  key={header.id}
                  className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground
                             uppercase tracking-wide whitespace-nowrap border-b border-border"
                  style={{ width: header.column.columnDef.size }}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row, i) => (
            <tr
              key={row.id}
              className={`border-b border-border transition-colors hover:bg-indigo-50/60
                          dark:hover:bg-indigo-950/40 ${i % 2 === 0 ? 'bg-background' : 'bg-muted/20'}`}
            >
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2 whitespace-nowrap">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ─── Pagination ────────────────────────────────────────────────────────────────

function Pagination({ page, totalPages, total, onChange }) {
  const from = (page - 1) * PAGE_SIZE + 1
  const to   = Math.min(page * PAGE_SIZE, total)
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/20">
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-medium text-foreground">{from}–{to}</span> of{' '}
        <span className="font-medium text-foreground">{total}</span> rows
      </p>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => onChange(1)}           disabled={page === 1}>« First</Button>
        <Button variant="outline" size="sm" onClick={() => onChange(page - 1)}    disabled={page === 1}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="text-xs mx-2 tabular-nums text-muted-foreground">Page {page} / {totalPages}</span>
        <Button variant="outline" size="sm" onClick={() => onChange(page + 1)}    disabled={page === totalPages}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => onChange(totalPages)}  disabled={page === totalPages}>Last »</Button>
      </div>
    </div>
  )
}

// ─── Results View ─────────────────────────────────────────────────────────────

function ResultsView({ result, onReset }) {
  const [rPage, setRPage] = useState(1)
  const [sPage, setSPage] = useState(1)
  const rTotal = Math.max(1, Math.ceil(result.records.length / PAGE_SIZE))
  const sTotal = Math.max(1, Math.ceil(result.skipped.length  / PAGE_SIZE))
  const rRows  = result.records.slice((rPage - 1) * PAGE_SIZE, rPage * PAGE_SIZE)
  const sRows  = result.skipped.slice((sPage - 1) * PAGE_SIZE, sPage * PAGE_SIZE)

  const successRate = result.total
    ? Math.round((result.imported / result.total) * 100)
    : 0

  return (
    <div className="space-y-5 animate-fade-slide-up">
      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={<Users      className="h-4 w-4" />} label="Total rows"    value={result.total}         tone="slate"   />
        <StatCard icon={<CheckCircle2 className="h-4 w-4" />} label="Imported"   value={result.imported}      tone="emerald" />
        <StatCard icon={<SkipForward  className="h-4 w-4" />} label="Skipped"    value={result.skipped_count} tone="rose"    />
        <StatCard icon={<TrendingUp   className="h-4 w-4" />} label="Success rate" value={`${successRate}%`}  tone="indigo"  />
      </div>

      <Card className="shadow-lg overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-emerald-500 to-indigo-500" />
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <CardTitle className="text-lg">AI-extracted CRM records</CardTitle>
            <CardDescription>Mapped to GrowEasy CRM schema — ready for import.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onReset} id="new-import-btn">
              <RefreshCw className="h-4 w-4 mr-1.5" /> New import
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadJson(result.records)}
              disabled={result.records.length === 0}
              id="download-json-btn"
              className="border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300
                         hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
            >
              <Braces className="h-4 w-4 mr-1.5" /> JSON
            </Button>
            <Button
              size="sm"
              onClick={() => downloadCsv(result.records)}
              disabled={result.records.length === 0}
              id="download-csv-btn"
              className="bg-gradient-to-r from-indigo-600 to-fuchsia-600
                         hover:from-indigo-700 hover:to-fuchsia-700 text-white
                         shadow-sm hover:shadow-indigo-200 dark:hover:shadow-indigo-900
                         transition-all duration-200"
            >
              <Download className="h-4 w-4 mr-1.5" /> CSV
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Tabs defaultValue="imported" className="w-full">
            <div className="px-4 pt-2 border-b border-border">
              <TabsList className="h-9">
                <TabsTrigger value="imported" className="text-xs" id="tab-imported">
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                  Imported ({result.imported})
                </TabsTrigger>
                <TabsTrigger value="skipped" className="text-xs" id="tab-skipped">
                  <XCircle className="h-3.5 w-3.5 mr-1 text-rose-500" />
                  Skipped ({result.skipped_count})
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Imported records */}
            <TabsContent value="imported" className="m-0">
              <div className="relative max-h-[60vh] overflow-auto">
                <table className="w-full text-sm border-collapse">
                  <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
                    <tr>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground
                                     uppercase tracking-wide whitespace-nowrap border-b border-border">#</th>
                      {CRM_FIELDS.map((f) => (
                        <th key={f}
                            className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground
                                       uppercase tracking-wide whitespace-nowrap border-b border-border">
                          {f}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rRows.map((r, i) => {
                      const absIdx = (rPage - 1) * PAGE_SIZE + i
                      return (
                        <tr key={absIdx}
                            className={`border-b border-border transition-colors hover:bg-emerald-50/50
                                        dark:hover:bg-emerald-950/30 ${i % 2 === 0 ? 'bg-background' : 'bg-muted/15'}`}>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums">{absIdx + 1}</td>
                          {CRM_FIELDS.map((f) => {
                            const v     = r[f]
                            const empty = v == null || String(v).trim() === ''
                            return (
                              <td key={f}
                                  className={`px-3 py-2 whitespace-nowrap max-w-[220px] truncate
                                              ${empty ? 'text-muted-foreground/40 italic' : 'text-foreground'}`}
                                  title={String(v ?? '')}>
                                {f === 'crm_status' && v
                                  ? <StatusBadge value={v} />
                                  : f === 'data_source' && v
                                    ? <SourceBadge value={v} />
                                    : empty ? '—' : String(v)}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                    {result.records.length === 0 && (
                      <tr><td colSpan={CRM_FIELDS.length + 1}
                              className="px-4 py-10 text-center text-muted-foreground text-sm">
                        No records were imported.
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {result.records.length > PAGE_SIZE && (
                <Pagination page={rPage} totalPages={rTotal} total={result.records.length} onChange={setRPage} />
              )}
            </TabsContent>

            {/* Skipped records */}
            <TabsContent value="skipped" className="m-0">
              <div className="relative max-h-[60vh] overflow-auto">
                <table className="w-full text-sm border-collapse">
                  <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm">
                    <tr>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide border-b border-border">#</th>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide border-b border-border">Reason</th>
                      <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide border-b border-border">Original row</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sRows.map((s, i) => {
                      const absIdx = (sPage - 1) * PAGE_SIZE + i
                      return (
                        <tr key={absIdx}
                            className={`border-b border-border transition-colors hover:bg-rose-50/50
                                        dark:hover:bg-rose-950/30 ${i % 2 === 0 ? 'bg-background' : 'bg-muted/15'}`}>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums">{absIdx + 1}</td>
                          <td className="px-3 py-2">
                            <Badge variant="secondary" className="bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400 text-xs">
                              {s.reason}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-muted-foreground max-w-[600px] truncate"
                              title={JSON.stringify(s.raw)}>
                            {JSON.stringify(s.raw)}
                          </td>
                        </tr>
                      )
                    })}
                    {result.skipped.length === 0 && (
                      <tr><td colSpan={3} className="px-4 py-10 text-center text-sm">
                        <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-2 animate-bounce-in" />
                        <span className="text-muted-foreground">Nothing skipped — all rows imported cleanly!</span>
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {result.skipped.length > PAGE_SIZE && (
                <Pagination page={sPage} totalPages={sTotal} total={result.skipped.length} onChange={setSPage} />
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, tone, icon }) {
  const tones = {
    slate:   'from-slate-100  to-slate-50   text-slate-800   dark:from-slate-800  dark:to-slate-900  dark:text-slate-200  border-slate-200  dark:border-slate-700',
    emerald: 'from-emerald-100 to-emerald-50 text-emerald-800 dark:from-emerald-900/40 dark:to-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    rose:    'from-rose-100   to-rose-50    text-rose-800    dark:from-rose-900/40 dark:to-rose-950/40   dark:text-rose-300   border-rose-200   dark:border-rose-800',
    indigo:  'from-indigo-100 to-indigo-50  text-indigo-800  dark:from-indigo-900/40 dark:to-indigo-950/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  }
  return (
    <div className={`rounded-xl border bg-gradient-to-br ${tones[tone]} p-4 hover:shadow-md transition-all duration-200`}>
      <div className="text-xs uppercase tracking-wide font-medium opacity-80 flex items-center gap-1.5 mb-2">
        {icon}{label}
      </div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
    </div>
  )
}

// ─── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ value }) {
  const map = {
    GOOD_LEAD_FOLLOW_UP: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400',
    DID_NOT_CONNECT:     'bg-amber-100   text-amber-700   dark:bg-amber-900/40   dark:text-amber-400',
    BAD_LEAD:            'bg-rose-100    text-rose-700    dark:bg-rose-900/40    dark:text-rose-400',
    SALE_DONE:           'bg-indigo-100  text-indigo-700  dark:bg-indigo-900/40  dark:text-indigo-400',
  }
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap
                      ${map[value] || 'bg-muted text-muted-foreground'}`}>
      {value}
    </span>
  )
}

// ─── Source badge ─────────────────────────────────────────────────────────────

function SourceBadge({ value }) {
  return (
    <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium
                     bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-400 whitespace-nowrap">
      {value}
    </span>
  )
}
