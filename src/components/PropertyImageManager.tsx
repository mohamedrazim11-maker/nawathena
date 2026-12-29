import { useLanguage } from '../i18n/useLanguage'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react'
import { extractApiErrorMessage } from '../services/api'
import { propertyService } from '../services/propertyService'
import {
  MAX_IMAGES_PER_PROPERTY,
  MAX_IMAGE_SIZE_MB,
  formatFileSize,
  validateImageFiles,
} from '../types/property'
import type { PropertyImage } from '../types/property'

export interface QueuedImageItem {
  id: string
  file: File
  previewUrl: string
}

interface PropertyImageManagerProps {
  propertyId?: number
  existingImages: PropertyImage[]
  queuedImages: QueuedImageItem[]
  onExistingImagesChange: (images: PropertyImage[]) => void
  onQueuedImagesChange: (items: QueuedImageItem[]) => void
}

export function PropertyImageManager({
  propertyId,
  existingImages,
  queuedImages,
  onExistingImagesChange,
  onQueuedImagesChange,
}: PropertyImageManagerProps) {
  const { t } = useLanguage()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const queuedRef = useRef<QueuedImageItem[]>(queuedImages)

  useEffect(() => {
    queuedRef.current = queuedImages
  }, [queuedImages])

  const [isDragging, setIsDragging] = useState(false)
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [actionError, setActionError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [busyImageId, setBusyImageId] = useState<number | null>(null)

  useEffect(() => {
    return () => {
      for (const item of queuedRef.current) {
        URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const totalCount = existingImages.length + queuedImages.length

  const appendFiles = (incomingList: FileList | null) => {
    if (!incomingList || incomingList.length === 0) return
    const files = Array.from(incomingList)
    const { validFiles, errors } = validateImageFiles(files, totalCount)
    setValidationErrors(errors)
    setActionError(null)

    if (validFiles.length === 0) return

    const newQueued: QueuedImageItem[] = validFiles.map((file, idx) => ({
      id: `${file.name}-${file.lastModified}-${Date.now()}-${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    onQueuedImagesChange([...queuedImages, ...newQueued])
  }

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    appendFiles(event.target.files)
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    appendFiles(event.dataTransfer.files)
  }

  const handleRemoveQueued = (queuedId: string) => {
    const target = queuedImages.find((item) => item.id === queuedId)
    if (target) {
      URL.revokeObjectURL(target.previewUrl)
    }
    onQueuedImagesChange(queuedImages.filter((item) => item.id !== queuedId))
  }

  const handleUploadNow = async () => {
    if (!propertyId || queuedImages.length === 0) return
    setIsUploading(true)
    setActionError(null)

    try {
      const result = await propertyService.uploadPropertyImages(
        propertyId,
        queuedImages.map((item) => item.file),
      )
      for (const item of queuedImages) {
        URL.revokeObjectURL(item.previewUrl)
      }
      onQueuedImagesChange([])
      onExistingImagesChange(result.images)
    } catch (err) {
      setActionError(
        extractApiErrorMessage(err, 'Failed to upload property images.'),
      )
    } finally {
      setIsUploading(false)
    }
  }

  const handleSetPrimary = async (imageId: number) => {
    if (!propertyId) return
    setBusyImageId(imageId)
    setActionError(null)
    try {
      const result = await propertyService.setPrimaryPropertyImage(
        propertyId,
        imageId,
      )
      onExistingImagesChange(result.images)
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Failed to set cover photo.'))
    } finally {
      setBusyImageId(null)
    }
  }

  const handleMoveExisting = async (index: number, direction: -1 | 1) => {
    if (!propertyId) return
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= existingImages.length) return

    const reordered = [...existingImages]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)

    setBusyImageId(moved.id)
    setActionError(null)
    try {
      const result = await propertyService.reorderPropertyImages(
        propertyId,
        reordered.map((img) => img.id),
      )
      onExistingImagesChange(result.images)
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Failed to reorder photos.'))
    } finally {
      setBusyImageId(null)
    }
  }

  const handleDeleteExisting = async (imageId: number) => {
    if (!propertyId) return
    const confirmed = window.confirm('Remove this photo from the listing?')
    if (!confirmed) return

    setBusyImageId(imageId)
    setActionError(null)
    try {
      const result = await propertyService.deletePropertyImage(propertyId, imageId)
      onExistingImagesChange(result.images)
    } catch (err) {
      setActionError(extractApiErrorMessage(err, 'Failed to delete photo.'))
    } finally {
      setBusyImageId(null)
    }
  }

  return (
    <section className="image-manager" aria-label={t("Property photos")}>
      <div className="image-manager-header">
        <div>
          <label className="image-manager-title">{t("Property photos")}</label>
          <p className="panel-hint">
            Upload JPG, JPEG, PNG, or WEBP photos up to {MAX_IMAGE_SIZE_MB} MB each (max{' '}
            {MAX_IMAGES_PER_PROPERTY} photos).
          </p>
        </div>
        <span className="count-badge">
          {totalCount} / {MAX_IMAGES_PER_PROPERTY}
        </span>
      </div>

      <div
        className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            fileInputRef.current?.click()
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          multiple
          hidden
          onChange={handleFileInputChange}
        />
        <UploadCloud size={26} aria-hidden="true" />
        <div>
          <strong>{t("Click to select or drag and drop photos")}</strong>
          <span>{t("Multiple files supported · Stored securely via Cloudinary")}</span>
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} />
          <div>
            {validationErrors.map((msg) => (
              <div key={msg}>{msg}</div>
            ))}
          </div>
        </div>
      )}

      {actionError && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} />
          <span>{actionError}</span>
        </div>
      )}

      {queuedImages.length > 0 && (
        <div className="photo-section">
          <div className="photo-section-head">
            <h3>Ready to upload ({queuedImages.length})</h3>
            {propertyId ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleUploadNow}
                disabled={isUploading}
              >
                <ImagePlus size={15} />
                {t(isUploading ? 'Uploading...' : 'Upload selected photos')}
              </button>
            ) : (
              <span className="panel-hint">{t("These photos will upload automatically when you publish the listing.")}</span>
            )}
          </div>

          <div className="photo-preview-grid">
            {queuedImages.map((item) => (
              <figure key={item.id} className="photo-tile">
                <img src={item.previewUrl} alt={item.file.name} />
                <button
                  type="button"
                  className="photo-remove-btn"
                  aria-label={`Remove ${item.file.name}`}
                  onClick={() => handleRemoveQueued(item.id)}
                >
                  <X size={14} />
                </button>
                <figcaption>
                  <span title={item.file.name}>{item.file.name}</span>
                  <small>{formatFileSize(item.file.size)}</small>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      {existingImages.length > 0 && (
        <div className="photo-section">
          <div className="photo-section-head">
            <h3>Existing listing photos ({existingImages.length})</h3>
          </div>

          <div className="photo-preview-grid">
            {existingImages.map((image, index) => {
              const isBusy = busyImageId === image.id
              return (
                <figure key={image.id} className="photo-tile">
                  <img src={image.image_url} alt={`Property photo ${index + 1}`} />
                  {image.is_primary && (
                    <span className="cover-badge">
                      <Star size={12} />{t("Cover")}</span>
                  )}
                  <div className="photo-manage-bar">
                    {!image.is_primary && (
                      <button
                        type="button"
                        className="photo-action-btn"
                        title={t("Set as cover photo")}
                        disabled={isBusy}
                        onClick={() => handleSetPrimary(image.id)}
                      >
                        <Star size={13} />{t("Cover")}</button>
                    )}
                    <button
                      type="button"
                      className="photo-action-btn"
                      title={t("Move left")}
                      disabled={isBusy || index === 0}
                      onClick={() => handleMoveExisting(index, -1)}
                      aria-label={t("Move photo left")}
                    >
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="photo-action-btn"
                      title={t("Move right")}
                      disabled={isBusy || index === existingImages.length - 1}
                      onClick={() => handleMoveExisting(index, 1)}
                      aria-label={t("Move photo right")}
                    >
                      <ArrowRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="photo-action-btn is-danger"
                      title={t("Delete photo")}
                      disabled={isBusy}
                      onClick={() => handleDeleteExisting(image.id)}
                      aria-label={t("Delete photo")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </figure>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
