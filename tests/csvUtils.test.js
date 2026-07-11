/**
 * tests/csvUtils.test.js
 *
 * Unit tests for CSV utility functions from lib/crm.js.
 */

import { csvEscape, recordsToCsv, CRM_FIELDS } from '../lib/crm.js'

// ─── csvEscape ────────────────────────────────────────────────────────────────

describe('csvEscape', () => {
  it('returns value as-is when no special characters', () => {
    expect(csvEscape('hello world')).toBe('hello world')
  })

  it('wraps value in double quotes when it contains a comma', () => {
    expect(csvEscape('hello, world')).toBe('"hello, world"')
  })

  it('wraps value in double quotes when it contains a double-quote, and escapes the quote', () => {
    expect(csvEscape('say "hello"')).toBe('"say ""hello"""')
  })

  it('wraps value in double quotes when it contains a newline', () => {
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"')
  })

  it('returns empty string for null', () => {
    expect(csvEscape(null)).toBe('')
  })

  it('returns empty string for undefined', () => {
    expect(csvEscape(undefined)).toBe('')
  })

  it('converts numbers to strings correctly', () => {
    expect(csvEscape(9876543210)).toBe('9876543210')
  })

  it('converts boolean false to string "false"', () => {
    expect(csvEscape(false)).toBe('false')
  })

  it('handles an empty string', () => {
    expect(csvEscape('')).toBe('')
  })
})

// ─── recordsToCsv ─────────────────────────────────────────────────────────────

describe('recordsToCsv', () => {
  const sampleRecord = {
    created_at:                    '2026-05-13 14:20:48',
    name:                          'John Doe',
    email:                         'john.doe@example.com',
    country_code:                  '+91',
    mobile_without_country_code:   '9876543210',
    company:                       'GrowEasy',
    city:                          'Mumbai',
    state:                         'Maharashtra',
    country:                       'India',
    lead_owner:                    'test@gmail.com',
    crm_status:                    'GOOD_LEAD_FOLLOW_UP',
    crm_note:                      'Client is asking to reschedule demo',
    data_source:                   '',
    possession_time:               '',
    description:                   '',
  }

  it('produces a header row as the first line', () => {
    const csv = recordsToCsv([sampleRecord])
    const firstLine = csv.split('\n')[0]
    expect(firstLine).toBe(CRM_FIELDS.join(','))
  })

  it('produces exactly one data row for one record', () => {
    const csv = recordsToCsv([sampleRecord])
    const lines = csv.split('\n').filter(Boolean)
    expect(lines).toHaveLength(2) // header + 1 data row
  })

  it('produces the correct number of data rows for multiple records', () => {
    const csv = recordsToCsv([sampleRecord, sampleRecord, sampleRecord])
    const lines = csv.split('\n').filter(Boolean)
    expect(lines).toHaveLength(4) // header + 3 rows
  })

  it('wraps crm_note in quotes when it contains a comma', () => {
    const rec = { ...sampleRecord, crm_note: 'note with, comma' }
    const csv = recordsToCsv([rec])
    const dataLine = csv.split('\n')[1]
    expect(dataLine).toContain('"note with, comma"')
  })

  it('returns just the header for an empty records array', () => {
    const csv = recordsToCsv([])
    const lines = csv.split('\n').filter(Boolean)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toBe(CRM_FIELDS.join(','))
  })

  it('uses the exact CRM_FIELDS order in the header', () => {
    const csv = recordsToCsv([])
    expect(csv.startsWith(CRM_FIELDS.join(','))).toBe(true)
  })
})

// ─── CRM_FIELDS constant ──────────────────────────────────────────────────────

describe('CRM_FIELDS', () => {
  it('contains all 15 required CRM fields', () => {
    expect(CRM_FIELDS).toHaveLength(15)
  })

  it('includes required key fields', () => {
    for (const field of ['name', 'email', 'mobile_without_country_code', 'crm_status', 'crm_note']) {
      expect(CRM_FIELDS).toContain(field)
    }
  })
})
