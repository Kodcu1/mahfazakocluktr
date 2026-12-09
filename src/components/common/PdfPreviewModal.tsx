import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Download,
  FileText,
  Loader2,
  Printer,
  X,
  ZoomIn,
  ZoomOut,
  AlertCircle,
} from 'lucide-react';
import {
  printPdfBlobSafely,
  triggerBlobDownload,
} from '../../services/coachPdfExportService';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

interface PdfPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  fileName: string;
  blob: Blob | null;
  onFeedback?: (message: string) => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  fileName,
  blob,
  onFeedback,
}) => {
  const [rendering, setRendering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [zoomScale, setZoomScale] = useState(1.15);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || !blob) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activePdf: pdfjsLib.PDFDocumentProxy | null = null;

    const renderAllPages = async () => {
      setRendering(true);
      setErrorMsg(null);
      setPageCount(0);

      try {
        const buffer = await blob.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
        });
        activePdf = await loadingTask.promise;
        if (cancelled) return;

        setPageCount(activePdf.numPages);
        const container = containerRef.current;
        if (!container) return;
        container.innerHTML = '';

        const availWidth = Math.max(280, Math.min(760, container.clientWidth - 24));
        const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

        for (let pageNum = 1; pageNum <= activePdf.numPages; pageNum += 1) {
          if (cancelled) break;
          const page = await activePdf.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = availWidth / unscaledViewport.width;
          const renderScale = fitScale * zoomScale;
          const viewport = page.getViewport({ scale: renderScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'bg-white rounded-xl border border-[#E5E7EB] shadow-sm overflow-hidden mb-4 mx-auto';
          pageWrapper.style.width = `${Math.floor(viewport.width)}px`;
          pageWrapper.style.maxWidth = '100%';

          const pageHeader = document.createElement('div');
          pageHeader.className =
            'px-3 py-1.5 bg-[#F9FAFB] border-b border-[#E5E7EB] flex items-center justify-between text-[11px] font-semibold text-[#4B5563] tabular-nums';
          pageHeader.textContent = `Sayfa ${pageNum} / ${activePdf.numPages}`;
          pageWrapper.appendChild(pageHeader);

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            await page.render({
              canvasContext: ctx,
              viewport,
              canvas,
            }).promise;
          }

          pageWrapper.appendChild(canvas);
          container.appendChild(pageWrapper);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'PDF önizleme katmanı başlatılamadı; dosyayı indirerek görüntüleyebilirsiniz.'
          );
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void renderAllPages();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => undefined);
      }
      if (activePdf) {
        void activePdf.cleanup();
      }
    };
  }, [isOpen, blob, zoomScale]);

  if (!isOpen || !blob) return null;

  const handleDownload = () => {
    triggerBlobDownload(blob, fileName);
    onFeedback?.(`${fileName} indirildi.`);
  };

  const handlePrint = () => {
    const res = printPdfBlobSafely(blob, fileName);
    if (!res.printed) {
      onFeedback?.(
        `Mobil tarayıcınız doğrudan PDF yazdırmayı desteklemediği için ${fileName} indirildi; cihazınızın PDF görüntüleyicisinden yazdırabilirsiniz.`
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white rounded-2xl border border-[#E5E7EB] w-full max-w-4xl h-[92dvh] sm:h-[88vh] flex flex-col overflow-hidden shadow-xl">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-[#111827] truncate">{title}</h4>
              <p className="text-[11px] font-medium text-[#6B7280] truncate tabular-nums">
                {fileName}
                {pageCount > 0 ? ` · ${pageCount} sayfa` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom Controls */}
            <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                className="min-h-[40px] px-2.5 text-[#374151] hover:bg-[#F3F4F6] transition-colors"
                title="Uzaklaştır"
                aria-label="Uzaklaştır"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-semibold text-[#111827] tabular-nums">
                %{Math.round(zoomScale * 100)}
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.min(1.85, Number((z + 0.15).toFixed(2))))}
                className="min-h-[40px] px-2.5 text-[#374151] hover:bg-[#F3F4F6] transition-colors"
                title="Yakınlaştır"
                aria-label="Yakınlaştır"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6] transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Yazdır</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D5F58] transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>İndir</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#111827] transition-colors"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas Page Viewport */}
        <div className="flex-1 overflow-y-auto bg-[#F3F4F6] p-3 sm:p-5">
          {rendering && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-[#4B5563]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
              <span>PDF sayfaları yüksek çözünürlükle hazırlanıyor...</span>
            </div>
          )}

          {errorMsg ? (
            <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border border-[#E5E7EB] p-6 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-[#D97706] mx-auto" />
              <p className="text-sm font-bold text-[#111827]">Sayfa İçi Önizleme Açılamadı</p>
              <p className="text-xs text-[#6B7280]">{errorMsg}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                PDF Dosyasını İndir
              </button>
            </div>
          ) : (
            <div ref={containerRef} className="w-full" />
          )}
        </div>
      </div>
    </div>
  );
};
