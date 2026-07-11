/**
 * tests/normalizeRecord.test.js
 *
 * Unit tests for the normalizeRecord function from lib/crm.js.
 * Run with: node --experimental-vm-modules node_modules/.bin/jest tests/normalizeRecord.test.js
 */

import { normalizeRecord, ALLOWED_STATUS, ALLOWED_SOURCE } from '../lib/crm.js'

// ─── Basic field normalisation ────────────────────────────────────────────────

describe('normalizeRecord — basic field normalisation', () => {
  const validRec = {
    created_at: '2026-05-13 14:20:48',
    name:       'John Doe',
    email:      'john.doe@example.com',
    country_code: '91',
    mobile_without_country_code: '9876543210',
    company:   'GrowEasy',
    city:      'Mumbai',
    state:     'Maharashtra',
    country:   'India',
    lead_owner: 'test@gmail.com',
    crm_status: 'GOOD_LEAD_FOLLOW_UP',
    crm_note:  'Follow up on Monday',
    data_source: 'meridian_tower',
    possession_time: 'Q4 2026',
    description: 'Premium 2BHK',
    _skip: false,
    _skip_reason: '',
  }

  it('returns a record with all CRM fields present', () => {
    const { record } = normalizeRecord(validRec, {})
    const expectedKeys = [
      'created_at', 'name', 'email', 'country_code', 'mobile_without_country_code',
      'company', 'city', 'state', 'country', 'lead_owner', 'crm_status',
      'crm_note', 'data_source', 'possession_time', 'description',
    ]
    for (const key of expectedKeys) {
      expect(record).toHaveProperty(key)
    }
  })

  it('does NOT skip a valid record', () => {
    const { skip } = normalizeRecord(validRec, {})
    expect(skip).toBe(false)
  })

  it('prefixes country_code with + when missing', () => {
    const { record } = normalizeRecord({ ...validRec, country_code: '91' }, {})
    expect(record.country_code).toBe('+91')
  })

  it('preserves + prefix on country_code', () => {
    const { record } = normalizeRecord({ ...validRec, country_code: '+91' }, {})
    expect(record.country_code).toBe('+91')
  })

  it('strips non-digits from mobile_without_country_code', () => {
    const { record } = normalizeRecord({ ...validRec, mobile_without_country_code: '98765-43210' }, {})
    expect(record.mobile_without_country_code).toBe('9876543210')
  })

  it('trims whitespace from string fields', () => {
    const { record } = normalizeRecord({ ...validRec, name: '  John Doe  ', city: '\t Mumbai \n' }, {})
    expect(record.name).toBe('John Doe')
    expect(record.city).toBe('Mumbai')
  })

  it('replaces literal newlines in crm_note with \\n', () => {
    const { record } = normalizeRecord({ ...validRec, crm_note: 'Line1\nLine2\r\nLine3' }, {})
    expect(record.crm_note).toBe('Line1\\nLine2\\nLine3')
  })
})

// ─── crm_status enforcement ───────────────────────────────────────────────────

describe('normalizeRecord — crm_status enforcement', () => {
  const base = { email: 'x@x.com', mobile_without_country_code: '1234567890' }

  it.each(ALLOWED_STATUS)('keeps allowed status: %s', (status) => {
    const { record } = normalizeRecord({ ...base, crm_status: status }, {})
    expect(record.crm_status).toBe(status)
  })

  it('blanks out an invalid crm_status', () => {
    const { record } = normalizeRecord({ ...base, crm_status: 'INVALID_STATUS' }, {})
    expect(record.crm_status).toBe('')
  })

  it('blanks out empty crm_status', () => {
    const { record } = normalizeRecord({ ...base, crm_status: '' }, {})
    expect(record.crm_status).toBe('')
  })
})

// ─── data_source enforcement ──────────────────────────────────────────────────

describe('normalizeRecord — data_source enforcement', () => {
  const base = { email: 'x@x.com', mobile_without_country_code: '1234567890' }

  it.each(ALLOWED_SOURCE)('keeps allowed data_source: %s', (source) => {
    const { record } = normalizeRecord({ ...base, data_source: source }, {})
    expect(record.data_source).toBe(source)
  })

  it('blanks out an invalid data_source', () => {
    const { record } = normalizeRecord({ ...base, data_source: 'facebook_ads' }, {})
    expect(record.data_source).toBe('')
  })
})

// ─── Skip logic ───────────────────────────────────────────────────────────────

describe('normalizeRecord — skip logic', () => {
  it('skips when AI says _skip=true', () => {
    const { skip, skipReason } = normalizeRecord({ _skip: true, _skip_reason: 'AI said skip' }, {})
    expect(skip).toBe(true)
    expect(skipReason).toContain('AI said skip')
  })

  it('skips when both email and mobile are missing', () => {
    const { skip, skipReason } = normalizeRecord({ name: 'Ghost', email: '', mobile_without_country_code: '' }, {})
    expect(skip).toBe(true)
    expect(skipReason).toMatch(/missing/i)
  })

  it('does NOT skip when only email is present', () => {
    const { skip } = normalizeRecord({ email: 'user@domain.com' }, {})
    expect(skip).toBe(false)
  })

  it('does NOT skip when only mobile is present (≥6 digits)', () => {
    const { skip } = normalizeRecord({ mobile_without_country_code: '123456' }, {})
    expect(skip).toBe(false)
  })

  it('skips when mobile is too short (< 6 digits)', () => {
    const { skip } = normalizeRecord({ mobile_without_country_code: '12345', email: '' }, {})
    expect(skip).toBe(true)
  })

  it('skips when email is malformed and mobile missing', () => {
    const { skip } = normalizeRecord({ email: 'not-an-email', mobile_without_country_code: '' }, {})
    expect(skip).toBe(true)
  })

  it('attaches rawRow to skip output', () => {
    const raw = { col1: 'data' }
    const { rawRow } = normalizeRecord({ _skip: true }, raw)
    expect(rawRow).toEqual(raw)
  })
})

// ─── Null/undefined safety ────────────────────────────────────────────────────

describe('normalizeRecord — null/undefined safety', () => {
  it('handles a completely empty object without throwing', () => {
    expect(() => normalizeRecord({}, {})).not.toThrow()
  })

  it('handles null rec without throwing', () => {
    expect(() => normalizeRecord(null, {})).not.toThrow()
  })

  it('returns empty strings for undefined fields', () => {
    const { record } = normalizeRecord({ email: 'x@x.com', mobile_without_country_code: '1234567' }, {})
    expect(record.name).toBe('')
    expect(record.company).toBe('')
    expect(record.city).toBe('')
  })
})
