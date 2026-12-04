import { useState, useRef, useEffect } from "react";
import { Camera, Loader2, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { GhostButton, PrimaryButton } from "@/components/ui";

interface PhotoCropModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageFile: File | null;
  onCropAndUpload: (croppedFile: File) => Promise<void>;
}

export default function PhotoCropModal({
  isOpen,
  onClose,
  imageFile,
  onCropAndUpload,
}: PhotoCropModalProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement>(null);
  const dragStartRef = useRef({ x: 0, y: 0 });

  const CONTAINER_SIZE = 280;
  const CROP_SIZE = 220;

  useEffect(() => {
    if (!imageFile) {
      setImageSrc(null);
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImageSrc(objectUrl);
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setUploadError(null);
    setIsUploading(false);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [imageFile]);

  if (!isOpen || !imageFile) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isUploading) return;
    e.preventDefault();
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX - offset.x,
      y: e.clientY - offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || isUploading) return;
    setOffset({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (err) {
      console.warn("Failed to release pointer capture:", err);
    }
  };

  const handleRotate = () => {
    setRotation((r) => (r + 90) % 360);
  };

  const handleReset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
  };

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img) return;

    setIsUploading(true);
    setUploadError(null);

    try {
      const OUTPUT_SIZE = 512;
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("Unable to create canvas context");
      }

      const k = OUTPUT_SIZE / CROP_SIZE;
      const naturalW = img.naturalWidth || 512;
      const naturalH = img.naturalHeight || 512;

      const initialScale = Math.min(CONTAINER_SIZE / naturalW, CONTAINER_SIZE / naturalH);
      const baseW = naturalW * initialScale;
      const baseH = naturalH * initialScale;

      ctx.save();
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * k, OUTPUT_SIZE / 2 + offset.y * k);
      ctx.rotate((rotation * Math.PI) / 180);

      const drawW = baseW * scale * k;
      const drawH = baseH * scale * k;

      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.92);
      });

      if (!blob) throw new Error("Failed to process cropped image");

      const croppedFile = new File([blob], imageFile.name.replace(/\.[^/.]+$/, ".jpg"), {
        type: "image/jpeg",
      });

      await onCropAndUpload(croppedFile);
      onClose();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to upload photo");
    } finally {
      setIsUploading(false);
    }
  };

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={() => {
        if (!isUploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Crop Profile Photo"
        onClick={(event) => event.stopPropagation()}
        className="relative flex max-h-[92vh] w-full max-w-[400px] flex-col overflow-hidden rounded-3xl bg-white p-6 text-left shadow-2xl"
      >
        {/* loading overlay */}
        {isUploading && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-3xl bg-white/95 p-6 text-center backdrop-blur-sm animate-in fade-in duration-150">
            <Loader2 className="mb-3.5 h-10 w-10 animate-spin text-[#3a7d4e]" />
            <p className="text-[14px] font-bold text-[#111c14]">Uploading photo...</p>
            <p className="mt-1 max-w-[220px] text-[12px] text-[#5a6b5e]">
              Saving your new profile photo. Please wait.
            </p>
          </div>
        )}

        {/* header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#2f7043]">
              <Camera className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold tracking-tight text-[#111c14]">
                Crop &amp; resize photo
              </h2>
              <p className="text-[12px] text-[#8fa394]">
                Drag to reposition, then zoom to fit.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={isUploading}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#718076] transition-colors hover:bg-[#f4f6f5] hover:text-[#111c14] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* interactive viewport */}
        <div
          className="relative mx-auto mt-5 flex cursor-grab touch-none select-none items-center justify-center overflow-hidden rounded-2xl border border-[#1f2e23] bg-[#0d1a10] active:cursor-grabbing"
          style={{ width: CONTAINER_SIZE, height: CONTAINER_SIZE }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {imageSrc && (
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              className="pointer-events-none max-w-none select-none transition-transform duration-75"
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${scale})`,
                maxHeight: CONTAINER_SIZE,
                maxWidth: CONTAINER_SIZE,
              }}
            />
          )}

          {/* circular crop mask */}
          <div
            className="pointer-events-none absolute rounded-full border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
            style={{ width: CROP_SIZE, height: CROP_SIZE }}
          />
        </div>

        {/* zoom controls */}
        <div className="mt-4 flex items-center gap-2.5 px-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(2))))}
            disabled={isUploading}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#e2e8e4] text-[#5a6b5e] transition-colors hover:bg-[#f7f9f8] disabled:opacity-40"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <input
            type="range"
            min="0.5"
            max="3"
            step="0.05"
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            disabled={isUploading}
            aria-label="Zoom level"
            className="h-1.5 flex-1 cursor-pointer rounded-lg bg-[#e2e8e4] accent-[#3a7d4e]"
          />
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, Number((s + 0.1).toFixed(2))))}
            disabled={isUploading}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#e2e8e4] text-[#5a6b5e] transition-colors hover:bg-[#f7f9f8] disabled:opacity-40"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="w-10 text-right text-[11.5px] font-medium tabular-nums text-[#8fa394]">
            {zoomPercent}%
          </span>
        </div>

        {/* rotate and reset */}
        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleRotate}
            disabled={isUploading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e2e8e4] px-3 py-1.5 text-[12px] font-medium text-[#5a6b5e] transition-colors hover:bg-[#f7f9f8] hover:text-[#111c14] disabled:opacity-40"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Rotate 90°
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={isUploading}
            className="cursor-pointer rounded-lg border border-[#e2e8e4] px-3 py-1.5 text-[12px] font-medium text-[#5a6b5e] transition-colors hover:bg-[#f7f9f8] hover:text-[#111c14] disabled:opacity-40"
          >
            Reset
          </button>
        </div>

        {uploadError && (
          <p
            role="alert"
            className="mt-3 rounded-2xl border border-[#f2caca] bg-[#fbecec] px-3.5 py-2.5 text-center text-[12.5px] text-[#c0392b]"
          >
            {uploadError}
          </p>
        )}

        {/* footer actions */}
        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#eef1ef] pt-4">
          <GhostButton
            onClick={() => {
              if (!isUploading) onClose();
            }}
          >
            Cancel
          </GhostButton>
          <PrimaryButton onClick={handleSave}>Save Photo</PrimaryButton>
        </div>
      </div>
    </div>
  );
}