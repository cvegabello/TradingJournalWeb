'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ClipboardPaste,
  Maximize2,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface AttachmentItem {
  id: number;
  filePath: string;
  originalName: string;
  mimeType: string;
  caption: string | null;
  createdAt: string;
  url: string;
}

interface MediaGalleryProps {
  targetType: 'campaign' | 'session';
  targetId: number;
  attachments: AttachmentItem[];
  title: string;
  onAdded: (att: AttachmentItem) => void;
  onDeleted: (attId: number) => void;
  onNotify?: (message: string) => void;
  onError?: (error: string) => void;
  onLightboxStateChange?: (isOpen: boolean) => void;
}

export function MediaGallery({
  targetType,
  targetId,
  attachments,
  title,
  onAdded,
  onDeleted,
  onNotify,
  onError,
  onLightboxStateChange,
}: MediaGalleryProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<AttachmentItem | null>(
    null
  );
  const [zoomLevel, setZoomLevel] = useState(1);

  const updateLightbox = useCallback(
    (item: AttachmentItem | null) => {
      setLightboxImage(item);
      setZoomLevel(1);
      onLightboxStateChange?.(item !== null);
    },
    [onLightboxStateChange]
  );

  const uploadImageFile = useCallback(
    async (file: File) => {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append(
          targetType === 'campaign' ? 'campaignId' : 'sessionId',
          String(targetId)
        );
        formData.append('file', file);

        const res = await fetch('/api/attachments', {
          method: 'POST',
          body: formData,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'No se pudo subir la imagen.');
        }

        onAdded(json.attachment as AttachmentItem);
        onNotify?.('Captura guardada en media local.');
      } catch (err) {
        onError?.(
          err instanceof Error ? err.message : 'Error subiendo captura.'
        );
      } finally {
        setIsUploading(false);
      }
    },
    [onAdded, onError, onNotify, targetId, targetType]
  );

  useEffect(() => {
    function handleWindowPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split('/')[1] || 'png';
            imageFiles.push(
              new File([blob], `clipboard-${Date.now()}.${ext}`, {
                type: item.type,
              })
            );
          }
        }
      }

      if (imageFiles.length > 0) {
        e.preventDefault();
        for (const f of imageFiles) {
          void uploadImageFile(f);
        }
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && lightboxImage) {
        e.stopPropagation();
        updateLightbox(null);
      }
    }

    window.addEventListener('paste', handleWindowPaste);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('paste', handleWindowPaste);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [lightboxImage, updateLightbox, uploadImageFile]);

  async function handleDeleteAttachment(attId: number) {
    if (!confirm('¿Eliminar esta captura de pantalla?')) return;
    const res = await fetch(`/api/attachments/${attId}`, { method: 'DELETE' });
    if (res.ok) {
      onDeleted(attId);
      if (lightboxImage?.id === attId) {
        updateLightbox(null);
      }
    } else {
      const json = await res.json().catch(() => ({}));
      onError?.(json.error || 'No se pudo eliminar la imagen.');
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Camera className="h-3.5 w-3.5 text-sky-400" />
          <span>
            {title} ({attachments.length})
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] text-sky-300 ring-1 ring-sky-500/25">
          <ClipboardPaste className="h-3 w-3" />
          Pega capturas directo con Ctrl+V
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const files = Array.from(e.dataTransfer.files).filter((f) =>
            f.type.startsWith('image/')
          );
          for (const f of files) {
            void uploadImageFile(f);
          }
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-5 text-xs transition ${
          isDragging
            ? 'border-sky-400 bg-sky-500/10 text-sky-200'
            : 'border-slate-700 bg-slate-900/40 text-slate-400 hover:border-sky-500/50 hover:text-slate-200'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            for (const f of files) {
              void uploadImageFile(f);
            }
            e.target.value = '';
          }}
        />
        <UploadCloud className="h-4 w-4 text-sky-400" />
        <span>
          {isUploading
            ? 'Guardando captura...'
            : 'Haz Ctrl+V desde el portapapeles, arrastra una imagen o haz clic para subir'}
        </span>
      </div>

      {attachments.length > 0 && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="group relative overflow-hidden rounded-lg border border-slate-800 bg-[#090d16]"
            >
              <img
                src={att.url}
                alt={att.originalName}
                onClick={() => updateLightbox(att)}
                className="h-52 w-full cursor-zoom-in object-cover transition group-hover:opacity-90"
              />
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-slate-400">
                <span className="truncate">{att.originalName}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateLightbox(att)}
                    className="rounded p-1 hover:bg-slate-800 hover:text-sky-300"
                    title="Ampliar"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAttachment(att.id)}
                    className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
                    title="Eliminar captura"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-black/90 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              updateLightbox(null);
            }
          }}
        >
          <div className="flex items-center justify-between pb-3 text-xs text-slate-200">
            <span className="truncate font-medium">
              {lightboxImage.originalName}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                }
                className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 hover:bg-slate-800"
                title="Alejar"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="w-12 text-center tabular-nums">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoomLevel((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                }
                className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 hover:bg-slate-800"
                title="Acercar"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => updateLightbox(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 hover:bg-slate-800"
                title="Cerrar vista ampliada"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-auto">
            <img
              src={lightboxImage.url}
              alt={lightboxImage.originalName}
              style={{ transform: `scale(${zoomLevel})` }}
              className="max-h-full max-w-full origin-center rounded transition-transform duration-150"
            />
          </div>
        </div>
      )}
    </section>
  );
}
