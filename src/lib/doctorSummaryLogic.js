// ─── Doctor Summary Logic & Formatting Helpers ─────────────────────────────

/**
 * Safely format an ISO string or YYYY-MM-DD date string.
 */
export function formatDate(dateString) {
  if (!dateString) return '—'
  try {
    if (typeof dateString === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateString.trim())) {
      const [year, month, day] = dateString.trim().split('-')
      const d = new Date(Number(year), Number(month) - 1, Number(day))
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      }
    }
    const d = new Date(dateString)
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    }
    return String(dateString)
  } catch {
    return String(dateString)
  }
}

/**
 * Calculate age in completed years from a birth date string (YYYY-MM-DD or ISO).
 */
export function calculateAge(dobString, referenceDate = new Date()) {
  if (!dobString) return null
  try {
    let birthDate
    if (typeof dobString === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dobString.trim())) {
      const [year, month, day] = dobString.trim().split('-')
      birthDate = new Date(Number(year), Number(month) - 1, Number(day))
    } else {
      birthDate = new Date(dobString)
    }

    if (isNaN(birthDate.getTime())) return null

    const today = referenceDate instanceof Date ? referenceDate : new Date(referenceDate)
    let age = today.getFullYear() - birthDate.getFullYear()
    const monthDiff = today.getMonth() - birthDate.getMonth()

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--
    }

    return age >= 0 ? age : null
  } catch {
    return null
  }
}

/**
 * Group medications into active (current) and past / discontinued lists.
 */
export function groupMedications(medications = []) {
  const current = []
  const past = []

  for (const med of medications || []) {
    if (med.is_current) {
      current.push(med)
    } else {
      past.push(med)
    }
  }

  // Sort current medications alphabetically by name
  current.sort((a, b) => (a.name || '').localeCompare(b.name || ''))

  // Sort past medications reverse-chronologically by end_date, updated_at, or created_at
  past.sort((a, b) => {
    const dateA = a.end_date || a.updated_at || a.created_at || ''
    const dateB = b.end_date || b.updated_at || b.created_at || ''
    return String(dateB).localeCompare(String(dateA))
  })

  return { current, past }
}

/**
 * Sort symptoms chronologically (newest onset or creation first).
 */
export function sortSymptomsChronological(symptoms = []) {
  return [...(symptoms || [])].sort((a, b) => {
    const timeA = new Date(a.started_at || a.created_at || 0).getTime()
    const timeB = new Date(b.started_at || b.created_at || 0).getTime()
    return timeB - timeA
  })
}

/**
 * Generates patient-preparation discussion topics grounded strictly in recorded facts.
 * Never diagnoses conditions or makes treatment claims.
 */
export function generateDiscussionTopics({
  currentMedications = [],
  pastMedications = [],
  symptoms = [],
  reports = [],
} = {}) {
  const topics = []

  // 1. Symptom review topics
  for (const s of symptoms || []) {
    const onsetStr = s.started_at ? `onset: ${formatDate(s.started_at)}` : ''
    const sevStr = s.severity ? `reported severity: ${s.severity}/10` : ''
    const paren = [sevStr, onsetStr].filter(Boolean).join(', ')

    topics.push({
      category: 'Symptoms',
      text: `Review recorded symptom: ${s.symptom_name}${paren ? ` (${paren})` : ''}.`,
    })

    if (s.currently_taking_anything && s.treatment_name) {
      topics.push({
        category: 'Remedies',
        text: `Discuss user-reported remedy/treatment for ${s.symptom_name}: ${s.treatment_name}.`,
      })
    }
  }

  // 2. Ongoing medications review
  if (currentMedications && currentMedications.length > 0) {
    const medNames = currentMedications.map((m) => m.name).filter(Boolean).join(', ')
    topics.push({
      category: 'Medications',
      text: `Review ongoing medication regimen, dosages, and tolerance: ${medNames}.`,
    })
    topics.push({
      category: 'Medications',
      text: 'Confirm whether any prescription refills or routine lab tests are due.',
    })
  }

  // 3. Past medications review
  if (pastMedications && pastMedications.length > 0) {
    const pastNames = pastMedications.map((m) => m.name).filter(Boolean).join(', ')
    topics.push({
      category: 'Medications',
      text: `Review discontinued medication history (${pastNames}) to ensure complete record.`,
    })
  }

  // 4. Reports review
  if (reports && reports.length > 0) {
    const reportTitles = reports.map((r) => r.title).filter(Boolean).join(', ')
    topics.push({
      category: 'Reports',
      text: `Review diagnostic and lab reports on file: ${reportTitles}.`,
    })
  }

  // 5. Standard clinical consultation prompts
  topics.push({
    category: 'General',
    text: 'Ask about any preventative health screenings or immunizations recommended for my age.',
  })
  topics.push({
    category: 'General',
    text: 'Clarify what specific red flags or warning signs require urgent medical care.',
  })

  return topics
}

/**
 * Checks if the user has any recorded clinical items (medications, symptoms, or reports).
 */
export function hasAnyHealthRecords({ medications = [], symptoms = [], reports = [] } = {}) {
  return (
    (Array.isArray(medications) && medications.length > 0) ||
    (Array.isArray(symptoms) && symptoms.length > 0) ||
    (Array.isArray(reports) && reports.length > 0)
  )
}
