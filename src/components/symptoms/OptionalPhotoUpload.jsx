import { useState, useRef } from 'react'
import { Camera, Image as ImageIcon, X, ShieldAlert, Check } from 'lucide-react'

export default function OptionalPhotoUpload({
  photoFile,
  photoPreview,
  onPhotoSelected,
  onPhotoRemoved,
}) {
  const fileInputRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file (PNG, JPG, or WEBP).')
      return
    }

    const previewUrl = URL.createObjectURL(file)
    onPhotoSelected(file, previewUrl)
  }

  function handleDrag(e) {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  function handleDrop(e) {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0]
      if (file.type.startsWith('image/')) {
        const previewUrl = URL.createObjectURL(file)
        onPhotoSelected(file, previewUrl)
      }
    }
  }

  return (
    <div className="symptom-photo-box">
      <div className="symptom-photo-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Camera size={18} style={{ color: 'var(--color-primary)' }} />
          <h4 className="symptom-photo-title">Optional photo</h4>
        </div>
        <span className="symptom-photo-optional-badge">Optional</span>
      </div>

      <p className="symptom-photo-notice">
        Only upload a photo if you're comfortable. A photo is for documenting what you see and does not provide a diagnosis.
      </p>

      {/* Sensitive areas privacy notice */}
      <div className="symptom-photo-privacy-tip">
        <ShieldAlert size={16} className="symptom-photo-privacy-icon" />
        <span>
          <strong>Privacy note:</strong> For private or intimate areas, please skip the photo and discuss directly in person with a qualified healthcare professional.
        </span>
      </div>

      {photoPreview ? (
        <div className="symptom-photo-preview-wrap">
          <img src={photoPreview} alt="Symptom preview" className="symptom-photo-preview-img" />
          <div className="symptom-photo-preview-info">
            <span className="symptom-photo-filename">{photoFile?.name || 'Selected photo'}</span>
            <span className="symptom-photo-storage-status">
              Saved in local draft · Private storage integration scheduled
            </span>
          </div>
          <button
            type="button"
            className="symptom-photo-remove-btn"
            onClick={onPhotoRemoved}
            aria-label="Remove photo"
          >
            <X size={16} />
            <span>Remove</span>
          </button>
        </div>
      ) : (
        <div
          className={`symptom-photo-dropzone ${dragActive ? 'active' : ''}`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <ImageIcon size={32} style={{ color: 'var(--color-text-muted)' }} />
          <div style={{ textAlign: 'center' }}>
            <p className="symptom-photo-drop-text">
              Click to select a photo or drag & drop here
            </p>
            <p className="symptom-photo-drop-sub">PNG, JPG, or WEBP (Max 5MB)</p>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
        <button
          type="button"
          className="btn-ghost"
          style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}
          onClick={onPhotoRemoved}
        >
          You can skip the photo
        </button>
      </div>
    </div>
  )
}
