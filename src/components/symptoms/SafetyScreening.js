/**
 * HealBuddy Safety Screening Engine
 *
 * NOTE: These safety rules are based on reviewed external medical guidance and require
 * qualified clinical review before real-world deployment.
 *
 * Reputable medical guidance consulted for conservative red-flag structures:
 * - NHS (UK)
 * - MedlinePlus / NIH (US)
 * - Mayo Clinic
 * - WHO
 *
 * IMPORTANT MEDICAL BOUNDARY:
 * This is NOT a diagnostic engine. It does NOT diagnose conditions, infer disease,
 * or calculate numerical medical risk scores.
 * It is a safety-navigation layer that screens for emergency warning signs
 * and categorizes urgency into NORMAL, CAUTION, and URGENT.
 */

export const SAFETY_STATES = {
  NORMAL: 'NORMAL',
  CAUTION: 'CAUTION',
  URGENT: 'URGENT',
}

/**
 * Evaluates symptom responses against deterministic safety rules.
 *
 * @param {string} symptomId - Selected symptom ID
 * @param {object} answers - Complete answers collected from the user
 * @returns {object} { state: 'NORMAL'|'CAUTION'|'URGENT', reasons: string[], guidance: string }
 */
export function evaluateSafety(symptomId, answers = {}) {
  const urgentReasons = []
  const cautionReasons = []

  // Helper to safely extract string or array answers
  function getAnswerArray(key, fallbackKey) {
    const val = answers[key] ?? (fallbackKey ? answers[fallbackKey] : null)
    if (Array.isArray(val)) return val
    if (typeof val === 'string' && val) return [val]
    return []
  }

  function getAnswerString(key, fallbackKey) {
    const val = answers[key] ?? (fallbackKey ? answers[fallbackKey] : null)
    return typeof val === 'string' ? val : ''
  }

  // ─── 1. LEG PAIN ───────────────────────────────────────────────────────────
  if (symptomId === 'leg_pain') {
    const safetyFlags = getAnswerArray('leg_safety_flags', 'safety_screen')
    const associated = getAnswerArray('associated_symptoms', 'associated_signs')
    const side = getAnswerString('affected_side')
    const swellingSide = getAnswerString('swelling_side')

    // Urgent check: leg symptoms + respiratory / chest / systemic acute signs
    const hasBreathingOrChest = safetyFlags.some(
      (f) =>
        f.includes('breathing') ||
        f.includes('Chest pain') ||
        f.includes('Coughing blood') ||
        f.includes('Fainting')
    )

    if (hasBreathingOrChest) {
      urgentReasons.push(
        'Because you reported leg symptoms together with breathing difficulty or chest symptoms, please seek urgent medical attention.'
      )
    }

    // Caution check: one-sided leg pain with swelling
    const hasSwelling = associated.includes('Swelling')
    const isOneSided =
      side === 'Left leg' ||
      side === 'Right leg' ||
      swellingSide === 'One leg'

    if (hasSwelling && isOneSided) {
      cautionReasons.push(
        'You reported one-sided leg pain and swelling. Some of the symptoms you reported may be worth discussing with a healthcare professional.'
      )
    } else if (hasSwelling) {
      cautionReasons.push(
        'You reported leg pain accompanied by swelling. Some of the symptoms you reported may be worth discussing with a healthcare professional.'
      )
    }

    // Caution check: weakness or difficulty walking
    if (
      associated.includes('Weakness') ||
      associated.includes('Difficulty walking')
    ) {
      cautionReasons.push(
        'You reported weakness or difficulty walking on the affected leg.'
      )
    }
  }

  // ─── 2. NERVE-LIKE PAIN ────────────────────────────────────────────────────
  if (symptomId === 'nerve_like_pain') {
    const safetyFlags = getAnswerArray('nerve_safety_flags', 'associated_neurological')
    const associated = getAnswerArray('associated_symptoms')
    const weaknessOnset = getAnswerString('weakness_onset_nerve')

    // Urgent check: sudden neurological warning signs
    const hasAcuteNeuroFlags =
      safetyFlags.some((f) => !f.includes('None of these')) ||
      weaknessOnset === 'Suddenly'

    if (hasAcuteNeuroFlags) {
      urgentReasons.push(
        'You reported sudden neurological symptoms that can sometimes require urgent medical assessment. Please seek urgent medical attention.'
      )
    }

    // Caution check: associated weakness or functional difficulty
    if (
      associated.includes('Weakness') ||
      associated.includes('Difficulty walking') ||
      associated.includes('Difficulty using the affected hand or arm') ||
      associated.includes('Trouble with balance')
    ) {
      cautionReasons.push(
        'You reported sensation changes accompanied by weakness or difficulty using the affected limb. Some of the symptoms you reported may be worth discussing with a healthcare professional.'
      )
    }
  }

  // ─── 3. WEAKNESS ───────────────────────────────────────────────────────────
  if (symptomId === 'weakness') {
    const locations = getAnswerArray('weakness_locations', 'weakness_location')
    const onset = getAnswerString('onset', 'weakness_onset')
    const associated = getAnswerArray('associated_symptoms', 'associated_difficulties')

    const isSudden = onset.includes('Suddenly') || onset.includes('suddenly')

    // Check for one-sided weakness
    const isOneSided = locations.some(
      (loc) =>
        loc === 'Face' ||
        loc === 'Left arm' ||
        loc === 'Right arm' ||
        loc === 'Left leg' ||
        loc === 'Right leg'
    )

    // Acute high-priority warning signs
    const hasSpeechIssue =
      associated.includes('Difficulty speaking') ||
      associated.includes('Difficulty understanding speech')
    const hasVisionIssue = associated.includes('Vision changes')
    const hasDizzinessOrBalance =
      associated.includes('Severe dizziness') ||
      associated.includes('Loss of balance')
    const hasSevereHeadache = associated.includes('Severe headache')
    const hasFainting = associated.includes('Fainting')

    if (isSudden && hasSpeechIssue) {
      urgentReasons.push(
        'You reported sudden weakness together with difficulty speaking. These symptoms can require urgent medical assessment. Please seek urgent medical attention.'
      )
    } else if (isSudden && (isOneSided || hasVisionIssue || hasDizzinessOrBalance || hasSevereHeadache || hasFainting)) {
      urgentReasons.push(
        'You reported sudden weakness with warning signs such as one-sided weakness, vision changes, or balance loss. These symptoms can require urgent medical assessment. Please seek urgent medical attention.'
      )
    } else if (hasSpeechIssue || hasVisionIssue || hasSevereHeadache || hasFainting) {
      urgentReasons.push(
        'You reported weakness accompanied by warning signs such as difficulty speaking, vision changes, or fainting. Please seek urgent medical attention.'
      )
    } else {
      cautionReasons.push(
        'You reported weakness that may benefit from timely medical evaluation.'
      )
    }
  }

  // ─── 4. ARM / HAND PAIN ────────────────────────────────────────────────────
  if (symptomId === 'arm_hand_pain') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const weaknessOnset = getAnswerString('weakness_onset')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      weaknessOnset === 'Suddenly'

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported arm or hand pain accompanied by acute warning signs (such as chest pressure, breathing difficulty, or sudden weakness). Please seek urgent medical attention.'
      )
    }

    if (
      associated.includes('Difficulty moving the arm/hand') ||
      associated.includes('Swelling') ||
      associated.includes('Redness') ||
      associated.includes('Warmth') ||
      associated.includes('Weakness')
    ) {
      cautionReasons.push(
        'You reported swelling, redness, weakness, or difficulty moving the affected arm/hand.'
      )
    }

    if (associated.includes('Injury')) {
      cautionReasons.push('You reported symptoms following an injury to the arm or hand.')
    }
  }

  // ─── 5. BACK PAIN ──────────────────────────────────────────────────────────
  if (symptomId === 'back_pain') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const radiation = getAnswerArray('pain_radiation')
    const numbnessLoc = getAnswerArray('numbness_location')
    const weaknessOnset = getAnswerString('weakness_onset')

    const hasBladderBowel =
      flags.some((f) => f.includes('controlling urine') || f.includes('bowel')) ||
      associated.includes('Trouble controlling urine') ||
      associated.includes('Trouble controlling bowel movements')

    const hasSaddleNumbness =
      flags.some((f) => f.includes('groin') || f.includes('inner thigh')) ||
      numbnessLoc.includes('Groin / saddle area')

    const hasSevereLegWeakness =
      flags.some((f) => f.includes('weakness in one or both legs')) ||
      weaknessOnset === 'Suddenly'

    const hasChestOrBreathing = flags.some(
      (f) =>
        f.includes('breathing') ||
        f.includes('Chest pain') ||
        f.includes('Fainting')
    )

    if (hasBladderBowel || hasSaddleNumbness || hasSevereLegWeakness || hasChestOrBreathing) {
      urgentReasons.push(
        'You reported back pain with warning signs such as loss of bladder/bowel control, groin numbness, or severe leg weakness. Please seek urgent medical attention.'
      )
    }

    if (
      radiation.some(
        (r) =>
          r === 'Calf' ||
          r === 'Foot' ||
          r === 'Both legs' ||
          r === 'Thigh'
      )
    ) {
      cautionReasons.push('You reported back pain radiating down into the leg or foot.')
    }

    if (associated.includes('Difficulty walking') || associated.includes('Weakness')) {
      cautionReasons.push('You reported difficulty walking or leg weakness.')
    }

    if (associated.includes('Fever')) {
      cautionReasons.push('You reported back pain accompanied by fever.')
    }

    if (associated.includes('Recent injury')) {
      cautionReasons.push('You reported back pain following a recent injury.')
    }
  }

  // ─── 6. NECK PAIN ──────────────────────────────────────────────────────────
  if (symptomId === 'neck_pain') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const weaknessOnset = getAnswerString('weakness_onset')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      weaknessOnset === 'Suddenly'

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported neck pain accompanied by sudden neurological warning signs such as weakness, vision changes, or difficulty speaking. Please seek urgent medical attention.'
      )
    }

    if (
      associated.includes('Difficulty walking or balance problems') ||
      associated.includes('Dizziness') ||
      associated.includes('Weakness')
    ) {
      cautionReasons.push(
        'You reported neck pain accompanied by weakness, dizziness, or balance difficulties.'
      )
    }

    if (associated.includes('Headache')) {
      cautionReasons.push('You reported neck pain accompanied by headache.')
    }

    if (associated.includes('Fever')) {
      cautionReasons.push('You reported neck pain accompanied by fever.')
    }

    if (associated.includes('Recent injury')) {
      cautionReasons.push('You reported neck pain following a recent injury.')
    }
  }

  // ─── 7. JOINT PAIN ─────────────────────────────────────────────────────────
  if (symptomId === 'joint_pain') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const swellingScope = getAnswerString('swelling_scope')

    const hasUrgentFlags = flags.some((f) => !f.includes('None of these'))

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported joint symptoms accompanied by inability to move the joint or acute trauma. Please seek urgent medical attention.'
      )
    }

    if (swellingScope.includes('Multiple joints')) {
      cautionReasons.push('You reported swelling across multiple joints or areas.')
    } else if (associated.includes('Swelling')) {
      cautionReasons.push('You reported joint swelling or warmth.')
    }

    if (associated.includes('Fever')) {
      cautionReasons.push('You reported joint pain accompanied by fever.')
    }

    if (associated.includes('Reduced movement') || associated.includes('Weakness')) {
      cautionReasons.push('You reported reduced movement or weakness in the affected joint.')
    }

    if (associated.includes('Recent injury')) {
      cautionReasons.push('You reported joint pain following an injury.')
    }
  }

  // ─── 8. BODY PAIN ──────────────────────────────────────────────────────────
  if (symptomId === 'body_pain') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const weaknessOnset = getAnswerString('weakness_onset')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      weaknessOnset === 'Suddenly'

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported widespread body pain accompanied by acute warning signs (such as breathing difficulty, chest symptoms, or confusion). Please seek urgent medical attention.'
      )
    }

    if (associated.includes('Fever') || associated.includes('Chills')) {
      cautionReasons.push('You reported body pain accompanied by fever or chills.')
    }

    if (associated.includes('Rash') || associated.includes('Joint swelling')) {
      cautionReasons.push('You reported body pain accompanied by rash or joint swelling.')
    }

    if (associated.includes('Weakness') || associated.includes('Severe tiredness')) {
      cautionReasons.push('You reported body pain accompanied by muscle weakness or severe fatigue.')
    }
  }

  // ─── 9. FEVER ──────────────────────────────────────────────────────────────
  if (symptomId === 'fever') {
    const flags = getAnswerArray('emergency_safety_flags')
    const associated = getAnswerArray('associated_symptoms')
    const hydration = getAnswerString('hydration')
    const startedAt = getAnswerString('started_at')
    const tempVal = answers['temperature']

    const hasUrgentFlags = flags.some((f) => !f.includes('None of these'))

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported fever accompanied by urgent warning signs (such as breathing difficulty, chest pain, fainting, confusion, seizure, or stiff neck). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (hydration === 'Finding it difficult to keep fluids down') {
      cautionReasons.push(
        'You reported finding it difficult to keep fluids down, which increases the risk of dehydration.'
      )
    } else if (hydration === 'Drinking less than usual') {
      cautionReasons.push('You reported drinking less fluids than usual.')
    }

    if (startedAt === 'More than 7 days ago') {
      cautionReasons.push('You reported an elevated temperature persisting for more than 7 days.')
    }

    if (
      associated.includes('Rash') ||
      associated.includes('Pain or burning when urinating') ||
      associated.includes('Vomiting') ||
      associated.includes('Abdominal pain') ||
      associated.includes('Severe tiredness')
    ) {
      cautionReasons.push(
        'You reported accompanying symptoms such as rash, abdominal discomfort, vomiting, or urinary discomfort.'
      )
    }

    if (typeof tempVal === 'number' && tempVal >= 39.5) {
      cautionReasons.push('You reported a high body temperature (39.5°C or higher).')
    } else if (typeof tempVal === 'string' && !isNaN(parseFloat(tempVal)) && parseFloat(tempVal) >= 39.5) {
      cautionReasons.push('You reported a high body temperature (39.5°C or higher).')
    }
  }

  // ─── 10. COUGH ─────────────────────────────────────────────────────────────
  if (symptomId === 'cough') {
    const flags = getAnswerArray('emergency_safety_flags')
    const mucus = getAnswerArray('mucus_character')
    const associated = getAnswerArray('associated_symptoms')
    const startedAt = getAnswerString('started_at')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      mucus.includes('Blood-stained')

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported cough accompanied by urgent warning signs (such as coughing up blood, chest pain, severe breathing difficulty, blue/grey lips or face, or choking). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (startedAt === 'More than 3 weeks ago') {
      cautionReasons.push('You reported a cough lasting for more than 3 weeks.')
    }

    if (
      associated.includes('Shortness of breath') ||
      associated.includes('Wheezing') ||
      associated.includes('Chest discomfort') ||
      associated.includes('Fever') ||
      associated.includes('Heartbeat feels unusually fast or irregular')
    ) {
      cautionReasons.push(
        'You reported cough accompanied by shortness of breath, wheezing, fever, or chest discomfort.'
      )
    }
  }

  // ─── 11. COLD / FLU-LIKE ───────────────────────────────────────────────────
  if (symptomId === 'cold_flu_like') {
    const flags = getAnswerArray('emergency_safety_flags')
    const breathing = getAnswerString('breathing_affected')
    const fluidIntake = getAnswerString('fluid_intake')
    const startedAt = getAnswerString('started_at')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      breathing === 'Significantly difficult'

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported cold or flu-like symptoms accompanied by urgent warning signs (such as significantly difficult breathing, chest pain, confusion, or stiff neck). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (breathing === 'Mildly different from usual') {
      cautionReasons.push('You reported changes in your normal breathing.')
    }

    if (startedAt === 'More than 2 weeks ago') {
      cautionReasons.push('You reported cold or flu-like symptoms lasting for more than 2 weeks.')
    }

    if (fluidIntake === 'Finding it difficult' || fluidIntake === 'Less than usual') {
      cautionReasons.push('You reported reduced fluid intake.')
    }
  }

  // ─── 12. SORE THROAT ───────────────────────────────────────────────────────
  if (symptomId === 'sore_throat') {
    const flags = getAnswerArray('emergency_safety_flags')
    const swallowing = getAnswerString('swallowing_ability')
    const associated = getAnswerArray('associated_symptoms')
    const startedAt = getAnswerString('started_at')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      swallowing === 'I cannot swallow normally'

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported sore throat accompanied by urgent warning signs (such as inability to swallow fluids, drooling, severe throat swelling, or severe breathing difficulty). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (swallowing === 'I am having difficulty swallowing') {
      cautionReasons.push('You reported having difficulty swallowing fluids.')
    }

    if (startedAt === 'More than 2 weeks ago') {
      cautionReasons.push('You reported a sore throat lasting for more than 2 weeks.')
    }

    if (
      associated.includes('Swollen glands/neck') ||
      associated.includes('Voice changes') ||
      associated.includes('Rash') ||
      associated.includes('Fever')
    ) {
      cautionReasons.push(
        'You reported accompanying symptoms such as swollen neck glands, voice changes, fever, or rash.'
      )
    }
  }

  // ─── 13. DIARRHEA ──────────────────────────────────────────────────────────
  if (symptomId === 'diarrhea') {
    const flags = getAnswerArray('emergency_safety_flags')
    const stoolLook = getAnswerArray('stool_appearance')
    const frequency = getAnswerString('stool_frequency')
    const hydration = getAnswerString('hydration')
    const urination = getAnswerString('urination')
    const associated = getAnswerArray('associated_symptoms')
    const startedAt = getAnswerString('started_at')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      stoolLook.includes('Blood present') ||
      stoolLook.includes('Black/tarry')

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported diarrhea accompanied by urgent warning signs (such as blood or black/tarry stool, severe abdominal pain, fainting, confusion, or inability to keep fluids down). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (urination === 'Much less than usual' || urination === 'Less than usual') {
      cautionReasons.push('You reported reduced urination, which can indicate dehydration.')
    }

    if (hydration === 'Finding it difficult to keep fluids down') {
      cautionReasons.push('You reported difficulty keeping fluids down.')
    }

    if (startedAt === 'More than 7 days ago') {
      cautionReasons.push('You reported diarrhea lasting for more than 7 days.')
    }

    if (frequency === 'More than 5 times today') {
      cautionReasons.push('You reported frequent loose or watery stools today (more than 5 times).')
    }

    if (
      associated.includes('Abdominal pain') ||
      associated.includes('Fever') ||
      associated.includes('Vomiting') ||
      associated.includes('Dizziness') ||
      associated.includes('Weakness')
    ) {
      cautionReasons.push(
        'You reported accompanying symptoms such as abdominal pain, fever, vomiting, or dizziness.'
      )
    }
  }

  // ─── 14. CONSTIPATION ──────────────────────────────────────────────────────
  if (symptomId === 'constipation') {
    const flags = getAnswerArray('emergency_safety_flags')
    const passGas = getAnswerString('pass_gas')
    const frequency = getAnswerString('stool_frequency')
    const associated = getAnswerArray('associated_symptoms')
    const startedAt = getAnswerString('started_at')

    const hasUrgentFlags =
      flags.some((f) => !f.includes('None of these')) ||
      (passGas === 'No' && associated.includes('Vomiting'))

    if (hasUrgentFlags) {
      urgentReasons.push(
        'You reported constipation accompanied by urgent warning signs (such as severe abdominal pain, repeated vomiting, inability to pass gas, or blood in stool). Please seek urgent medical attention.'
      )
    }

    // Caution checks
    if (passGas === 'No') {
      cautionReasons.push('You reported being unable to pass gas normally.')
    }

    if (startedAt === 'More than 2 weeks ago') {
      cautionReasons.push('You reported bowel changes persisting for more than 2 weeks.')
    }

    if (frequency === 'Less often than every 3 days') {
      cautionReasons.push('You reported passing stools less often than every 3 days.')
    }

    if (
      associated.includes('Blood in stool') ||
      associated.includes('Unexplained weight loss') ||
      associated.includes('Abdominal pain') ||
      associated.includes('Fever')
    ) {
      cautionReasons.push(
        'You reported accompanying symptoms such as blood in stool, abdominal pain, fever, or unexplained weight loss.'
      )
    }
  }

  // ─── FINAL STATE RESOLUTION ────────────────────────────────────────────────
  if (urgentReasons.length > 0) {
    return {
      state: SAFETY_STATES.URGENT,
      reasons: urgentReasons,
      guidance: 'Please seek urgent medical attention.',
    }
  }

  if (cautionReasons.length > 0) {
    return {
      state: SAFETY_STATES.CAUTION,
      reasons: cautionReasons,
      guidance:
        'Some of the symptoms you reported may be worth discussing with a healthcare professional.',
    }
  }

  return {
    state: SAFETY_STATES.NORMAL,
    reasons: [],
    guidance:
      'Nothing in your answers matched the urgent warning patterns in this assessment.',
  }
}
