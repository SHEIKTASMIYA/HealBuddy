import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isSymptomAssessmentIntent,
  isSimpleSymptomRecordIntent,
  matchSymptomFromText,
  parseAssessmentControlIntent,
  matchAnswerToQuestion,
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
} from '../src/lib/voiceSymptomAssessmentLogic.js'

test('isSymptomAssessmentIntent accurately identifies assessment requests', () => {
  assert.equal(isSymptomAssessmentIntent('Record my symptoms'), true)
  assert.equal(isSymptomAssessmentIntent('Start symptom assessment'), true)
  assert.equal(isSymptomAssessmentIntent('I have pain in my leg'), true)
  assert.equal(isSymptomAssessmentIntent('I have a cough'), true)
  assert.equal(isSymptomAssessmentIntent('my leg hurts'), true)
  assert.equal(isSymptomAssessmentIntent('I have a high fever'), true)
  assert.equal(isSymptomAssessmentIntent('Check my symptoms'), true)

  // Explicit simple record entry is not the full assessment
  assert.equal(
    isSymptomAssessmentIntent('Record a simple symptom record history only'),
    false
  )
  assert.equal(
    isSimpleSymptomRecordIntent('Record a simple symptom entry'),
    true
  )
  assert.equal(
    isSimpleSymptomRecordIntent('Just a quick symptom note'),
    true
  )
})

test('matchSymptomFromText resolves supported symptoms and catches ambiguous queries', () => {
  const leg = matchSymptomFromText('I have pain in my leg')
  assert.equal(leg.matched, true)
  assert.equal(leg.symptomId, 'leg_pain')
  assert.equal(leg.symptomDef.name, 'Leg pain')

  const cough = matchSymptomFromText('I have a bad cough')
  assert.equal(cough.matched, true)
  assert.equal(cough.symptomId, 'cough')

  const fever = matchSymptomFromText('Running a high fever since yesterday')
  assert.equal(fever.matched, true)
  assert.equal(fever.symptomId, 'fever')

  const back = matchSymptomFromText('My lower back hurts')
  assert.equal(back.matched, true)
  assert.equal(back.symptomId, 'back_pain')

  // Ambiguous statement without a body area or symptom
  const amb = matchSymptomFromText('I am experiencing pain')
  assert.equal(amb.matched, false)
  assert.equal(amb.isAmbiguous, true)
})

test('parseAssessmentControlIntent identifies voice control commands', () => {
  assert.equal(parseAssessmentControlIntent('Repeat the question please'), 'repeat')
  assert.equal(parseAssessmentControlIntent('What was the question?'), 'repeat')
  assert.equal(parseAssessmentControlIntent('Help me understand'), 'explain')
  assert.equal(parseAssessmentControlIntent('What does that mean?'), 'explain')
  assert.equal(parseAssessmentControlIntent('Go back'), 'previous')
  assert.equal(parseAssessmentControlIntent('Previous question'), 'previous')
  assert.equal(parseAssessmentControlIntent('Change my answer'), 'change')
  assert.equal(parseAssessmentControlIntent('Cancel'), 'cancel')
  assert.equal(parseAssessmentControlIntent('Stop assessment'), 'cancel')
  assert.equal(parseAssessmentControlIntent('Left leg'), null)
})

test('matchAnswerToQuestion correctly matches spoken answers to question options', () => {
  // Single choice: affected side
  const sideQ = {
    id: 'affected_side',
    type: 'single',
    options: ['Left leg', 'Right leg', 'Both legs', 'Not sure'],
  }
  assert.deepEqual(matchAnswerToQuestion('Left leg', sideQ), {
    matched: true,
    value: 'Left leg',
  })
  assert.deepEqual(matchAnswerToQuestion('my left side', sideQ), {
    matched: true,
    value: 'Left leg',
  })
  assert.deepEqual(matchAnswerToQuestion('both', sideQ), {
    matched: true,
    value: 'Both legs',
  })
  assert.deepEqual(matchAnswerToQuestion('not sure', sideQ), {
    matched: true,
    value: 'Not sure',
  })

  // Scale: severity
  const sevQ = {
    id: 'severity',
    type: 'scale',
    min: 1,
    max: 10,
  }
  assert.deepEqual(matchAnswerToQuestion('7', sevQ), {
    matched: true,
    value: 7,
  })
  assert.deepEqual(matchAnswerToQuestion('moderate', sevQ), {
    matched: true,
    value: 5,
  })
  assert.deepEqual(matchAnswerToQuestion('level 8 out of 10', sevQ), {
    matched: true,
    value: 8,
  })

  // Multiple choice: affected areas
  const areaQ = {
    id: 'affected_areas',
    type: 'multiple',
    options: ['Hip', 'Thigh', 'Knee', 'Calf', 'Ankle', 'Foot', 'Toes'],
    exclusiveOptions: ['None of these'],
  }
  const multiRes = matchAnswerToQuestion('my knee and calf', areaQ)
  assert.equal(multiRes.matched, true)
  assert.deepEqual(multiRes.value, ['Knee', 'Calf'])

  const noneRes = matchAnswerToQuestion('none of these', areaQ)
  assert.equal(noneRes.matched, true)
  assert.deepEqual(noneRes.value, ['None of these'])
})

test('formatQuestionSpeech formats spoken questions clearly', () => {
  const sideQ = {
    id: 'affected_side',
    question: 'Which side is affected?',
    type: 'single',
    options: ['Left leg', 'Right leg', 'Both legs', 'Not sure'],
  }
  const speech = formatQuestionSpeech(sideQ, 'Leg pain')
  assert.match(speech, /Which side is affected\?/)
  assert.match(speech, /Left leg, Right leg, Both legs, Not sure/)
})

test('formatAssessmentReviewSpeech includes safety outcome and clear save prompt', () => {
  const normalReview = formatAssessmentReviewSpeech('Leg pain', { state: 'Normal' })
  assert.match(normalReview, /Leg pain assessment is complete/)
  assert.match(normalReview, /did not trigger any urgent safety red flags/)
  assert.match(normalReview, /Say "Yes" to save or "Cancel" to discard/)

  const urgentReview = formatAssessmentReviewSpeech('Leg pain', {
    state: 'Urgent Medical Attention Recommended',
  })
  assert.match(urgentReview, /Urgent evaluation is recommended/)
})
