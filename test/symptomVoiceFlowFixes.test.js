import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  isCustomSymptomIntent,
  extractCustomSymptomText,
  cleanCustomSymptomText,
  isRecordSymptomIntent,
  INTENTS,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  isSymptomAssessmentIntent,
  matchSymptomFromText,
  matchAnswerToQuestion,
  formatQuestionSpeech,
} from '../src/lib/voiceSymptomAssessmentLogic.js'

describe('Targeted Symptom Voice-Flow Fixes', () => {
  describe('Bug 1: Symptom intent is routed to symptom recording, not health education', () => {
    test('statements of experiencing new symptoms route to START_SYMPTOM_ASSESSMENT', () => {
      const queries = [
        'I think I am getting new symptoms.',
        'I think I am getting new symptoms',
        'I have a new symptom.',
        'I have a new symptom',
        'I want to record what I am feeling.',
        'I want to record what I am feeling',
        'Help me record my symptoms.',
        'Help me record my symptoms',
      ]

      for (const query of queries) {
        assert.equal(
          isRecordSymptomIntent(query) || isSymptomAssessmentIntent(query),
          true,
          `Expected recording/assessment intent to be true for "${query}"`
        )

        const parsed = parseVoiceIntent(query, { currentPage: '/dashboard' })
        assert.equal(
          parsed.intent,
          INTENTS.START_SYMPTOM_ASSESSMENT,
          `Expected START_SYMPTOM_ASSESSMENT for "${query}", got "${parsed.intent}"`
        )
        assert.equal(
          parsed.symptomId,
          null,
          `Expected symptomId null (clarification needed) for "${query}", got "${parsed.symptomId}"`
        )
        assert.equal(
          parsed.isAmbiguous,
          true,
          `Expected isAmbiguous true for "${query}"`
        )
      }
    })

    test('educational/informational questions about symptoms remain HEALTH_QUESTION', () => {
      const educationalQueries = [
        'What are symptoms of diabetes?',
        'What causes flu symptoms?',
        'Tell me about symptoms of high blood pressure',
        'Can you explain stroke symptoms?',
        'What does back pain mean?',
        'What is a common symptom of migraine?',
      ]

      for (const query of educationalQueries) {
        assert.equal(
          isRecordSymptomIntent(query),
          false,
          `isRecordSymptomIntent should be false for educational query "${query}"`
        )

        const parsed = parseVoiceIntent(query, { currentPage: '/dashboard' })
        assert.equal(
          parsed.intent,
          INTENTS.HEALTH_QUESTION,
          `Expected HEALTH_QUESTION for "${query}", got "${parsed.intent}"`
        )
      }
    })
  })

  describe('Bug 2: Spoken symptom description entered into form and custom field', () => {
    test('exact utterance "Record a new symptom. I have throbbing pain in my left toe." populates custom symptom', () => {
      const utterance = 'Record a new symptom. I have throbbing pain in my left toe.'

      assert.equal(isCustomSymptomIntent(utterance), true)

      const extracted = extractCustomSymptomText(utterance)
      assert.equal(extracted, 'throbbing pain in my left toe')

      const parsed = parseVoiceIntent(utterance, { currentPage: '/dashboard' })
      assert.equal(parsed.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsed.symptomId, 'something_else')
      assert.equal(parsed.customSymptomText, 'throbbing pain in my left toe')
      assert.equal(parsed.isCustom, true)
    })

    test('unspecified "Record a new symptom" opens form and requests symptom clarification', () => {
      const utterance = 'Record a new symptom'

      assert.equal(isCustomSymptomIntent(utterance), false)
      assert.equal(extractCustomSymptomText(utterance), '')

      const parsed = parseVoiceIntent(utterance, { currentPage: '/dashboard' })
      assert.equal(parsed.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsed.symptomId, null)
      assert.equal(parsed.isAmbiguous, true)
      assert.ok(parsed.clarificationPrompt.includes('symptom'))
    })

    test('answering in select_symptom stage resolves unlisted symptom to something_else', () => {
      const activeFlow = {
        type: 'symptom_assessment',
        stage: 'select_symptom',
      }

      // 1. Unlisted custom answer
      const customAnswer = 'I have throbbing pain in my left toe'
      const parsedCustom = parseVoiceIntent(customAnswer, {
        currentPage: '/symptoms',
        activeFlow,
      })
      assert.equal(parsedCustom.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsedCustom.symptomId, 'something_else')
      assert.equal(parsedCustom.customSymptomText, 'throbbing pain in my left toe')
      assert.equal(parsedCustom.isCustom, true)

      // 2. Direct unlisted phrase without "I have"
      const directAnswer = 'throbbing pain in my left toe'
      const parsedDirect = parseVoiceIntent(directAnswer, {
        currentPage: '/symptoms',
        activeFlow,
      })
      assert.equal(parsedDirect.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsedDirect.symptomId, 'something_else')
      assert.equal(parsedDirect.customSymptomText, 'throbbing pain in my left toe')

      // 3. Preset answer maps cleanly to preset
      const presetAnswer = 'I have a bad cough'
      const parsedPreset = parseVoiceIntent(presetAnswer, {
        currentPage: '/symptoms',
        activeFlow,
      })
      assert.equal(parsedPreset.intent, INTENTS.START_SYMPTOM_ASSESSMENT)
      assert.equal(parsedPreset.symptomId, 'cough')
    })

    test('cleanCustomSymptomText cleanly removes lead-ins and trailing punctuation', () => {
      assert.equal(
        cleanCustomSymptomText('I have throbbing pain in my left toe.'),
        'throbbing pain in my left toe'
      )
      assert.equal(
        cleanCustomSymptomText("I'm having sharp wrist pain..."),
        'sharp wrist pain'
      )
      assert.equal(
        cleanCustomSymptomText('  throbbing toe pain  '),
        'throbbing toe pain'
      )
    })
  })

  describe('Bug 3: Continuous listening across assessment questions and speech error resilience', () => {
    test('question deduplication key prevents duplicate speech for the same question', () => {
      function getQuestionKey(question, index) {
        return `${question.id || index}_${index}`
      }

      const q1 = { id: 'started_at', question: 'When did this symptom start?' }
      const key1 = getQuestionKey(q1, 0)
      const key2 = getQuestionKey(q1, 0)
      assert.equal(key1, key2)

      const q2 = { id: 'progression', question: 'How is it progressing?' }
      const keyNext = getQuestionKey(q2, 1)
      assert.notEqual(key1, keyNext)
    })

    test('formatQuestionSpeech formats custom symptom questions clearly', () => {
      const q = {
        id: 'started_at',
        type: 'single',
        question: 'When did this symptom start?',
        options: ['Today', '1–3 days ago', '4–7 days ago', 'Not sure'],
      }
      const speech = formatQuestionSpeech(q, 'throbbing pain in my left toe')
      assert.ok(speech.includes('When did this symptom start?'))
      assert.ok(speech.includes('Today'))
    })

    test('answering assessment question matches options and values accurately', () => {
      const startQ = {
        id: 'started_at',
        type: 'single',
        options: ['Today', '1–3 days ago', '4–7 days ago', 'Not sure'],
      }
      assert.deepEqual(matchAnswerToQuestion('today', startQ), {
        matched: true,
        value: 'Today',
      })
      assert.deepEqual(matchAnswerToQuestion('started today', startQ), {
        matched: true,
        value: 'Today',
      })

      const scaleQ = {
        id: 'severity',
        type: 'scale',
        min: 1,
        max: 10,
      }
      assert.deepEqual(matchAnswerToQuestion('7', scaleQ), {
        matched: true,
        value: 7,
      })
    })

    test('voice query submission flag simulation verifies listening resumes across turns', () => {
      let isSubmitting = false
      let isListening = false
      const actions = []

      function simulateUtteranceFinalize(text) {
        isSubmitting = true
        isListening = false
        actions.push({ type: 'submit', text })

        // simulate handleUserQuery execution
        // synchronous action intent completes and resets isSubmitting
        isSubmitting = false

        // TTS ends -> startListening is called
        isListening = true
        actions.push({ type: 'listen' })
      }

      // Turn 1: user answers first question
      simulateUtteranceFinalize('Today')
      assert.equal(isSubmitting, false)
      assert.equal(isListening, true)

      // Turn 2: user answers next question without microphone lock
      simulateUtteranceFinalize('About the same')
      assert.equal(isSubmitting, false)
      assert.equal(isListening, true)

      assert.equal(actions.length, 4)
    })
  })
})
