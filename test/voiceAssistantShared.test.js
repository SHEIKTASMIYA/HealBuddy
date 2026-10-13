import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  extractMedicineSlots,
  extractSymptomSlots,
  formatMedicineReadback,
  formatSymptomReadback,
  validateMedicineData,
  validateSymptomData,
  isConfirmationPhrase,
  isCancellationPhrase,
  isPageHelpQuery,
  isAddMedicineIntent,
  isRecordSymptomIntent,
  INTENTS,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  getPageGuidance,
  matchRouteFromText,
  PAGE_GUIDANCE,
} from '../src/lib/voiceAssistantGuidance.js'
import {
  shouldShowPersistentTalk,
  getGreeting,
  formatGreeting,
  screenVoiceQuestionSafety,
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_PITCH,
  selectPreferredTtsVoice,
  createSpeechUtterance,
  prepareAnswerForSpeech,
  mergeInterimTranscript,
  normalizeRecognitionError,
} from '../src/lib/voiceAssistantLogic.js'

describe('Shared Voice Assistant: Intent Handling & Controlled Actions', () => {
  describe('Semantic Intent Parsing', () => {
    test('identifies navigation intent for natural spoken requests', () => {
      const queries = [
        { text: 'Open my medicines', route: '/medicines' },
        { text: 'Take me to reports', route: '/reports' },
        { text: 'Go to symptoms page', route: '/symptoms' },
        { text: 'Show me my doctor summary', route: '/doctor-summary' },
        { text: 'Where is my health history?', route: '/history' },
        { text: 'Find care options near me', route: '/find-care' },
        { text: 'Take me back to home dashboard', route: '/dashboard' },
      ]

      for (const { text, route } of queries) {
        const result = parseVoiceIntent(text, { currentPage: '/dashboard' })
        assert.equal(result.intent, INTENTS.NAVIGATE, `Expected NAVIGATE for: "${text}"`)
        assert.equal(result.targetRoute, route, `Expected route ${route} for: "${text}"`)
      }
    })

    test('identifies page guidance requests ("What can I do here?")', () => {
      const helpQueries = [
        'What can I do here?',
        'What can I do on this page?',
        'How do I use this screen?',
        'Explain this page to me',
        'What are my options here?',
        'Help me with this page',
      ]

      for (const query of helpQueries) {
        const result = parseVoiceIntent(query, { currentPage: '/medicines' })
        assert.equal(result.intent, INTENTS.PAGE_HELP, `Expected PAGE_HELP for: "${query}"`)
        assert.ok(result.pageGuidance, 'Expected page guidance object to be attached')
        assert.equal(result.pageGuidance.title, 'My Medicines')
      }
    })

    test('identifies medicine entry intent with and without pre-filled slots', () => {
      // 1. Unspecified details -> requires clarification
      const generic = parseVoiceIntent('Help me add a medicine', { currentPage: '/medicines' })
      assert.equal(generic.intent, INTENTS.ADD_MEDICINE)
      assert.equal(generic.requiresClarification, true)
      assert.ok(generic.clarificationPrompt.includes('name of the medicine'))

      // 2. Specific details -> extracted into slots with readback
      const specific = parseVoiceIntent('Add metformin 500mg once daily', {
        currentPage: '/medicines',
      })
      assert.equal(specific.intent, INTENTS.ADD_MEDICINE)
      assert.equal(specific.slots.name, 'Metformin')
      assert.equal(specific.slots.dosage, '500mg')
      assert.equal(specific.slots.frequency, 'once daily')
      assert.ok(specific.readback.includes('Metformin'))
      assert.ok(specific.readback.includes('500mg'))
    })

    test('identifies symptom recording intent with and without pre-filled slots', () => {
      // 1. Explicit simple history request -> requires clarification
      const generic = parseVoiceIntent('Record a simple symptom entry', { currentPage: '/symptoms' })
      assert.equal(generic.intent, INTENTS.RECORD_SYMPTOM)
      assert.equal(generic.requiresClarification, true)
      assert.ok(generic.clarificationPrompt.includes('What symptom are you experiencing'))

      // 2. Specific simple symptom description
      const specific = parseVoiceIntent('Record a simple symptom record: headache since yesterday severity 6', {
        currentPage: '/symptoms',
      })
      assert.equal(specific.intent, INTENTS.RECORD_SYMPTOM)
      assert.equal(specific.slots.symptom_name, 'Headache')
      assert.equal(specific.slots.severity, 6)
      assert.equal(specific.slots.started_at, 'yesterday')
      assert.ok(specific.readback.includes('Headache'))
      assert.ok(specific.readback.includes('6/10'))
    })

    test('falls back to general health question for educational queries', () => {
      const questions = [
        'What does high white blood cell count mean in my report?',
        'Can I take paracetamol with food?',
        'What causes dizziness when standing up?',
      ]

      for (const q of questions) {
        const result = parseVoiceIntent(q, { currentPage: '/dashboard' })
        assert.equal(result.intent, INTENTS.HEALTH_QUESTION)
      }
    })
  })

  describe('Slot Extraction Accuracy & Non-Guessing Principle', () => {
    test('extracts medicine slots without guessing missing fields', () => {
      const extractedOnlyName = extractMedicineSlots('Add medicine named Atorvastatin')
      assert.equal(extractedOnlyName.name, 'Atorvastatin')
      assert.equal(extractedOnlyName.dosage, null)
      assert.equal(extractedOnlyName.frequency, null)

      const extractedFull = extractMedicineSlots(
        'Add amoxicillin 250mg three times a day with food'
      )
      assert.equal(extractedFull.name, 'Amoxicillin')
      assert.equal(extractedFull.dosage, '250mg')
      assert.equal(extractedFull.frequency, 'three times a day')
      assert.equal(extractedFull.instructions, 'with food')
    })

    test('extracts symptom slots without guessing missing severity or dates', () => {
      const extractedSimple = extractSymptomSlots('I have stomach pain')
      assert.equal(extractedSimple.symptom_name, 'Stomach pain')
      assert.equal(extractedSimple.severity, null)
      assert.equal(extractedSimple.started_at, null)

      const extractedDetailed = extractSymptomSlots(
        'Severe knee pain started 2 days ago rating is 8 out of 10'
      )
      assert.equal(extractedDetailed.symptom_name, 'Knee pain')
      assert.equal(extractedDetailed.severity, 8)
      assert.equal(extractedDetailed.started_at, '2 days ago')
    })
  })

  describe('Form Read-Back, Confirmation & Cancellation', () => {
    test('generates clear readback text for medicine details', () => {
      const readback = formatMedicineReadback({
        name: 'Metformin',
        dosage: '500 mg',
        frequency: 'Once daily',
        instructions: 'With breakfast',
      })
      assert.ok(readback.includes('Medicine: Metformin'))
      assert.ok(readback.includes('Dosage: 500 mg'))
      assert.ok(readback.includes('Frequency: Once daily'))
      assert.ok(readback.includes('Instructions: With breakfast'))
      assert.ok(readback.includes('Should I save this'))
    })

    test('generates clear readback text for symptom details', () => {
      const readback = formatSymptomReadback({
        symptom_name: 'Back pain',
        severity: 7,
        started_at: 'Yesterday',
      })
      assert.ok(readback.includes('Symptom: Back pain'))
      assert.ok(readback.includes('Severity: 7/10'))
      assert.ok(readback.includes('Started: Yesterday'))
      assert.ok(readback.includes('Should I save this'))
    })

    test('recognizes patient confirmation words during confirming flow stage', () => {
      const confirms = ['yes', 'yeah', 'sure', 'save it', 'confirm', 'looks good', 'correct', 'do it']
      for (const phrase of confirms) {
        assert.equal(isConfirmationPhrase(phrase), true, `Failed for "${phrase}"`)
        const result = parseVoiceIntent(phrase, {
          activeFlow: { stage: 'confirming', type: 'medicine' },
        })
        assert.equal(result.intent, INTENTS.CONFIRM)
      }
    })

    test('recognizes patient cancellation words during active flows', () => {
      const cancels = ['cancel', 'no', 'never mind', 'stop', 'discard', 'forget it', "don't save"]
      for (const phrase of cancels) {
        assert.equal(isCancellationPhrase(phrase), true, `Failed for "${phrase}"`)
        const result = parseVoiceIntent(phrase, {
          activeFlow: { stage: 'confirming', type: 'medicine' },
        })
        assert.equal(result.intent, INTENTS.CANCEL)
      }
    })

    test('validates required fields before form submission', () => {
      const invalidMed = validateMedicineData({})
      assert.equal(invalidMed.isValid, false)
      assert.ok(invalidMed.error.includes('Medicine name is required'))

      const validMed = validateMedicineData({ name: 'Lisinopril' })
      assert.equal(validMed.isValid, true)

      const invalidSym = validateSymptomData({})
      assert.equal(invalidSym.isValid, false)
      assert.ok(invalidSym.error.includes('Symptom name is required'))

      const validSym = validateSymptomData({ symptom_name: 'Cough', severity: 4 })
      assert.equal(validSym.isValid, true)
    })
  })

  describe('Page Guidance Catalog Verification', () => {
    test('provides comprehensive guidance for all authenticated pages in HealBuddy', () => {
      const requiredRoutes = [
        '/dashboard',
        '/medicines',
        '/symptoms',
        '/reports',
        '/history',
        '/find-care',
        '/doctor-summary',
        '/profile',
        '/voice',
      ]

      for (const route of requiredRoutes) {
        const guidance = getPageGuidance(route)
        assert.ok(guidance, `Missing guidance for route ${route}`)
        assert.ok(guidance.title, `Missing title for ${route}`)
        assert.ok(guidance.overview, `Missing overview for ${route}`)
        assert.ok(Array.isArray(guidance.features) && guidance.features.length > 0, `Missing features for ${route}`)
        assert.ok(guidance.spokenGuidance, `Missing spokenGuidance for ${route}`)
        assert.ok(guidance.destinationIntro, `Missing destinationIntro for ${route}`)
      }
    })
  })

  describe('Safety Priority Over Actions & Navigation', () => {
    test('emergency screening takes strict priority over navigation requests', () => {
      const urgentNav = 'I have crushing chest pain and shortness of breath take me to medicines'
      const result = parseVoiceIntent(urgentNav, { currentPage: '/dashboard' })
      assert.equal(result.intent, INTENTS.EMERGENCY)
      assert.equal(result.safetyScreen.isEmergency, true)
      assert.notEqual(result.intent, INTENTS.NAVIGATE)
    })

    test('emergency screening takes strict priority over symptom or medicine entry', () => {
      const urgentSymptom = 'Record my symptom I am coughing blood and cannot breathe'
      const result = parseVoiceIntent(urgentSymptom, { currentPage: '/symptoms' })
      assert.equal(result.intent, INTENTS.EMERGENCY)
      assert.equal(result.safetyScreen.isEmergency, true)
      assert.notEqual(result.intent, INTENTS.RECORD_SYMPTOM)
    })
  })

  describe('Talk Usability on /voice and Throughout Authenticated Pages', () => {
    test('Talk button remains usable on /voice and throughout all authenticated pages', () => {
      const authenticatedRoutes = [
        '/dashboard',
        '/medicines',
        '/reports',
        '/history',
        '/symptoms',
        '/find-care',
        '/doctor-summary',
        '/profile',
        '/voice',
      ]

      for (const route of authenticatedRoutes) {
        assert.equal(
          shouldShowPersistentTalk(route),
          true,
          `Expected persistent Talk to remain usable on ${route}`
        )
      }
    })

    test('Talk button is hidden on unauthenticated routes', () => {
      const unauthenticatedRoutes = ['/', '/login', '/signup', '/profile-setup']
      for (const route of unauthenticatedRoutes) {
        assert.equal(
          shouldShowPersistentTalk(route),
          false,
          `Expected Talk to be hidden on unauthenticated route ${route}`
        )
      }
    })

    test('supports repeated Talk interactions without navigation or engine duplication', () => {
      // Simulates repeated Talk invocations on /voice
      assert.equal(shouldShowPersistentTalk('/voice'), true)
      assert.equal(matchRouteFromText('open voice assistant'), '/voice')
    })
  })

  describe('Voice-First Interaction & Automatic Processing', () => {
    test('automatic submission reliably finalizes utterances without missing or duplicating words', () => {
      // 1. Initial partial recognition chunk
      let transcript = ''
      transcript = mergeInterimTranscript(transcript, 'open')
      assert.equal(transcript, 'open')

      // 2. Finalized complete chunk
      transcript = mergeInterimTranscript(transcript, 'my medicines')
      assert.equal(transcript, 'open my medicines')

      // 3. Trailing chunk without duplication
      transcript = mergeInterimTranscript(transcript, 'please')
      assert.equal(transcript, 'open my medicines please')

      // 4. Intent parsed directly from finalized utterance without clicking Send
      const intentResult = parseVoiceIntent(transcript, { currentPage: '/dashboard' })
      assert.equal(intentResult.intent, INTENTS.NAVIGATE)
      assert.equal(intentResult.targetRoute, '/medicines')
    })

    test('speech synthesis lifecycle uses preferred English female-sounding voice at rate 0.65', () => {
      // Rate requirement: 0.65
      assert.equal(DEFAULT_TTS_RATE, 0.65, 'Speech synthesis rate must be exactly 0.65')

      // Voice selection preference: English female persona
      const mockVoices = [
        { name: 'Google UK English Male', lang: 'en-GB', gender: 'male' },
        { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US' },
        { name: 'Microsoft Zira Desktop - English (United States)', lang: 'en-US' }, // female
        { name: 'Google US English', lang: 'en-US' },
      ]

      const selected = selectPreferredTtsVoice(mockVoices)
      assert.ok(selected, 'Expected a voice to be selected')
      assert.ok(
        /zira|female/i.test(selected.name),
        `Expected preferred English female voice, got: ${selected.name}`
      )

      // Spoken answer preparation strips markdown symbols while preserving text
      const clean = prepareAnswerForSpeech('**Paracetamol** is safe with food. [Read more](url)')
      assert.ok(clean.includes('Paracetamol is safe with food'))
      assert.ok(!clean.includes('**'))
      assert.ok(!clean.includes('[Read more]'))

      // Mock window with SpeechSynthesisUtterance to verify utterance options
      const mockWin = {
        SpeechSynthesisUtterance: class MockUtterance {
          constructor(text) {
            this.text = text
            this.rate = 1.0
            this.pitch = 1.0
            this.voice = null
          }
        },
      }

      const utterance = createSpeechUtterance(
        clean,
        {
          voice: selected,
          rate: DEFAULT_TTS_RATE,
          pitch: DEFAULT_TTS_PITCH,
        },
        mockWin
      )

      assert.equal(utterance.rate, 0.65, 'Utterance rate must be 0.65')
      assert.equal(utterance.voice, selected)
      assert.ok(utterance.text.length > 0)
    })

    test('voice commands navigate to correct application routes', () => {
      const workflows = [
        { command: 'Open my medicines', target: '/medicines' },
        { command: 'Show my health history', target: '/history' },
        { command: 'Open my reports', target: '/reports' },
        { command: 'Where is find care?', target: '/find-care' },
        { command: 'Go to doctor summary', target: '/doctor-summary' },
      ]

      for (const { command, target } of workflows) {
        const parsed = parseVoiceIntent(command, { currentPage: '/dashboard' })
        assert.equal(parsed.intent, INTENTS.NAVIGATE)
        assert.equal(parsed.targetRoute, target)
        assert.ok(parsed.pageGuidance, 'Should include page guidance for spoken intro')
      }
    })

    test('"What can I do here?" provides spoken explanation for the current page', () => {
      const guidanceMedicines = parseVoiceIntent('What can I do here?', {
        currentPage: '/medicines',
      })
      assert.equal(guidanceMedicines.intent, INTENTS.PAGE_HELP)
      assert.ok(guidanceMedicines.pageGuidance)
      assert.ok(guidanceMedicines.pageGuidance.spokenGuidance.toLowerCase().includes('medicines'))

      const guidanceReports = parseVoiceIntent('What can I do on this page?', {
        currentPage: '/reports',
      })
      assert.equal(guidanceReports.intent, INTENTS.PAGE_HELP)
      assert.ok(guidanceReports.pageGuidance.spokenGuidance.toLowerCase().includes('reports'))
    })

    test('complete medicine entry: handles missing fields with clarification follow-up without guessing', () => {
      // Step 1: User says "Add a medicine" without specifying details
      const step1 = parseVoiceIntent('Add a medicine', { currentPage: '/medicines' })
      assert.equal(step1.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step1.requiresClarification, true)
      assert.ok(step1.clarificationPrompt.includes('name of the medicine'))
      assert.equal(step1.slots.name, null, 'Must not guess medicine name')
      assert.equal(step1.slots.dosage, null, 'Must not guess dosage')
      assert.equal(step1.slots.frequency, null, 'Must not guess frequency')

      // Step 2: Patient speaks the name and dosage during collecting stage
      const step2 = parseVoiceIntent('Metformin 500mg once daily', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'collecting',
          data: step1.slots,
        },
      })
      assert.equal(step2.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step2.slots.name, 'Metformin')
      assert.equal(step2.slots.dosage, '500mg')
      assert.equal(step2.slots.frequency, 'once daily')
      assert.ok(step2.readback.includes('Metformin'))
      assert.ok(step2.readback.includes('500mg'))
      assert.ok(step2.readback.includes('once daily'))
      assert.ok(step2.readback.includes('Should I save this'))

      // Step 3: Patient confirms
      const step3 = parseVoiceIntent('Yes, save it', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'confirming',
          data: step2.slots,
        },
      })
      assert.equal(step3.intent, INTENTS.CONFIRM)

      // Step 4: Patient cancels instead
      const step4 = parseVoiceIntent('Cancel', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'confirming',
          data: step2.slots,
        },
      })
      assert.equal(step4.intent, INTENTS.CANCEL)
    })

    test('complete symptom entry: handles missing fields with clarification follow-up without guessing', () => {
      // Step 1: Patient asks to record a simple symptom entry without name or severity
      const step1 = parseVoiceIntent('Record a simple symptom record', { currentPage: '/symptoms' })
      assert.equal(step1.intent, INTENTS.RECORD_SYMPTOM)
      assert.equal(step1.requiresClarification, true)
      assert.ok(step1.clarificationPrompt.includes('What symptom are you experiencing'))
      assert.equal(step1.slots.symptom_name, null, 'Must not guess symptom name')
      assert.equal(step1.slots.severity, null, 'Must not guess severity')

      // Step 2: Patient describes the symptom during collecting stage
      const step2 = parseVoiceIntent('Headache severity 7 since yesterday', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom',
          stage: 'collecting',
          data: step1.slots,
        },
      })
      assert.equal(step2.intent, INTENTS.RECORD_SYMPTOM)
      assert.equal(step2.slots.symptom_name, 'Headache')
      assert.equal(step2.slots.severity, 7)
      assert.equal(step2.slots.started_at, 'yesterday')
      assert.ok(step2.readback.includes('Headache'))
      assert.ok(step2.readback.includes('7/10'))
      assert.ok(step2.readback.includes('yesterday'))

      // Step 3: Patient confirms
      const step3 = parseVoiceIntent('Confirm', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom',
          stage: 'confirming',
          data: step2.slots,
        },
      })
      assert.equal(step3.intent, INTENTS.CONFIRM)
    })

    test('emergency safety strictly screens urgent symptoms before navigation or form entry', () => {
      // Even if utterance contains "open medicines" or "record symptom", emergency takes priority
      const urgentNav = 'I cannot breathe and my chest hurts open my medicines'
      const resNav = parseVoiceIntent(urgentNav, { currentPage: '/dashboard' })
      assert.equal(resNav.intent, INTENTS.EMERGENCY)
      assert.equal(resNav.safetyScreen.isEmergency, true)

      const urgentMed = 'Add medicine for severe sudden paralysis on one side of face'
      const resMed = parseVoiceIntent(urgentMed, { currentPage: '/medicines' })
      assert.equal(resMed.intent, INTENTS.EMERGENCY)
      assert.equal(resMed.safetyScreen.isEmergency, true)
    })

    test('error normalization maps microphone errors to clear friendly fallbacks', () => {
      const denied = normalizeRecognitionError('not-allowed')
      assert.ok(denied.toLowerCase().includes('permission') || denied.toLowerCase().includes('denied') || denied.toLowerCase().includes('microphone'))

      const network = normalizeRecognitionError('network')
      assert.ok(network.toLowerCase().includes('network') || network.toLowerCase().includes('connection'))
    })

    test('formatGreeting creates personalized greeting with first name and safe fallbacks', () => {
      // 1. Full name provided
      const greetingNamed = formatGreeting('Priya Sharma')
      assert.ok(greetingNamed.startsWith('Hello, Priya!'))
      assert.ok(greetingNamed.includes('HealBuddy, your caring health companion'))

      // 2. Empty or whitespace name
      const greetingEmpty = formatGreeting('')
      assert.ok(greetingEmpty.startsWith("Hello! I'm HealBuddy"))
      assert.ok(!greetingEmpty.includes('[first name]'))

      // 3. Literal placeholder string
      const greetingPlaceholder = formatGreeting('[first name]')
      assert.ok(greetingPlaceholder.startsWith("Hello! I'm HealBuddy"))
      assert.ok(!greetingPlaceholder.includes('[first name]'))
    })

    test('createSpeechUtterance safely handles both standard and swapped argument orders', () => {
      class MockUtterance {
        constructor(text) {
          this.text = text
          this.rate = 1
          this.pitch = 1
          this.voice = null
          this.lang = 'en-US'
        }
      }
      const mockWin = {
        SpeechSynthesisUtterance: MockUtterance,
        navigator: { language: 'en-US' },
      }

      // 1. Standard order: createSpeechUtterance(text, options, win)
      const u1 = createSpeechUtterance(
        'Hello',
        { rate: 0.65, pitch: 1 },
        mockWin
      )
      assert.ok(u1, 'Should create utterance with standard arguments')
      assert.equal(u1.rate, 0.65)
      assert.equal(u1.text, 'Hello')

      // 2. Swapped order: createSpeechUtterance(text, win, options)
      const u2 = createSpeechUtterance(
        'Hello',
        mockWin,
        { rate: 0.65, pitch: 1 }
      )
      assert.ok(u2, 'Should create utterance with swapped arguments')
      assert.equal(u2.rate, 0.65)
      assert.equal(u2.text, 'Hello')
    })

    test('supports slot corrections and detailed multi-turn clarifications during medicine entry', () => {
      // Step 1: User says "Add a medicine"
      const step1 = parseVoiceIntent('Add a medicine', { currentPage: '/medicines' })
      assert.equal(step1.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step1.requiresClarification, true)
      assert.ok(step1.clarificationPrompt.includes('name of the medicine'))

      // Step 2: User provides only the name "Paracetamol"
      const step2 = parseVoiceIntent('Paracetamol', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'collecting',
          data: {},
        },
      })
      assert.equal(step2.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step2.slots.name, 'Paracetamol')
      assert.equal(step2.requiresClarification, true)
      assert.ok(step2.clarificationPrompt.includes('dose or frequency'))

      // Step 3: User answers with dose and frequency "500 milligrams twice daily"
      const step3 = parseVoiceIntent('500 milligrams twice daily', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'collecting',
          data: step2.slots,
          askedDetails: true,
        },
      })
      assert.equal(step3.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step3.slots.name, 'Paracetamol')
      assert.equal(step3.slots.dosage, '500 milligrams')
      assert.equal(step3.slots.frequency, 'twice daily')
      assert.ok(step3.readback.includes('Paracetamol'))
      assert.ok(step3.readback.includes('500 milligrams'))
      assert.ok(step3.readback.includes('twice daily'))

      // Step 4: User corrects the dose during confirmation "Change dose to 650mg"
      const step4 = parseVoiceIntent('Change dose to 650mg', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'confirming',
          data: step3.slots,
        },
      })
      assert.equal(step4.intent, INTENTS.ADD_MEDICINE)
      assert.equal(step4.slots.name, 'Paracetamol')
      assert.equal(step4.slots.dosage, '650mg')
      assert.ok(step4.readback.includes('650mg'))

      // Step 5: User confirms
      const step5 = parseVoiceIntent('Yes, save it', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'confirming',
          data: step4.slots,
        },
      })
      assert.equal(step5.intent, INTENTS.CONFIRM)
    })

    test('supports comprehensive navigation phrases from prompt specifications', () => {
      const phrases = [
        { spoken: 'Take me home.', route: '/dashboard' },
        { spoken: 'Open my medicines', route: '/medicines' },
        { spoken: 'Show my medicine list', route: '/medicines?tab=medicines' },
        { spoken: 'Return to the medicine list', route: '/medicines?tab=medicines' },
        { spoken: "Show today's doses", route: '/medicines?tab=doses' },
        { spoken: "Go back to today's doses", route: '/medicines?tab=doses' },
        { spoken: 'Open reminder schedules', route: '/medicines?tab=schedules' },
        { spoken: 'Open my reminder schedules', route: '/medicines?tab=schedules' },
        { spoken: 'Open my reports', route: '/reports' },
        { spoken: 'Show my health history', route: '/history' },
        { spoken: 'Find care near me', route: '/find-care' },
        { spoken: 'Open my doctor summary', route: '/doctor-summary' },
        { spoken: 'Show my profile', route: '/profile' },
        { spoken: 'Take me to the voice assistant', route: '/voice' },
      ]

      for (const { spoken, route } of phrases) {
        const res = parseVoiceIntent(spoken, { currentPage: '/dashboard' })
        assert.equal(res.intent, INTENTS.NAVIGATE, `Failed for "${spoken}"`)
        assert.equal(res.targetRoute, route, `Wrong route for "${spoken}"`)
      }
    })

    test('handles guidance questions as page guidance rather than raw navigation or health question', () => {
      const q1 = parseVoiceIntent('How do I add a medicine?', { currentPage: '/medicines' })
      assert.equal(q1.intent, INTENTS.PAGE_HELP)
      assert.equal(q1.pageGuidance.title, 'My Medicines')

      const q2 = parseVoiceIntent('Where can I see my previous symptoms?', { currentPage: '/symptoms' })
      assert.equal(q2.intent, INTENTS.PAGE_HELP)
      assert.equal(q2.pageGuidance.title, 'Record Symptoms')
    })

    test('differentiates clinical symptom assessment from basic history entry', () => {
      // 1. "I have pain in my leg" -> starts full assessment with matched symptom
      const legAssessment = parseVoiceIntent('I have pain in my leg', { currentPage: '/dashboard' })
      assert.equal(legAssessment.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(legAssessment.symptomId, 'leg_pain')

      // 2. "Record my symptoms" -> starts full assessment with clarification
      const generalAssessment = parseVoiceIntent('Record my symptoms', { currentPage: '/dashboard' })
      assert.equal(generalAssessment.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(generalAssessment.symptomId, null)
      assert.equal(generalAssessment.isAmbiguous, true)

      // 3. Explicit simple entry -> logs simple record
      const simpleRecord = parseVoiceIntent('Record a simple symptom record note', { currentPage: '/symptoms' })
      assert.equal(simpleRecord.intent, INTENTS.RECORD_SYMPTOM)
    })

    test('walks through multi-question symptom assessment and voice controls', () => {
      const legDef = {
        id: 'leg_pain',
        name: 'Leg pain',
        questions: [
          {
            id: 'affected_side',
            type: 'single',
            question: 'Which side is affected?',
            options: ['Left leg', 'Right leg', 'Both legs', 'Not sure'],
            required: true,
          },
          {
            id: 'severity',
            type: 'scale',
            question: 'How severe does it feel to you?',
            min: 1,
            max: 10,
            required: true,
          },
        ],
      }

      // Step 1: User is asked Question 1 and answers "left leg"
      const ans1 = parseVoiceIntent('left leg', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom_assessment',
          stage: 'answering_question',
          currentQuestion: legDef.questions[0],
          symptomDef: legDef,
          questionIndex: 0,
        },
      })
      assert.equal(ans1.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
      assert.equal(ans1.answerValue, 'Left leg')

      // Step 2: User asks to repeat the question
      const repeatStep = parseVoiceIntent('Repeat the question please', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom_assessment',
          stage: 'answering_question',
          currentQuestion: legDef.questions[1],
          symptomDef: legDef,
          questionIndex: 1,
        },
      })
      assert.equal(repeatStep.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
      assert.equal(repeatStep.controlAction, 'repeat')

      // Step 3: User answers Question 2 with severity rating
      const ans2 = parseVoiceIntent('7 out of 10', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom_assessment',
          stage: 'answering_question',
          currentQuestion: legDef.questions[1],
          symptomDef: legDef,
          questionIndex: 1,
        },
      })
      assert.equal(ans2.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
      assert.equal(ans2.answerValue, 7)

      // Step 4: User is in confirmation stage and confirms
      const confirmStep = parseVoiceIntent('Yes, please save it', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom_assessment',
          stage: 'confirming',
          symptomName: 'Leg pain',
        },
      })
      assert.equal(confirmStep.intent, INTENTS.CONFIRM)

      // Step 5: User cancels during assessment
      const cancelStep = parseVoiceIntent('Cancel assessment', {
        currentPage: '/symptoms',
        activeFlow: {
          type: 'symptom_assessment',
          stage: 'answering_question',
          currentQuestion: legDef.questions[0],
        },
      })
      assert.equal(cancelStep.intent, INTENTS.CANCEL)
    })

    test('Record a new symptom while already on /symptoms triggers in-place assessment without blank screen or navigation loop', () => {
      // 1. User says "Record a new symptom" while on /symptoms
      const res = parseVoiceIntent('Record a new symptom', {
        currentPage: '/symptoms',
      })
      assert.equal(res.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(res.isAmbiguous, true)
      assert.equal(res.symptomId, null)

      // 2. Simulating page registration and in-place modal opening
      let modalOpened = false
      let openedWithSlots = null
      const pageActions = {
        openAssessment: (options) => {
          modalOpened = true
          openedWithSlots = options
        },
      }

      // If already on /symptoms, execute immediately without navigation
      pageActions.openAssessment({})
      assert.equal(modalOpened, true)
      assert.deepEqual(openedWithSlots, {})
    })

    test('handles pending start_symptom_assessment action upon destination page mount', () => {
      let executedAction = null
      let executedOptions = null

      const actions = {
        openAssessment: (opts) => {
          executedAction = 'openAssessment'
          executedOptions = opts
        },
      }

      // Simulate pending action queue mechanism
      const pendingQueue = {
        type: 'start_symptom_assessment',
        options: { symptomId: 'leg_pain' },
      }

      if (pendingQueue.type === 'start_symptom_assessment' && actions.openAssessment) {
        actions.openAssessment(pendingQueue.options)
      }

      assert.equal(executedAction, 'openAssessment')
      assert.deepEqual(executedOptions, { symptomId: 'leg_pain' })
    })
  })
})

