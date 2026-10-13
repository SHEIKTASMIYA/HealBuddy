import { useState, useMemo, useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, ArrowRight, AlertCircle } from 'lucide-react'
import QuestionRenderer from './QuestionRenderer.jsx'

export default function SymptomQuestions({
  symptom,
  answers,
  onAnswerChange,
  photoFile,
  photoPreview,
  onPhotoSelected,
  onPhotoRemoved,
  onBack,
  onProceedToReview,
  controllerRef,
  onQuestionDisplayed,
}) {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [validationError, setValidationError] = useState(null)

  // Dynamically filter active questions based on conditions
  const activeQuestions = useMemo(() => {
    return (symptom.questions || []).filter((q) => {
      if (typeof q.condition === 'function') {
        try {
          return q.condition(answers)
        } catch {
          return true
        }
      }
      return true
    })
  }, [symptom.questions, answers])

  const totalQuestions = activeQuestions.length
  const safeIndex = Math.min(
    currentQuestionIndex,
    Math.max(0, totalQuestions - 1)
  )
  const currentQuestion = activeQuestions[safeIndex]

  const lastNotifiedQuestionRef = useRef(null)

  // Notify when a question is displayed on screen (only once per unique question step)
  useEffect(() => {
    if (currentQuestion && typeof onQuestionDisplayed === 'function') {
      const questionKey = `${currentQuestion.id || safeIndex}_${safeIndex}`
      if (lastNotifiedQuestionRef.current !== questionKey) {
        lastNotifiedQuestionRef.current = questionKey
        onQuestionDisplayed(currentQuestion, safeIndex, totalQuestions)
      }
    }
  }, [currentQuestion?.id, safeIndex, totalQuestions, onQuestionDisplayed])

  // Expose question navigation and answering interface to controllerRef
  useEffect(() => {
    if (controllerRef && currentQuestion) {
      controllerRef.current = {
        currentQuestion,
        index: safeIndex,
        total: totalQuestions,
        handleNext,
        handleBack,
        answerCurrentQuestion: (newValue) => {
          setValidationError(null)
          const nextAnswers = {
            ...answers,
            [currentQuestion.id]: newValue,
          }
          onAnswerChange(nextAnswers)

          // Re-evaluate active questions with updated answers
          const nextActiveQuestions = (symptom.questions || []).filter((q) => {
            if (typeof q.condition === 'function') {
              try {
                return q.condition(nextAnswers)
              } catch {
                return true
              }
            }
            return true
          })

          const nextIndex = safeIndex + 1
          if (nextIndex < nextActiveQuestions.length) {
            setCurrentQuestionIndex(nextIndex)
            return {
              isComplete: false,
              nextQuestion: nextActiveQuestions[nextIndex],
              index: nextIndex,
              total: nextActiveQuestions.length,
            }
          } else {
            onProceedToReview()
            return {
              isComplete: true,
              total: nextActiveQuestions.length,
            }
          }
        },
        previousQuestion: () => {
          setValidationError(null)
          if (safeIndex > 0) {
            const prevIndex = safeIndex - 1
            setCurrentQuestionIndex(prevIndex)
            return {
              isAtStart: false,
              previousQuestion: activeQuestions[prevIndex],
              index: prevIndex,
              total: activeQuestions.length,
            }
          } else {
            onBack()
            return {
              isAtStart: true,
              total: activeQuestions.length,
            }
          }
        },
        changeCurrentAnswer: () => {
          setValidationError(null)
          const nextAnswers = { ...answers }
          delete nextAnswers[currentQuestion.id]
          onAnswerChange(nextAnswers)
          return {
            currentQuestion,
            index: safeIndex,
          }
        },
      }
    }
  })

  if (!currentQuestion) {
    return null
  }

  const currentValue = answers[currentQuestion.id]
  const currentOtherValue = answers[`${currentQuestion.id}_other`] || ''

  // ─── Value Change Handler (Immutable) ───────────────────────────────────────
  function handleValueChange(newValue) {
    setValidationError(null)
    onAnswerChange({
      ...answers,
      [currentQuestion.id]: newValue,
    })
  }

  // ─── "Other" Text Change Handler ───────────────────────────────────────────
  function handleOtherChange(newOtherText) {
    onAnswerChange({
      ...answers,
      [`${currentQuestion.id}_other`]: newOtherText,
    })
  }

  // ─── Treatment Details Change Handler ──────────────────────────────────────
  function handleTreatmentDetailsChange(updatedDetails) {
    onAnswerChange({
      ...answers,
      ...updatedDetails,
    })
  }

  // ─── Next Button Handler ───────────────────────────────────────────────────
  function handleNext() {
    // Validation check if question is required
    if (currentQuestion.required) {
      if (currentQuestion.type === 'single' && !currentValue) {
        setValidationError('Please select an option to continue.')
        return
      }

      if (
        currentQuestion.type === 'multiple' &&
        (!Array.isArray(currentValue) || currentValue.length === 0)
      ) {
        setValidationError('Please select at least one option to continue.')
        return
      }

      if (currentQuestion.type === 'scale' && currentValue == null) {
        setValidationError('Please select a rating to continue.')
        return
      }

      if (currentQuestion.type === 'date' && !currentValue) {
        setValidationError('Please select a date to continue.')
        return
      }

      if (
        currentQuestion.type === 'text' &&
        (!currentValue || !String(currentValue).trim())
      ) {
        setValidationError('Please provide a description to continue.')
        return
      }

      if (
        currentQuestion.type === 'temperature' &&
        (!currentValue || !String(currentValue).trim())
      ) {
        setValidationError('Please enter a temperature or select "I don\'t know" to continue.')
        return
      }
    }

    setValidationError(null)

    if (safeIndex < totalQuestions - 1) {
      setCurrentQuestionIndex(safeIndex + 1)
    } else {
      onProceedToReview()
    }
  }

  // ─── Back Button Handler ───────────────────────────────────────────────────
  function handleBack() {
    setValidationError(null)
    if (safeIndex > 0) {
      setCurrentQuestionIndex(safeIndex - 1)
    } else {
      onBack()
    }
  }

  const progressPercent = Math.round(
    ((safeIndex + 1) / totalQuestions) * 100
  )
  const isLastQuestion = safeIndex === totalQuestions - 1

  return (
    <div className="symptom-questions-container">
      {/* Top Navigation & Progress */}
      <div className="symptom-step-progress-header">
        <button
          type="button"
          className="symptom-back-btn"
          onClick={handleBack}
          aria-label={
            safeIndex === 0
              ? 'Back to symptom list'
              : 'Previous question'
          }
        >
          <ChevronLeft size={18} />
          <span>
            {safeIndex === 0
              ? `Change symptom (${symptom.name})`
              : 'Previous question'}
          </span>
        </button>

        <div className="symptom-progress-info">
          <span className="symptom-progress-counter">
            Question {safeIndex + 1} of {totalQuestions}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div
        className="symptom-progress-bar-track"
        role="progressbar"
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="symptom-progress-bar-fill"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Question Card */}
      <div className="symptom-active-question-card">
        <div className="symptom-active-question-meta">
          <span className="symptom-category-tag">{symptom.name}</span>
          {currentQuestion.required ? (
            <span className="symptom-required-tag">Required</span>
          ) : (
            <span className="symptom-optional-tag">Optional</span>
          )}
        </div>

        <h3 className="symptom-active-question-title">
          {currentQuestion.question}
        </h3>

        {currentQuestion.subtitle && (
          <p className="symptom-active-question-subtitle">
            {currentQuestion.subtitle}
          </p>
        )}

        <div className="symptom-renderer-wrapper">
          <QuestionRenderer
            question={currentQuestion}
            value={currentValue}
            onChange={handleValueChange}
            otherValue={currentOtherValue}
            onOtherChange={handleOtherChange}
            photoFile={photoFile}
            photoPreview={photoPreview}
            onPhotoSelected={onPhotoSelected}
            onPhotoRemoved={onPhotoRemoved}
            treatmentDetails={{
              treatment_name: answers.treatment_name,
              treatment_source: answers.treatment_source,
              treatment_details: answers.treatment_details,
            }}
            onTreatmentDetailsChange={handleTreatmentDetailsChange}
          />
        </div>

        {/* Validation Error Banner */}
        {validationError && (
          <div className="symptom-validation-notice" role="alert">
            <AlertCircle size={16} className="symptom-validation-icon" />
            <span>{validationError}</span>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="symptom-questions-footer">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleBack}
        >
          <ChevronLeft size={18} />
          <span>Back</span>
        </button>

        <button
          type="button"
          className="btn btn-primary symptom-next-btn"
          onClick={handleNext}
        >
          <span>{isLastQuestion ? 'Review Assessment & Safety' : 'Next'}</span>
          {isLastQuestion ? <ArrowRight size={18} /> : <ChevronRight size={18} />}
        </button>
      </div>
    </div>
  )
}
