import { useState, useEffect, useCallback, useRef } from 'react'
import {
  CloseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  AlertCircleIcon,
} from '../Icons'
import type { DoctorCredentialDocument } from '../../types/models'

export interface CredentialViewerModalProps {
  applicantName?: string
  applicantSubline?: string
  documents: DoctorCredentialDocument[]
  activeIndex: number
  onChangeIndex: (nextIndex: number) => void
  onClose: () => void
  resolveUrl: (storagePath: string) => Promise<string>
}

function isPdfDocument(doc: DoctorCredentialDocument): boolean {
  return /\.pdf(\?|$)/i.test(doc.fileName) || /\.pdf(\?|$)/i.test(doc.storagePath)
}

export const CredentialViewerModal = ({
  applicantName,
  documents,
  activeIndex,
  onChangeIndex,
  onClose,
  resolveUrl,
}: CredentialViewerModalProps) => {
  const [urlCache, setUrlCache] = useState<Record<string, string>>({})
  const [errorCache, setErrorCache] = useState<Record<string, string>>({})
  const [fallbackIframePaths, setFallbackIframePaths] = useState<Record<string, boolean>>({})
  const [zoomByPath, setZoomByPath] = useState<Record<string, number>>({})
  const [panByPath, setPanByPath] = useState<Record<string, { x: number; y: number }>>({})
  const [isDragging, setIsDragging] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const dragStartRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  )

  const total = documents.length
  const safeIndex = total > 0 ? ((activeIndex % total) + total) % total : 0
  const currentDoc = documents[safeIndex]
  const activePath = currentDoc?.storagePath || ''
  const signedUrl = activePath ? urlCache[activePath] : undefined
  const loadError = activePath ? errorCache[activePath] : undefined
  const showAsPdf = currentDoc
    ? isPdfDocument(currentDoc) || Boolean(fallbackIframePaths[activePath])
    : false
  const zoom = activePath ? (zoomByPath[activePath] ?? 1) : 1
  const pan = activePath ? (panByPath[activePath] ?? { x: 0, y: 0 }) : { x: 0, y: 0 }

  const goPrev = useCallback(() => {
    if (total <= 1) return
    onChangeIndex((safeIndex - 1 + total) % total)
  }, [total, safeIndex, onChangeIndex])

  const goNext = useCallback(() => {
    if (total <= 1) return
    onChangeIndex((safeIndex + 1) % total)
  }, [total, safeIndex, onChangeIndex])

  // Keyboard navigation: ArrowLeft, ArrowRight, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goPrev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goNext()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, goPrev, goNext])

  // Lock background page scroll while full-screen viewer is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  // Mouse scroll wheel to zoom smoothly on image certifications
  useEffect(() => {
    const el = stageRef.current
    if (!el || !activePath || showAsPdf) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const delta = e.deltaY < 0 ? 0.18 : -0.18
      setZoomByPath((prev) => {
        const cur = prev[activePath] ?? 1
        const next = Math.min(5, Math.max(1, Number((cur + delta).toFixed(2))))
        if (next <= 1) {
          setPanByPath((panPrev) => ({ ...panPrev, [activePath]: { x: 0, y: 0 } }))
        }
        return { ...prev, [activePath]: next }
      })
    }

    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [activePath, showAsPdf])

  // Preload signed URLs for instant Left/Right switching
  useEffect(() => {
    let cancelled = false

    const loadDocUrl = async (doc: DoctorCredentialDocument) => {
      const path = doc.storagePath
      if (!path || urlCache[path] || errorCache[path]) return
      try {
        const signed = await resolveUrl(path)
        if (!cancelled) {
          setUrlCache((prev) => (prev[path] ? prev : { ...prev, [path]: signed }))
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to load certification preview.'
          setErrorCache((prev) => ({ ...prev, [path]: msg }))
        }
      }
    }

    if (currentDoc) {
      void loadDocUrl(currentDoc)
    }
    for (const doc of documents) {
      if (doc.storagePath !== currentDoc?.storagePath) {
        void loadDocUrl(doc)
      }
    }

    return () => {
      cancelled = true
    }
  }, [currentDoc, documents, resolveUrl, urlCache, errorCache])

  if (!currentDoc) return null

  const isLoading = !signedUrl && !loadError

  const handleRetry = () => {
    setErrorCache((prev) => {
      const next = { ...prev }
      delete next[activePath]
      return next
    })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || showAsPdf) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.startX
    const dy = e.clientY - dragStartRef.current.startY
    setPanByPath((prev) => ({
      ...prev,
      [activePath]: {
        x: dragStartRef.current!.origX + dx,
        y: dragStartRef.current!.origY + dy,
      },
    }))
  }

  const handlePointerUp = () => {
    setIsDragging(false)
    dragStartRef.current = null
  }

  const handleDoubleClick = () => {
    setZoomByPath((prev) => ({ ...prev, [activePath]: 1 }))
    setPanByPath((prev) => ({ ...prev, [activePath]: { x: 0, y: 0 } }))
  }

  return (
    <div
      className="cred-viewer-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label={`Certification viewer — ${currentDoc.label}`}
    >
      {/* Minimal Top Bar: ONLY Certification Name + Close */}
      <header className="cred-viewer-topbar">
        <div className="cred-viewer-topbar-spacer" aria-hidden="true" />
        <div className="cred-viewer-heading-group">
          {applicantName && <span className="cred-viewer-doctor-name">{applicantName}</span>}
          <h3 className="cred-viewer-heading">{currentDoc.label}</h3>
        </div>
        <button
          type="button"
          className="cred-viewer-close"
          onClick={onClose}
          aria-label="Close certification viewer"
          title="Close (Esc)"
        >
          <CloseIcon size={20} />
        </button>
      </header>

      {/* Full-Screen Stage with Left & Right Arrows */}
      <div ref={stageRef} className="cred-viewer-stage">
        {total > 1 && (
          <button
            type="button"
            className="cred-viewer-arrow is-left"
            onClick={goPrev}
            aria-label="Previous certification"
            title="Previous (←)"
          >
            <ChevronLeftIcon size={26} />
          </button>
        )}

        <div
          className="cred-viewer-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          style={{
            cursor: !showAsPdf && zoom > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
          }}
        >
          {isLoading && (
            <div className="cred-viewer-status">
              <RefreshCwIcon size={24} />
              <span>Loading certification...</span>
            </div>
          )}

          {loadError && (
            <div className="cred-viewer-status is-error" role="alert">
              <AlertCircleIcon size={24} />
              <span>{loadError}</span>
              <button type="button" className="btn btn-secondary" onClick={handleRetry}>
                Retry
              </button>
            </div>
          )}

          {signedUrl && !loadError && (
            showAsPdf ? (
              <iframe
                key={activePath}
                src={signedUrl}
                title={currentDoc.label}
                className="cred-viewer-iframe"
              />
            ) : (
              <img
                key={activePath}
                src={signedUrl}
                alt={currentDoc.label}
                draggable={false}
                className="cred-viewer-img"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isDragging ? 'none' : 'transform 0.12s ease-out',
                }}
                onError={() =>
                  setFallbackIframePaths((prev) => ({ ...prev, [activePath]: true }))
                }
              />
            )
          )}
        </div>

        {total > 1 && (
          <button
            type="button"
            className="cred-viewer-arrow is-right"
            onClick={goNext}
            aria-label="Next certification"
            title="Next (→)"
          >
            <ChevronRightIcon size={26} />
          </button>
        )}
      </div>
    </div>
  )
}
