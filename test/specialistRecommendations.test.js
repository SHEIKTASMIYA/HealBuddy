import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getSpecialistRecommendation,
  extractCareCategoryFromSymptom,
} from '../src/lib/specialistRecommendations.js'
import { SAFETY_STATES } from '../src/components/symptoms/SafetyScreening.js'

test('Specialist Recommendations Test Suite', async (t) => {
  await t.test('1. Materially different symptom inputs map to distinct appropriate specialties', () => {
    const soreThroatRec = getSpecialistRecommendation({ symptomId: 'sore_throat' })
    assert.match(soreThroatRec.category, /ENT/i, 'Sore throat should recommend ENT Specialist')

    const coughRec = getSpecialistRecommendation({ symptomId: 'cough' })
    assert.match(coughRec.category, /Pulmonologist/i, 'Cough should recommend Pulmonologist')

    const nervePainRec = getSpecialistRecommendation({ symptomId: 'nerve_like_pain' })
    assert.match(nervePainRec.category, /Neurologist/i, 'Nerve pain should recommend Neurologist')

    const jointPainRec = getSpecialistRecommendation({ symptomId: 'joint_pain' })
    assert.match(jointPainRec.category, /Rheumatologist|Orthopedic/i, 'Joint pain should recommend Rheumatologist or Orthopedist')

    const diarrheaRec = getSpecialistRecommendation({ symptomId: 'diarrhea' })
    assert.match(diarrheaRec.category, /Gastroenterologist/i, 'Diarrhea should recommend Gastroenterologist')

    const legPainRec = getSpecialistRecommendation({ symptomId: 'leg_pain' })
    assert.match(legPainRec.category, /Orthopedic|Musculoskeletal/i, 'Leg pain should recommend Orthopedic specialist')

    // Confirm that not all symptoms map to the same category
    const categories = new Set([
      soreThroatRec.category,
      coughRec.category,
      nervePainRec.category,
      jointPainRec.category,
      diarrheaRec.category,
    ])
    assert.ok(categories.size >= 4, 'Distinct symptoms must produce distinct specialty categories')
  })

  await t.test('2. Symptoms with legitimate medical overlaps appropriately share a specialty', () => {
    const diarrheaRec = getSpecialistRecommendation({ symptomId: 'diarrhea' })
    const constipationRec = getSpecialistRecommendation({ symptomId: 'constipation' })
    assert.equal(
      diarrheaRec.category,
      constipationRec.category,
      'Diarrhea and constipation legitimately share Gastroenterologist category'
    )

    const feverRec = getSpecialistRecommendation({ symptomId: 'fever' })
    const coldRec = getSpecialistRecommendation({ symptomId: 'cold_flu_like' })
    assert.match(feverRec.category, /General Physician/i)
    assert.match(coldRec.category, /General Physician/i)
  })

  await t.test('3. Emergency screening takes absolute precedence over specialist exploration', () => {
    // Even if the symptom is a throat or joint issue, URGENT safety state overrides specialist
    const urgentThroat = getSpecialistRecommendation({
      symptomId: 'sore_throat',
      safetyResult: {
        state: SAFETY_STATES.URGENT,
        reasons: ['Breathing difficulty reported along with severe swelling'],
      },
    })

    assert.equal(urgentThroat.isUrgent, true)
    assert.match(urgentThroat.category, /Emergency/i, 'Emergency state must return Emergency Care')
    assert.match(urgentThroat.note, /112|emergency/i, 'Note must direct to emergency services without delay')
  })

  await t.test('4. Caution state preserves specialty but adds timely evaluation guidance', () => {
    const cautionJoint = getSpecialistRecommendation({
      symptomId: 'joint_pain',
      safetyResult: {
        state: SAFETY_STATES.CAUTION,
        reasons: ['Inability to bear weight'],
      },
    })

    assert.equal(cautionJoint.isUrgent, false)
    assert.match(cautionJoint.category, /Rheumatologist|Orthopedic/i)
    assert.match(cautionJoint.note, /closely|timely/i, 'Caution note must include monitoring/timely advice')
  })

  await t.test('5. Missing, uncertain, or custom symptoms safely default to General Physician / Primary Care', () => {
    const nullSymptom = getSpecialistRecommendation({})
    assert.equal(nullSymptom.category, 'General Physician / Primary Care')

    const unknownSymptom = getSpecialistRecommendation({ symptomId: 'something_else', symptomName: 'Unusual dizziness' })
    assert.equal(unknownSymptom.category, 'General Physician / Primary Care')
    assert.match(unknownSymptom.note, /comprehensively|primary care/i)
  })

  await t.test('6. extractCareCategoryFromSymptom extracts saved notes or derives dynamically', () => {
    // Historical record with serialized note
    const recordWithNote = {
      symptom_name: 'Cough',
      notes: '[Assessment Details]\nSafety status: NORMAL\nHealthcare professional to consider: Pulmonologist / Chest Physician',
    }
    assert.equal(
      extractCareCategoryFromSymptom(recordWithNote),
      'Pulmonologist / Chest Physician'
    )

    // Historical record without note (dynamically derived)
    const recordWithoutNote = {
      symptom_name: 'Sore throat',
      notes: 'User had mild discomfort',
    }
    assert.match(
      extractCareCategoryFromSymptom(recordWithoutNote),
      /ENT/i
    )

    // Urgent historical record
    const urgentRecord = {
      symptom_name: 'Leg pain',
      notes: 'Safety status: URGENT',
    }
    assert.match(
      extractCareCategoryFromSymptom(urgentRecord),
      /Emergency/i
    )
  })
})
