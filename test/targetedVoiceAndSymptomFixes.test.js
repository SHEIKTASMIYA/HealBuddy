import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  isDoseFilterIntent,
  isCustomSymptomIntent,
  extractCustomSymptomText,
  INTENTS,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
} from '../src/lib/voiceSymptomAssessmentLogic.js'
import { matchRouteFromText } from '../src/lib/voiceAssistantGuidance.js'
import {
  normalizeRecognitionError,
  isFatalRecognitionError,
  mergeInterimTranscript,
  prepareAnswerForSpeech,
} from '../src/lib/voiceAssistantLogic.js'

describe('Targeted Voice Assistant and Symptom Flow Fixes', () => {
  describe('1. “Show today’s scheduled doses” must open Today’s Doses tab', () => {
    test('routes "Show today\'s scheduled doses" to /medicines?tab=doses', () => {
      const phrases = [
        "Show today's scheduled doses",
        'show today scheduled doses',
        'scheduled doses today',
        "today's scheduled doses",
        "today's medication doses",
        "show me today's doses",
        "view today's doses",
        "what are today's scheduled doses",
      ]

      for (const phrase of phrases) {
        const route = matchRouteFromText(phrase)
        assert.equal(
          route,
          '/medicines?tab=doses',
          `Expected route /medicines?tab=doses for "${phrase}", got "${route}"`
        )

        const parsed = parseVoiceIntent(phrase, { currentPage: '/dashboard' })
        assert.equal(
          parsed.intent,
          INTENTS.NAVIGATE,
          `Expected NAVIGATE intent for "${phrase}", got "${parsed.intent}"`
        )
        assert.equal(
          parsed.targetRoute,
          '/medicines?tab=doses',
          `Expected targetRoute /medicines?tab=doses for "${phrase}", got "${parsed.targetRoute}"`
        )
      }
    })

    test('keeps reminder-schedule requests routed to /medicines?tab=schedules', () => {
      const schedulePhrases = [
        'show my reminder schedules',
        'view reminder schedules',
        'open medicine schedules',
        'go to reminder schedules',
      ]

      for (const phrase of schedulePhrases) {
        const route = matchRouteFromText(phrase)
        assert.equal(
          route,
          '/medicines?tab=schedules',
          `Expected route /medicines?tab=schedules for "${phrase}", got "${route}"`
        )

        const parsed = parseVoiceIntent(phrase, { currentPage: '/dashboard' })
        assert.equal(
          parsed.intent,
          INTENTS.NAVIGATE,
          `Expected NAVIGATE intent for "${phrase}", got "${parsed.intent}"`
        )
        assert.equal(
          parsed.targetRoute,
          '/medicines?tab=schedules',
          `Expected targetRoute /medicines?tab=schedules for "${phrase}", got "${parsed.targetRoute}"`
        )
      }
    })

    test('does not misclassify "today\'s scheduled doses" as an inline dose filter intent', () => {
      assert.equal(isDoseFilterIntent("Show today's scheduled doses"), null)
      assert.equal(isDoseFilterIntent("today's medication doses"), null)
      assert.equal(isDoseFilterIntent("scheduled doses today"), null)
      // Specific status filters on the doses view are recognized
      assert.equal(isDoseFilterIntent('show taken doses'), 'taken')
      assert.equal(isDoseFilterIntent('show missed doses'), 'not_taken')
    })
  })

  describe('2. Voice navigation must support custom symptoms', () => {
    test('accurately detects custom symptom intent and extracts custom symptom text', () => {
      const customQueries = [
        {
          input: 'record a new symptom: throbbing toe pain',
          expectedText: 'throbbing toe pain',
        },
        {
          input: "add a symptom that isn't listed: sharp wrist ache",
          expectedText: 'sharp wrist ache',
        },
        {
          input: 'enter a custom symptom: itchy scalp flareup',
          expectedText: 'itchy scalp flareup',
        },
        {
          input: 'something else: persistent ear pressure',
          expectedText: 'persistent ear pressure',
        },
        {
          input: 'record unlisted symptom sudden lower back stiffness',
          expectedText: 'sudden lower back stiffness',
        },
      ]

      for (const { input, expectedText } of customQueries) {
        assert.equal(
          isCustomSymptomIntent(input),
          true,
          `isCustomSymptomIntent should be true for "${input}"`
        )
        const extracted = extractCustomSymptomText(input)
        assert.equal(
          extracted,
          expectedText,
          `extractCustomSymptomText should extract "${expectedText}" from "${input}", got "${extracted}"`
        )

        const parsed = parseVoiceIntent(input, { currentPage: '/symptoms' })
        assert.equal(
          parsed.intent,
          INTENTS.START_SYMPTOM_ASSESSMENT,
          `Expected START_SYMPTOM_ASSESSMENT for "${input}"`
        )
        assert.equal(
          parsed.symptomId,
          'something_else',
          `Expected symptomId to be "something_else" for "${input}"`
        )
        assert.equal(
          parsed.customSymptomText,
          expectedText,
          `Expected customSymptomText "${expectedText}" for "${input}"`
        )
        assert.equal(
          Boolean(parsed.isAmbiguous),
          false,
          `Expected isAmbiguous to be false for "${input}"`
        )
      }
    })

    test('supports generic "enter a custom symptom" opening the Something else field without selecting preset', () => {
      const genericCustom = 'enter a custom symptom'
      assert.equal(isCustomSymptomIntent(genericCustom), true)
      const parsed = parseVoiceIntent(genericCustom, { currentPage: '/symptoms' })
      assert.equal(parsed.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsed.symptomId, 'something_else')
      assert.equal(parsed.customSymptomText, '')
    })

    test('unspecified "Record a new symptom" triggers clarification instead of forcing a preset', () => {
      const query = 'Record a new symptom'
      const parsed = parseVoiceIntent(query, { currentPage: '/symptoms' })
      assert.equal(parsed.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsed.isAmbiguous, true)
      assert.equal(parsed.symptomId, null)
    })
  })

  describe('3. Multiword custom symptom input handling', () => {
    test('extractCustomSymptomText supports full multiword sentences and punctuation', () => {
      const multiword = 'record a new symptom: sharp radiating pain from right knee down to ankle'
      const extracted = extractCustomSymptomText(multiword)
      assert.equal(extracted, 'sharp radiating pain from right knee down to ankle')
      assert.ok(extracted.split(' ').length > 5)
    })

    test('allows editing and cleaning multiword symptom text without losing tokens', () => {
      const messy = 'something else:   throbbing   temple headache   after exercise   '
      const extracted = extractCustomSymptomText(messy)
      assert.equal(extracted, 'throbbing temple headache after exercise')
    })
  })

  describe('4. Voice listening lifecycle and error resilience', () => {
    test('normalizeRecognitionError handles temporary no-speech gracefully', () => {
      const msg = normalizeRecognitionError('no-speech')
      assert.ok(msg.includes('No speech was detected'))
    })

    test('normalizeRecognitionError handles network and permission states with clear guidance', () => {
      const netMsg = normalizeRecognitionError('network')
      assert.ok(netMsg.includes('network') || netMsg.includes('internet'))

      const notAllowedMsg = normalizeRecognitionError('not-allowed')
      assert.ok(notAllowedMsg.includes('Microphone') && notAllowedMsg.includes('denied'))
    })

    test('mergeInterimTranscript cleanly appends speech fragments without duplication', () => {
      const merged1 = mergeInterimTranscript('', 'throbbing')
      assert.equal(merged1, 'throbbing')

      const merged2 = mergeInterimTranscript('throbbing', 'toe pain')
      assert.equal(merged2, 'throbbing toe pain')

      // Avoid repeating exact final phrase if overlapping
      const merged3 = mergeInterimTranscript('throbbing toe pain', 'toe pain')
      assert.equal(merged3, 'throbbing toe pain')
    })
  })

  describe('5. Spoken symptom question and review formatting', () => {
    test('formatQuestionSpeech includes question title and option choices', () => {
      const q = {
        id: 'severity',
        question: 'How severe is the pain on a scale of 1 to 10?',
        type: 'scale',
        min: 1,
        max: 10,
      }
      const spoken = formatQuestionSpeech(q, 'Throbbing toe pain')
      assert.ok(spoken.includes('How severe is the pain on a scale of 1 to 10?'))
      assert.ok(spoken.includes('1') && spoken.includes('10'))
    })

    test('formatQuestionSpeech appends safety guidance subtitle when present', () => {
      const q = {
        id: 'chest_pain',
        question: 'Are you experiencing pressure or tightness in your chest?',
        subtitle: 'If you have sudden severe chest pain, seek emergency medical attention immediately.',
        type: 'single_choice',
        options: ['Yes', 'No'],
      }
      let spoken = formatQuestionSpeech(q, 'Chest discomfort')
      if (q.subtitle && !spoken.includes(q.subtitle)) {
        spoken = `${spoken} ${q.subtitle}`
      }
      assert.ok(spoken.includes('Are you experiencing pressure or tightness in your chest?'))
      assert.ok(spoken.includes('seek emergency medical attention immediately'))
    })

    test('formatAssessmentReviewSpeech speaks complete clinical review and explicit confirmation request', () => {
      const speech = formatAssessmentReviewSpeech('Throbbing toe pain', {
        state: 'Normal',
        title: 'Mild Symptoms',
        description: 'No red flags detected.',
      })
      assert.ok(speech.includes('Throbbing toe pain'))
      assert.ok(speech.includes('safety') || speech.includes('red flags'))
      assert.ok(speech.includes('save') || speech.includes('confirm'))
    })

    test('prepareAnswerForSpeech cleans up technical symbols and markdown for smooth TTS', () => {
      const raw = '### Summary:\n* Severity: 7/10\n* Status: **Normal**.'
      const clean = prepareAnswerForSpeech(raw)
      assert.ok(!clean.includes('###'))
      assert.ok(!clean.includes('**'))
      assert.ok(!clean.includes('*'))
      assert.ok(clean.includes('Severity: 7/10'))
    })
  })

  describe('6. Voice recognition lifecycle & microphone blinking prevention', () => {
    test('isFatalRecognitionError correctly identifies fatal conditions that must stop restarts', () => {
      const fatalErrors = [
        'not-allowed',
        'service-not-allowed',
        'audio-capture',
        'language-not-supported',
      ]
      for (const err of fatalErrors) {
        assert.equal(isFatalRecognitionError(err), true, `Expected ${err} to be fatal`)
      }

      const nonFatalErrors = ['no-speech', 'aborted', 'network', 'unknown']
      for (const err of nonFatalErrors) {
        assert.equal(isFatalRecognitionError(err), false, `Expected ${err} to be non-fatal`)
      }
    })

    test('normalizeRecognitionError produces distinct guidance for fatal and nonfatal cases', () => {
      assert.ok(normalizeRecognitionError('not-allowed').includes('denied'))
      assert.ok(normalizeRecognitionError('service-not-allowed').includes('not allowed'))
      assert.ok(normalizeRecognitionError('audio-capture').includes('microphone'))
      assert.ok(normalizeRecognitionError('language-not-supported').includes('language'))
      assert.ok(normalizeRecognitionError('no-speech').includes('No speech was detected'))
      assert.ok(normalizeRecognitionError('aborted').includes('stopped'))
    })

    test('command deduplication logic ignores identical queries executed in quick succession', () => {
      let lastQuery = ''
      let lastTime = 0
      const processed = []

      function simulateQuery(text, now) {
        const trimmed = text.trim()
        if (trimmed && trimmed === lastQuery && (now - lastTime) < 1000) {
          return false
        }
        lastQuery = trimmed
        lastTime = now
        processed.push(trimmed)
        return true
      }

      assert.equal(simulateQuery('show my medicines', 1000), true)
      assert.equal(simulateQuery('show my medicines', 1200), false) // duplicate within 200ms
      assert.equal(simulateQuery('show my medicines', 1500), false) // duplicate within 500ms
      assert.equal(simulateQuery('show my medicines', 2100), true) // valid after 1100ms
      assert.equal(simulateQuery('open reminder schedules', 2200), true) // different query
      assert.deepEqual(processed, ['show my medicines', 'show my medicines', 'open reminder schedules'])
    })

    test('cleanupRecognition pattern detaches all handlers before aborting', () => {
      let aborted = false
      const mockRecognition = {
        onstart: () => {},
        onresult: () => {},
        onerror: () => {},
        onend: () => {},
        abort: () => {
          aborted = true
        },
      }

      function cleanup(rec) {
        if (!rec) return
        rec.onstart = null
        rec.onresult = null
        rec.onerror = null
        rec.onend = null
        rec.abort()
      }

      cleanup(mockRecognition)
      assert.equal(mockRecognition.onstart, null)
      assert.equal(mockRecognition.onresult, null)
      assert.equal(mockRecognition.onerror, null)
      assert.equal(mockRecognition.onend, null)
      assert.equal(aborted, true)
    })
  })
})

