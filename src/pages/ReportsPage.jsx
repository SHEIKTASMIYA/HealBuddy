import { useState, useEffect, useRef } from 'react'
import { useVoiceAssistant } from '../context/VoiceAssistantContext.jsx'
import {
  Plus, FileText, Trash2, Download, Upload, AlertCircle, File, ImageIcon, Sparkles,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'

// ─── Constants ────────────────────────────────────────────────────────────────
const BUCKET = 'medical-reports'
const ACCEPTED_MIME = ['application/pdf', 'image/jpeg', 'image/png']
const ACCEPTED_LABEL = 'PDF, JPG, or PNG'
const MAX_BYTES = 10 * 1024 * 1024 // 10 MB
const SIGNED_URL_EXPIRY_SECONDS = 60 // 60-second expiry for signed download URLs

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(isoString) {
  if (!isoString) return '—'
  try {
    return new Date(isoString).toLocaleDateString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
    })
  } catch {
    return isoString
  }
}

function formatDateTime(isoString) {
  if (!isoString) return '—'
  try {
    const d = new Date(isoString)
    const dateStr = d.toLocaleDateString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
    })
    const timeStr = d.toLocaleTimeString(undefined, {
      hour: 'numeric', minute: '2-digit',
    })
    return `${dateStr} at ${timeStr}`
  } catch {
    return isoString
  }
}

function friendlyFileType(mimeType) {
  if (!mimeType) return 'File'
  if (mimeType === 'application/pdf') return 'PDF'
  if (mimeType.startsWith('image/jpeg')) return 'JPG'
  if (mimeType.startsWith('image/png')) return 'PNG'
  return mimeType
}

function fileIcon(mimeType) {
  if (mimeType === 'application/pdf') return FileText
  if (mimeType?.startsWith('image/')) return ImageIcon
  return File
}

function uniqueFilename(originalName) {
  const ext = originalName.includes('.')
    ? '.' + originalName.split('.').pop()
    : ''
  const timestamp = Date.now()
  const random = Math.random().toString(36).slice(2, 9)
  return `${timestamp}-${random}${ext}`
}

function validateFile(file) {
  if (!file) return 'Please select a file.'
  if (!ACCEPTED_MIME.includes(file.type)) {
    return `Unsupported file type. Please upload a ${ACCEPTED_LABEL} file.`
  }
  if (file.size > MAX_BYTES) {
    return 'File is too large. The maximum size is 10 MB.'
  }
  return null
}

// ─── AI Analysis Presentation Helpers ─────────────────────────────────────────

/**
 * Defensively cleans up test name and avoids concatenated text
 */
function cleanTestName(name) {
  if (!name || typeof name !== 'string') return 'Test Parameter'
  return (
    name
      .replace(/[_\s]*(within_range|in_range|normal|high|elevated|low|decreased|unclear|not_provided)$/i, '')
      .trim() || name.trim()
  )
}

/**
 * Defensively formats reported value and prevents duplicated units
 * e.g. "13.2 g/dL" with unit "g/dL" -> "13.2 g/dL" (not "13.2 g/dL g/dL")
 */
function formatReportedValue(reportedValue, unit) {
  if (reportedValue === null || reportedValue === undefined || reportedValue === '') {
    return '—'
  }
  const valStr = String(reportedValue).trim()
  if (!unit) return valStr
  const unitStr = String(unit).trim()
  if (!unitStr) return valStr

  // If valStr already contains or ends with unitStr (case-insensitive)
  const escapedUnit = unitStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const endsWithUnitRegex = new RegExp(`(?:\\s|^|[^a-zA-Z0-9])${escapedUnit}$`, 'i')
  if (endsWithUnitRegex.test(valStr) || valStr.toLowerCase().endsWith(unitStr.toLowerCase())) {
    return valStr
  }

  return `${valStr} ${unitStr}`
}

/**
 * Formats machine status codes into human labels and calm, accessible color styles
 * - Within Range: calm green styling (#E4F6EA / #166534 / #BBF7D0)
 * - High: calm amber styling (#FEF3C7 / #92400E / #FDE68A)
 * - Low: calm amber styling (#FEF3C7 / #92400E / #FDE68A)
 * - Not Provided / Unclear: subtle slate styling (#F1F5F9 / #475569 / #CBD5E1)
 */
function getFindingStatus(status) {
  if (!status) {
    return {
      label: 'Not Provided',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  }

  const normalized = String(status).trim().toLowerCase().replace(/[\s-]+/g, '_')

  if (normalized === 'within_range' || normalized === 'in_range' || normalized === 'normal') {
    return {
      label: 'Within Range',
      bg: '#E4F6EA',
      color: '#166534',
      border: '#BBF7D0',
    }
  }

  if (normalized === 'high' || normalized === 'elevated' || normalized === 'above_normal') {
    return {
      label: 'High',
      bg: '#FEF3C7',
      color: '#92400E',
      border: '#FDE68A',
    }
  }

  if (normalized === 'low' || normalized === 'decreased' || normalized === 'below_normal') {
    return {
      label: 'Low',
      bg: '#FEF3C7',
      color: '#92400E',
      border: '#FDE68A',
    }
  }

  if (normalized === 'unclear') {
    return {
      label: 'Unclear',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  }

  if (normalized === 'not_provided' || normalized === 'unknown') {
    return {
      label: 'Not Provided',
      bg: '#F1F5F9',
      color: '#475569',
      border: '#CBD5E1',
    }
  }

  // Fallback: title-case the unknown string safely
  const titleCased = String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

  return {
    label: titleCased,
    bg: '#F1F5F9',
    color: '#475569',
    border: '#CBD5E1',
  }
}

/**
 * Formats reference range according to clinical requirements:
 * If missing/falsy, display exactly "Reference range not provided on the report."
 */
function formatReferenceRange(referenceRange) {
  if (!referenceRange || typeof referenceRange !== 'string') {
    return 'Reference range not provided on the report.'
  }
  const trimmed = referenceRange.trim()
  const lower = trimmed.toLowerCase()
  if (
    trimmed === '' ||
    lower === 'null' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'not provided' ||
    lower === 'not specified' ||
    lower === 'not provided on report' ||
    lower === 'not provided on the report'
  ) {
    return 'Reference range not provided on the report.'
  }
  return trimmed
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ReportsPage() {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(null)

  let registerPageActions = null
  try {
    const voiceCtx = useVoiceAssistant()
    registerPageActions = voiceCtx?.registerPageActions
  } catch {
    // ignore if outside VoiceAssistantProvider
  }

  // Upload state
  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploadError, setUploadError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const fileInputRef = useRef(null)

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)

  // ── Temporary Edge Function AI test state ──────────────────────────────────
  const [understandingId, setUnderstandingId] = useState(null)
  const [analysisResult, setAnalysisResult] = useState(null)
  const [analysisReportTitle, setAnalysisReportTitle] = useState('')
  const [understandError, setUnderstandError] = useState(null)

  // ── Auth helper (never trust UI-supplied IDs) ──────────────────────────────
  async function getAuthenticatedUserId() {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.user?.id ?? null
  }

  // ── Fetch reports ──────────────────────────────────────────────────────────
  async function loadReports() {
    setLoading(true)
    setFetchError(null)

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setFetchError('You are not signed in. Please log in to view your reports.')
      setLoading(false)
      return
    }

    const { data, error } = await supabase
      .from('reports')
      .select('id, title, file_path, file_type, uploaded_at')
      .eq('user_id', userId)
      .order('uploaded_at', { ascending: false })

    if (error) {
      setFetchError('Could not load your reports. Please refresh to try again.')
    } else {
      setReports(data || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    loadReports()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── File selection ─────────────────────────────────────────────────────────
  function handleFileChange(event) {
    const file = event.target.files?.[0] ?? null
    setSelectedFile(file)
    setUploadError(null)
    setUploadSuccess(false)
  }

  function handleOpenUploadModal() {
    setSelectedFile(null)
    setUploadError(null)
    setUploadSuccess(false)
    setUploadOpen(true)
    // Reset the file input so the same file can be re-selected after a clear
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleCloseUploadModal() {
    if (uploading) return // prevent closing mid-upload
    setUploadOpen(false)
    setSelectedFile(null)
    setUploadError(null)
    setUploadSuccess(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Upload ─────────────────────────────────────────────────────────────────
  async function handleUpload() {
    setUploadError(null)
    setUploadSuccess(false)

    const validationMsg = validateFile(selectedFile)
    if (validationMsg) {
      setUploadError(validationMsg)
      return
    }

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setUploadError('Session expired. Please log in again.')
      return
    }

    setUploading(true)

    const filename = uniqueFilename(selectedFile.name)
    const storagePath = `${userId}/${filename}`

    // 1. Upload to Storage
    const { error: storageError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, selectedFile, { upsert: false })

    if (storageError) {
      setUploadError('Could not upload the file. Please check your connection and try again.')
      setUploading(false)
      return
    }

    // 2. Insert database row — only after Storage succeeds
    const { error: insertError } = await supabase
      .from('reports')
      .insert({
        user_id: userId,
        title: selectedFile.name,
        file_path: storagePath,
        file_type: selectedFile.type,
      })

    if (insertError) {
      // Attempt to clean up the orphaned Storage object
      await supabase.storage.from(BUCKET).remove([storagePath])
      setUploadError('The file was uploaded but could not be saved. Please try again.')
      setUploading(false)
      return
    }

    // 3. Success
    setUploading(false)
    setUploadSuccess(true)
    setSelectedFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    await loadReports()
  }

  // ── View / Download (signed URL) ───────────────────────────────────────────
  async function handleView(report) {
    const userId = await getAuthenticatedUserId()
    if (!userId) {
      alert('Session expired. Please log in again.')
      return
    }

    // Guard: the file path must belong to this user
    if (!report.file_path.startsWith(userId + '/')) {
      return
    }

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(report.file_path, SIGNED_URL_EXPIRY_SECONDS)

    if (error || !data?.signedUrl) {
      alert('Could not generate a download link. Please try again.')
      return
    }

    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  // ── Delete ─────────────────────────────────────────────────────────────────
  function handleAskDelete(report) {
    setDeleteTarget(report)
    setDeleteError(null)
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return

    setDeleting(true)
    setDeleteError(null)

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setDeleteError('Session expired. Please log in again.')
      setDeleting(false)
      return
    }

    // Guard: only delete files that belong to this user
    if (!deleteTarget.file_path.startsWith(userId + '/')) {
      setDeleteError('You do not have permission to delete this report.')
      setDeleting(false)
      return
    }

    // 1. Remove from Storage
    const { error: storageError } = await supabase.storage
      .from(BUCKET)
      .remove([deleteTarget.file_path])

    if (storageError) {
      setDeleteError('Could not remove the file. Please try again.')
      setDeleting(false)
      return
    }

    // 2. Delete database row
    const { error: dbError } = await supabase
      .from('reports')
      .delete()
      .eq('id', deleteTarget.id)
      .eq('user_id', userId) // RLS double-check

    if (dbError) {
      setDeleteError('The file was removed but the record could not be deleted. Please refresh.')
      setDeleting(false)
      return
    }

    setDeleting(false)
    setDeleteTarget(null)
    await loadReports()
  }

  // ── Understand Report (Temporary AI Test) ──────────────────────────────────
  async function handleUnderstand(report) {
    if (understandingId) return
    setUnderstandError(null)
    setUnderstandingId(report.id)
    setAnalysisReportTitle(report.title)

    try {
      // Supabase automatically attaches the authenticated user's session JWT
      const { data, error } = await supabase.functions.invoke('understand-report', {
        body: { report_id: report.id },
      })

      if (error) {
        setUnderstandError(
          error.message || 'Could not analyze report. Please try again.'
        )
        return
      }

      if (!data?.success || !data?.analysis) {
        setUnderstandError(
          data?.error || 'Analysis could not be completed. Please try again.'
        )
        return
      }

      setAnalysisResult(data.analysis)
    } catch {
      setUnderstandError('An unexpected error occurred while analyzing the report. Please try again.')
    } finally {
      setUnderstandingId(null)
    }
  }

  // ── Register Page Actions for Voice Assistant ──────────────────────────────
  useEffect(() => {
    function resolveReportTarget(reportOrTarget, reportsList = []) {
      if (!reportsList || reportsList.length === 0) return null
      if (reportOrTarget && typeof reportOrTarget === 'object' && reportOrTarget.id) {
        return reportOrTarget
      }
      if (reportOrTarget?.type === 'latest') {
        return reportsList[0] || null
      }
      if (reportOrTarget?.type === 'last') {
        return reportsList[reportsList.length - 1] || null
      }
      if (reportOrTarget?.type === 'index' && typeof reportOrTarget.index === 'number') {
        return reportsList[reportOrTarget.index] || null
      }
      const rawQuery =
        typeof reportOrTarget === 'string'
          ? reportOrTarget
          : reportOrTarget?.query || reportOrTarget?.target?.query || ''
      if (rawQuery) {
        const q = rawQuery.toLowerCase().trim()
        if (q === 'latest' || q === 'newest' || q === 'just uploaded') return reportsList[0] || null
        if (q === 'first' || q === '1st') return reportsList[0] || null
        if (q === 'second' || q === '2nd') return reportsList[1] || null
        if (q === 'third' || q === '3rd') return reportsList[2] || null
        return (
          reportsList.find(
            (r) =>
              r.id === rawQuery ||
              (r.title && r.title.toLowerCase().includes(q))
          ) || null
        )
      }
      if (reportsList.length === 1) {
        return reportsList[0]
      }
      return null
    }

    if (typeof registerPageActions === 'function') {
      const unregister = registerPageActions({
        getReports: () => reports,
        isLoading: () => loading,
        isUploading: () => uploading,
        openUploadReport: () => handleOpenUploadModal(),
        viewReport: (reportOrTarget) => {
          if (loading) {
            return { success: false, reason: 'loading' }
          }
          if (uploading) {
            return { success: false, reason: 'uploading' }
          }
          const target = resolveReportTarget(reportOrTarget, reports)
          if (target) {
            handleView(target)
            return { success: true, report: target }
          }
          return { success: false, reason: 'not_found', error: 'Report not found' }
        },
        understandReport: (reportOrTarget) => {
          if (loading) {
            return { success: false, reason: 'loading' }
          }
          if (uploading) {
            return { success: false, reason: 'uploading' }
          }
          const target = resolveReportTarget(reportOrTarget, reports)
          if (target) {
            handleUnderstand(target)
            return { success: true, report: target }
          }
          return { success: false, reason: 'not_found', error: 'Report not found' }
        },
      })
      return () => {
        if (typeof unregister === 'function') unregister()
      }
    }
  }, [registerPageActions, reports, loading, uploading])

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div>
      <PageHeader
        title="My Reports"
        description="Keep your medical reports in one place. Tap a report to download it or tap Understand to get a plain-language summary."
        actions={
          <Button icon={Upload} onClick={handleOpenUploadModal}>
            Upload report
          </Button>
        }
      />

      {/* ── Fetch error ── */}
      {fetchError && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Notice variant="warning" role="alert">{fetchError}</Notice>
        </div>
      )}

      {/* ── Understand error ── */}
      {understandError && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Notice variant="warning" role="alert">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span>{understandError}</span>
              <button
                type="button"
                onClick={() => setUnderstandError(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '0 4px',
                  fontSize: '1rem',
                  color: 'inherit',
                }}
                aria-label="Dismiss error"
              >
                ✕
              </button>
            </div>
          </Notice>
        </div>
      )}

      {/* ── Loading ── */}
      {loading && !fetchError && (
        <EmptyState>
          <p style={{ margin: 0 }}>Loading your reports…</p>
        </EmptyState>
      )}

      {/* ── Empty state ── */}
      {!loading && !fetchError && reports.length === 0 && (
        <div className="section">
          <EmptyState>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1rem 0' }}>
              <FileText size={40} style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
              <h3 style={{ margin: 0, color: 'var(--color-text)' }}>No reports yet</h3>
              <p style={{ margin: 0 }}>Upload your first medical report to keep your health information organised.</p>
              <Button icon={Upload} onClick={handleOpenUploadModal}>Upload report</Button>
            </div>
          </EmptyState>
        </div>
      )}

      {/* ── Report list ── */}
      {!loading && reports.length > 0 && (
        <Card>
          <ul className="item-list" aria-label="Your uploaded reports">
            {reports.map((report) => {
              const Icon = fileIcon(report.file_type)
              const isUnderstandingThis = understandingId === report.id
              const isAnyUnderstanding = understandingId !== null

              return (
                <li key={report.id} className="item-row">
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)', flex: 1, minWidth: 0 }}>
                    <span
                      className="icon-badge"
                      aria-hidden="true"
                      style={{ flexShrink: 0 }}
                    >
                      <Icon size={22} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <p className="item-title" style={{ wordBreak: 'break-word' }}>
                        {report.title}
                        {report.report_type ? (
                          <span
                            className="report-type-badge"
                            style={{
                              marginLeft: 'var(--space-2)',
                              fontSize: 'var(--text-xs)',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'var(--color-primary-soft)',
                              color: 'var(--color-primary)',
                              verticalAlign: 'middle',
                            }}
                          >
                            {report.report_type}
                          </span>
                        ) : null}
                      </p>
                      <p className="item-meta">
                        {friendlyFileType(report.file_type)} · Uploaded {formatDateTime(report.uploaded_at)}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 'var(--space-2)', flexShrink: 0, alignItems: 'center' }}>
                    <Button
                      variant="primary"
                      icon={isUnderstandingThis ? null : Sparkles}
                      onClick={() => handleUnderstand(report)}
                      disabled={isAnyUnderstanding}
                      aria-label={`Understand ${report.title}`}
                    >
                      {isUnderstandingThis ? 'Understanding…' : 'Understand'}
                    </Button>
                    <Button
                      variant="secondary"
                      icon={Download}
                      onClick={() => handleView(report)}
                      disabled={isAnyUnderstanding}
                      aria-label={`Download ${report.title}`}
                    >
                      View
                    </Button>
                    <Button
                      variant="ghost"
                      icon={Trash2}
                      onClick={() => handleAskDelete(report)}
                      disabled={isAnyUnderstanding}
                      aria-label={`Delete ${report.title}`}
                      style={{ color: 'var(--color-error)' }}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {/* ── Upload Modal ── */}
      <Modal
        isOpen={uploadOpen}
        onClose={handleCloseUploadModal}
        title="Upload a report"
        footer={
          <>
            <Button variant="secondary" onClick={handleCloseUploadModal} disabled={uploading}>
              Cancel
            </Button>
            <Button
              icon={uploading ? null : Upload}
              onClick={handleUpload}
              disabled={uploading || !selectedFile}
            >
              {uploading ? 'Uploading…' : 'Upload'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {uploadSuccess && (
            <Notice variant="info" role="status">
              Report uploaded successfully.
            </Notice>
          )}

          {uploadError && (
            <Notice variant="warning" role="alert">
              {uploadError}
            </Notice>
          )}

          {/* Drop zone / file picker */}
          <div
            style={{
              border: '2px dashed var(--color-border-strong)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-5)',
              textAlign: 'center',
              cursor: 'pointer',
              background: selectedFile ? 'var(--color-primary-soft)' : '#fff',
              transition: 'background 0.15s',
            }}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click() }}
            role="button"
            tabIndex={0}
            aria-label="Select a file to upload"
          >
            <Upload size={32} style={{ color: 'var(--color-primary)', marginBottom: 'var(--space-2)' }} aria-hidden="true" />
            {selectedFile ? (
              <>
                <p style={{ margin: '0 0 var(--space-1)', fontWeight: 600, color: 'var(--color-text)', wordBreak: 'break-word' }}>
                  {selectedFile.name}
                </p>
                <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change
                </p>
              </>
            ) : (
              <>
                <p style={{ margin: '0 0 var(--space-1)', fontWeight: 600, color: 'var(--color-text)' }}>
                  Click to select a file
                </p>
                <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
                  {ACCEPTED_LABEL} · Maximum 10 MB
                </p>
              </>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={handleFileChange}
            style={{ display: 'none' }}
            aria-hidden="true"
          />
        </div>
      </Modal>

      {/* ── Delete Confirmation Modal ── */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => { if (!deleting) setDeleteTarget(null) }}
        title="Delete report?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={deleting ? null : Trash2}
              onClick={handleConfirmDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Delete report'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {deleteError && (
            <Notice variant="warning" role="alert">{deleteError}</Notice>
          )}
          <p style={{ margin: 0 }}>
            Are you sure you want to delete{' '}
            <strong style={{ wordBreak: 'break-word' }}>{deleteTarget?.title}</strong>?
            This cannot be undone.
          </p>
        </div>
      </Modal>

      {/* ── Analysis Result Modal ── */}
      <Modal
        isOpen={!!analysisResult}
        onClose={() => setAnalysisResult(null)}
        title={`Report Analysis: ${analysisReportTitle || 'Medical Report'}`}
        footer={
          <Button onClick={() => setAnalysisResult(null)}>
            Close
          </Button>
        }
      >
        {analysisResult && (
          <div className="report-analysis-container">
            {/* Safety Note / Medical Disclaimer */}
            {analysisResult.safety_note && (
              <Notice variant="info">
                {analysisResult.safety_note}
              </Notice>
            )}

            {/* Overall Summary */}
            {analysisResult.report_summary && (
              <div className="report-summary-card">
                <h3 className="report-summary-heading">
                  Overall Summary
                </h3>
                <p className="report-summary-text">
                  {analysisResult.report_summary}
                </p>
              </div>
            )}

            {/* Important Findings */}
            {Array.isArray(analysisResult.important_findings) && analysisResult.important_findings.length > 0 && (
              <div className="report-findings-section">
                <div className="report-section-header">
                  <h3 className="report-section-heading">
                    Important Findings
                  </h3>
                  <p className="report-section-subtext">
                    Key laboratory parameters and reference ranges identified on your report.
                  </p>
                </div>

                <div className="report-findings-list">
                  {analysisResult.important_findings.map((finding, idx) => {
                    const statusInfo = getFindingStatus(finding.status)
                    const refRangeText = formatReferenceRange(finding.reference_range)
                    const isMissingRange =
                      refRangeText === 'Reference range not provided on the report.'

                    return (
                      <div key={idx} className="finding-card">
                        {/* Header: Test Name and Status Badge in distinct blocks */}
                        <div className="finding-header">
                          <h4 className="finding-test-name">
                            {cleanTestName(finding.test_name)}
                          </h4>
                          <div className="finding-badge-wrap">
                            <span
                              className="finding-status-badge"
                              style={{
                                backgroundColor: statusInfo.bg,
                                color: statusInfo.color,
                                border: `1px solid ${statusInfo.border}`,
                              }}
                            >
                              {statusInfo.label}
                            </span>
                          </div>
                        </div>

                        {/* Quick metrics scan grid */}
                        <div className="finding-metrics-grid">
                          <div className="finding-metric-box">
                            <span className="finding-metric-label">Your result</span>
                            <span className="finding-metric-value">
                              {formatReportedValue(finding.reported_value, finding.unit)}
                            </span>
                          </div>
                          <div className="finding-metric-box">
                            <span className="finding-metric-label">Reference range</span>
                            <span
                              className="finding-metric-range"
                              style={{
                                color: isMissingRange
                                  ? 'var(--color-text-muted)'
                                  : 'var(--color-text)',
                                fontStyle: isMissingRange ? 'italic' : 'normal',
                              }}
                            >
                              {refRangeText}
                            </span>
                          </div>
                        </div>

                        {/* Visual divider before narrative explanations */}
                        {(finding.what_it_measures ||
                          finding.why_it_may_matter ||
                          finding.what_to_discuss_with_doctor) && (
                          <div className="finding-divider" />
                        )}

                        {/* Narrative explanations */}
                        <div className="finding-explanations">
                          {finding.what_it_measures && (
                            <div className="finding-explanation-item">
                              <h5 className="finding-explanation-heading">
                                What this test measures
                              </h5>
                              <p className="finding-explanation-text">
                                {finding.what_it_measures}
                              </p>
                            </div>
                          )}

                          {finding.why_it_may_matter && (
                            <div className="finding-explanation-item">
                              <h5 className="finding-explanation-heading">
                                Why it may matter
                              </h5>
                              <p className="finding-explanation-text">
                                {finding.why_it_may_matter}
                              </p>
                            </div>
                          )}

                          {finding.what_to_discuss_with_doctor && (
                            <div className="finding-doctor-prompt-box">
                              <h5 className="finding-doctor-prompt-heading">
                                What to discuss with a healthcare professional
                              </h5>
                              <p className="finding-doctor-prompt-text">
                                {finding.what_to_discuss_with_doctor}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Other Notable Information */}
            {Array.isArray(analysisResult.other_notable_information) &&
              analysisResult.other_notable_information.length > 0 && (
                <div className="report-info-box">
                  <h3 className="report-summary-heading">
                    Other Notable Information
                  </h3>
                  <ul className="report-info-list">
                    {analysisResult.other_notable_information.map((info, idx) => (
                      <li key={idx}>{info}</li>
                    ))}
                  </ul>
                </div>
              )}

            {/* Questions to Ask Doctor */}
            {Array.isArray(analysisResult.questions_to_ask_healthcare_professional) &&
              analysisResult.questions_to_ask_healthcare_professional.length > 0 && (
                <div className="report-questions-box">
                  <h3 className="report-questions-heading">
                    Questions to Ask Your Doctor
                  </h3>
                  <ul className="report-questions-list">
                    {analysisResult.questions_to_ask_healthcare_professional.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
          </div>
        )}
      </Modal>
    </div>
  )
}
