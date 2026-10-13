import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatDate,
  formatRelativeStarted,
  getMedicationSortTimestamp,
  normalizeTimelineItems,
  filterTimelineItems,
  parseSymptomDetails,
} from '../src/lib/healthHistoryLogic.js'

describe('Medication History Date Handling & Sorting', () => {
  test('formats YYYY-MM-DD date-only strings accurately without day shift', () => {
    const formatted = formatDate('2026-05-15')
    assert.match(formatted, /May 15, 2026|15 May 2026|5\/15\/2026/)
  })

  test('formats ISO timestamps accurately', () => {
    const formatted = formatDate('2026-10-09T14:30:00Z')
    assert.ok(formatted !== '—')
    assert.match(formatted, /2026/)
  })

  test('returns placeholder for missing or null dates without inventing dates', () => {
    assert.equal(formatDate(null), '—')
    assert.equal(formatDate(undefined), '—')
    assert.equal(formatDate(''), '—')
  })

  test('calculates sort timestamp prioritizing start_date over created_at', () => {
    const med = {
      id: 'med-1',
      name: 'Amoxicillin',
      start_date: '2026-04-10',
      created_at: '2026-04-12T10:00:00Z',
    }
    const ts = getMedicationSortTimestamp(med)
    const expected = new Date(2026, 3, 10).getTime()
    assert.equal(ts, expected)
  })

  test('falls back to created_at when start_date is absent', () => {
    const med = {
      id: 'med-2',
      name: 'Vitamin D',
      start_date: null,
      created_at: '2026-04-12T10:00:00Z',
    }
    const ts = getMedicationSortTimestamp(med)
    assert.equal(ts, new Date('2026-04-12T10:00:00Z').getTime())
  })

  test('returns 0 when neither start_date nor created_at is present without crashing', () => {
    const med = {
      id: 'med-3',
      name: 'Iron supplement',
      start_date: null,
      created_at: null,
    }
    const ts = getMedicationSortTimestamp(med)
    assert.equal(ts, 0)
  })
})

describe('Unified Health History Timeline Normalization', () => {
  test('combines symptoms, reports, and medications into a unified chronological array sorted newest first', () => {
    const symptoms = [
      {
        id: 'sym-1',
        symptom_name: 'Headache',
        created_at: '2026-05-01T10:00:00Z',
      },
    ]
    const reports = [
      {
        id: 'rep-1',
        title: 'Blood Test CBC',
        file_path: 'user-1/cbc.pdf',
        file_type: 'application/pdf',
        uploaded_at: '2026-05-10T12:00:00Z',
      },
    ]
    const medications = [
      {
        id: 'med-1',
        name: 'Metformin',
        dosage: '500 mg',
        is_current: true,
        start_date: '2026-05-15',
        created_at: '2026-05-15T08:00:00Z',
      },
      {
        id: 'med-old',
        name: 'Paracetamol',
        dosage: '650 mg',
        is_current: false,
        start_date: '2026-04-01',
        end_date: '2026-04-05',
        created_at: '2026-04-01T08:00:00Z',
      },
    ]

    const timeline = normalizeTimelineItems({ symptoms, reports, medications })

    assert.equal(timeline.length, 4)
    // Newest first order:
    // 1. Metformin (2026-05-15)
    // 2. Blood Test (2026-05-10)
    // 3. Headache (2026-05-01)
    // 4. Paracetamol (2026-04-01)
    assert.equal(timeline[0].type, 'medicine')
    assert.equal(timeline[0].data.name, 'Metformin')

    assert.equal(timeline[1].type, 'report')
    assert.equal(timeline[1].data.title, 'Blood Test CBC')

    assert.equal(timeline[2].type, 'symptom')
    assert.equal(timeline[2].data.symptom_name, 'Headache')

    assert.equal(timeline[3].type, 'medicine')
    assert.equal(timeline[3].data.name, 'Paracetamol')
  })

  test('handles empty collections safely', () => {
    const timeline = normalizeTimelineItems({ symptoms: [], reports: [], medications: [] })
    assert.deepEqual(timeline, [])

    const timelineNull = normalizeTimelineItems()
    assert.deepEqual(timelineNull, [])
  })
})

describe('Timeline Filtering', () => {
  const items = [
    { id: 'sym-1', type: 'symptom' },
    { id: 'rep-1', type: 'report' },
    { id: 'med-1', type: 'medicine' },
    { id: 'med-2', type: 'medicine' },
  ]

  test('filters for all items', () => {
    const res = filterTimelineItems(items, 'all')
    assert.equal(res.length, 4)
  })

  test('filters for symptoms only', () => {
    const res = filterTimelineItems(items, 'symptoms')
    assert.equal(res.length, 1)
    assert.equal(res[0].id, 'sym-1')
  })

  test('filters for reports only', () => {
    const res = filterTimelineItems(items, 'reports')
    assert.equal(res.length, 1)
    assert.equal(res[0].id, 'rep-1')
  })

  test('filters for medicines only', () => {
    const res = filterTimelineItems(items, 'medicines')
    assert.equal(res.length, 2)
    assert.equal(res[0].id, 'med-1')
    assert.equal(res[1].id, 'med-2')
  })
})

describe('Symptom Details Parser Integrity', () => {
  test('correctly parses structured assessment details without dropping safety status', () => {
    const parsed = parseSymptomDetails({
      safety_state: 'CAUTION',
      notes: 'Feeling dizzy\n[Assessment Details]\nBody part: Head\nOnset: Sudden',
    })
    assert.equal(parsed.safetyState, 'CAUTION')
    assert.equal(parsed.userNotes, 'Feeling dizzy')
    assert.equal(parsed.assessmentFields.length, 2)
    assert.equal(parsed.assessmentFields[0].label, 'Body part')
    assert.equal(parsed.assessmentFields[0].value, 'Head')
  })
})
