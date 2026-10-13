// ─── Health History Timeline Logic & Formatting Helpers ───────────────────────

/**
 * Safely format an ISO string or YYYY-MM-DD date string.
 * Accurately parses date-only YYYY-MM-DD strings without timezone-shifting artifacts.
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
 * Format relative start date for symptom onset
 */
export function formatRelativeStarted(isoString) {
  if (!isoString) return 'Not specified'
  try {
    const date = new Date(isoString)
    if (isNaN(date.getTime())) return 'Not specified'
    const now = new Date()
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24))
    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays > 1 && diffDays < 30) return `${diffDays} days ago`
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return String(isoString)
  }
}

export function friendlyFileType(mimeType) {
  if (!mimeType) return 'File'
  if (mimeType === 'application/pdf') return 'PDF'
  if (mimeType.startsWith('image/jpeg')) return 'JPG'
  if (mimeType.startsWith('image/png')) return 'PNG'
  return mimeType
}

/**
 * Calculate sorting timestamp for a medication record in the timeline.
 * Prefers start_date if available, falling back to created_at or 0.
 * Does not invent dates when missing.
 */
export function getMedicationSortTimestamp(med) {
  if (!med) return 0
  if (med.start_date) {
    if (typeof med.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(med.start_date.trim())) {
      const [year, month, day] = med.start_date.trim().split('-')
      const d = new Date(Number(year), Number(month) - 1, Number(day))
      if (!isNaN(d.getTime())) return d.getTime()
    }
    const d = new Date(med.start_date)
    if (!isNaN(d.getTime())) return d.getTime()
  }
  if (med.created_at) {
    const d = new Date(med.created_at)
    if (!isNaN(d.getTime())) return d.getTime()
  }
  return 0
}

/**
 * Normalizes symptom records, report records, and medication records
 * into a single unified chronological timeline array sorted newest first.
 */
export function normalizeTimelineItems({ symptoms = [], reports = [], medications = [] } = {}) {
  const normalizedSymptoms = (symptoms || []).map((s) => ({
    id: `symptom-${s.id}`,
    recordId: s.id,
    type: 'symptom',
    date: s.created_at ? new Date(s.created_at).getTime() : 0,
    rawDate: s.created_at || null,
    data: s,
  }))

  const normalizedReports = (reports || []).map((r) => ({
    id: `report-${r.id}`,
    recordId: r.id,
    type: 'report',
    date: r.uploaded_at ? new Date(r.uploaded_at).getTime() : 0,
    rawDate: r.uploaded_at || null,
    data: r,
  }))

  const normalizedMedications = (medications || []).map((m) => ({
    id: `med-${m.id}`,
    recordId: m.id,
    type: 'medicine',
    date: getMedicationSortTimestamp(m),
    rawDate: m.start_date || m.created_at || null,
    data: m,
  }))

  return [...normalizedSymptoms, ...normalizedReports, ...normalizedMedications].sort(
    (a, b) => b.date - a.date
  )
}

/**
 * Filter timeline items according to selected filter: 'all' | 'symptoms' | 'reports' | 'medicines'
 */
export function filterTimelineItems(items, filter) {
  if (!Array.isArray(items)) return []
  if (filter === 'symptoms') return items.filter((i) => i.type === 'symptom')
  if (filter === 'reports') return items.filter((i) => i.type === 'report')
  if (filter === 'medicines') return items.filter((i) => i.type === 'medicine')
  return items
}

/**
 * Parses structured assessment notes and safety status without dumping raw metadata strings.
 * Never infers urgency from severity 1-10.
 */
export function parseSymptomDetails(symptom) {
  const details = {
    safetyState: null,
    userNotes: '',
    assessmentFields: [],
  }

  if (!symptom) return details

  // 1. Extract Safety Status reliably (NORMAL | CAUTION | URGENT)
  if (
    symptom.safety_state &&
    ['NORMAL', 'CAUTION', 'URGENT'].includes(String(symptom.safety_state).trim().toUpperCase())
  ) {
    details.safetyState = String(symptom.safety_state).trim().toUpperCase()
  } else if (
    symptom.safety_status &&
    ['NORMAL', 'CAUTION', 'URGENT'].includes(String(symptom.safety_status).trim().toUpperCase())
  ) {
    details.safetyState = String(symptom.safety_status).trim().toUpperCase()
  } else if (symptom.notes && typeof symptom.notes === 'string') {
    const match = symptom.notes.match(/Safety status:\s*(NORMAL|CAUTION|URGENT)/i)
    if (match && match[1]) {
      details.safetyState = match[1].toUpperCase()
    }
  }

  // 2. Parse readable key-value lines from [Assessment Details] if present, and separate user notes
  if (symptom.notes && typeof symptom.notes === 'string') {
    const parts = symptom.notes.split('[Assessment Details]')
    const rawUserPart = parts[0]?.trim()
    if (rawUserPart) {
      details.userNotes = rawUserPart
    }

    if (parts[1]) {
      const lines = parts[1].split('\n')
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        // Skip internal safety status/flags lines since safety is badged separately
        if (trimmed.startsWith('Safety status:') || trimmed.startsWith('Reported flags:')) {
          continue
        }
        const colonIdx = trimmed.indexOf(':')
        if (colonIdx > -1) {
          const key = trimmed.slice(0, colonIdx).trim()
          const val = trimmed.slice(colonIdx + 1).trim()
          if (key && val) {
            details.assessmentFields.push({ label: key, value: val })
          }
        }
      }
    }
  }

  return details
}
