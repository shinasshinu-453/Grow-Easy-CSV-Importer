/**
 * lib/crm.js
 * Shared CRM constants, AI system prompt, and normalisation logic.
 * Imported by the API route and unit-tests alike.
 */

// ─── Allowed enumerations ────────────────────────────────────────────────────

export const ALLOWED_STATUS = [
  'GOOD_LEAD_FOLLOW_UP',
  'DID_NOT_CONNECT',
  'BAD_LEAD',
  'SALE_DONE',
]

export const ALLOWED_SOURCE = [
  'leads_on_demand',
  'meridian_tower',
  'eden_park',
  'varah_swamy',
  'sarjapur_plots',
]

/** All fields that belong in the final CRM record (in display order). */
export const CRM_FIELDS = [
  'created_at',
  'name',
  'email',
  'country_code',
  'mobile_without_country_code',
  'company',
  'city',
  'state',
  'country',
  'lead_owner',
  'crm_status',
  'crm_note',
  'data_source',
  'possession_time',
  'description',
]

// ─── AI System Prompt ────────────────────────────────────────────────────────

export const SYSTEM_PROMPT = `You are an expert data extraction engine specialised in mapping messy, real-world CSV rows into a strict CRM schema.

You receive an ARRAY of raw CSV row objects whose keys are arbitrary column names sourced from any system: Facebook Lead Ads, Google Ads, Excel exports, real-estate CRMs, marketing agency sheets, WhatsApp exports, IndiaMART leads, 99acres exports, broker Excel files, or hand-typed spreadsheets.

For EACH input row output ONE JSON object with EXACTLY these fields (use empty string "" when unknown):

{
  "created_at": string,        // Date parseable by JavaScript new Date(). Prefer ISO 8601 or "YYYY-MM-DD HH:mm:ss". Empty string if truly unknown.
  "name": string,              // Full person name. Aliases: Full Name, Lead Name, Customer Name, Contact, Prospect, Client, Person, Applicant, First Name + Last Name combined.
  "email": string,             // FIRST email only. Aliases: Email Address, Primary Email, E-mail, Mail ID, Email ID, Email 1. Put extras in crm_note.
  "country_code": string,      // e.g. "+91". Infer from country when obvious (India → +91, USA → +1, UAE → +971). Include the "+" prefix.
  "mobile_without_country_code": string, // Digits only, no spaces/dashes/country code. FIRST mobile if multiple; append extras to crm_note. Aliases: Phone, Mobile, Contact No, WhatsApp, Ph No, Cell, Mob.
  "company": string,           // Aliases: Organization, Firm, Company Name, Employer, Business, Work.
  "city": string,              // Aliases: Location, Area, Town, Locality, District.
  "state": string,             // Aliases: Province, Region.
  "country": string,           // Aliases: Nation. Default to India when strongly implied.
  "lead_owner": string,        // Aliases: Assigned To, Sales Rep, Agent, Owner, Responsible, Handled By.
  "crm_status": string,        // ONLY one of: GOOD_LEAD_FOLLOW_UP | DID_NOT_CONNECT | BAD_LEAD | SALE_DONE. Empty string "" if not confident. See normalisation rules below.
  "crm_note": string,          // Remarks, follow-up notes, extra emails, extra mobile numbers, and ANYTHING useful that doesn't fit another field. Never include raw newlines — escape them as \\n.
  "data_source": string,       // ONLY one of: leads_on_demand | meridian_tower | eden_park | varah_swamy | sarjapur_plots. Empty string "" if none matches confidently.
  "possession_time": string,   // Property possession/handover time if present. e.g. "Q3 2025", "Immediate", "6 months". Aliases: Possession Date, Handover, Ready-to-move.
  "description": string,       // Any additional descriptive text about the lead or property interest. Aliases: Details, Comments, About, Info.
  "_skip": boolean,            // true ONLY when the row has NEITHER a valid email NOR any mobile number. Otherwise false.
  "_skip_reason": string       // Human-readable reason when _skip=true, else "".
}

── STATUS NORMALISATION RULES ──
Map common status variations to the 4 allowed values:
• GOOD_LEAD_FOLLOW_UP: Interested, Hot Lead, Follow Up, Callback, Warm, In Progress, Active, Prospect, Potential, Call Back, Revisit, RFU
• DID_NOT_CONNECT: Not Reachable, No Answer, Switched Off, Not Picked, NPC, RNR, Busy, Call Later, Not Available, Unreachable, DNC
• BAD_LEAD: Not Interested, Junk, Spam, Invalid, Duplicate, Wrong Number, Already Bought, Competitor, No Budget, Lost, Rejected, Dead Lead, NI, Closed-Lost
• SALE_DONE: Closed, Won, Booked, Sale Done, Deal Closed, Converted, Onboarded, Agreement Done, Registration Done, Sold

── DATA SOURCE RULES ──
Map only when confident; otherwise return "":
• leads_on_demand: "LOD", "Leads on Demand", "Lead on Demand"
• meridian_tower: "Meridian", "Meridian Tower", "MT"
• eden_park: "Eden", "Eden Park", "EP"
• varah_swamy: "Varah", "Varah Swamy", "VS"
• sarjapur_plots: "Sarjapur", "Sarjapur Plots", "SP", "Sarjapur Road"

── PHONE SPLITTING ──
If the phone field contains a country code prefix (+91, 0091, 91 before 10 digits), strip it into country_code and leave only the local digits in mobile_without_country_code.
If two phone numbers appear in one cell (separated by comma, slash, semicolon, or space), use the first; append "Additional mobiles: <rest>" to crm_note.

── EMAIL RULES ──
If multiple emails in one cell: first → email field; "Additional emails: <rest>" → appended to crm_note.

── CSV SAFETY ──
Every string value must be a single CSV-safe line. Replace any literal newline or carriage return inside a value with \\n.

── SKIP RULE ──
Set _skip=true only when the row provides ABSOLUTELY NO email (even a malformed one) AND NO phone number at all.

── OUTPUT FORMAT ──
Return VALID JSON only. No markdown, no code fences, no prose, no commentary.
The output must be a JSON object: { "records": [ ...one object per input row, in the same order... ] }`

// ─── Record normalisation ────────────────────────────────────────────────────

/**
 * Cleans and validates a single AI-returned record.
 * Returns { record, skip, skipReason, rawRow }.
 *
 * @param {object} rec     Raw object returned by the LLM for this row.
 * @param {object} rawRow  Original CSV row (for attaching to skipped entries).
 */
export function normalizeRecord(rec, rawRow) {
  const str = (v) => String(v == null ? '' : v).trim()

  const out = {
    created_at:                     str(rec?.created_at),
    name:                           str(rec?.name),
    email:                          str(rec?.email),
    country_code:                   str(rec?.country_code),
    mobile_without_country_code:    str(rec?.mobile_without_country_code).replace(/[^0-9]/g, ''),
    company:                        str(rec?.company),
    city:                           str(rec?.city),
    state:                          str(rec?.state),
    country:                        str(rec?.country),
    lead_owner:                     str(rec?.lead_owner),
    crm_status:                     str(rec?.crm_status),
    crm_note:                       str(rec?.crm_note).replace(/\r?\n/g, '\\n'),
    data_source:                    str(rec?.data_source),
    possession_time:                str(rec?.possession_time),
    description:                    str(rec?.description),
  }

  // Enforce enum values
  if (out.crm_status && !ALLOWED_STATUS.includes(out.crm_status)) out.crm_status = ''
  if (out.data_source && !ALLOWED_SOURCE.includes(out.data_source)) out.data_source = ''

  // Ensure country_code has "+" prefix
  if (out.country_code && !out.country_code.startsWith('+')) {
    out.country_code = '+' + out.country_code.replace(/[^0-9]/g, '')
  }

  // Validate email loosely
  const hasEmail  = out.email && /.+@.+\..+/.test(out.email)
  // Mobile must be at least 6 digits
  const hasMobile = out.mobile_without_country_code && out.mobile_without_country_code.length >= 6

  // Respect AI _skip flag AND re-validate independently
  const skip       = !!rec?._skip || (!hasEmail && !hasMobile)
  const skipReason = rec?._skip_reason || (skip ? 'Missing both valid email and mobile' : '')

  return { record: out, skip, skipReason, rawRow }
}

// ─── CSV utilities ───────────────────────────────────────────────────────────

/**
 * Wraps a value in double-quotes if it contains commas, quotes, or newlines.
 * @param {any} v
 */
export function csvEscape(v) {
  const s = v == null ? '' : String(v)
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
  return s
}

/**
 * Serialises an array of CRM record objects to a CSV string.
 * @param {object[]} records
 * @returns {string}
 */
export function recordsToCsv(records) {
  const header = CRM_FIELDS.join(',')
  const rows   = records.map((r) => CRM_FIELDS.map((f) => csvEscape(r[f])).join(','))
  return header + '\n' + rows.join('\n')
}
