import { useState } from 'react'
import { Check, Calendar as CalendarIcon, Upload, X, ShieldAlert } from 'lucide-react'
import Input from '../ui/Input.jsx'

export default function QuestionRenderer({
  question,
  value,
  onChange,
  otherValue = '',
  onOtherChange = () => {},
  photoFile = null,
  photoPreview = null,
  onPhotoSelected = () => {},
  onPhotoRemoved = () => {},
  treatmentDetails = {},
  onTreatmentDetailsChange = () => {},
}) {
  const {
    id,
    type,
    options = [],
    allowOther = false,
    exclusiveOptions = ['None of these', 'No, none'],
    mutuallyExclusiveGroups = [],
  } = question

  // ─── 1. SINGLE-SELECT ────────────────────────────────────────────────────────
  if (type === 'single') {
    return (
      <div className="symptom-options-stack" role="radiogroup" aria-label={question.question}>
        {options.map((opt) => {
          const optValue = typeof opt === 'string' ? opt : opt.value
          const optLabel = typeof opt === 'string' ? opt : opt.label
          const isSelected = value === optValue

          return (
            <button
              key={optValue}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-pressed={isSelected}
              className={`symptom-option-btn single ${isSelected ? 'selected' : ''}`}
              onClick={() => onChange(optValue)}
            >
              <span className="symptom-option-text">{optLabel}</span>
              <span className={`symptom-radio-indicator ${isSelected ? 'checked' : ''}`}>
                {isSelected && <span className="symptom-radio-dot" />}
              </span>
            </button>
          )
        })}

        {allowOther && value === 'Other' && (
          <div style={{ marginTop: '0.75rem' }}>
            <Input
              label="Please describe"
              placeholder="Please describe..."
              value={otherValue}
              onChange={(e) => onOtherChange(e.target.value)}
              autoFocus
            />
          </div>
        )}
      </div>
    )
  }

  // ─── 2. MULTI-SELECT ─────────────────────────────────────────────────────────
  if (type === 'multiple') {
    const selectedList = Array.isArray(value) ? value : []

    function isOptionExclusive(optVal) {
      if (exclusiveOptions.includes(optVal)) return true
      if (
        optVal.includes('None of these') ||
        optVal.includes('No, none') ||
        optVal.includes('Nowhere else')
      )
        return true
      return false
    }

    function handleToggle(optValue) {
      if (isOptionExclusive(optValue)) {
        // Exclusive "None" selection: toggling it on clears everything else
        const next = selectedList.includes(optValue) ? [] : [optValue]
        onChange(next)
        return
      }

      // Normal option clicked: remove any exclusive options first
      let current = selectedList.filter((item) => !isOptionExclusive(item))

      // Check if this option is already selected
      const isAlreadySelected = current.includes(optValue)

      if (isAlreadySelected) {
        // Deselect
        current = current.filter((item) => item !== optValue)
      } else {
        // Apply mutually exclusive groups if configured
        if (mutuallyExclusiveGroups && mutuallyExclusiveGroups.length > 0) {
          mutuallyExclusiveGroups.forEach(({ leader, group }) => {
            if (optValue === leader) {
              // Clicked leader: remove all members in group
              current = current.filter((item) => !group.includes(item))
            } else if (group.includes(optValue)) {
              // Clicked group item: remove leader
              current = current.filter((item) => item !== leader)
            }
          })
        }
        current = [...current, optValue]
      }

      onChange(current)
    }

    return (
      <div className="symptom-options-stack" role="group" aria-label={question.question}>
        {options.map((opt) => {
          const optValue = typeof opt === 'string' ? opt : opt.value
          const optLabel = typeof opt === 'string' ? opt : opt.label
          const isSelected = selectedList.includes(optValue)

          return (
            <button
              key={optValue}
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              aria-pressed={isSelected}
              className={`symptom-option-btn multiple ${isSelected ? 'selected' : ''}`}
              onClick={() => handleToggle(optValue)}
            >
              <span className="symptom-option-text">{optLabel}</span>
              <span className={`symptom-checkbox-indicator ${isSelected ? 'checked' : ''}`}>
                {isSelected && <Check size={14} className="symptom-check-icon" />}
              </span>
            </button>
          )
        })}

        {allowOther && selectedList.includes('Other') && (
          <div style={{ marginTop: '0.75rem' }}>
            <Input
              label="Please describe"
              placeholder="Please describe..."
              value={otherValue}
              onChange={(e) => onOtherChange(e.target.value)}
              autoFocus
            />
          </div>
        )}
      </div>
    )
  }

  // ─── 3. SCALE (Severity 1–10) ───────────────────────────────────────────────
  if (type === 'scale') {
    const min = question.min || 1
    const max = question.max || 10
    const numbers = []
    for (let i = min; i <= max; i++) numbers.push(i)

    return (
      <div className="symptom-scale-wrapper">
        <div className="severity-helper-text" style={{ marginBottom: '0.85rem' }}>
          <span>1 = Very mild</span>
          <span>10 = Extremely severe</span>
        </div>

        <div className="severity-buttons-row" role="radiogroup" aria-label="Severity rating">
          {numbers.map((num) => {
            const isSelected = Number(value) === num
            return (
              <button
                key={num}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-pressed={isSelected}
                className={`severity-btn ${isSelected ? 'active' : ''}`}
                onClick={() => onChange(num)}
              >
                {num}
              </button>
            )
          })}
        </div>

        {value && (
          <div
            style={{
              marginTop: '1rem',
              textAlign: 'center',
              fontSize: '0.9375rem',
              fontWeight: 600,
              color: 'var(--color-primary)',
            }}
          >
            Selected: {value}/10 ({Number(value) <= 3 ? 'Mild' : Number(value) <= 6 ? 'Moderate' : 'Severe'})
          </div>
        )}
      </div>
    )
  }

  // ─── 4. DATE ─────────────────────────────────────────────────────────────────
  if (type === 'date') {
    const todayStr = new Date().toISOString().split('T')[0]

    return (
      <div className="symptom-date-input-group">
        <div style={{ flex: 1 }}>
          <Input
            type="date"
            label="Select Date"
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary symptom-date-today-btn"
          onClick={() => onChange(todayStr)}
        >
          Today
        </button>
      </div>
    )
  }

  // ─── 5. YES / NO ─────────────────────────────────────────────────────────────
  if (type === 'yes_no') {
    const isYes = value === true || value === 'yes'
    const isNo = value === false || value === 'no'

    return (
      <div className="symptom-yes-no-group">
        <div className="toggle-pills" role="radiogroup">
          <button
            type="button"
            role="radio"
            aria-checked={isNo}
            className={`toggle-pill-btn ${isNo ? 'active' : ''}`}
            onClick={() => onChange(false)}
          >
            No
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={isYes}
            className={`toggle-pill-btn ${isYes ? 'active' : ''}`}
            onClick={() => onChange(true)}
          >
            Yes
          </button>
        </div>

        {isYes && (
          <div className="symptom-subform-box" style={{ marginTop: '1rem' }}>
            <Input
              label="Medicine or remedy name"
              placeholder="e.g. Paracetamol, Ice pack, Balm"
              value={treatmentDetails.treatment_name || ''}
              onChange={(e) =>
                onTreatmentDetailsChange({
                  ...treatmentDetails,
                  treatment_name: e.target.value,
                })
              }
            />

            <div style={{ marginTop: '0.75rem' }}>
              <Input
                label="How did you start taking it?"
                as="select"
                value={treatmentDetails.treatment_source || ''}
                onChange={(e) =>
                  onTreatmentDetailsChange({
                    ...treatmentDetails,
                    treatment_source: e.target.value,
                  })
                }
              >
                <option value="">Select source</option>
                <option value="Prescribed by a healthcare professional">
                  Prescribed by a healthcare professional
                </option>
                <option value="Self-medication / Over the counter">
                  Self-medication / Over the counter
                </option>
                <option value="Other / Not sure">Other / Not sure</option>
              </Input>
            </div>

            <div style={{ marginTop: '0.75rem' }}>
              <Input
                label="Optional dosage or notes"
                placeholder="e.g. 500mg as needed, once daily"
                value={treatmentDetails.treatment_details || ''}
                onChange={(e) =>
                  onTreatmentDetailsChange({
                    ...treatmentDetails,
                    treatment_details: e.target.value,
                  })
                }
              />
            </div>
          </div>
        )}
      </div>
    )
  }

  // ─── 6. TEXT / NOTES ─────────────────────────────────────────────────────────
  if (type === 'text') {
    return (
      <div className="symptom-text-input-wrap">
        <textarea
          rows={3}
          className="symptom-textarea"
          placeholder={question.placeholder || 'Describe details here...'}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    )
  }

  // ─── 7. OPTIONAL PHOTO ───────────────────────────────────────────────────────
  if (type === 'photo') {
    function handleFile(e) {
      const file = e.target.files?.[0]
      if (file) {
        const previewUrl = URL.createObjectURL(file)
        onPhotoSelected(file, previewUrl)
      }
    }

    return (
      <div className="symptom-photo-step">
        {photoPreview ? (
          <div className="symptom-photo-preview-wrap">
            <img src={photoPreview} alt="Selected preview" className="symptom-photo-preview-img" />
            <button
              type="button"
              className="symptom-photo-remove-btn"
              onClick={onPhotoRemoved}
              aria-label="Remove photo"
            >
              <X size={16} />
              <span>Remove Photo</span>
            </button>
          </div>
        ) : (
          <label className="symptom-photo-dropzone">
            <input
              type="file"
              accept="image/*"
              className="symptom-photo-file-input"
              onChange={handleFile}
            />
            <Upload size={24} className="symptom-upload-icon" />
            <span className="symptom-upload-prompt">Tap or click to attach an optional photo</span>
            <span className="symptom-upload-subprompt">PNG, JPG, or WEBP up to 5MB</span>
          </label>
        )}
      </div>
    )
  }

  // ─── 8. TEMPERATURE INPUT (°C) ──────────────────────────────────────────────
  if (type === 'temperature') {
    const isUnknown = value === "I don't know"
    const tempNumber = isUnknown ? '' : value || ''

    return (
      <div className="symptom-temperature-input-wrap">
        <div style={{ marginBottom: '1rem' }}>
          <Input
            type="number"
            step="0.1"
            min="30"
            max="45"
            label="Temperature (°C)"
            placeholder="e.g. 38.5"
            disabled={isUnknown}
            value={tempNumber}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <button
          type="button"
          role="checkbox"
          aria-checked={isUnknown}
          className={`symptom-option-btn single ${isUnknown ? 'selected' : ''}`}
          onClick={() => {
            if (isUnknown) {
              onChange('')
            } else {
              onChange("I don't know")
            }
          }}
        >
          <span className="symptom-option-text">I don't know</span>
          <span className={`symptom-radio-indicator ${isUnknown ? 'checked' : ''}`}>
            {isUnknown && <span className="symptom-radio-dot" />}
          </span>
        </button>
      </div>
    )
  }

  return null
}
