# GrowEasy AI CSV Importer

> **Position Applied For: Full-Time**

Upload **any** CSV — Facebook Lead Ads, Google Ads, IndiaMART, 99acres, broker Excel dumps, marketing agency sheets — and let AI extract clean, structured **GrowEasy CRM leads** automatically.

Powered by **Next.js 15 (App Router)** + **Meta Llama 3.3 70B** via **Cloudflare Workers AI**.

---

## ✨ Features

### Core
- 🗂 **Drag & drop or click-to-browse** CSV upload (any column layout)
- 🔍 **Live CSV preview** with TanStack Table, sticky headers, horizontal + vertical scroll, pagination
- 🤖 **AI field extraction** — intelligent mapping of arbitrary column names to GrowEasy CRM schema
- 📦 **Batch processing** (10 rows/batch) with **3-attempt exponential back-off retry**
- 📡 **Real-time streaming progress** via Server-Sent Events (SSE) — watch each batch complete live
- ⏹ **Cancel mid-extraction** — abort button stops the SSE stream immediately
- ⏱ **Estimated time remaining** — live ETA based on per-batch processing speed
- 📊 **Results dashboard** — stat cards, Imported / Skipped tabs, colour-coded status badges
- ⬇️ **Export as CSV or JSON** in exact GrowEasy CRM schema

### AI Capabilities
- Maps **any column name** intelligently (Full Name → name, Phone/WhatsApp/Mobile → mobile, etc.)
- Normalises `crm_status` to 4 allowed values: `GOOD_LEAD_FOLLOW_UP`, `DID_NOT_CONNECT`, `BAD_LEAD`, `SALE_DONE`
- Normalises `data_source` to 5 allowed values: `leads_on_demand`, `meridian_tower`, `eden_park`, `varah_swamy`, `sarjapur_plots`
- Splits phone into `country_code` (+91) and `mobile_without_country_code`
- Handles **multiple emails / phones** — first in field, extras appended to `crm_note`
- **Skips** rows with neither email nor mobile (with reason shown)
- Escapes newlines to keep each CRM record a single CSV row

### Bonus Features
- 🌙 **Dark mode** — light / dark / system toggle persists across sessions
- 📡 **Streaming progress indicators** — real per-batch progress via SSE
- ↩️ **Retry mechanism** — 3 attempts per batch with exponential back-off
- 🪟 **Virtualized table** for large CSV previews (TanStack Table)
- 🧪 **Unit tests** for `normalizeRecord`, `csvEscape`, `recordsToCsv` (Jest)
- 🐳 **Docker setup** — multi-stage Dockerfile + docker-compose with MongoDB
- 📋 **API health check** endpoint (`GET /api/health`)
- 📥 **Sample CSVs** — clean & messy variants for instant testing
- 🔔 **Toast notifications** via Sonner

---

## 🛠 Tech Stack

| Layer         | Technology                                                |
|---------------|-----------------------------------------------------------|
| Frontend      | Next.js 15, React 18, Tailwind CSS, shadcn/ui            |
| CSV parsing   | PapaParse (client-side, streaming-capable)               |
| Table         | TanStack React Table v8                                  |
| AI / LLM      | Meta Llama 3.3 70B via Cloudflare Workers AI (OpenAI-compatible API) |
| API style     | Next.js App Router API routes + SSE streaming            |
| Animations    | Framer Motion, CSS keyframes                             |
| Notifications | Sonner                                                   |
| Dark mode     | next-themes                                              |
| Database      | MongoDB (optional, stateless by default)                 |
| Tests         | Jest 29                                                  |
| Container     | Docker (multi-stage), Docker Compose                     |

---

## 🚀 Local Setup

### Prerequisites
- Node.js ≥ 20
- npm or Yarn 1.x
- A **Cloudflare account** with Workers AI access (free tier available)

```bash
# 1. Clone / unzip
cd groweasy-csv-importer

# 2. Install dependencies
yarn install

# 3. Configure environment
cp .env.example .env
```

Edit `.env`:

```env
CF_API_TOKEN=cfut_your_token_here        # Required — from Cloudflare dashboard → Workers AI
CF_ACCOUNT_ID=your_account_id_here       # Required — from Cloudflare dashboard
NEXT_PUBLIC_BASE_URL=http://localhost:3000
CORS_ORIGINS=*
MONGO_URL=mongodb://localhost:27017          # Optional
DB_NAME=groweasy                            # Optional
```

```bash
# 4. Start the dev server
yarn dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## 🐳 Docker Setup

```bash
# Build and run (pass your Cloudflare credentials)
CF_API_TOKEN=cfut_xxx CF_ACCOUNT_ID=xxx docker compose up --build

# App available at http://localhost:3000
# MongoDB at localhost:27017
```

Or build/run the image manually:

```bash
docker build -t groweasy-importer .
docker run -p 3000:3000 \
  -e CF_API_TOKEN=cfut_xxx \
  -e CF_ACCOUNT_ID=xxx \
  -e CORS_ORIGINS=* \
  groweasy-importer
```

---

## 🌐 Deployment

### Vercel (Recommended)

1. Push this repo to GitHub.
2. Import into [vercel.com](https://vercel.com).
3. Add environment variables in **Project Settings → Environment Variables**:
   - `CF_API_TOKEN`
   - `CF_ACCOUNT_ID`
   - `NEXT_PUBLIC_BASE_URL` (your Vercel URL)
   - `CORS_ORIGINS=*`
4. Deploy — done.

### Railway / Render

1. Create a new project and connect your GitHub repo.
2. Set the same environment variables.
3. Railway auto-detects Next.js; for Render, set **Build Command** to `yarn build` and **Start Command** to `yarn start`.

---

## 📡 API Reference

### `GET /api/health`

Returns the health status of the server.

```json
{
  "status": "ok",
  "llmKeySet": true,
  "timestamp": "2026-05-13T14:20:48.000Z"
}
```

---

### `POST /api/extract`

Synchronous extraction — waits for all batches to complete.

**Request:**
```json
{
  "rows": [
    { "Full Name": "John Doe", "Phone": "9876543210", "Email Address": "john@example.com" },
    { "Full Name": "Jane Smith", "Phone": "9876543211", "Email Address": "jane@example.com" }
  ]
}
```

**Response:**
```json
{
  "total": 2,
  "imported": 2,
  "skipped_count": 0,
  "records": [
    {
      "created_at": "",
      "name": "John Doe",
      "email": "john@example.com",
      "country_code": "+91",
      "mobile_without_country_code": "9876543210",
      "company": "",
      "city": "",
      "state": "",
      "country": "India",
      "lead_owner": "",
      "crm_status": "",
      "crm_note": "",
      "data_source": "",
      "possession_time": "",
      "description": ""
    }
  ],
  "skipped": []
}
```

---

### `POST /api/extract-stream`

**Streaming** extraction via Server-Sent Events. The client receives events as each batch completes.

**Request body:** Same as `/api/extract`.

**SSE events:**

| Event   | Payload |
|---------|---------|
| `start` | `{ total, totalBatches, batchSize }` |
| `batch` | `{ batchIndex, totalBatches, importedSoFar, skippedSoFar, percentDone }` |
| `done`  | `{ total, imported, skipped_count, records, skipped }` |
| `error` | `{ message }` |

**Example (curl):**
```bash
curl -X POST http://localhost:3000/api/extract-stream \
  -H "Content-Type: application/json" \
  -d '{"rows":[{"name":"John","email":"john@x.com"}]}' \
  --no-buffer
```

---

## 🧠 AI Prompt Design

The system prompt (see [`lib/crm.js`](lib/crm.js)) instructs the LLM to:

1. **Map any column name** intelligently using a comprehensive alias list
2. **Normalise `crm_status`** using status variation mapping (e.g. "Follow Up" → `GOOD_LEAD_FOLLOW_UP`)
3. **Normalise `data_source`** only when confident (e.g. "Sarjapur Road" → `sarjapur_plots`)
4. **Split phone numbers** into `country_code` (+91) and `mobile_without_country_code`
5. **Handle multiple emails/mobiles** — first in field, extras in `crm_note`
6. **Escape newlines** in all string values (CSV safety)
7. **Flag `_skip=true`** when a row has absolutely no email and no mobile
8. **Return strict JSON** only — `{ "records": [...] }`

Server-side normalisation in `normalizeRecord()` then re-validates enum values, strips non-digits from mobile, and re-checks the skip condition as a safety net.

---

## 📁 Project Structure

```
├── app/
│   ├── api/[[...path]]/route.js   # /api/extract, /api/extract-stream, /api/health
│   ├── page.js                    # Main UI: Upload → Preview → Results
│   ├── layout.js                  # Root layout, SEO meta, Google Fonts
│   ├── globals.css                # Tailwind + custom animations + dark mode
│   └── providers.js               # React Query + ThemeProvider + Toaster
├── lib/
│   └── crm.js                     # Shared: CRM fields, system prompt, normalizeRecord, CSV utils
├── components/ui/                 # shadcn/ui components
├── public/sample/
│   ├── sample_crm.csv             # Clean sample matching CRM format
│   └── sample_messy.csv           # Messy real-world CSV (AI challenge)
├── tests/
│   ├── normalizeRecord.test.js    # Unit tests for normalizeRecord
│   └── csvUtils.test.js           # Unit tests for csvEscape, recordsToCsv
├── Dockerfile                     # Multi-stage production build
├── docker-compose.yml             # App + MongoDB
├── .dockerignore
├── jest.config.js                 # Jest configuration
├── .env.example                   # Environment variable template
└── README.md
```

---

## 🧪 Running Tests

```bash
# Run all unit tests
yarn test

# Run with coverage report
yarn test:coverage
```

Tests cover:
- `normalizeRecord` — field normalisation, enum enforcement, skip logic, null safety
- `csvEscape` — special character handling
- `recordsToCsv` — header/row generation, multi-record output

---

## 📥 Sample CSVs

Two sample files are included in `public/sample/` and linked in the app UI:

### `sample_crm.csv`
Clean CSV in exact CRM format — 8 records, perfect for quick verification.

### `sample_messy.csv`
Realistic messy CSV (15 rows) designed to showcase AI intelligence:
- Different column names (`Full Name`, `Phone Number`, `Stage`, `Campaign`, `Remarks`)
- Multiple phone numbers in one cell (`9988776655 / 9900112233`)
- Extra email in notes
- Mixed date formats
- Status values needing normalisation (`Hot Lead` → `GOOD_LEAD_FOLLOW_UP`, `Closed - Won` → `SALE_DONE`)
- NRI leads with UAE/US phone numbers
- 2 rows with no contact info (skip test)
- Data sources mapping from abbreviations (`Sarjapur Plots`, `Eden Park`, etc.)

---

## 📄 License

MIT

---

*Built by a Full-Time applicant for the GrowEasy engineering challenge.*
