import { useState, useRef, useEffect } from 'react'
import {
  FileTextIcon,
  DownloadIcon,
  PlusIcon,
  CloseIcon,
  GlobeIcon,
  SparklesIcon,
  TrashIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { interpretMedicalRecordWithAi } from '../../lib/aiClient'
import type { MedicalRecordItem } from '../../types/models'
import type { DbMedicalRecordType } from '../../types/database'

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read file bytes for AI analysis.'))
    reader.readAsDataURL(blob)
  })
}

function inferMimeType(fileName: string, blobType?: string): string {
  if (blobType && blobType !== 'application/octet-stream') return blobType
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

export const PatientMedicalRecords = () => {
  const { language } = useLanguage()
  const {
    medicalRecords,
    currentPatient,
    dataLoading,
    uploadMedicalRecord,
    deleteMedicalRecord,
    getMedicalRecordDownloadUrl,
    syncPatientsFromSupabase,
  } = useApp()

  useEffect(() => {
    void syncPatientsFromSupabase?.()
  }, [syncPatientsFromSupabase])

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [recordTitle, setRecordTitle] = useState('')
  const [uploadedDocType, setUploadedDocType] = useState<DbMedicalRecordType>('Lab Report')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [interpretationLang, setInterpretationLang] = useState<'en' | 'bn'>('en')
  const [isUploading, setIsUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [aiInterpretations, setAiInterpretations] = useState<
    Record<string, NonNullable<MedicalRecordItem['interpretation']>>
  >({})

  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectedRecord: MedicalRecordItem | null =
    medicalRecords.find((r) => r.id === selectedRecordId) || medicalRecords[0] || null
  const activeInterpretation = selectedRecord
    ? selectedRecord.interpretation || aiInterpretations[selectedRecord.id] || null
    : null

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setUploadError(null)

    if (!selectedFile) {
      setUploadError('Please select a PDF or image file from your device.')
      return
    }

    const title = recordTitle.trim() || selectedFile.name.replace(/\.[^/.]+$/, '')
    setIsUploading(true)
    const res = await uploadMedicalRecord({
      title,
      type: uploadedDocType,
      file: selectedFile,
    })
    setIsUploading(false)

    if (!res.success) {
      setUploadError(res.error || 'Failed to upload document.')
      return
    }

    setUploadSuccess(true)
    setTimeout(() => {
      setShowUploadModal(false)
      setUploadSuccess(false)
      setRecordTitle('')
      setSelectedFile(null)
    }, 900)
  }

  const handleDownload = async (rec: MedicalRecordItem) => {
    setActionError(null)
    if (!rec.fileUrl) {
      setActionError('This record contains structured clinical metadata only (no attached file in Storage).')
      return
    }
    setDownloadingId(rec.id)
    try {
      const signedUrl = await getMedicalRecordDownloadUrl(rec.fileUrl)
      window.open(signedUrl, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to generate secure download link.')
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDelete = async (rec: MedicalRecordItem) => {
    setActionError(null)
    const res = await deleteMedicalRecord(rec.id)
    if (!res.success) {
      setActionError(res.error || 'Failed to delete record.')
    } else if (selectedRecordId === rec.id) {
      setSelectedRecordId(null)
    }
  }

  const handleAnalyzeWithAi = async (rec: MedicalRecordItem) => {
    setActionError(null)
    setAnalyzingId(rec.id)
    try {
      let fileBase64: string | undefined
      let mimeType: string | undefined

      if (rec.fileUrl) {
        const signedUrl = await getMedicalRecordDownloadUrl(rec.fileUrl)
        const fileResp = await fetch(signedUrl)
        if (!fileResp.ok) {
          throw new Error(`Unable to fetch document bytes (HTTP ${fileResp.status}).`)
        }
        const blob = await fileResp.blob()
        fileBase64 = await blobToBase64(blob)
        mimeType = inferMimeType(rec.fileName, blob.type)
      }

      const result = await interpretMedicalRecordWithAi({
        title: rec.title,
        record_type: rec.type,
        file_name: rec.fileName,
        file_base64: fileBase64,
        mime_type: mimeType,
        text_excerpt: fileBase64
          ? undefined
          : `${rec.title} (${rec.type}) on ${rec.date} reviewed by ${rec.doctorName}.`,
      })

      setAiInterpretations((prev) => ({
        ...prev,
        [rec.id]: {
          summary: result.summary,
          summaryBn: result.summary_bn,
          findings: result.findings,
          findingsBn: result.findings_bn,
          medicines: [],
        },
      }))
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to analyze record. Ensure backend and ANTHROPIC_API_KEY are configured.'
      )
    } finally {
      setAnalyzingId(null)
    }
  }

  return (
    <div>
      <div className="portal-page-header">
        <h2 className="portal-page-title">
          {language === 'bn' ? 'মেডিকেল রেকর্ড ও প্রেসক্রিপশন' : 'Medical Records'}
        </h2>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!currentPatient}
          onClick={() => {
            setUploadError(null)
            setShowUploadModal(true)
          }}
        >
          <PlusIcon size={15} />
          <span>{language === 'bn' ? 'নথি আপলোড' : 'Upload Document'}</span>
        </button>
      </div>

      {currentPatient && (
        <div
          className="dashboard-card"
          style={{
            marginBottom: '1.1rem',
            padding: '1rem 1.2rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
              {language === 'bn' ? 'অ্যালার্জি (Allergies)' : 'Known Allergies'}
            </div>
            {(currentPatient.allergies ?? []).length === 0 ? (
              <span style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn' ? 'কোনো অ্যালার্জি নেই' : 'None recorded'}
              </span>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(currentPatient.allergies ?? []).map((item) => (
                  <span
                    key={item}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                    }}
                  >
                    ⚠️ {item}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
              {language === 'bn' ? 'দীর্ঘমেয়াদী রোগ (Chronic Conditions)' : 'Chronic Conditions'}
            </div>
            {(currentPatient.chronicConditions ?? []).length === 0 ? (
              <span style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn' ? 'কোনো দীর্ঘমেয়াদী রোগ নেই' : 'None recorded'}
              </span>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {(currentPatient.chronicConditions ?? []).map((cond) => (
                  <span
                    key={cond}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                    }}
                  >
                    {cond}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            marginBottom: '1rem',
            borderRadius: '8px',
            backgroundColor: '#fee2e2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            fontSize: '0.85rem',
          }}
        >
          {actionError}
        </div>
      )}

      {dataLoading && medicalRecords.length === 0 ? (
        <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
          Loading medical records from Supabase...
        </div>
      ) : medicalRecords.length === 0 ? (
        <div className="dashboard-card empty-state-box" style={{ padding: '2rem' }}>
          <FileTextIcon size={36} className="empty-state-icon" />
          <h3>No Medical Records Yet</h3>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
            Upload lab reports or complete a consultation to receive e-prescriptions.
          </p>
        </div>
      ) : (
        <div className="dash-split-records-grid">
          <div className="dashboard-card" style={{ padding: '1rem' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 10px', color: 'var(--color-text-title)' }}>
              {language === 'bn' ? 'সংরক্ষিত নথিসমূহ' : 'Archived Records'} ({medicalRecords.length})
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {medicalRecords.map((rec) => {
                const isSelected = selectedRecord?.id === rec.id
                return (
                  <div
                    key={rec.id}
                    onClick={() => setSelectedRecordId(rec.id)}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      backgroundColor: isSelected ? 'var(--color-primary-light)' : 'var(--color-bg-card-alt)',
                      border: isSelected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '8px',
                            backgroundColor: isSelected ? 'var(--color-primary)' : 'var(--color-bg-card)',
                            color: isSelected ? '#ffffff' : 'var(--color-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <FileTextIcon size={18} />
                        </div>
                        <div>
                          <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                            {language === 'bn' ? rec.titleBn : rec.title}
                          </strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {rec.doctorName}
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '9999px',
                          backgroundColor:
                            rec.type === 'Prescription'
                              ? '#dcfce7'
                              : rec.type === 'Lab Report'
                              ? '#e0f2fe'
                              : '#fef3c7',
                          color:
                            rec.type === 'Prescription'
                              ? '#166534'
                              : rec.type === 'Lab Report'
                              ? '#0369a1'
                              : '#92400e',
                        }}
                      >
                        {rec.type}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: '8px',
                        paddingTop: '6px',
                        borderTop: '1px dashed var(--color-border)',
                        fontSize: '0.75rem',
                        color: 'var(--color-text-muted)',
                      }}
                    >
                      <span>
                        {rec.date} • {rec.fileSize}
                      </span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {rec.fileUrl && (
                          <button
                            type="button"
                            disabled={downloadingId === rec.id}
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDownload(rec)
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--color-primary)',
                              cursor: 'pointer',
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <DownloadIcon size={12} />
                            <span>{downloadingId === rec.id ? '...' : 'Open'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {selectedRecord && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="dashboard-card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div>
                    <span className="role-badge-pill role-badge-patient" style={{ marginBottom: '6px' }}>
                      {selectedRecord.type}
                    </span>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '4px 0', color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? selectedRecord.titleBn : selectedRecord.title}
                    </h3>
                    <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                      Issued by: <strong>{selectedRecord.doctorName}</strong> on {selectedRecord.date}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={analyzingId === selectedRecord.id}
                      onClick={() => void handleAnalyzeWithAi(selectedRecord)}
                      style={{ gap: '6px', fontSize: '0.85rem' }}
                      title="Summarize findings in English and Bangla using Claude AI"
                    >
                      <SparklesIcon size={16} />
                      <span>
                        {analyzingId === selectedRecord.id
                          ? language === 'bn'
                            ? 'বিশ্লেষণ চলছে...'
                            : 'Analyzing...'
                          : language === 'bn'
                          ? 'এআই দিয়ে বিশ্লেষণ'
                          : 'Analyze with AI'}
                      </span>
                    </button>
                    {selectedRecord.fileUrl && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={downloadingId === selectedRecord.id}
                        onClick={() => void handleDownload(selectedRecord)}
                        style={{ gap: '6px', fontSize: '0.85rem' }}
                      >
                        <DownloadIcon size={16} />
                        <span>
                          {downloadingId === selectedRecord.id
                            ? 'Signing URL...'
                            : language === 'bn'
                            ? 'সুরক্ষিত ডাউনলোড'
                            : 'Secure Download'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void handleDelete(selectedRecord)}
                      style={{ color: 'var(--color-rose)', gap: '4px', fontSize: '0.85rem' }}
                      title="Delete record"
                    >
                      <TrashIcon size={16} />
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '1.25rem',
                    padding: '1rem',
                    backgroundColor: 'var(--color-bg-card-alt)',
                    borderRadius: '10px',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '8px',
                      backgroundColor: '#fee2e2',
                      color: '#e11d48',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                    }}
                  >
                    FILE
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                      {selectedRecord.fileName}
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      Size: {selectedRecord.fileSize} •{' '}
                      {selectedRecord.fileUrl
                        ? 'Private Supabase Storage (Signed URL)'
                        : 'Structured Digital Record'}
                    </span>
                  </div>
                </div>
              </div>

              {activeInterpretation && (
                <div className="dashboard-card">
                  <div className="dashboard-card-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <SparklesIcon size={20} className="text-teal" />
                      <div>
                        <h4 className="dashboard-card-title" style={{ fontSize: '1.05rem' }}>
                          {language === 'bn'
                            ? 'প্রেসক্রিপশন ও রিপোর্ট বিবরণী'
                            : 'Clinical Summary & Prescription Details'}
                        </h4>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <GlobeIcon size={16} className="text-teal" />
                      <button
                        type="button"
                        className={`filter-btn-pill ${interpretationLang === 'en' ? 'active' : ''}`}
                        onClick={() => setInterpretationLang('en')}
                        style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                      >
                        English
                      </button>
                      <button
                        type="button"
                        className={`filter-btn-pill ${interpretationLang === 'bn' ? 'active' : ''}`}
                        onClick={() => setInterpretationLang('bn')}
                        style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                      >
                        বাংলা
                      </button>
                    </div>
                  </div>

                  <div style={{ marginBottom: '1.25rem' }}>
                    <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                      {interpretationLang === 'bn' ? 'ক্লিনিক্যাল সারাংশ:' : 'Clinical Summary:'}
                    </strong>
                    <p style={{ fontSize: '0.85rem', color: 'var(--color-text-body)', margin: '4px 0', lineHeight: 1.5 }}>
                      {interpretationLang === 'bn'
                        ? activeInterpretation.summaryBn
                        : activeInterpretation.summary}
                    </p>
                  </div>

                  {activeInterpretation.findings.length > 0 && (
                    <div style={{ marginBottom: '1.25rem' }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                        {interpretationLang === 'bn' ? 'মূল ফলাফল ও পর্যবেক্ষণ:' : 'Key Findings & Advice:'}
                      </strong>
                      <ul style={{ paddingLeft: '1.25rem', margin: '6px 0 0', fontSize: '0.85rem', color: 'var(--color-text-body)' }}>
                        {(interpretationLang === 'bn'
                          ? activeInterpretation.findingsBn
                          : activeInterpretation.findings
                        ).map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeInterpretation.medicines.length > 0 && (
                    <div>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)', display: 'block', marginBottom: '8px' }}>
                        {interpretationLang === 'bn'
                          ? 'প্রেসক্রিপশন অনুযায়ী ওষুধ ও সেবনবিধি:'
                          : 'Prescribed Medications & Dosages:'}
                      </strong>
                      <div className="responsive-table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Medicine</th>
                              <th>Dosage</th>
                              <th>Frequency</th>
                              <th>Patient Instructions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeInterpretation.medicines.map((med, idx) => (
                              <tr key={idx}>
                                <td>
                                  <strong>{med.name}</strong>
                                </td>
                                <td>{med.dosage}</td>
                                <td>{med.frequency}</td>
                                <td>{interpretationLang === 'bn' ? med.instructionsBn : med.instructions}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showUploadModal && (
        <div className="modal-overlay" onClick={() => setShowUploadModal(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {language === 'bn' ? 'মেডিকেল নথি আপলোড করুন' : 'Upload Medical Document'}
              </h3>
              <button type="button" className="btn btn-ghost" onClick={() => setShowUploadModal(false)}>
                <CloseIcon size={20} />
              </button>
            </div>

            <form onSubmit={(e) => void handleUploadSubmit(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: 0 }}>
                  Files are uploaded directly to the private Supabase <code>medical_vault</code> bucket (max 20 MB; PDF, JPEG, PNG, WebP) and linked in <code>public.medical_records</code>.
                </p>

                {uploadError && (
                  <div
                    role="alert"
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#fee2e2',
                      borderRadius: '8px',
                      color: '#991b1b',
                      fontSize: '0.82rem',
                    }}
                  >
                    {uploadError}
                  </div>
                )}

                <div>
                  <label className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                    {language === 'bn' ? 'নথির ধরন:' : 'Document Type:'}
                  </label>
                  <select
                    className="form-input"
                    value={uploadedDocType}
                    onChange={(e) => setUploadedDocType(e.target.value as DbMedicalRecordType)}
                  >
                    <option value="Lab Report">{language === 'bn' ? 'ল্যাব রিপোর্ট' : 'Lab Report'}</option>
                    <option value="Prescription">{language === 'bn' ? 'প্রেসক্রিপশন' : 'Prescription'}</option>
                    <option value="Imaging">
                      {language === 'bn' ? 'ইমেজিং (এক্স-রে, এমআরআই, সিটি, আল্ট্রাসাউন্ড)' : 'Imaging (X-Ray, MRI, CT, Ultrasound)'}
                    </option>
                    <option value="Clinical Summary">{language === 'bn' ? 'ক্লিনিক্যাল সারাংশ' : 'Clinical Summary'}</option>
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                    {language === 'bn' ? 'নথির শিরোনাম:' : 'Document Title:'}
                  </label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="e.g. Complete Blood Count — Oct 2026"
                    value={recordTitle}
                    onChange={(e) => setRecordTitle(e.target.value)}
                  />
                </div>

                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null
                      setSelectedFile(file)
                      if (file && !recordTitle.trim()) {
                        setRecordTitle(file.name.replace(/\.[^/.]+$/, ''))
                      }
                    }}
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      border: '2px dashed var(--color-border)',
                      borderRadius: '10px',
                      padding: '1.5rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                      backgroundColor: 'var(--color-bg-card-alt)',
                    }}
                  >
                    <FileTextIcon size={32} style={{ color: 'var(--color-primary)', margin: '0 auto 8px' }} />
                    <strong style={{ fontSize: '0.88rem', display: 'block' }}>
                      {selectedFile ? selectedFile.name : 'Choose PDF or Image file'}
                    </strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                      {selectedFile
                        ? `${Math.round(selectedFile.size / 1024)} KB — Ready to upload`
                        : 'PDF, JPEG, PNG, WebP (Max 20 MB)'}
                    </span>
                  </div>
                </div>

                {uploadSuccess && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#dcfce7',
                      borderRadius: '8px',
                      color: '#166534',
                      fontSize: '0.82rem',
                    }}
                  >
                    ✓ Document uploaded to private Supabase Storage and saved to database!
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isUploading}
                  onClick={() => setShowUploadModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!selectedFile || isUploading}>
                  {isUploading ? 'Uploading...' : 'Upload to Vault'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
