/**
 * HealBuddy Symptom Definitions & Clinical Configuration Layer
 *
 * NOTE: These safety rules are based on reviewed external medical guidance and require
 * qualified clinical review before real-world deployment.
 *
 * Reputable medical reference guidance consulted for conservative red-flag structures:
 * - NHS (National Health Service, UK)
 * - MedlinePlus / National Institutes of Health (NIH, US)
 * - Mayo Clinic
 * - World Health Organization (WHO)
 *
 * This system is NOT a diagnostic engine.
 * It does not diagnose diseases or definitively determine which specialist a user needs.
 */

export const SYMPTOM_CATEGORIES = [
  'All',
  'Muscles & Limbs',
  'Chest & Breathing',
  'Stomach & Digestion',
  'Head & Senses',
  'Nerve & Sensation',
  'General',
]

export const PAIN_CHARACTERS = [
  'Aching',
  'Sharp',
  'Burning',
  'Cramping',
  'Pressure',
  'Tightness',
  'Stabbing',
  'Shooting',
  'Electric-shock-like',
  'Throbbing',
  'Other',
]

const STANDARD_ONSET_OPTIONS = [
  'Today',
  '1–3 days ago',
  '4–7 days ago',
  '1–4 weeks ago',
  'More than 1 month ago',
  'Not sure',
]

const STANDARD_PROGRESSION_OPTIONS = [
  'Getting better',
  'Getting worse',
  'About the same',
  'Not sure',
]

const STANDARD_SEVERITY_QUESTION = {
  id: 'severity',
  type: 'scale',
  question: 'How severe does it feel to you?',
  subtitle:
    'This reflects how the symptom feels to you right now (1 = Very mild, 10 = Extremely severe). It is your personal rating, not a clinical risk score.',
  min: 1,
  max: 10,
  required: true,
}

export const SYMPTOM_DEFINITIONS = [
  // ─── 1. Leg Pain ─────────────────────────────────────────────────────────────
  {
    id: 'leg_pain',
    name: 'Leg pain',
    category: 'Muscles & Limbs',
    description: 'Aching, sharp, cramping, or shooting pain in the leg, knee, calf, or foot.',
    questions: [
      {
        id: 'affected_side',
        type: 'single',
        question: 'Which side is affected?',
        options: ['Left leg', 'Right leg', 'Both legs', 'Not sure'],
        required: true,
      },
      {
        id: 'affected_areas',
        type: 'multiple',
        question: 'Which areas are affected?',
        options: ['Hip', 'Thigh', 'Knee', 'Calf', 'Ankle', 'Foot', 'Toes'],
        required: false,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'How does the sensation feel?',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: PAIN_CHARACTERS,
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'Is it getting better, worse, or staying about the same?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Do you have any of these along with the pain?',
        options: [
          'Swelling',
          'Redness',
          'Warmth',
          'Numbness',
          'Tingling',
          'Weakness',
          'Difficulty walking',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      {
        id: 'swelling_side',
        type: 'single',
        question: 'Is the swelling on one leg or both?',
        options: ['One leg', 'Both legs', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Swelling'),
        required: false,
      },
      {
        id: 'numbness_location',
        type: 'single',
        question: 'Where do you notice the numbness or tingling?',
        options: ['Foot or toes', 'Calf or lower leg', 'Whole leg', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          (answers.associated_symptoms.includes('Numbness') ||
            answers.associated_symptoms.includes('Tingling')),
        required: false,
      },
      {
        id: 'leg_safety_flags',
        type: 'multiple',
        question: 'Are you experiencing any of these accompanying symptoms?',
        subtitle:
          'Certain combinations of symptoms require prompt medical attention.',
        options: [
          'Sudden breathing difficulty or shortness of breath',
          'Chest pain or discomfort',
          'Coughing blood',
          'Fainting or severe dizziness',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 2. Nerve-like Pain ──────────────────────────────────────────────────────
  {
    id: 'nerve_like_pain',
    name: 'Nerve-like pain',
    category: 'Nerve & Sensation',
    description:
      'Descriptions such as burning, tingling, pins and needles, electric shocks, or shooting sensations.',
    questions: [
      {
        id: 'sensations',
        type: 'multiple',
        question: 'What does the sensation feel like?',
        options: [
          'Burning',
          'Tingling',
          'Pins and needles',
          'Electric-shock-like',
          'Shooting',
          'Numbness',
          'Other',
        ],
        allowOther: true,
        required: true,
      },
      {
        id: 'body_areas',
        type: 'multiple',
        question: 'Where do you feel it?',
        options: [
          'Hands / Fingers',
          'Feet / Toes',
          'Arms',
          'Legs',
          'Face',
          'Back / Spine',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'affected_side',
        type: 'single',
        question: 'Which side?',
        options: ['Left', 'Right', 'Both', 'Not sure', 'Not applicable'],
        required: true,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'frequency',
        type: 'single',
        question: 'Is it constant or does it come and go?',
        options: ['Constant', 'Comes and goes', 'Not sure'],
        required: false,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'Is it getting better, worse, or staying about the same?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Are you also experiencing any of these?',
        options: [
          'Numbness',
          'Tingling',
          'Weakness',
          'Difficulty walking',
          'Difficulty using the affected hand or arm',
          'Trouble with balance',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      {
        id: 'weakness_onset_nerve',
        type: 'single',
        question: 'Did the weakness begin suddenly or gradually?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Weakness'),
        required: false,
      },
      {
        id: 'nerve_safety_flags',
        type: 'multiple',
        question: 'Have you noticed any of these sudden symptoms?',
        subtitle:
          'Sudden neurological warning signs can require immediate medical assessment.',
        options: [
          'Sudden weakness in face, arm, or leg',
          'Sudden severe numbness',
          'Difficulty speaking or understanding speech',
          'Confusion or disorientation',
          'Sudden vision changes or loss of vision',
          'Severe difficulty walking or loss of balance',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 3. Weakness ─────────────────────────────────────────────────────────────
  {
    id: 'weakness',
    name: 'Weakness',
    category: 'Nerve & Sensation',
    description:
      'Actual loss of muscle strength (different from feeling tired or exhausted).',
    questions: [
      {
        id: 'weakness_locations',
        type: 'multiple',
        question: 'Where do you feel weak?',
        options: [
          'Face',
          'Left arm',
          'Right arm',
          'Both arms',
          'Left leg',
          'Right leg',
          'Both legs',
          'Whole body',
          'Other',
        ],
        mutuallyExclusiveGroups: [
          {
            leader: 'Whole body',
            group: [
              'Face',
              'Left arm',
              'Right arm',
              'Both arms',
              'Left leg',
              'Right leg',
              'Both legs',
            ],
          },
          {
            leader: 'Both arms',
            group: ['Left arm', 'Right arm'],
          },
          {
            leader: 'Both legs',
            group: ['Left leg', 'Right leg'],
          },
        ],
        allowOther: true,
        required: true,
      },
      {
        id: 'onset',
        type: 'single',
        question: 'When did the weakness start?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        required: true,
      },
      {
        id: 'happening_now',
        type: 'single',
        question: 'Is it happening right now?',
        options: ['Yes', 'No', 'Not sure'],
        required: true,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Are you also having any of these?',
        options: [
          'Numbness',
          'Difficulty speaking',
          'Difficulty understanding speech',
          'Vision changes',
          'Severe dizziness',
          'Trouble walking',
          'Loss of balance',
          'Severe headache',
          'Fainting',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      {
        id: 'speech_onset',
        type: 'single',
        question: 'When did the speech difficulty begin?',
        options: [
          'Suddenly (within minutes or hours)',
          'Gradually',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          (answers.associated_symptoms.includes('Difficulty speaking') ||
            answers.associated_symptoms.includes('Difficulty understanding speech')),
        required: false,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'Is it getting better, worse, or staying about the same?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 4. Arm / Hand Pain ──────────────────────────────────────────────────────
  {
    id: 'arm_hand_pain',
    name: 'Arm / hand pain',
    category: 'Muscles & Limbs',
    description:
      'Pain, aching, or soreness in the shoulder, arm, elbow, forearm, wrist, hand, or fingers.',
    questions: [
      {
        id: 'pain_locations',
        type: 'multiple',
        question: 'Where is the pain?',
        options: [
          'Shoulder',
          'Upper arm',
          'Elbow',
          'Forearm',
          'Wrist',
          'Hand',
          'Fingers',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        required: true,
      },
      {
        id: 'affected_side',
        type: 'single',
        question: 'Which side?',
        options: ['Left', 'Right', 'Both', 'Not sure'],
        required: true,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'What does it feel like?',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: PAIN_CHARACTERS,
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Does anything else happen with it?',
        options: [
          'Swelling',
          'Redness',
          'Warmth',
          'Numbness',
          'Tingling',
          'Weakness',
          'Difficulty moving the arm/hand',
          'Injury',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      // Conditional 1: Numbness/tingling location
      {
        id: 'numbness_location',
        type: 'multiple',
        question: 'Where do you feel the numbness or tingling?',
        options: [
          'Hand or fingers',
          'Forearm',
          'Upper arm or shoulder',
          'Whole arm',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          (answers.associated_symptoms.includes('Numbness') ||
            answers.associated_symptoms.includes('Tingling')),
        required: false,
      },
      // Conditional 2: Weakness onset
      {
        id: 'weakness_onset',
        type: 'single',
        question: 'Did the weakness start suddenly or gradually?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Weakness'),
        required: false,
      },
      // Conditional 3: Injury timing
      {
        id: 'injury_timing',
        type: 'single',
        question: 'When did the injury happen?',
        options: [
          'Today',
          'Within the last few days',
          'More than a few days ago',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Injury'),
        required: false,
      },
      // Emergency / Safety screening
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Emergency/safety screening:',
        subtitle:
          'Certain accompanying symptoms (such as chest pressure or sudden weakness) require immediate medical assessment.',
        options: [
          'Chest pain or pressure',
          'Sudden breathing difficulty',
          'Fainting or severe dizziness',
          'Sudden weakness of the face, arm, or leg',
          'Sudden trouble speaking or understanding',
          'Sudden severe numbness',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 5. Back Pain ────────────────────────────────────────────────────────────
  {
    id: 'back_pain',
    name: 'Back pain',
    category: 'Muscles & Limbs',
    description:
      'Pain, aching, stiffness, or sharp discomfort in the upper, middle, or lower back.',
    questions: [
      {
        id: 'pain_locations',
        type: 'multiple',
        question: 'Where is the pain?',
        options: [
          'Upper back',
          'Middle back',
          'Lower back',
          'One side of the back',
          'Across the back',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        required: true,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'What does it feel like?',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: [
          'Aching',
          'Sharp',
          'Burning',
          'Cramping',
          'Tightness',
          'Stabbing',
          'Shooting',
          'Electric-shock-like',
          'Throbbing',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'pain_radiation',
        type: 'multiple',
        question: 'Does the pain travel anywhere?',
        options: [
          'Nowhere else',
          'Buttock',
          'Hip',
          'Thigh',
          'Calf',
          'Foot',
          'Both legs',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Nowhere else', 'Not sure'],
        allowOther: true,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Associated symptoms:',
        options: [
          'Numbness',
          'Tingling',
          'Weakness',
          'Difficulty walking',
          'Trouble controlling urine',
          'Trouble controlling bowel movements',
          'Fever',
          'Recent injury',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      // Conditional 1: Weakness onset
      {
        id: 'weakness_onset',
        type: 'single',
        question: 'Did the weakness start suddenly or gradually?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Weakness'),
        required: false,
      },
      // Conditional 2: Numbness/tingling location
      {
        id: 'numbness_location',
        type: 'multiple',
        question: 'Where do you notice the numbness or tingling?',
        options: [
          'Leg or foot',
          'Groin / saddle area',
          'Buttock',
          'Back only',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          (answers.associated_symptoms.includes('Numbness') ||
            answers.associated_symptoms.includes('Tingling')),
        required: false,
      },
      // Conditional 3: Injury timing
      {
        id: 'injury_timing',
        type: 'single',
        question: 'When did the injury happen?',
        options: [
          'Today',
          'Within the last few days',
          'More than a few days ago',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Recent injury'),
        required: false,
      },
      // Safety screening
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Loss of bladder or bowel control or severe leg weakness can require urgent medical evaluation.',
        options: [
          'New trouble controlling urine or bowel movements',
          'New severe weakness in one or both legs',
          'New numbness around the groin/inner thigh area',
          'Fainting or severe dizziness',
          'Sudden breathing difficulty',
          'Chest pain or pressure',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 6. Neck Pain ────────────────────────────────────────────────────────────
  {
    id: 'neck_pain',
    name: 'Neck pain',
    category: 'Muscles & Limbs',
    description:
      'Pain, stiffness, or soreness in the back, sides, or base of the neck.',
    questions: [
      {
        id: 'pain_locations',
        type: 'multiple',
        question: 'Where?',
        options: [
          'Back of neck',
          'Front of neck',
          'Left side',
          'Right side',
          'Both sides',
          'Base of skull',
          'Shoulder area',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        required: true,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'Sensation:',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: [
          'Aching',
          'Sharp',
          'Burning',
          'Tightness',
          'Stabbing',
          'Shooting',
          'Electric-shock-like',
          'Throbbing',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Associated symptoms:',
        options: [
          'Headache',
          'Numbness',
          'Tingling',
          'Weakness',
          'Dizziness',
          'Vision changes',
          'Difficulty walking or balance problems',
          'Fever',
          'Recent injury',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      // Conditional 1: Weakness onset
      {
        id: 'weakness_onset',
        type: 'single',
        question: 'Did the weakness begin suddenly or gradually?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Weakness'),
        required: false,
      },
      // Conditional 2: Numbness/tingling location
      {
        id: 'numbness_location',
        type: 'multiple',
        question: 'Where do you notice the numbness or tingling?',
        options: [
          'Arms or hands',
          'Fingers',
          'Face',
          'Neck only',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          (answers.associated_symptoms.includes('Numbness') ||
            answers.associated_symptoms.includes('Tingling')),
        required: false,
      },
      // Conditional 3: Injury timing
      {
        id: 'injury_timing',
        type: 'single',
        question: 'When did the injury happen?',
        options: [
          'Today',
          'Within the last few days',
          'More than a few days ago',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Recent injury'),
        required: false,
      },
      // Safety screening
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Sudden neurological symptoms or severe balance problems require urgent medical attention.',
        options: [
          'Sudden weakness of face/arm/leg',
          'Sudden trouble speaking or understanding',
          'Sudden severe numbness',
          'Sudden vision loss/change',
          'Severe difficulty walking or maintaining balance',
          'Fainting',
          'Sudden breathing difficulty',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 7. Joint Pain ───────────────────────────────────────────────────────────
  {
    id: 'joint_pain',
    name: 'Joint pain',
    category: 'Muscles & Limbs',
    description:
      'Aching, stiffness, swelling, or discomfort in one or more joints.',
    questions: [
      {
        id: 'joint_locations',
        type: 'multiple',
        question: 'Which joint or area?',
        options: [
          'Shoulder',
          'Elbow',
          'Wrist',
          'Hand/fingers',
          'Hip',
          'Knee',
          'Ankle',
          'Foot/toes',
          'Jaw',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        required: true,
      },
      {
        id: 'affected_side',
        type: 'single',
        question: 'Which side?',
        options: ['Left', 'Right', 'Both', 'Not sure', 'Not applicable'],
        required: true,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'What does it feel like?',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: [
          'Aching',
          'Sharp',
          'Burning',
          'Stiff',
          'Tight',
          'Throbbing',
          'Stabbing',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'What else is happening?',
        options: [
          'Swelling',
          'Redness',
          'Warmth',
          'Stiffness',
          'Reduced movement',
          'Weakness',
          'Numbness',
          'Tingling',
          'Fever',
          'Recent injury',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      // Conditional 1: Swelling scope
      {
        id: 'swelling_scope',
        type: 'single',
        question: 'Is the swelling in one joint or multiple joints?',
        options: [
          'One joint / area',
          'Multiple joints / areas',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Swelling'),
        required: false,
      },
      // Conditional 2: Injury timing
      {
        id: 'injury_timing',
        type: 'single',
        question: 'When did the injury happen?',
        options: [
          'Today',
          'Within the last few days',
          'More than a few days ago',
          'Not sure',
        ],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Recent injury'),
        required: false,
      },
      // Safety screening
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Inability to move the joint or acute pain following injury requires prompt medical assessment.',
        options: [
          'Severe sudden pain after a major injury',
          'Unable to use or move the affected joint',
          'Sudden severe weakness',
          'Sudden breathing difficulty',
          'Chest pain or pressure',
          'Fainting',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 8. Body Pain ────────────────────────────────────────────────────────────
  {
    id: 'body_pain',
    name: 'Body pain',
    category: 'General',
    description:
      'General body aches, soreness, or discomfort in multiple areas throughout the body.',
    questions: [
      {
        id: 'pain_locations',
        type: 'multiple',
        question: 'Where do you feel pain?',
        options: [
          'Head',
          'Neck',
          'Shoulders',
          'Arms/hands',
          'Chest',
          'Back',
          'Abdomen',
          'Hips',
          'Legs/feet',
          'Multiple areas throughout the body',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        required: true,
      },
      {
        id: 'sensations',
        type: 'multiple',
        question: 'What does it feel like?',
        subtitle:
          'Select the description that best fits how it feels. This is a description of your experience, not a diagnosis.',
        options: [
          'Aching',
          'Sore',
          'Burning',
          'Sharp',
          'Cramping',
          'Stiffness',
          'Throbbing',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: STANDARD_ONSET_OPTIONS,
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: STANDARD_PROGRESSION_OPTIONS,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Associated symptoms:',
        options: [
          'Fever',
          'Chills',
          'Severe tiredness',
          'Headache',
          'Cough',
          'Sore throat',
          'Nausea/vomiting',
          'Diarrhea',
          'Rash',
          'Joint swelling',
          'Weakness',
          'Numbness/tingling',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      // Conditional 1: Weakness onset
      {
        id: 'weakness_onset',
        type: 'single',
        question: 'Did the weakness begin suddenly or gradually?',
        options: ['Suddenly', 'Gradually', 'Not sure'],
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Weakness'),
        required: false,
      },
      // Conditional 2: Numbness/tingling location
      {
        id: 'numbness_location',
        type: 'multiple',
        question: 'Where do you notice the numbness or tingling?',
        options: [
          'Hands or arms',
          'Feet or legs',
          'Face',
          'Throughout the body',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['Not sure'],
        allowOther: true,
        condition: (answers) =>
          Array.isArray(answers.associated_symptoms) &&
          answers.associated_symptoms.includes('Numbness/tingling'),
        required: false,
      },
      // Safety screening
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Severe breathing difficulties, confusion, or chest symptoms require immediate emergency attention.',
        options: [
          'Severe breathing difficulty',
          'Chest pain or pressure',
          'Fainting',
          'New severe weakness',
          'New confusion',
          'Sudden trouble speaking',
          'Sudden severe numbness',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 9. Fever ────────────────────────────────────────────────────────────────
  {
    id: 'fever',
    name: 'Fever',
    category: 'General',
    description:
      'Elevated body temperature, feeling hot, feverish, or experiencing fever and chills.',
    questions: [
      {
        id: 'temperature',
        type: 'temperature',
        question: 'What is your temperature?',
        subtitle:
          "Temperature (°C). You can enter your measured temperature or select 'I don't know'.",
        required: true,
      },
      {
        id: 'measurement_method',
        type: 'single',
        question: 'How was the temperature measured?',
        options: ['Mouth', 'Ear', 'Forehead', 'Armpit', 'Other', 'Not sure'],
        allowOther: true,
        required: false,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did the fever or raised temperature start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          'More than 7 days ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'happening_now',
        type: 'single',
        question: 'Is it happening now?',
        options: ['Yes', 'No', 'Not sure'],
        required: false,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How has it been changing?',
        options: [
          'Getting better',
          'Getting worse',
          'About the same',
          'Comes and goes',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Other symptoms?',
        options: [
          'Chills',
          'Sweating',
          'Headache',
          'Cough',
          'Sore throat',
          'Runny or blocked nose',
          'Body aches',
          'Nausea',
          'Vomiting',
          'Diarrhea',
          'Abdominal pain',
          'Rash',
          'Pain or burning when urinating',
          'Severe tiredness',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'hydration',
        type: 'single',
        question: 'Hydration:',
        subtitle: 'How are you managing fluids?',
        options: [
          'Drinking fluids normally',
          'Drinking less than usual',
          'Finding it difficult to keep fluids down',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'High fevers accompanied by severe headaches, stiff neck, confusion, or breathing difficulties require prompt medical attention.',
        options: [
          'Severe difficulty breathing',
          'Chest pain or pressure',
          'Fainting',
          'New confusion or difficulty staying awake',
          'Seizure',
          'Severe dehydration or unable to keep fluids down',
          'Severe headache with stiff neck',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 10. Cough ───────────────────────────────────────────────────────────────
  {
    id: 'cough',
    name: 'Cough',
    category: 'Chest & Breathing',
    description:
      'Dry or phlegm-producing cough, throat tickling, or coughing fits.',
    questions: [
      {
        id: 'cough_type',
        type: 'single',
        question: 'What type of cough is it?',
        options: ['Dry cough', 'Cough with mucus/phlegm', 'Not sure'],
        required: true,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          '1–3 weeks ago',
          'More than 3 weeks ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'cough_frequency',
        type: 'single',
        question: 'How often are you coughing?',
        options: [
          'Occasionally',
          'Several times during the day',
          'Frequently throughout the day',
          'Mainly at night',
          'Comes in episodes',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'mucus_character',
        type: 'multiple',
        question: 'If there is mucus/phlegm, what is it like?',
        options: ['Clear/white', 'Yellow', 'Green', 'Blood-stained', 'Not sure'],
        exclusiveOptions: ['Not sure'],
        condition: (answers) => answers.cough_type === 'Cough with mucus/phlegm',
        required: false,
      },
      {
        id: 'cough_triggers',
        type: 'multiple',
        question: 'What seems to trigger or worsen it?',
        options: [
          'Cold air',
          'Dust',
          'Smoke',
          'Exercise',
          'Lying down',
          'Eating/drinking',
          'Talking',
          'No obvious trigger',
          'Not sure',
          'Other',
        ],
        exclusiveOptions: ['No obvious trigger', 'Not sure'],
        allowOther: true,
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Other symptoms:',
        options: [
          'Fever',
          'Sore throat',
          'Runny/blocked nose',
          'Wheezing',
          'Shortness of breath',
          'Chest discomfort',
          'Body aches',
          'Headache',
          'Heartbeat feels unusually fast or irregular',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Coughing up blood, severe breathing difficulty, or choking requires urgent medical evaluation.',
        options: [
          'Severe difficulty breathing',
          'Chest pain or pressure',
          'Coughing up blood',
          'Blue/grey lips or face',
          'Fainting',
          'Severe confusion',
          'Choking or sudden inability to breathe',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 11. Cold / Flu-like Symptoms ───────────────────────────────────────────
  {
    id: 'cold_flu_like',
    name: 'Cold / flu-like symptoms',
    category: 'General',
    description:
      'Runny or blocked nose, sneezing, scratchy throat, feverish feeling, or body chills.',
    questions: [
      {
        id: 'symptoms_experienced',
        type: 'multiple',
        question: 'What are you experiencing?',
        options: [
          'Runny nose',
          'Blocked nose',
          'Sneezing',
          'Sore throat',
          'Cough',
          'Fever or feeling feverish',
          'Chills',
          'Body aches',
          'Headache',
          'Tiredness',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: true,
      },
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          '1–2 weeks ago',
          'More than 2 weeks ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'progression',
        type: 'single',
        question: 'How is it changing?',
        options: [
          'Getting better',
          'Getting worse',
          'About the same',
          'Comes and goes',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'breathing_affected',
        type: 'single',
        question: 'Is breathing affected?',
        options: [
          'No',
          'Mildly different from usual',
          'Significantly difficult',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'fluid_intake',
        type: 'single',
        question: 'Can you drink fluids normally?',
        options: ['Yes', 'Less than usual', 'Finding it difficult', 'Not sure'],
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Other concerning symptoms:',
        subtitle:
          'Severe chest pain, confusion, or stiff neck requires urgent medical attention.',
        options: [
          'Chest pain or pressure',
          'Severe dizziness or fainting',
          'Confusion',
          'Severe weakness',
          'Severe headache with stiff neck',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 12. Sore Throat ─────────────────────────────────────────────────────────
  {
    id: 'sore_throat',
    name: 'Sore throat',
    category: 'Head & Senses',
    description:
      'Throat irritation, scratchiness, redness, or pain when swallowing.',
    questions: [
      {
        id: 'started_at',
        type: 'single',
        question: 'When did the sore throat start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          '1–2 weeks ago',
          'More than 2 weeks ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'throat_sensations',
        type: 'multiple',
        question: 'How does your throat feel?',
        options: [
          'Painful when swallowing',
          'Scratchy',
          'Dry',
          'Burning',
          'Swollen feeling',
          'Other',
        ],
        allowOther: true,
        required: false,
      },
      {
        id: 'swallowing_ability',
        type: 'single',
        question: 'Can you swallow fluids normally?',
        options: [
          'Yes',
          'It is painful but I can swallow',
          'I am having difficulty swallowing',
          'I cannot swallow normally',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Other symptoms:',
        options: [
          'Fever',
          'Cough',
          'Runny/blocked nose',
          'Headache',
          'Body aches',
          'Swollen glands/neck',
          'Voice changes',
          'Rash',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Inability to swallow saliva, drooling, or severe airway swelling requires immediate emergency care.',
        options: [
          'Severe difficulty breathing',
          'Unable to swallow fluids',
          'Drooling because swallowing is difficult',
          'Severe swelling of the mouth or throat',
          'Fainting',
          'Severe confusion',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 13. Diarrhea ────────────────────────────────────────────────────────────
  {
    id: 'diarrhea',
    name: 'Diarrhea',
    category: 'Stomach & Digestion',
    description:
      'Frequent loose, watery, or abnormal bowel movements with or without cramps.',
    questions: [
      {
        id: 'started_at',
        type: 'single',
        question: 'When did it start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          'More than 7 days ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'stool_frequency',
        type: 'single',
        question: 'How often have you had loose/watery stools?',
        options: [
          '1–2 times today',
          '3–5 times today',
          'More than 5 times today',
          'Comes and goes',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'stool_appearance',
        type: 'multiple',
        question: 'What does the stool look like?',
        options: [
          'Watery',
          'Loose',
          'Blood present',
          'Black/tarry',
          'Mucus present',
          'Not sure',
        ],
        exclusiveOptions: ['Not sure'],
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Other symptoms:',
        options: [
          'Abdominal pain',
          'Fever',
          'Vomiting',
          'Nausea',
          'Dizziness',
          'Weakness',
          'Headache',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'hydration',
        type: 'single',
        question: 'Hydration:',
        options: [
          'Drinking fluids normally',
          'Drinking more than usual',
          'Drinking less than usual',
          'Finding it difficult to keep fluids down',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'urination',
        type: 'single',
        question: 'Urination:',
        options: [
          'Normal for me',
          'Less than usual',
          'Much less than usual',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Visible blood, tarry stools, severe dizziness, or signs of severe dehydration require prompt medical evaluation.',
        options: [
          'Blood in stool',
          'Black/tarry stool',
          'Severe abdominal pain',
          'Fainting',
          'Severe dizziness',
          'Confusion',
          'Unable to keep fluids down',
          'Signs of severe dehydration',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },

  // ─── 14. Constipation ────────────────────────────────────────────────────────
  {
    id: 'constipation',
    name: 'Constipation',
    category: 'Stomach & Digestion',
    description:
      'Infrequent, hard, or difficult bowel movements, straining, or feeling blocked.',
    questions: [
      {
        id: 'started_at',
        type: 'single',
        question: 'When did the change in bowel movement start?',
        options: [
          'Today',
          '1–3 days ago',
          '4–7 days ago',
          '1–2 weeks ago',
          'More than 2 weeks ago',
          'Not sure',
        ],
        required: true,
      },
      {
        id: 'bowel_experiences',
        type: 'multiple',
        question: 'What are you experiencing?',
        options: [
          'Passing stools less often than usual',
          'Hard or dry stools',
          'Straining',
          'Feeling that the bowel has not completely emptied',
          'Feeling blocked',
          'Abdominal discomfort',
          'Bloating',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'stool_frequency',
        type: 'single',
        question: 'How often are you currently passing stools?',
        options: [
          'Daily',
          'Every 2–3 days',
          'Less often than every 3 days',
          'Not sure',
        ],
        required: false,
      },
      {
        id: 'pass_gas',
        type: 'single',
        question: 'Can you pass gas normally?',
        options: ['Yes', 'No', 'Not sure'],
        required: false,
      },
      {
        id: 'associated_symptoms',
        type: 'multiple',
        question: 'Other symptoms:',
        options: [
          'Abdominal pain',
          'Vomiting',
          'Fever',
          'Blood in stool',
          'Unexplained weight loss',
          'None of these',
          'Other',
        ],
        exclusiveOptions: ['None of these'],
        allowOther: true,
        required: false,
      },
      {
        id: 'emergency_safety_flags',
        type: 'multiple',
        question: 'Safety screening:',
        subtitle:
          'Severe abdominal pain with repeated vomiting or inability to pass both stool and gas requires urgent medical evaluation.',
        options: [
          'Severe or worsening abdominal pain',
          'Repeated vomiting',
          'Unable to pass stool and unable to pass gas',
          'Significant blood in stool',
          'Fainting',
          'Severe weakness or confusion',
          'None of these',
        ],
        exclusiveOptions: ['None of these'],
        required: false,
      },
      STANDARD_SEVERITY_QUESTION,
    ],
  },
]

export function getSymptomDefinition(id) {
  if (!id) return null
  return SYMPTOM_DEFINITIONS.find((s) => s.id === id) || null
}

export function getAllSymptomDefinitions() {
  return SYMPTOM_DEFINITIONS
}
