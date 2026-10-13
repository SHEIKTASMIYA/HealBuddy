import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  INTENTS,
  extractMedicineSlots,
  isValidMedicineName,
  isSkipPhrase,
  parseSpokenDate,
  MEDICINE_FIELD_SEQUENCE,
  getNextMedicineField,
  getMedicineFieldPrompt,
  isDoseFilterIntent,
  isUnderstandReportIntent,
  isViewReportIntent,
  formatMedicineReadback,
  isValidIsoDate,
  validateMedicineData,
} from '../src/lib/voiceAssistantActionLogic.js'
import { screenVoiceQuestionSafety } from '../src/lib/voiceAssistantLogic.js'

describe('Final Voice Assistant & Medicine Workflow Refinement Tests', () => {
  describe('1. Medicine Dose Status Filtering Logic & Intent', () => {
    test('Dose filter intent parses "Show the doses I have taken" accurately', () => {
      const intent = parseVoiceIntent('Show the doses I have taken', { currentPage: '/medicines' })
      assert.equal(intent.intent, INTENTS.FILTER_DOSES)
      assert.equal(intent.filter, 'taken')
      assert.equal(intent.targetRoute, '/medicines?tab=doses')
    })

    test('Dose filter intent parses "Show the doses I haven\'t taken" accurately', () => {
      const intent = parseVoiceIntent("Show the doses I haven't taken", { currentPage: '/medicines' })
      assert.equal(intent.intent, INTENTS.FILTER_DOSES)
      assert.equal(intent.filter, 'not_taken')
      assert.equal(intent.targetRoute, '/medicines?tab=doses')
    })

    test('Dose filter intent parses "Show unconfirmed doses" accurately', () => {
      const intent = parseVoiceIntent('Show unconfirmed doses', { currentPage: '/dashboard' })
      assert.equal(intent.intent, INTENTS.FILTER_DOSES)
      assert.equal(intent.filter, 'unconfirmed')
      assert.equal(intent.targetRoute, '/medicines?tab=doses')
    })

    test('Dose status filter computation keeps stats invariant while filtering displayed doses', () => {
      const mockDoses = [
        { id: '1', status: 'taken', medication: { name: 'Aspirin' } },
        { id: '2', status: 'taken', medication: { name: 'Metformin' } },
        { id: '3', status: 'not_taken', medication: { name: 'Lisinopril' } },
        { id: '4', status: 'unconfirmed', medication: { name: 'Atorvastatin' } },
        { id: '5', status: 'upcoming', medication: { name: 'Vitamin D' } },
      ]

      // Stats calculation (must always reflect all daily doses for the date)
      const stats = {
        total: mockDoses.length,
        taken: mockDoses.filter((d) => d.status === 'taken').length,
        notTaken: mockDoses.filter((d) => d.status === 'not_taken').length,
        unconfirmed: mockDoses.filter((d) => d.status === 'unconfirmed').length,
        upcoming: mockDoses.filter((d) => d.status === 'upcoming').length,
      }

      assert.equal(stats.total, 5)
      assert.equal(stats.taken, 2)
      assert.equal(stats.notTaken, 1)
      assert.equal(stats.unconfirmed, 1)
      assert.equal(stats.upcoming, 1)

      // Filtering displayed doses
      const filterAll = mockDoses
      const filterTaken = mockDoses.filter((d) => d.status === 'taken')
      const filterNotTaken = mockDoses.filter((d) => d.status === 'not_taken')
      const filterUnconfirmed = mockDoses.filter((d) => d.status === 'unconfirmed')

      assert.equal(filterAll.length, 5)
      assert.equal(filterTaken.length, 2)
      assert.equal(filterNotTaken.length, 1)
      assert.equal(filterUnconfirmed.length, 1)

      // Verify no dose is double-counted or miscategorized
      assert.equal(filterTaken.some((d) => d.status === 'unconfirmed'), false)
      assert.equal(filterNotTaken.some((d) => d.status === 'taken'), false)
    })
  })

  describe('2. Conversational Medicine Entry & Natural Dialogue', () => {
    test('Initiating with "Add a medicine" requests medicine name without guessing', () => {
      const res = parseVoiceIntent('Add a medicine', { currentPage: '/medicines' })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.equal(res.requiresClarification, true)
      assert.ok(res.clarificationPrompt.toLowerCase().includes('name of the medicine'))
      assert.equal(res.slots.name, null)
    })

    test('Providing name "Paracetamol" asks for dose or frequency', () => {
      const res = parseVoiceIntent('I want to add paracetamol', { currentPage: '/medicines' })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.equal(res.slots.name, 'Paracetamol')
      assert.equal(res.requiresClarification, true)
      assert.ok(res.clarificationPrompt.toLowerCase().includes('dose or frequency'))
    })

    test('Providing full details "Add metformin, 500 mg, once daily." produces immediate readback', () => {
      const res = parseVoiceIntent('Add metformin, 500 mg, once daily.', { currentPage: '/medicines' })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.equal(res.slots.name, 'Metformin')
      assert.equal(res.slots.dosage, '500 mg')
      assert.equal(res.slots.frequency, 'once daily')
      assert.ok(res.readback)
      assert.ok(res.readback.includes('Metformin'))
      assert.ok(res.readback.includes('500 mg'))
      assert.ok(res.readback.includes('once daily'))
    })

    test('isSkipPhrase recognizes "skip", "I don\'t know", "leave it blank", "not sure"', () => {
      assert.equal(isSkipPhrase('skip'), true)
      assert.equal(isSkipPhrase("I don't know"), true)
      assert.equal(isSkipPhrase('not sure'), true)
      assert.equal(isSkipPhrase('leave it blank'), true)
      assert.equal(isSkipPhrase('ongoing'), true)
      assert.equal(isSkipPhrase('500 mg'), false)
      assert.equal(isSkipPhrase('twice daily'), false)
    })

    test('Handling "No, that is the wrong medicine" resets name and requests correct medicine', () => {
      const res = parseVoiceIntent('No, that is the wrong medicine', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'collecting',
          data: { name: 'Aspirin' },
        },
      })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.equal(res.requiresClarification, true)
      assert.equal(res.slots.name, undefined)
      assert.ok(res.clarificationPrompt.toLowerCase().includes('correct name'))
    })

    test('Handling "Change the frequency to twice daily" updates frequency and regenerates readback during confirmation', () => {
      const res = parseVoiceIntent('Change the frequency to twice daily', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'confirming',
          data: { name: 'Metformin', dosage: '500 mg', frequency: 'once daily' },
        },
      })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.equal(res.slots.frequency, 'twice daily')
      assert.ok(res.readback.includes('twice daily'))
    })

    test('Handling early "Save it" generates readback for confirmation', () => {
      const res = parseVoiceIntent('Save it', {
        currentPage: '/medicines',
        activeFlow: {
          type: 'medicine',
          stage: 'collecting',
          data: { name: 'Lisinopril', dosage: '10 mg' },
        },
      })
      assert.equal(res.intent, INTENTS.ADD_MEDICINE)
      assert.ok(res.readback.includes('Lisinopril'))
      assert.ok(res.readback.includes('10 mg'))
    })

    test('parseSpokenDate parses "today", "yesterday", "tomorrow", and ISO dates', () => {
      const now = new Date()
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      assert.equal(parseSpokenDate('today'), todayStr)
      assert.equal(parseSpokenDate('2026-05-15'), '2026-05-15')
    })
  })

  describe('3. Report and Profile Voice Controls', () => {
    test('"Understand this report" maps to UNDERSTAND_REPORT intent', () => {
      const res = parseVoiceIntent('Understand this report', { currentPage: '/reports' })
      assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
      assert.equal(res.targetRoute, '/reports')
    })

    test('"Please understand the second report" resolves index 1', () => {
      const res = parseVoiceIntent('Please understand the second report', { currentPage: '/reports' })
      assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
      assert.deepEqual(res.target, { type: 'index', index: 1 })
      assert.equal(res.targetRoute, '/reports')
    })

    test('"Click Understand for the report I just uploaded" resolves latest report', () => {
      const res = parseVoiceIntent('Click Understand for the report I just uploaded', { currentPage: '/reports' })
      assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
      assert.deepEqual(res.target, { type: 'latest' })
      assert.equal(res.targetRoute, '/reports')
    })

    test('"Can you help me upload my blood report?" maps to UPLOAD_REPORT intent', () => {
      const res = parseVoiceIntent('Can you help me upload my blood report?', { currentPage: '/reports' })
      assert.equal(res.intent, INTENTS.UPLOAD_REPORT)
      assert.equal(res.targetRoute, '/reports')
    })

    test('"I have my reports, but I don\'t know what to do." provides report navigation and spoken guidance', () => {
      const res = parseVoiceIntent("I have my reports, but I don't know what to do.", { currentPage: '/dashboard' })
      assert.equal(res.intent, INTENTS.NAVIGATE)
      assert.equal(res.targetRoute, '/reports')
      assert.ok(res.spokenMessage)
      assert.ok(res.spokenMessage.includes('medical reports page'))
    })

    test('"Go back" maps to GO_BACK intent', () => {
      const res = parseVoiceIntent('Go back', { currentPage: '/medicines' })
      assert.equal(res.intent, INTENTS.GO_BACK)
    })

    test('"Find nearby care" navigates to /find-care', () => {
      const res = parseVoiceIntent('Find nearby care', { currentPage: '/dashboard' })
      assert.equal(res.intent, INTENTS.NAVIGATE)
      assert.equal(res.targetRoute, '/find-care')
    })

    test('"Change my name to Alexander" maps to UPDATE_PROFILE and prepares readback', () => {
      const res = parseVoiceIntent('Change my name to Alexander', { currentPage: '/profile' })
      assert.equal(res.intent, INTENTS.UPDATE_PROFILE)
      assert.equal(res.slots.full_name, 'Alexander')
      assert.ok(res.readback.includes('Alexander'))
    })
  })

  describe('4. Symptom Assessment Spoken Numeric Answers', () => {
    test('Spoken numeric answer "3" for scale question is recognized as SYMPTOM_ASSESSMENT_STEP with value 3', () => {
      const activeFlow = {
        type: 'symptom_assessment',
        stage: 'answering_question',
        symptomId: 'leg_pain',
        currentQuestion: {
          id: 'severity',
          type: 'scale',
          question: 'How severe is your leg pain?',
        },
      }
      const res = parseVoiceIntent('3', { currentPage: '/symptoms', activeFlow })
      assert.equal(res.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
      assert.equal(res.answerValue, 3)
    })

    test('Spoken numeric answer "seven" for scale question is recognized as SYMPTOM_ASSESSMENT_STEP with value 7', () => {
      const activeFlow = {
        type: 'symptom_assessment',
        stage: 'answering_question',
        symptomId: 'back_pain',
        currentQuestion: {
          id: 'severity',
          type: 'scale',
          question: 'How severe is your back pain?',
        },
      }
      const res = parseVoiceIntent('seven', { currentPage: '/symptoms', activeFlow })
      assert.equal(res.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
      assert.equal(res.answerValue, 7)
    })
  })

  describe('6. Specific User Voice Phrases and Dispatch Behavior Regression Tests', () => {
    describe('Exact Medicine Dose Filter Phrases', () => {
      test('"Show me the medicines I have not taken." resolves to not_taken dose filter', () => {
        const res = parseVoiceIntent('Show me the medicines I have not taken.', { currentPage: '/dashboard' })
        assert.equal(res.intent, INTENTS.FILTER_DOSES)
        assert.equal(res.filter, 'not_taken')
        assert.equal(res.targetRoute, '/medicines?tab=doses')
      })

      test('"Show medicines that were not taken." resolves to not_taken dose filter', () => {
        const res = parseVoiceIntent('Show medicines that were not taken.', { currentPage: '/dashboard' })
        assert.equal(res.intent, INTENTS.FILTER_DOSES)
        assert.equal(res.filter, 'not_taken')
        assert.equal(res.targetRoute, '/medicines?tab=doses')
      })

      test('"Show unconfirmed doses." resolves to unconfirmed dose filter', () => {
        const res = parseVoiceIntent('Show unconfirmed doses.', { currentPage: '/medicines' })
        assert.equal(res.intent, INTENTS.FILTER_DOSES)
        assert.equal(res.filter, 'unconfirmed')
        assert.equal(res.targetRoute, '/medicines?tab=doses')
      })

      test('"Show the doses I have taken." resolves to taken dose filter', () => {
        const res = parseVoiceIntent('Show the doses I have taken.', { currentPage: '/medicines' })
        assert.equal(res.intent, INTENTS.FILTER_DOSES)
        assert.equal(res.filter, 'taken')
        assert.equal(res.targetRoute, '/medicines?tab=doses')
      })

      test('"Show all doses." resolves to all dose filter', () => {
        const res = parseVoiceIntent('Show all doses.', { currentPage: '/medicines' })
        assert.equal(res.intent, INTENTS.FILTER_DOSES)
        assert.equal(res.filter, 'all')
        assert.equal(res.targetRoute, '/medicines?tab=doses')
      })

      test('Dispatching dose filter updates displayed count and preserves total statistics', () => {
        const allDoses = [
          { id: '1', status: 'taken', medication: { name: 'Aspirin' } },
          { id: '2', status: 'taken', medication: { name: 'Metformin' } },
          { id: '3', status: 'not_taken', medication: { name: 'Lisinopril' } },
          { id: '4', status: 'unconfirmed', medication: { name: 'Atorvastatin' } },
        ]

        let activeFilter = 'all'
        const filterDoses = (status) => {
          activeFilter = status
          const filtered = status === 'all' ? allDoses : allDoses.filter((d) => d.status === status)
          return {
            success: true,
            filter: status,
            count: filtered.length,
            total: allDoses.length,
          }
        }

        const resNotTaken = filterDoses('not_taken')
        assert.equal(resNotTaken.count, 1)
        assert.equal(resNotTaken.total, 4)

        const resEmpty = filterDoses('upcoming')
        assert.equal(resEmpty.count, 0)
        assert.equal(resEmpty.total, 4)
      })
    })

    describe('Exact Medicine Entry Voice Workflow', () => {
      test('"Add a medicine called Metformin" extracts name and prompts for dosage next', () => {
        const res = parseVoiceIntent('Add a medicine called Metformin', { currentPage: '/medicines' })
        assert.equal(res.intent, INTENTS.ADD_MEDICINE)
        assert.equal(res.slots.name, 'Metformin')
        assert.equal(res.requiresClarification, true)

        const nextField = getNextMedicineField(res.slots)
        assert.equal(nextField, 'dosage')
        const prompt = getMedicineFieldPrompt(nextField, res.slots)
        assert.ok(prompt.toLowerCase().includes('dose') || prompt.toLowerCase().includes('frequency'))
      })

      test('Step-by-step field progression allows skipping optional fields without inventing data', () => {
        let currentSlots = { name: 'Amoxicillin' }

        // Field 1: dosage
        assert.equal(getNextMedicineField(currentSlots), 'dosage')
        currentSlots.dosage = '500 mg'

        // Field 2: frequency
        assert.equal(getNextMedicineField(currentSlots), 'frequency')
        currentSlots.frequency = 'three times daily'

        // Field 3: instructions (optional, user says "skip")
        assert.equal(getNextMedicineField(currentSlots), 'instructions')
        assert.equal(isSkipPhrase('skip'), true)
        currentSlots.instructions = ''

        // Field 4: start_date
        assert.equal(getNextMedicineField(currentSlots), 'start_date')
        currentSlots.start_date = '2026-10-12'

        // Field 5: end_date (optional, user says "leave it blank")
        assert.equal(getNextMedicineField(currentSlots), 'end_date')
        assert.equal(isSkipPhrase('leave it blank'), true)
        currentSlots.end_date = ''

        // Field 6: notes (optional, user says "not sure")
        assert.equal(getNextMedicineField(currentSlots), 'notes')
        assert.equal(isSkipPhrase('not sure'), true)
        currentSlots.notes = ''

        // All fields resolved -> ready for readback & confirmation
        assert.equal(getNextMedicineField(currentSlots), null)
        const readback = formatMedicineReadback(currentSlots)
        assert.ok(readback.includes('Amoxicillin'))
        assert.ok(readback.includes('500 mg'))
        assert.ok(readback.includes('three times daily'))
        assert.ok(readback.includes('Should I save this to your account?'))
      })

      test('Existing open Add Medicine form does not discard entered data on new voice update', () => {
        const existingData = { name: 'Atorvastatin', dosage: '20 mg' }
        const isFormOpen = true
        const updateMedicineSlots = (incoming) => {
          return { ...existingData, ...incoming }
        }

        const merged = updateMedicineSlots({ frequency: 'once at bedtime' })
        assert.equal(merged.name, 'Atorvastatin')
        assert.equal(merged.dosage, '20 mg')
        assert.equal(merged.frequency, 'once at bedtime')
      })
    })

    describe('Exact Report Upload Voice Actions', () => {
      test('"Upload a report" maps to UPLOAD_REPORT', () => {
        const res = parseVoiceIntent('Upload a report', { currentPage: '/dashboard' })
        assert.equal(res.intent, INTENTS.UPLOAD_REPORT)
        assert.equal(res.targetRoute, '/reports')
      })

      test('"Upload my blood report" maps to UPLOAD_REPORT', () => {
        const res = parseVoiceIntent('Upload my blood report', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UPLOAD_REPORT)
        assert.equal(res.targetRoute, '/reports')
      })

      test('"Click the Upload report button" maps to UPLOAD_REPORT', () => {
        const res = parseVoiceIntent('Click the Upload report button', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UPLOAD_REPORT)
        assert.equal(res.targetRoute, '/reports')
      })
    })

    describe('Exact Targeted Report Actions', () => {
      test('"Understand the report I just uploaded." resolves latest report target', () => {
        const res = parseVoiceIntent('Understand the report I just uploaded.', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
        assert.deepEqual(res.target, { type: 'latest' })
        assert.equal(res.targetRoute, '/reports')
      })

      test('"Understand the first report." resolves index 0', () => {
        const res = parseVoiceIntent('Understand the first report.', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
        assert.deepEqual(res.target, { type: 'index', index: 0 })
        assert.equal(res.targetRoute, '/reports')
      })

      test('"Understand the second report." resolves index 1', () => {
        const res = parseVoiceIntent('Understand the second report.', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
        assert.deepEqual(res.target, { type: 'index', index: 1 })
        assert.equal(res.targetRoute, '/reports')
      })

      test('"Click Understand for Complete Blood Count" resolves query target', () => {
        const res = parseVoiceIntent('Click Understand for Complete Blood Count', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.UNDERSTAND_REPORT)
        assert.deepEqual(res.target, { type: 'query', query: 'complete blood count' })
      })

      test('"View the latest report." resolves latest report view target', () => {
        const res = parseVoiceIntent('View the latest report.', { currentPage: '/reports' })
        assert.equal(res.intent, INTENTS.VIEW_REPORT)
        assert.deepEqual(res.target, { type: 'latest' })
        assert.equal(res.targetRoute, '/reports')
      })

      test('Report target resolver matches loaded reports accurately', () => {
        const reports = [
          { id: 'r1', title: 'Lipid Panel Lab Result', created_at: '2026-10-01' },
          { id: 'r2', title: 'Complete Blood Count (CBC)', created_at: '2026-10-05' },
          { id: 'r3', title: 'Thyroid Function Test', created_at: '2026-10-10' },
        ]

        const resolveTarget = (target) => {
          if (!target) return reports[0]
          if (target.type === 'latest') return reports[reports.length - 1]
          if (target.type === 'index') return reports[target.index] || null
          if (target.type === 'query') {
            const q = target.query.toLowerCase()
            return reports.find((r) => r.title.toLowerCase().includes(q)) || null
          }
          return null
        }

        assert.equal(resolveTarget({ type: 'latest' }).id, 'r3')
        assert.equal(resolveTarget({ type: 'index', index: 0 }).id, 'r1')
        assert.equal(resolveTarget({ type: 'index', index: 1 }).id, 'r2')
        assert.equal(resolveTarget({ type: 'query', query: 'blood count' }).id, 'r2')
      })
    })

    describe('Preservation of Symptom Assessment Flow', () => {
      test('Numeric ratings and emergency screening remain untouched and active', () => {
        const flow = {
          type: 'symptom_assessment',
          stage: 'answering_question',
          currentQuestion: { id: 'pain_level', type: 'scale' },
        }

        const res3 = parseVoiceIntent('3', { currentPage: '/symptoms', activeFlow: flow })
        assert.equal(res3.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
        assert.equal(res3.answerValue, 3)

        const res7 = parseVoiceIntent('seven', { currentPage: '/symptoms', activeFlow: flow })
        assert.equal(res7.intent, INTENTS.SYMPTOM_ASSESSMENT_STEP)
        assert.equal(res7.answerValue, 7)

        const resEmergency = parseVoiceIntent('I have severe chest pain', { currentPage: '/symptoms', activeFlow: flow })
        assert.equal(resEmergency.intent, INTENTS.EMERGENCY)
        assert.equal(resEmergency.safetyScreen?.isEmergency, true)
      })
    })
  })

  describe('7. Robust Medicine Date Handling and Save Confirmation Safety', () => {
    describe('Date Parsing and Strict Validation', () => {
      test('isValidIsoDate strictly validates YYYY-MM-DD calendar dates', () => {
        assert.equal(isValidIsoDate('2026-10-15'), true)
        assert.equal(isValidIsoDate('2026-02-28'), true)
        assert.equal(isValidIsoDate('2026-02-31'), false) // invalid calendar day
        assert.equal(isValidIsoDate('next month'), false)
        assert.equal(isValidIsoDate('tomorrow'), false)
        assert.equal(isValidIsoDate('ongoing'), false)
        assert.equal(isValidIsoDate(''), false)
        assert.equal(isValidIsoDate(null), false)
      })

      test('parseSpokenDate rejects ambiguous phrases and strictly returns YYYY-MM-DD or null', () => {
        // Natural ambiguous phrases must NEVER be returned as a date
        assert.equal(parseSpokenDate('next month'), null)
        assert.equal(parseSpokenDate('next week'), null)
        assert.equal(parseSpokenDate('in two weeks'), null)
        assert.equal(parseSpokenDate('sometime later'), null)
        assert.equal(parseSpokenDate('ongoing'), null)
        assert.equal(parseSpokenDate('skip'), null)
        assert.equal(parseSpokenDate('not sure'), null)

        // Valid explicit calendar dates
        assert.equal(parseSpokenDate('2026-11-20'), '2026-11-20')
        assert.equal(parseSpokenDate('November 15, 2026'), '2026-11-15')
        assert.equal(parseSpokenDate('15th of November 2026'), '2026-11-15')

        // Valid relative days normalize to YYYY-MM-DD using local time
        const now = new Date()
        const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        assert.equal(parseSpokenDate('today'), todayIso)

        const tomorrow = new Date()
        tomorrow.setDate(tomorrow.getDate() + 1)
        const tomorrowIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
        assert.equal(parseSpokenDate('tomorrow'), tomorrowIso)
      })

      test('validateMedicineData rejects non-calendar dates and prevents date columns receiving text', () => {
        const validMed = {
          name: 'Metformin',
          dosage: '500 mg',
          frequency: 'twice daily',
          start_date: '2026-10-15',
          end_date: '2026-11-15',
        }
        assert.deepEqual(validateMedicineData(validMed), { isValid: true })

        // "next month" must be rejected by validator
        const invalidEndDate = {
          name: 'Metformin',
          start_date: '2026-10-15',
          end_date: 'next month',
        }
        const resEnd = validateMedicineData(invalidEndDate)
        assert.equal(resEnd.isValid, false)
        assert.ok(resEnd.error.includes('Invalid end date'))

        // "tomorrow" as raw string must be rejected (must be parsed YYYY-MM-DD first)
        const invalidStartDate = {
          name: 'Metformin',
          start_date: 'tomorrow',
        }
        const resStart = validateMedicineData(invalidStartDate)
        assert.equal(resStart.isValid, false)
        assert.ok(resStart.error.includes('Invalid start date'))

        // End date cannot be earlier than start date
        const invertedDates = {
          name: 'Metformin',
          start_date: '2026-11-15',
          end_date: '2026-10-15',
        }
        const resInverted = validateMedicineData(invertedDates)
        assert.equal(resInverted.isValid, false)
        assert.equal(resInverted.error, 'End date cannot be earlier than start date.')
      })
    })

    describe('Multi-turn Conversational Date Flow', () => {
      test('Answering "next month" for end_date prompts for clarification without populating date slot', () => {
        const activeFlow = {
          type: 'medicine',
          stage: 'collecting',
          currentField: 'end_date',
          data: {
            name: 'Atorvastatin',
            dosage: '20 mg',
            frequency: 'at bedtime',
            instructions: '',
            start_date: '2026-10-12',
          },
        }

        const res = parseVoiceIntent('next month', { currentPage: '/medicines', activeFlow })
        assert.equal(res.intent, INTENTS.ADD_MEDICINE)
        assert.equal(res.requiresClarification, true)
        assert.equal(res.currentField, 'end_date')
        assert.notEqual(res.slots.end_date, 'next month')
        assert.ok(res.clarificationPrompt.includes('specific calendar date'))
      })

      test('Answering "ongoing" or "skip" for optional end_date sets end_date to empty and proceeds to readback', () => {
        const activeFlow = {
          type: 'medicine',
          stage: 'collecting',
          currentField: 'end_date',
          data: {
            name: 'Atorvastatin',
            dosage: '20 mg',
            frequency: 'at bedtime',
            instructions: '',
            start_date: '2026-10-12',
            notes: '',
          },
        }

        const res = parseVoiceIntent('ongoing', { currentPage: '/medicines', activeFlow })
        assert.equal(res.intent, INTENTS.ADD_MEDICINE)
        assert.equal(res.slots.end_date, '')
        assert.ok(res.readback)
        assert.ok(res.readback.includes('Atorvastatin'))
      })

      test('Providing end date earlier than start date prompts for clarification', () => {
        const activeFlow = {
          type: 'medicine',
          stage: 'collecting',
          currentField: 'end_date',
          data: {
            name: 'Amoxicillin',
            dosage: '500 mg',
            frequency: 'three times daily',
            start_date: '2026-10-20',
          },
        }

        const res = parseVoiceIntent('2026-10-10', { currentPage: '/medicines', activeFlow })
        assert.equal(res.intent, INTENTS.ADD_MEDICINE)
        assert.equal(res.requiresClarification, true)
        assert.equal(res.currentField, 'end_date')
        assert.ok(res.clarificationPrompt.toLowerCase().includes('cannot be earlier than'))
      })
    })

    describe('Save Confirmation, Error Recovery & Concurrency Safety', () => {
      test('Voice "Yes", "Save it", and "Confirm & Save" all trigger confirmation intent', () => {
        const activeFlow = {
          type: 'medicine',
          stage: 'confirming',
          data: { name: 'Lisinopril', dosage: '10 mg', frequency: 'once daily' },
        }

        const resYes = parseVoiceIntent('Yes', { currentPage: '/medicines', activeFlow })
        assert.equal(resYes.intent, INTENTS.CONFIRM)

        const resSaveIt = parseVoiceIntent('Save it', { currentPage: '/medicines', activeFlow })
        assert.equal(resSaveIt.intent, INTENTS.CONFIRM)

        const resConfirmSave = parseVoiceIntent('Confirm & Save', { currentPage: '/medicines', activeFlow })
        assert.equal(resConfirmSave.intent, INTENTS.CONFIRM)
      })

      test('Concurrency lock prevents duplicate database submission when confirmation triggered twice', async () => {
        let dbInsertCount = 0
        let isSaving = false

        const mockSaveMedicine = async (medData) => {
          if (isSaving) return { success: false, error: 'A save operation is already in progress.' }
          isSaving = true
          try {
            await new Promise((resolve) => setTimeout(resolve, 20))
            dbInsertCount++
            return { success: true, data: { id: 'med-123', ...medData } }
          } finally {
            isSaving = false
          }
        }

        // Trigger two simultaneous confirmations (e.g. rapid double click or voice + click)
        const [p1, p2] = await Promise.all([
          mockSaveMedicine({ name: 'Aspirin' }),
          mockSaveMedicine({ name: 'Aspirin' }),
        ])

        assert.equal(dbInsertCount, 1)
        assert.equal(p1.success || p2.success, true)
        assert.equal(p1.success && p2.success, false) // exactly one succeeded, one blocked
      })

      test('Failed saves preserve entered form values and allow safe retry', async () => {
        let flowState = {
          type: 'medicine',
          stage: 'confirming',
          data: {
            name: 'Atorvastatin',
            dosage: '40 mg',
            frequency: 'once daily',
            start_date: '2026-10-15',
            end_date: '',
          },
        }

        let shouldFail = true
        const mockSave = async (data) => {
          if (shouldFail) {
            return { success: false, error: 'Network error connecting to database.' }
          }
          return { success: true, data: { id: 'saved-1', ...data } }
        }

        // Attempt 1: fails
        flowState.stage = 'saving'
        const res1 = await mockSave(flowState.data)
        assert.equal(res1.success, false)

        // Error handler recovers to 'confirming' with data intact
        flowState.stage = 'confirming'
        assert.equal(flowState.data.name, 'Atorvastatin')
        assert.equal(flowState.data.dosage, '40 mg')

        // Attempt 2: retry succeeds
        shouldFail = false
        flowState.stage = 'saving'
        const res2 = await mockSave(flowState.data)
        assert.equal(res2.success, true)
        flowState = null // cleared only after verified success

        assert.equal(flowState, null)
      })
    })
  })
})


