import { useId } from 'react'

// A label + input that are properly connected (important for screen readers).
// Use as="textarea" or as="select" for those field types.
//
//   <Input label="Email address" type="email" name="email" />
//   <Input label="Notes" as="textarea" />
//   <Input label="Language" as="select"><option>English</option></Input>
export default function Input({
  label,
  hint,
  error,
  as: Control = 'input',
  id,
  children,
  ...props
}) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      <label htmlFor={inputId} className="field-label">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      <Control
        id={inputId}
        className="field-control"
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        {...props}
      >
        {children}
      </Control>
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
