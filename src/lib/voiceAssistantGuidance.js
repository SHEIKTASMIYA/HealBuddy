/**
 * HealBuddy Page Guidance Catalog & Route Mapping
 *
 * Provides conversational explanations and actionable guidance for each
 * authenticated section in HealBuddy, based on actual UI features.
 */

export const PAGE_GUIDANCE = {
  '/dashboard': {
    path: '/dashboard',
    title: 'Home Dashboard',
    overview: 'Your health overview and main starting point in HealBuddy.',
    features: [
      'Understand a Report (medical terminology help)',
      'Record Symptoms (track how you feel)',
      'Voice Assistant (ask health questions aloud)',
      'Find Care (explore healthcare facilities)',
      'My Health summary links (Reports, Medicines, History)',
      'Doctor Summary link',
    ],
    spokenGuidance:
      'On your Home dashboard, you can tap "Understand a Report" for help with medical words, "Record Symptoms" to track how you feel, "Find Care" for clinic options, or view your saved medicines and health history. What would you like to explore?',
    destinationIntro:
      "Here is your Home dashboard. You can access your reports, medicines, symptom tracking, or doctor summary from here.",
    suggestedActions: [
      'Open my medicines',
      'Record a symptom',
      'Explain my reports',
      'Find care options',
    ],
  },

  '/medicines': {
    path: '/medicines',
    title: 'My Medicines',
    overview: 'Your medicine list, daily dose schedule, and reminder tracking.',
    features: [
      'Today\'s dose checklist (mark doses as taken or not taken)',
      'Active and stopped medicine lists',
      '+ Add Medicine button to record new medications',
      'Schedule reminders and notification settings',
      'Dose history and timing logs',
    ],
    spokenGuidance:
      'Welcome to your medicines page. You can see today\'s doses, view your medicine list, or open reminder schedules. What would you like to do?',
    destinationIntro:
      "Welcome to your medicines page. You can see today's doses, view your medicine list, or open reminder schedules. What would you like to do?",
    suggestedActions: [
      'Show today\'s doses',
      'Show my medicine list',
      'Open reminder schedules',
      'Add a medicine',
    ],
  },

  '/medicines?tab=doses': {
    path: '/medicines?tab=doses',
    title: "Today's Doses",
    overview: 'Your daily dose schedule and checklist.',
    features: [
      'Today\'s dose checklist',
      'Mark doses taken or not taken',
      'Snooze and audio alerts',
    ],
    spokenGuidance:
      "Here is your Today's Doses checklist. You can review scheduled medications and check off doses as you take them.",
    destinationIntro:
      "I've opened Today's Doses. You can check off each scheduled dose or mark it as taken.",
    suggestedActions: [
      'Mark dose taken',
      'Show my medicine list',
      'Open reminder schedules',
    ],
  },

  '/medicines?tab=medicines': {
    path: '/medicines?tab=medicines',
    title: 'My Medicines',
    overview: 'Your complete list of active and stopped medications.',
    features: [
      'Active and stopped medicine lists',
      '+ Add Medicine button',
      'Dosage and prescription instructions',
    ],
    spokenGuidance:
      "Here is your Medicine list. You can view all your active prescriptions or tap Add Medicine to record a new one.",
    destinationIntro:
      "I've opened your medicine list. You can review your medications or say 'Add a medicine' to enter a new one.",
    suggestedActions: [
      'Add a medicine',
      'Show today\'s doses',
      'Open reminder schedules',
    ],
  },

  '/medicines?tab=schedules': {
    path: '/medicines?tab=schedules',
    title: 'Reminder Schedules',
    overview: 'Your medication reminder times and notification settings.',
    features: [
      'Daily reminder schedules by time',
      'Days of week selection',
      'In-app chimes and browser notifications',
    ],
    spokenGuidance:
      "Here are your Reminder Schedules. You can review when reminders chime and manage schedules for each medication.",
    destinationIntro:
      "I've opened your reminder schedules. Here you can see and manage reminder times for all your medicines.",
    suggestedActions: [
      'Show today\'s doses',
      'Show my medicine list',
      'Add a medicine',
    ],
  },

  '/symptoms': {
    path: '/symptoms',
    title: 'Record Symptoms',
    overview: 'Record, describe, and monitor your symptoms over time.',
    features: [
      'Record Symptom assessment button',
      'Symptom cards showing severity rating, start date, and progression',
      'Safety checks and clinical guidance notes',
      'History of past symptom entries',
    ],
    spokenGuidance:
      'On the Symptoms page, you can review how you have been feeling and tap "+ Record Symptom" to start a guided symptom check-in. You can rate the severity from 1 to 10 and add notes in your own words. Would you like to record a symptom now?',
    destinationIntro:
      "I've opened your Symptoms page. Here you can review past entries or tap '+ Record Symptom' to start a new check-in.",
    suggestedActions: [
      'Record a symptom',
      'Check past symptoms',
      'Explain a symptom',
    ],
  },

  '/reports': {
    path: '/reports',
    title: 'My Reports',
    overview: 'Upload medical reports and get clear, plain-language explanations.',
    features: [
      'Upload or paste medical lab reports',
      'Plain-language medical terminology breakdowns',
      'Saved report history',
      'Questions to ask your doctor based on results',
    ],
    spokenGuidance:
      'On the Reports page, you can upload lab results, review past reports, or paste medical text. HealBuddy explains complex medical terms in simple words so you can discuss them with your doctor.',
    destinationIntro:
      "I've opened your Reports page. You can review saved lab reports or ask me to explain medical words from your tests.",
    suggestedActions: [
      'Explain a report term',
      'Upload a report',
      'Review saved reports',
    ],
  },

  '/history': {
    path: '/history',
    title: 'My Health History',
    overview: 'Chronological timeline of past doctor visits, lab tests, and vaccines.',
    features: [
      'Timeline of health events by date',
      '+ Add Record button for visits, tests, and vaccines',
      'Filter records by category',
      'Detailed notes and provider information',
    ],
    spokenGuidance:
      'On your Health History page, you can see a complete timeline of past doctor visits, tests, vaccines, and health events. Tap "+ Add Record" to add a new event to your timeline.',
    destinationIntro:
      "Here is your Health History timeline. You can review past visits and tests or add a new health record.",
    suggestedActions: [
      'Add a health record',
      'View past doctor visits',
      'Review test history',
    ],
  },

  '/find-care': {
    path: '/find-care',
    title: 'Find Care',
    overview: 'Discover local clinics, emergency lines, and appropriate care types.',
    features: [
      'Emergency numbers (112 in India) and crisis hotlines',
      'Care level guidance (urgent care vs primary clinic vs specialist)',
      'Search facility directory by specialty or location',
      'Checklist for what to bring to appointments',
    ],
    spokenGuidance:
      'On the Find Care page, you can find emergency contact numbers, learn whether your situation needs immediate care or a clinic visit, and search for health centers near you.',
    destinationIntro:
      "I've opened the Find Care page. Here you can find emergency contacts, clinic directories, and advice on choosing the right type of care.",
    suggestedActions: [
      'Emergency numbers',
      'Find a primary clinic',
      'What kind of doctor do I need?',
    ],
  },

  '/doctor-summary': {
    path: '/doctor-summary',
    title: 'Doctor Summary',
    overview: 'A clean, printable one-page summary to share at your clinic visit.',
    features: [
      'Print Summary button (formats neatly on one page)',
      'Active medicines list with doses and frequencies',
      'Recent symptom log and severity notes',
      'Prepared questions for your clinician',
    ],
    spokenGuidance:
      'On the Doctor Summary page, you can view and print a organized summary of your active medicines, recent symptoms, and questions to share directly with your doctor during your visit.',
    destinationIntro:
      "I've opened your Doctor Summary page. You can review your health summary or tap 'Print Summary' to take it to your appointment.",
    suggestedActions: [
      'Print doctor summary',
      'Check my current medicines',
      'Review my doctor questions',
    ],
  },

  '/profile': {
    path: '/profile',
    title: 'My Profile',
    overview: 'Manage personal details, health conditions, allergies, and account settings.',
    features: [
      'Personal profile details (name, date of birth, contact)',
      'Emergency contact information',
      'Primary health conditions and known allergies',
      'Account preferences and log out',
    ],
    spokenGuidance:
      'On your Profile page, you can update your contact information, emergency contacts, known allergies, and primary health conditions so HealBuddy can personalize your experience.',
    destinationIntro:
      "I've opened your Profile page. Here you can update your personal health details, allergies, and emergency contacts.",
    suggestedActions: [
      'Update emergency contact',
      'Review my allergies',
      'Edit profile details',
    ],
  },

  '/voice': {
    path: '/voice',
    title: 'Voice Assistant',
    overview: 'Spoken health literacy assistant and voice navigation guide.',
    features: [
      'Microphone listening and speech recognition',
      'Text-to-speech read answer with calm pacing (0.65 rate)',
      'Deterministic emergency safety screening',
      'Guided form completion for medicines and symptoms',
    ],
    spokenGuidance:
      'You are on the Voice Assistant page. You can ask any health question aloud, ask me to open any section of the app, or ask for help recording a medicine or symptom.',
    destinationIntro:
      "You are on the Voice Assistant page. I am ready to listen whenever you tap the microphone.",
    suggestedActions: [
      'Ask a health question',
      'Open my medicines',
      'Help me record a symptom',
    ],
  },
}

/**
 * Returns guidance object for a specific pathname.
 *
 * @param {string} pathname
 * @returns {typeof PAGE_GUIDANCE[string]|null}
 */
export function getPageGuidance(pathname = '') {
  if (!pathname || typeof pathname !== 'string') return null
  const full = pathname.trim().toLowerCase()
  if (PAGE_GUIDANCE[full]) {
    return PAGE_GUIDANCE[full]
  }
  const clean = full.split('?')[0].split('#')[0]
  if (PAGE_GUIDANCE[clean]) {
    return PAGE_GUIDANCE[clean]
  }
  // Match prefix
  for (const [key, val] of Object.entries(PAGE_GUIDANCE)) {
    if (clean === key || clean.startsWith(`${key}/`)) {
      return val
    }
  }
  return null
}

/**
 * Analyzes natural language spoken request to match a navigation target.
 *
 * @param {string} text
 * @returns {string|null} Destination pathname or null if no navigation intended
 */
export function matchRouteFromText(text = '') {
  if (!text || typeof text !== 'string') return null
  const norm = text.trim().toLowerCase().replace(/[.?!,]+$/, '')

  // Questions inquiring about medical terminology, conditions, or advice are health questions, not navigation
  if (
    /^(what|why|how come|can i|is it|should i|does|will|could you explain|explain)\b/i.test(norm) &&
    !/^(what can i do|how do i use|how do i (find|get to|see)|where (is|are)|what\s+(?:are|is)\s+(?:my\s+)?(?:today'?s?\s+)?(?:scheduled\s+)?(?:medication\s+)?doses?)\b/i.test(norm)
  ) {
    return null
  }

  // Navigation verbs / intent triggers
  const hasNavVerb =
    /\b(open|go(\s+back)?(\s+to)?|back\s+to|navigate(\s+to)?|take\s+me(\s+to)?|show\s+me|show|switch\s+to|bring\s+up|head\s+to|visit|return\s+to)\b/i.test(
      norm
    ) ||
    /\b(where\s+(is|are)|how\s+do\s+i\s+(find|get\s+to|see))\b/i.test(norm)

  // Explicit route keyword checks: specific Medicines tabs first
  // 1. Doses tab takes precedence for any scheduled/today dose requests
  if (
    /\b(today('?s)?\s+(?:scheduled\s+)?(?:medication\s+)?doses?|scheduled\s+doses?(\s+today)?|today('?s)?\s+medication\s+doses?|today('?s)?\s+doses?|dose\s+tracker|dose\s+checklist|daily\s+doses?)\b/i.test(
      norm
    ) ||
    /\b(?:show|open|go\s+to|back\s+to|view|display)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?(?:today('?s)?\s+)?(?:scheduled\s+)?(?:medication\s+)?doses?\b/i.test(
      norm
    ) ||
    /\b(to|show|open|back\s+to)\s+(today('?s)?\s+(?:scheduled\s+)?doses?|dose\s+tracker)\b/i.test(
      norm
    )
  ) {
    return '/medicines?tab=doses'
  }

  // 2. Reminder Schedules tab takes precedence ONLY for explicit reminder/schedule requests
  if (
    /\b((?:reminder|reminders|medicine|medication)\s+schedules?|schedule\s+reminders?|my\s+schedules?|reminder\s+times?)\b/i.test(
      norm
    )
  ) {
    return '/medicines?tab=schedules'
  }

  if (/\b(medicine\s+list|my\s+medicines\s+list|medicines?\s+list)\b/i.test(norm) || /\b(return\s+to\s+(the\s+)?medicine\s+list|show\s+(my\s+)?medicine\s+list)\b/i.test(norm)) {
    return '/medicines?tab=medicines'
  }

  if (/\b(medicines?|medications?|pills?|prescriptions?|doses?)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(my\s+)?(medicines?|pills?|prescriptions?)\b/i.test(norm)) {
      return '/medicines'
    }
  }

  if (/\b(symptoms?|symptom\s+tracker)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(my\s+)?symptoms?\b/i.test(norm)) {
      return '/symptoms'
    }
  }

  if (/\b(reports?|lab\s+results?|blood\s+work|test\s+results?)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(my\s+)?reports?\b/i.test(norm)) {
      return '/reports'
    }
  }

  if (/\b(history|timeline|past\s+records?|health\s+history|past\s+visits?)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(my\s+)?(health\s+)?history\b/i.test(norm)) {
      return '/history'
    }
  }

  if (/\b(find\s+(nearby\s+)?care|nearby\s+care|clinic|hospital|care\s+options?|emergency\s+numbers?)\b/i.test(norm)) {
    if (hasNavVerb || /\bfind\s+(nearby\s+)?care\b/i.test(norm) || /\bnearby\s+care\b/i.test(norm)) {
      return '/find-care'
    }
  }

  if (/\b(doctor\s+summary|visit\s+summary|printable\s+summary|summary\s+for\s+(my\s+)?doctor)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open|show)\s+(my\s+)?doctor\s+summary\b/i.test(norm)) {
      return '/doctor-summary'
    }
  }

  if (/\b(profile|account|my\s+details|settings|emergency\s+contact)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(my\s+)?profile\b/i.test(norm)) {
      return '/profile'
    }
  }

  if (/\b(home|dashboard|main\s+screen)\b/i.test(norm)) {
    if (hasNavVerb || /\b(to|open)\s+(dashboard|home)\b/i.test(norm)) {
      return '/dashboard'
    }
  }

  if (/\b(voice\s+assistant|voice\s+page|talk\s+page)\b/i.test(norm)) {
    if (hasNavVerb) {
      return '/voice'
    }
  }

  return null
}
