import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

// A pop-up window. The parent decides when it is open:
//   <Modal isOpen={open} onClose={() => setOpen(false)} title="Add report" footer={...}>
//
// It closes with the Escape key or the X button, and focus returns to the
// button that opened it. (A full "focus trap" can be added later.)
export default function Modal({ isOpen, onClose, title, children, footer }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  // Keep the latest onClose without re-running the effect on every render
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!isOpen) return

    const previouslyFocused = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // stop the page scrolling behind
    dialogRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus?.()
    }
  }, [isOpen])

  if (!isOpen) return null

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        // Close only when the dark background itself is clicked
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={24} aria-hidden="true" />
          </button>
        </div>
        <div>{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}
