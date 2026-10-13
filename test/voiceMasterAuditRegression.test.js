import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  INTENTS,
  extractMedicineSlots,
  isValidMedicineName,
  isExplicitCancellationPhrase,
  isCancellationPhrase,
  formatMedicineReadback,
  formatSymptomReadback,
  isProfileUpdateIntent,
  extractProfileSlots,
  formatProfileReadback,
  isReminderIntent,
  extractReminderSlots,
  formatReminderReadback,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  formatGreeting,
  screenVoiceQuestionSafety,
} from '../src/lib/voiceAssistantLogic.js'
import {
  matchSymptomFromText,
  matchAnswerToQuestion,
  formatQuestionSpeech,
  parseAssessmentControlIntent,
} from '../src/lib/voiceSymptomAssessmentLogic.js'
import { getSymptomDefinition } from '../src/data/symptomDefinitions.js'
import { getPageGuidance, matchRouteFromText } from '../src/lib/voiceAssistantGuidance.js'

describe('Master Audit Regression Tests: Voice Assistant Reliability', () => {
  describe('1. Medicine Workflow & "Open" Root Cause Elimination', () => {
    test('"Open my medicines" navigates to /medicines and NEVER creates a medicine called "Open"', () => {
      const intent = parseVoiceIntent('Open my medicines', { currentPage: '/dashboard' })
      assert.equal(intent.intent, INTENTS.NAVIGATE)
      assert.equal(intent.targetRoute, '/medicines')
      assert.equal(intent.slots?.name, undefined)

      // Even if user is in collecting stage, saying "Open my medicines" must navigate, not set name="Open"
      const collectingIntent = parseVoiceIntent('Open my medicines', {
        currentPage: '/medicines',
        activeFlow: { type: 'medicine', stage: 'collecting', data: {} },
      })
      assert.equal(collectingIntent.intent, INTENTS.NAVIGATE)
      assert.equal(collectingIntent.targetRoute, '/medicines')

      // Direct slot extraction must never return "Open" as medicine name
      const slots = extractMedicineSlots('Open my medicines')
      assert.equal(slots.name, null)

      // isValidMedicineName strictly rejects navigation verbs and filler words
      assert.equal(isValidMedicineName('Open'), false)
      assert.equal(isValidMedicineName('show'), false)
      assert.equal(isValidMedicineName('go to'), false)
      assert.equal(isValidMedicineName('medicines'), false)
      assert.equal(isValidMedicineName('add'), false)
    })

    test('Clearly spoken medicine name is captured exactly without hallucination', () => {
      const slots1 = extractMedicineSlots('Add a medicine called paracetamol')
      assert.equal(slots1.name, 'Paracetamol')

      const slots2 = extractMedicineSlots('I take metformin 500mg once daily with breakfast')
      assert.equal(slots2.name, 'Metformin')
      assert.equal(slots2.dosage, '500mg')
      assert.equal(slots2.frequency, 'once daily')
      assert.equal(slots2.instructions, 'with breakfast')

      const slots3 = extractMedicineSlots('Add amoxicillin 250 mg twice a day')
      assert.equal(slots3.name, 'Amoxicillin')
      assert.equal(slots3.dosage, '250 mg')
      assert.equal(slots3.frequency, 'twice a day')
    })

    test('Ambiguous or missing medicine names trigger focused clarification', () => {
      const intent = parseVoiceIntent('Add a medicine', { currentPage: '/medicines' })
      assert.equal(intent.intent, INTENTS.ADD_MEDICINE)
      assert.equal(intent.requiresClarification, true)
      assert.ok(intent.clarificationPrompt.toLowerCase().includes('name of the medicine'))
    })

    test('Confirming stage: "Yes" confirms, "No, change frequency" updates field, "Cancel" cancels', () => {
      const initialFlow = {
        type: 'medicine',
        stage: 'confirming',
        data: { name: 'Paracetamol', dosage: '500mg', frequency: 'once daily' },
      }

      // Yes confirms
      const confirmResult = parseVoiceIntent('Yes', { activeFlow: initialFlow })
      assert.equal(confirmResult.intent, INTENTS.CONFIRM)

      // "No, change the frequency to twice a day" updates frequency
      const editResult = parseVoiceIntent('No, change the frequency to twice a day', { activeFlow: initialFlow })
      assert.equal(editResult.intent, INTENTS.ADD_MEDICINE)
      assert.equal(editResult.slots.name, 'Paracetamol')
      assert.equal(editResult.slots.frequency, 'twice a day')
      assert.ok(editResult.readback.includes('twice a day'))

      // "Cancel that" discards
      const cancelResult = parseVoiceIntent('Cancel that', { activeFlow: initialFlow })
      assert.equal(cancelResult.intent, INTENTS.CANCEL)
    })
  })

  describe('2. Symptom Workflow & Questionnaire Accuracy', () => {
    test('Different symptoms do not all map to one fixed symptom like leg pain', () => {
      const headacheMatch = matchSymptomFromText('I want to record a headache')
      assert.equal(headacheMatch.matched, true)
      assert.equal(headacheMatch.symptomId, 'headache')

      const coldMatch = matchSymptomFromText('I have cold and flu symptoms')
      assert.equal(coldMatch.matched, true)
      assert.equal(coldMatch.symptomId, 'cold_flu_like')

      const backMatch = matchSymptomFromText('Record my back pain')
      assert.equal(backMatch.matched, true)
      assert.equal(backMatch.symptomId, 'back_pain')

      const coughMatch = matchSymptomFromText('I have a cough')
      assert.equal(coughMatch.matched, true)
      assert.equal(coughMatch.symptomId, 'cough')

      // None of the above should default to leg_pain
      assert.notEqual(headacheMatch.symptomId, 'leg_pain')
      assert.notEqual(coldMatch.symptomId, 'leg_pain')
      assert.notEqual(backMatch.symptomId, 'leg_pain')
      assert.notEqual(coughMatch.symptomId, 'leg_pain')
    })

    test('Questionnaire loads actual questions and formats spoken questions clearly', () => {
      const headacheMatch = matchSymptomFromText('I want to record a headache')
      const headacheDef = headacheMatch.symptomDef
      assert.ok(headacheDef)
      assert.ok(headacheDef.questions.length >= 2)
      assert.equal(headacheDef.questions[0].id, 'started_at')

      const speech = formatQuestionSpeech(headacheDef.questions[0], headacheDef.name)
      assert.ok(speech.toLowerCase().includes('started') || speech.toLowerCase().includes('when'))
    })

    test('Emergency answers interrupt routine workflow immediately', () => {
      const emergency = screenVoiceQuestionSafety('I have severe crushing chest pain radiating to my left arm')
      assert.equal(emergency.isEmergency, true)
      assert.ok(emergency.reasons.length > 0)
      assert.equal(emergency.emergencyContact.number, '112')

      const intent = parseVoiceIntent('I have severe crushing chest pain', { currentPage: '/symptoms' })
      assert.equal(intent.intent, INTENTS.EMERGENCY)
    })
  })

  describe('3. Profile Name Greeting & Fallbacks', () => {
    test('Greeting uses saved profile display name and strictly rejects emails or empty values', () => {
      const greeting1 = formatGreeting('Ananya Sharma')
      assert.ok(greeting1.includes('Hello, Ananya!'))
      assert.ok(greeting1.includes('How can I help you today?'))

      // Email addresses must NEVER be used as the greeting name
      const greetingEmail = formatGreeting('patient123@example.com')
      assert.equal(greetingEmail.includes('patient123@example.com'), false)
      assert.ok(greetingEmail.includes("Hello! I'm HealBuddy"))

      // Null, undefined, or empty names must fallback to friendly neutral greeting
      const greetingEmpty = formatGreeting('')
      assert.ok(greetingEmpty.includes("Hello! I'm HealBuddy"))

      const greetingNull = formatGreeting(null)
      assert.ok(greetingNull.includes("Hello! I'm HealBuddy"))
    })
  })

  describe('4. Navigation & Specific Tab Routing', () => {
    test('Medicine sub-tabs navigate to the exact tab specified', () => {
      assert.equal(matchRouteFromText('Show me my reminder schedules'), '/medicines?tab=schedules')
      assert.equal(matchRouteFromText('Open dose tracker'), '/medicines?tab=doses')
      assert.equal(matchRouteFromText('Show my medicine list'), '/medicines?tab=medicines')
      assert.equal(matchRouteFromText('Go back to my dashboard'), '/dashboard')
      assert.equal(matchRouteFromText('Open my reports'), '/reports')
      assert.equal(matchRouteFromText('Open health history'), '/history')
      assert.equal(matchRouteFromText('Find care near me'), '/find-care')
    })

    test('Page guidance provides accurate explanation for every authenticated page', () => {
      const medGuidance = getPageGuidance('/medicines')
      assert.ok(medGuidance.overview.includes('medicine list'))
      assert.ok(medGuidance.overview.includes('reminder tracking'))

      const symGuidance = getPageGuidance('/symptoms')
      assert.ok(symGuidance.overview.includes('Record, describe, and monitor'))
    })
  })

  describe('5. Profile Updates & Slot Mapping', () => {
    test('"Change my name to Ravi" correctly extracts name and triggers profile update with readback', () => {
      const isIntent = isProfileUpdateIntent('Change my name to Ravi')
      assert.equal(isIntent, true)

      const slots = extractProfileSlots('Change my name to Ravi')
      assert.equal(slots.full_name, 'Ravi')

      const intent = parseVoiceIntent('Change my name to Ravi', { currentPage: '/profile' })
      assert.equal(intent.intent, INTENTS.UPDATE_PROFILE)
      assert.equal(intent.slots.full_name, 'Ravi')
      assert.ok(intent.readback.includes('Ravi'))
    })

    test('Updates phone number and emergency contact cleanly', () => {
      const slotsPhone = extractProfileSlots('Update my phone number to 9876543210')
      assert.equal(slotsPhone.phone, '9876543210')

      const slotsEC = extractProfileSlots('Change my emergency contact to Dr Sharma')
      assert.equal(slotsEC.emergency_contact_name, 'Dr Sharma')

      const readback = formatProfileReadback({
        full_name: 'Ravi',
        phone: '9876543210',
      })
      assert.ok(readback.includes('Ravi'))
      assert.ok(readback.includes('9876543210'))
      assert.ok(readback.includes('save these changes'))
    })
  })

  describe('6. Reminder Scheduling Workflows', () => {
    test('"Remind me at 8 in the morning" extracts 08:00 daily reminder', () => {
      const isIntent = isReminderIntent('Remind me at 8 in the morning')
      assert.equal(isIntent, true)

      const slots = extractReminderSlots('Remind me at 8 in the morning')
      assert.equal(slots.reminder_time, '08:00')

      const intent = parseVoiceIntent('Remind me at 8 in the morning', { currentPage: '/medicines' })
      assert.equal(intent.intent, INTENTS.ADD_REMINDER)
      assert.equal(intent.slots.reminder_time, '08:00')
      assert.ok(intent.readback.includes('08:00'))
    })

    test('"Set a reminder for paracetamol at 8 AM" extracts medication and time', () => {
      const slots = extractReminderSlots('Set a reminder for paracetamol at 8 AM')
      assert.equal(slots.medication_name, 'Paracetamol')
      assert.equal(slots.reminder_time, '08:00')

      const intent = parseVoiceIntent('Set a reminder for paracetamol at 8 AM')
      assert.equal(intent.intent, INTENTS.ADD_REMINDER)
      assert.equal(intent.slots.medication_name, 'Paracetamol')
      assert.equal(intent.slots.reminder_time, '08:00')
      assert.ok(intent.readback.includes('Paracetamol'))
    })

    test('Reminder at 8:30 PM maps to 20:30 military time', () => {
      const slots = extractReminderSlots('Remind me at 8:30 PM')
      assert.equal(slots.reminder_time, '20:30')
    })
  })

  describe('7. Questionnaire Synchronization & Numeric Ratings', () => {
    test('Numeric rating scale accepts single digits, written numbers, and qualitative ratings without error', () => {
      const scaleQuestion = {
        id: 'severity',
        type: 'scale',
        question: 'How severe does it feel from 1 to 10?',
        min: 1,
        max: 10,
      }

      // Single digit number
      const match5 = matchAnswerToQuestion('5', scaleQuestion)
      assert.equal(match5.matched, true)
      assert.equal(match5.value, 5)

      // Out of 10 format
      const match7outOf10 = matchAnswerToQuestion('7 out of 10', scaleQuestion)
      assert.equal(match7outOf10.matched, true)
      assert.equal(match7outOf10.value, 7)

      // Spoken word numbers
      const matchWordTen = matchAnswerToQuestion('ten', scaleQuestion)
      assert.equal(matchWordTen.matched, true)
      assert.equal(matchWordTen.value, 10)

      const matchWordThree = matchAnswerToQuestion('three', scaleQuestion)
      assert.equal(matchWordThree.matched, true)
      assert.equal(matchWordThree.value, 3)

      // Qualitative ratings
      const matchModerate = matchAnswerToQuestion('The pain is moderate', scaleQuestion)
      assert.equal(matchModerate.matched, true)
      assert.equal(matchModerate.value, 5)

      const matchSevere = matchAnswerToQuestion('It is severe', scaleQuestion)
      assert.equal(matchSevere.matched, true)
      assert.equal(matchSevere.value, 7)
    })

    test('"Change my previous answer" and "go back" parse to control intents without repeating answers', () => {
      assert.equal(parseAssessmentControlIntent('Change my previous answer'), 'previous')
      assert.equal(parseAssessmentControlIntent('Change my answer'), 'change')
      assert.equal(parseAssessmentControlIntent('Go back to the previous question'), 'previous')
      assert.equal(parseAssessmentControlIntent('Repeat the question please'), 'repeat')
      assert.equal(parseAssessmentControlIntent('Can you explain this question'), 'explain')
      assert.equal(parseAssessmentControlIntent('Cancel this assessment'), 'cancel')
    })

    test('"yes to save" and "save assessment" confirm symptom assessment completion', () => {
      const assessmentFlow = {
        type: 'symptom_assessment',
        stage: 'confirming',
        symptomName: 'Joint pain',
      }
      const confirmPhrases = [
        'yes',
        'yes to save',
        'yes save',
        'save assessment',
        'save it',
        'confirm',
        'yes please save',
      ]
      for (const phrase of confirmPhrases) {
        const intent = parseVoiceIntent(phrase, { activeFlow: assessmentFlow })
        assert.equal(intent.intent, INTENTS.CONFIRM, `Failed to confirm for phrase: "${phrase}"`)
      }
    })
  })
})
