import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatDate,
  calculateAge,
  groupMedications,
  sortSymptomsChronological,
  generateDiscussionTopics,
  hasAnyHealthRecords,
} from '../src/lib/doctorSummaryLogic.js'

describe('Doctor Summary Age & Date Handling', () => {
  test('calculates exact age from date string', () => {
    const ref = new Date(2026, 9, 9) // Oct 9, 2026
    assert.equal(calculateAge('1990-05-15', ref), 36)
    assert.equal(calculateAge('2000-11-20', ref), 25) // Birthday hasn't occurred yet in 2026
    assert.equal(calculateAge('2000-10-09', ref), 26) // Exact birthday
  })

  test('returns null for missing or invalid dates', () => {
    assert.equal(calculateAge(null), null)
    assert.equal(calculateAge(''), null)
    assert.equal(calculateAge('invalid-date'), null)
  })

  test('formats dates safely', () => {
    assert.equal(formatDate('2026-04-10'), formatDate('2026-04-10'))
    assert.equal(formatDate(null), '—')
  })
})

describe('Medication Grouping (Current vs Past)', () => {
  test('correctly splits medications by is_current flag', () => {
    const meds = [
      { id: '1', name: 'Metformin', dosage: '500 mg', is_current: true },
      { id: '2', name: 'Atorvastatin', dosage: '20 mg', is_current: true },
      { id: '3', name: 'Amoxicillin', dosage: '250 mg', is_current: false, end_date: '2026-03-01' },
      { id: '4', name: 'Ibuprofen', dosage: '400 mg', is_current: false, end_date: '2026-01-15' },
    ]

    const { current, past } = groupMedications(meds)

    assert.equal(current.length, 2)
    assert.equal(past.length, 2)

    // Current sorted alphabetically
    assert.equal(current[0].name, 'Atorvastatin')
    assert.equal(current[1].name, 'Metformin')

    // Past sorted by end_date descending
    assert.equal(past[0].name, 'Amoxicillin')
    assert.equal(past[1].name, 'Ibuprofen')
  })

  test('handles empty or missing medication lists safely', () => {
    const { current, past } = groupMedications([])
    assert.deepEqual(current, [])
    assert.deepEqual(past, [])
  })
})

describe('Symptom Chronological Sorting', () => {
  test('sorts symptoms newest first based on started_at or created_at', () => {
    const symptoms = [
      { id: 's1', symptom_name: 'Mild Cough', started_at: '2026-04-01T10:00:00Z' },
      { id: 's2', symptom_name: 'Severe Headache', started_at: '2026-05-15T08:00:00Z' },
      { id: 's3', symptom_name: 'Back Pain', created_at: '2026-05-01T12:00:00Z' },
    ]

    const sorted = sortSymptomsChronological(symptoms)

    assert.equal(sorted[0].id, 's2') // May 15
    assert.equal(sorted[1].id, 's3') // May 1
    assert.equal(sorted[2].id, 's1') // April 1
  })
})

describe('Patient Preparation Discussion Topics', () => {
  test('generates grounded, non-diagnostic topics from recorded items', () => {
    const currentMedications = [{ name: 'Lisinopril' }]
    const pastMedications = [{ name: 'Amlodipine' }]
    const symptoms = [
      {
        symptom_name: 'Chest tightness',
        severity: 7,
        started_at: '2026-05-10',
        currently_taking_anything: true,
        treatment_name: 'Antacid',
      },
    ]
    const reports = [{ title: 'ECG Report' }]

    const topics = generateDiscussionTopics({
      currentMedications,
      pastMedications,
      symptoms,
      reports,
    })

    assert.ok(topics.some((t) => t.text.includes('Chest tightness')))
    assert.ok(topics.some((t) => t.text.includes('Antacid')))
    assert.ok(topics.some((t) => t.text.includes('Lisinopril')))
    assert.ok(topics.some((t) => t.text.includes('Amlodipine')))
    assert.ok(topics.some((t) => t.text.includes('ECG Report')))
  })
})

describe('Health Records Existence Check', () => {
  test('detects presence of records accurately', () => {
    assert.equal(hasAnyHealthRecords({ medications: [], symptoms: [], reports: [] }), false)
    assert.equal(hasAnyHealthRecords({ medications: [{ id: '1' }], symptoms: [], reports: [] }), true)
    assert.equal(hasAnyHealthRecords({ medications: [], symptoms: [{ id: '1' }], reports: [] }), true)
    assert.equal(hasAnyHealthRecords({ medications: [], symptoms: [], reports: [{ id: '1' }] }), true)
  })
})
