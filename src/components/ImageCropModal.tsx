import { useState, useRef, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Move, Check, Upload } from 'lucide-react';

interface ImageCropModalProps {
  isOpen: boolean;
  file: File | null;
  aspect: 'avatar' | 'cover' | '1:1' | '4:5' | '16:9';
  onClose: () => void;
  onConfirmCrop: (croppedFile: File, previewUrl: string) => void;
}

export function ImageCropModal({
  isOpen,
  file,
  aspect,
  onClose,
  onConfirmCrop,
}: ImageCropModalProps) {
  const [imageSrc, setImageSrc] = useState<string>('');
  const [zoom, setZoom] = useState(1.1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [processing, setProcessing] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!file) {
      setImageSrc('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setZoom(1.05);
        setOffsetX(0);
        setOffsetY(0);
      }
    };
    reader.readAsDataURL(file);
  }, [file]);

  if (!isOpen || !file) return null;

  const boxWidth =
    aspect === 'avatar' || aspect === '1:1'
      ? 240
      : aspect === '4:5'
      ? 240
      : 320;
  const boxHeight =
    aspect === 'avatar' || aspect === '1:1'
      ? 240
      : aspect === '4:5'
      ? 300
      : aspect === '16:9'
      ? 180
      : 120;

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffsetX(Math.max(-180, Math.min(180, dragStartRef.current.ox + dx)));
    setOffsetY(Math.max(-180, Math.min(180, dragStartRef.current.oy + dy)));
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleApplyCrop = async () => {
    if (!imgRef.current || naturalSize.w === 0) return;
    setProcessing(true);

    try {
      const targetW =
        aspect === 'avatar'
          ? 400
          : aspect === '1:1'
          ? 1080
          : aspect === '4:5'
          ? 1080
          : 1280;
      const targetH =
        aspect === 'avatar'
          ? 400
          : aspect === '1:1'
          ? 1080
          : aspect === '4:5'
          ? 1350
          : aspect === '16:9'
          ? 720
          : 450;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, targetW, targetH);

      const scaleBase = Math.max(boxWidth / naturalSize.w, boxHeight / naturalSize.h);
      const drawW = naturalSize.w * scaleBase * zoom;
      const drawH = naturalSize.h * scaleBase * zoom;

      const ratioX = targetW / boxWidth;
      const ratioY = targetH / boxHeight;

      const cx = (boxWidth - drawW) / 2 + offsetX;
      const cy = (boxHeight - drawH) / 2 + offsetY;

      ctx.drawImage(
        imgRef.current,
        cx * ratioX,
        cy * ratioY,
        drawW * ratioX,
        drawH * ratioY
      );

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
      );

      if (blob) {
        const safeAspect = aspect.replace(':', 'x');
        const croppedFile = new File(
          [blob],
          `${safeAspect}_${Date.now()}.jpg`,
          { type: 'image/jpeg' }
        );
        onConfirmCrop(croppedFile, dataUrl);
      }
    } finally {
      setProcessing(false);
    }
  };

  const modalTitle =
    aspect === 'avatar'
      ? 'Profil Fotoğrafını Kırp'
      : aspect === 'cover'
      ? 'Kapak Görselini Kırp'
      : `Gönderi Görselini Kırp (${aspect})`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/55 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl border border-[#E5E7EB] shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#111827]">
              {modalTitle}
            </h3>
            <p className="text-xs text-[#6B7280]">
              Sürükleyerek konumlandırın ve yakınlaştırın
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex flex-col items-center">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: boxWidth, height: boxHeight }}
              className={`relative overflow-hidden bg-[#111827] border-2 border-[#0F766E] cursor-grab active:cursor-grabbing touch-none select-none ${
                aspect === 'avatar' ? 'rounded-2xl' : 'rounded-xl'
              }`}
            >
              {imageSrc && (
                <img
                  ref={imgRef}
                  src={imageSrc}
                  alt="Kırpma önizleme"
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                  }}
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="w-full h-full object-cover pointer-events-none select-none"
                />
              )}
              <div className="absolute bottom-2 right-2 px-2 py-1 rounded bg-[#111827]/75 text-[10px] text-white flex items-center gap-1 pointer-events-none">
                <Move className="w-3 h-3" /> Sürükle
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B7280]">
              <span className="flex items-center gap-1">
                <ZoomOut className="w-3.5 h-3.5" /> Yakınlaştırma
              </span>
              <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
            </div>
            <div className="flex items-center gap-3">
              <ZoomOut className="w-4 h-4 text-[#6B7280] shrink-0" />
              <input
                type="range"
                min={1}
                max={2.6}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="w-full accent-[#0F766E]"
              />
              <ZoomIn className="w-4 h-4 text-[#6B7280] shrink-0" />
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold text-sm transition"
            >
              İptal
            </button>
            <button
              type="button"
              disabled={processing || !imageSrc}
              onClick={handleApplyCrop}
              className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {processing ? (
                <Upload className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Kırp ve Uygula
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
