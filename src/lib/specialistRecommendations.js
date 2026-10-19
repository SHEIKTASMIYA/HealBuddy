/**
 * HealBuddy Specialist & Care Recommendations Module
 *
 * NOTE: HealBuddy provides health-information organization and discussion-preparation
 * support. It does NOT diagnose medical conditions, does NOT replace licensed clinical
 * judgment, and does NOT claim clinical validation.
 *
 * This module maps patient-reported symptoms and safety screening states to appropriate
 * categories of healthcare professionals to consider discussing with, ensuring:
 * 1. Emergency safety is paramount: potentially urgent symptoms are never delayed by
 *    routine specialist suggestions.
 * 2. Recommendations are responsive to the actual symptom reported.
 * 3. Legitimate commonalities are respected (e.g. digestive symptoms leading to gastroenterology).
 * 4. Missing, unclassified, or uncertain inputs safely default to primary care / general physician.
 */

import { SAFETY_STATES } from '../components/symptoms/SafetyScreening.js'

/**
 * Healthcare professional category mappings based on recognized clinical domains.
 */
const SPECIALIST_MAPPINGS = {
  // Head & Senses
  sore_throat: {
    category: 'ENT Specialist (Otolaryngologist)',
    note: 'An ENT specialist evaluates persistent throat irritation, tonsil inflammation, and upper airway symptoms. A general physician can also perform initial examinations and rapid tests.',
  },

  // Chest & Breathing
  cough: {
    category: 'Pulmonologist / Chest Physician',
    note: 'A pulmonologist evaluates persistent cough, airway irritation, and respiratory health. A primary care doctor can examine chest sounds and guide initial treatment.',
  },

  // Nerve & Sensation
  nerve_like_pain: {
    category: 'Neurologist / Nerve Specialist',
    note: 'A neurologist evaluates nerve pathways, neuropathic sensations (burning, tingling, electric-like pain), and spinal nerve roots. A primary care doctor can conduct initial neurological checks.',
  },
  weakness: {
    category: 'Neurologist / Physical Medicine Specialist',
    note: 'A neurologist or physical medicine specialist evaluates muscle strength, motor nerve function, and coordination. A general physician can assess for systemic or metabolic causes.',
  },

  // Stomach & Digestion
  diarrhea: {
    category: 'Gastroenterologist / Digestive Health Specialist',
    note: 'A gastroenterologist specializes in digestive conditions, bowel habits, and intestinal recovery. A general physician can evaluate hydration and order routine stool tests.',
  },
  constipation: {
    category: 'Gastroenterologist / Digestive Health Specialist',
    note: 'A gastroenterologist or primary care physician evaluates digestive motility, dietary considerations, and abdominal comfort.',
  },

  // Muscles & Limbs
  leg_pain: {
    category: 'Orthopedic Specialist / Musculoskeletal Doctor',
    note: 'An orthopedist or musculoskeletal doctor evaluates joint, bone, and leg pain. A general physician can review symptoms, check circulation, and order initial imaging.',
  },
  arm_hand_pain: {
    category: 'Orthopedic Specialist / Hand Specialist',
    note: 'An orthopedist or hand specialist evaluates bone, tendon, and joint issues in the arm, wrist, or hand. A general physician can provide initial care and physical therapy referrals.',
  },
  back_pain: {
    category: 'Spine Specialist / Orthopedist',
    note: 'An orthopedist, spine specialist, or physical medicine doctor assesses spinal alignment, muscular strain, and disc health. A primary care physician can guide initial pain management.',
  },
  neck_pain: {
    category: 'Orthopedist / ENT / Physical Medicine',
    note: 'A musculoskeletal doctor, physical medicine specialist, or ENT physician can evaluate neck stiffness, posture, and cervical spine mobility.',
  },
  joint_pain: {
    category: 'Rheumatologist / Orthopedic Specialist',
    note: 'A rheumatologist evaluates joint inflammation, swelling, and autoimmune concerns, while an orthopedist assesses structural joint wear or injury.',
  },

  // General & Systemic
  fever: {
    category: 'General Physician / Internal Medicine',
    note: 'A general physician or internal medicine doctor evaluates fever patterns, checks for localized or systemic infection, and coordinates necessary lab work.',
  },
  cold_flu_like: {
    category: 'General Physician / Primary Care',
    note: 'A primary care doctor or general physician evaluates viral and respiratory symptoms, advises on symptom relief, and monitors for complications.',
  },
  body_pain: {
    category: 'General Physician / Internal Medicine',
    note: 'A general physician or internal medicine specialist evaluates widespread aches, fatigue, and potential viral, metabolic, or muscular causes.',
  },
}

const DEFAULT_PRIMARY_CARE = {
  category: 'General Physician / Primary Care',
  note: 'A primary care doctor or general physician is best equipped to examine your symptoms comprehensively, review your health history, and coordinate any appropriate specialized evaluations.',
}

const EMERGENCY_RECOMMENDATION = {
  category: 'Emergency Care / Urgent Evaluation',
  note: 'Because of reported warning flags, urgent or emergency medical evaluation takes priority. Call emergency services (112 in India) or visit the nearest emergency department immediately before seeking non-urgent specialist care.',
  isUrgent: true,
}

/**
 * Evaluates symptom information and safety screening to provide responsive healthcare professional guidance.
 *
 * @param {object} params
 * @param {string} [params.symptomId] - Identifier of the symptom (e.g. 'sore_throat', 'leg_pain')
 * @param {string} [params.symptomName] - Human-readable name of the symptom
 * @param {object} [params.answers] - Questionnaire answers
 * @param {object} [params.safetyResult] - Safety screening outcome ({ state: 'NORMAL'|'CAUTION'|'URGENT', reasons: [] })
 * @returns {object} { category: string, note: string, isUrgent?: boolean }
 */
export function getSpecialistRecommendation({
  symptomId = null,
  symptomName = '',
  answers = {},
  safetyResult = null,
} = {}) {
  // 1. Emergency safety check: potentially urgent symptoms must never be delayed by routine specialist recommendations
  const isSafetyUrgent =
    safetyResult?.state === SAFETY_STATES.URGENT ||
    safetyResult?.state === 'URGENT'

  if (isSafetyUrgent) {
    return { ...EMERGENCY_RECOMMENDATION }
  }

  // 2. Resolve normalized symptom key
  let key = (symptomId || '').toLowerCase().trim().replace(/[\s-]+/g, '_')

  // If key is not directly recognized, attempt normalization from symptom name
  if (!SPECIALIST_MAPPINGS[key] && symptomName) {
    const normName = symptomName.toLowerCase().trim()
    if (normName.includes('throat')) key = 'sore_throat'
    else if (normName.includes('cough')) key = 'cough'
    else if (normName.includes('nerve')) key = 'nerve_like_pain'
    else if (normName.includes('weakness')) key = 'weakness'
    else if (normName.includes('diarrhea') || normName.includes('loose')) key = 'diarrhea'
    else if (normName.includes('constipat')) key = 'constipation'
    else if (normName.includes('leg')) key = 'leg_pain'
    else if (normName.includes('arm') || normName.includes('hand')) key = 'arm_hand_pain'
    else if (normName.includes('back')) key = 'back_pain'
    else if (normName.includes('neck')) key = 'neck_pain'
    else if (normName.includes('joint')) key = 'joint_pain'
    else if (normName.includes('fever')) key = 'fever'
    else if (normName.includes('cold') || normName.includes('flu')) key = 'cold_flu_like'
    else if (normName.includes('body')) key = 'body_pain'
  }

  // 3. Match against known specialist mappings
  const mapped = SPECIALIST_MAPPINGS[key]
  if (mapped) {
    // If caution flags exist, append note to advise timely review
    const isCaution =
      safetyResult?.state === SAFETY_STATES.CAUTION ||
      safetyResult?.state === 'CAUTION'

    return {
      category: mapped.category,
      note: isCaution
        ? `${mapped.note} Because your assessment noted symptoms to monitor closely, consider scheduling an evaluation in a timely manner.`
        : mapped.note,
      isUrgent: false,
    }
  }

  // 4. Safe fallback for unmapped, custom, or uncertain symptoms
  return { ...DEFAULT_PRIMARY_CARE, isUrgent: false }
}

/**
 * Extracts or derives the healthcare professional category from a symptom record.
 * Handles both persisted note annotations and dynamic fallback.
 *
 * @param {object} symptomRecord
 * @returns {string}
 */
export function extractCareCategoryFromSymptom(symptomRecord) {
  if (!symptomRecord) return DEFAULT_PRIMARY_CARE.category

  // 1. Direct field if present
  if (symptomRecord.care_category && typeof symptomRecord.care_category === 'string') {
    return symptomRecord.care_category.trim()
  }

  // 2. Parse from notes annotation if available
  if (symptomRecord.notes && typeof symptomRecord.notes === 'string') {
    const careMatch = symptomRecord.notes.match(
      /(?:Care category|Healthcare professional to consider|Healthcare professional):\s*([^\n\r]+)/i
    )
    if (careMatch && careMatch[1]) {
      return careMatch[1].trim()
    }
  }

  // 3. Fallback dynamically based on symptom name and safety status
  const safetyState =
    symptomRecord.safety_state ||
    (symptomRecord.notes?.match(/Safety status:\s*(NORMAL|CAUTION|URGENT)/i)?.[1])

  const rec = getSpecialistRecommendation({
    symptomName: symptomRecord.symptom_name,
    safetyResult: safetyState ? { state: safetyState.toUpperCase() } : null,
  })

  return rec.category
}
