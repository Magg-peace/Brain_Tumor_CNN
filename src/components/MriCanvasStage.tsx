import React, { useEffect, useRef, useState } from 'react';
import { jetColor } from '../utils/mriAnalyzer';

export type GradCamMode =
  | 'focal'
  | 'border_artifact'
  | 'diffuse'
  | 'healthy_symmetry';

export interface TumorGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angleDeg: number;
  irregularity: number;
}

interface MriCanvasStageProps {
  imageUrl: string;
  altLabel: string;
  showGradCam: boolean;
  gradCamOpacity: number; // 0..1
  gradCamMode: GradCamMode;
  gradCamImageUrl?: string;
  unetMaskImageUrl?: string;
  showUnetMask: boolean;
  showGroundTruth?: boolean;
  orientationBugActive?: boolean;
  tumorRegion: TumorGeometry | null;
  contrast?: number; // 0.5..1.8
  brightness?: number; // -40..40
  zoom?: number; // 1..2.5
  showCrosshairHud?: boolean;
  compact?: boolean;
  className?: string;
}

function drawIrregularContour(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  region: TumorGeometry,
  scaleFactor = 1,
  phaseOffset = 0
) {
  const steps = 48;
  const cx = region.cx * w;
  const cy = region.cy * h;
  const rx = region.rx * w * scaleFactor;
  const ry = region.ry * h * scaleFactor;
  const rad = (region.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wobble =
      1 +
      region.irregularity *
        (0.55 * Math.sin(3 * theta + phaseOffset) +
          0.35 * Math.cos(5 * theta - phaseOffset));
    const lx = Math.cos(theta) * rx * wobble;
    const ly = Math.sin(theta) * ry * wobble;
    const px = cx + lx * cosA - ly * sinA;
    const py = cy + lx * sinA + ly * cosA;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export const MriCanvasStage: React.FC<MriCanvasStageProps> = ({
  imageUrl,
  altLabel,
  showGradCam,
  gradCamOpacity,
  gradCamMode,
  gradCamImageUrl,
  unetMaskImageUrl,
  showUnetMask,
  showGroundTruth = false,
  orientationBugActive = false,
  tumorRegion,
  contrast = 1,
  brightness = 0,
  zoom = 1,
  showCrosshairHud = true,
  compact = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const loadedGradCamRef = useRef<HTMLImageElement | null>(null);
  const loadedUnetMaskRef = useRef<HTMLImageElement | null>(null);
  const [gradCamLoaded, setGradCamLoaded] = useState(false);
  const [unetMaskLoaded, setUnetMaskLoaded] = useState(false);
  const [probe, setProbe] = useState<{ x: number; y: number; lum: number } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    setImgLoaded(false);
    setImgError(false);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      loadedImgRef.current = img;
      setImgLoaded(true);
    };
    img.onerror = () => {
      if (!active) return;
      setImgError(true);
    };
    img.src = imageUrl;

    return () => {
      active = false;
    };
  }, [imageUrl]);

  useEffect(() => {
    let active = true;
    loadedGradCamRef.current = null;
    setGradCamLoaded(false);
    if (!gradCamImageUrl) return;

    const heatmap = new Image();
    heatmap.onload = () => {
      if (!active) return;
      loadedGradCamRef.current = heatmap;
      setGradCamLoaded(true);
    };
    heatmap.src = gradCamImageUrl;

    return () => {
      active = false;
    };
  }, [gradCamImageUrl]);

  useEffect(() => {
    let active = true;
    loadedUnetMaskRef.current = null;
    setUnetMaskLoaded(false);
    if (!unetMaskImageUrl) return;

    const mask = new Image();
    mask.onload = () => {
      if (!active) return;
      loadedUnetMaskRef.current = mask;
      setUnetMaskLoaded(true);
    };
    mask.src = unetMaskImageUrl;

    return () => {
      active = false;
    };
  }, [unetMaskImageUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || !imgLoaded) return;

    const size = compact ? 320 : 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Apply zoom centered on canvas
    if (zoom !== 1) {
      ctx.translate(size / 2, size / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-size / 2, -size / 2);
    }

    // Draw base MRI with Window/Level filter
    ctx.filter = `contrast(${Math.round(contrast * 100)}%) brightness(${Math.round(
      100 + brightness
    )}%)`;
    ctx.drawImage(img, 0, 0, size, size);
    ctx.filter = 'none';

    if (showUnetMask && unetMaskLoaded && loadedUnetMaskRef.current) {
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = size;
      maskCanvas.height = size;
      const maskCtx = maskCanvas.getContext('2d');
      if (maskCtx) {
        maskCtx.drawImage(loadedUnetMaskRef.current, 0, 0, size, size);
        const maskPixels = maskCtx.getImageData(0, 0, size, size);
        for (let i = 0; i < maskPixels.data.length; i += 4) {
          if (maskPixels.data[i] > 25) {
            maskPixels.data[i] = 34;
            maskPixels.data[i + 1] = 211;
            maskPixels.data[i + 2] = 238;
            maskPixels.data[i + 3] = 170;
          } else {
            maskPixels.data[i + 3] = 0;
          }
        }
        maskCtx.putImageData(maskPixels, 0, 0);
        ctx.drawImage(maskCanvas, 0, 0, size, size);
      }
    }

    // Composite Grad-CAM heatmap overlay
    if (showGradCam && gradCamOpacity > 0) {
      if (gradCamImageUrl) {
        if (gradCamLoaded && loadedGradCamRef.current) {
          ctx.save();
          ctx.globalAlpha = gradCamOpacity;
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(loadedGradCamRef.current, 0, 0, size, size);
          ctx.restore();
        }
      } else {
      const hmCanvas = document.createElement('canvas');
      const hmSize = 128;
      hmCanvas.width = hmSize;
      hmCanvas.height = hmSize;
      const hmCtx = hmCanvas.getContext('2d');

      if (hmCtx) {
        const imgData = hmCtx.createImageData(hmSize, hmSize);
        const px = imgData.data;

        for (let y = 0; y < hmSize; y++) {
          const ny = y / hmSize;
          for (let x = 0; x < hmSize; x++) {
            const nx = x / hmSize;
            let val = 0;

            if (gradCamMode === 'border_artifact') {
              // Reproduces Slide 8 & 10 edge activation artifact under investigation
              const topEdge = Math.exp(-Math.pow((ny - 0.09) / 0.09, 2)) * 0.78;
              const leftEdge =
                Math.exp(-Math.pow((nx - 0.11) / 0.08, 2)) *
                Math.exp(-Math.pow((ny - 0.48) / 0.32, 2)) *
                0.92;
              const rightEdge =
                Math.exp(-Math.pow((nx - 0.89) / 0.08, 2)) *
                Math.exp(-Math.pow((ny - 0.52) / 0.28, 2)) *
                0.84;
              const weakCenter = tumorRegion
                ? Math.exp(
                    -(
                      Math.pow((nx - tumorRegion.cx) / 0.14, 2) +
                      Math.pow((ny - tumorRegion.cy) / 0.14, 2)
                    )
                  ) * 0.42
                : 0;
              val = Math.min(1, Math.max(topEdge, leftEdge, rightEdge, weakCenter));
            } else if (gradCamMode === 'healthy_symmetry') {
              // Mild diffuse symmetric cortical activation for No Tumor
              const leftVent =
                Math.exp(
                  -(Math.pow((nx - 0.42) / 0.14, 2) + Math.pow((ny - 0.42) / 0.18, 2))
                ) * 0.48;
              const rightVent =
                Math.exp(
                  -(Math.pow((nx - 0.58) / 0.14, 2) + Math.pow((ny - 0.42) / 0.18, 2))
                ) * 0.48;
              val = Math.max(leftVent, rightVent);
            } else if (tumorRegion) {
              const spread = gradCamMode === 'diffuse' ? 1.85 : 1.05;
              const dx = (nx - tumorRegion.cx) / (tumorRegion.rx * spread * 1.45);
              const dy = (ny - tumorRegion.cy) / (tumorRegion.ry * spread * 1.45);
              const primary = Math.exp(-(dx * dx + dy * dy));

              if (gradCamMode === 'diffuse') {
                // Custom CNN diffuse spillover
                const secondary =
                  Math.exp(
                    -(
                      Math.pow((nx - 0.55) / 0.22, 2) +
                      Math.pow((ny - 0.62) / 0.22, 2)
                    )
                  ) * 0.58;
                val = Math.min(1, primary * 0.82 + secondary);
              } else {
                val = Math.min(1, primary * 1.05);
              }
            }

            const idx = (y * hmSize + x) * 4;
            if (val < 0.14) {
              px[idx + 3] = 0;
            } else {
              const [r, g, b] = jetColor(val);
              px[idx] = r;
              px[idx + 1] = g;
              px[idx + 2] = b;
              px[idx + 3] = Math.round(
                Math.min(255, val * 235 * gradCamOpacity)
              );
            }
          }
        }

        hmCtx.putImageData(imgData, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(hmCanvas, 0, 0, size, size);
      }
      }
    }

    // Draw 2D U-Net Segmentation Mask & Optional Ground Truth
    if (tumorRegion && (showUnetMask || showGroundTruth)) {
      if (showGroundTruth) {
        ctx.save();
        drawIrregularContour(ctx, size, size, tumorRegion, 1.0, 0);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#f59e0b';
        ctx.stroke();
        ctx.restore();
      }

      if (showUnetMask) {
        // Predicted U-Net mask: if orientationBugActive, mirror horizontally to illustrate Slide 12 alignment bug
        const predictedRegion: TumorGeometry = orientationBugActive
          ? {
              ...tumorRegion,
              cx: 1 - tumorRegion.cx,
              cy: tumorRegion.cy + 0.04,
              angleDeg: -tumorRegion.angleDeg,
            }
          : {
              ...tumorRegion,
              cx: tumorRegion.cx + 0.008,
              cy: tumorRegion.cy - 0.006,
              rx: tumorRegion.rx * 0.94,
              ry: tumorRegion.ry * 0.96,
            };

        ctx.save();
        drawIrregularContour(ctx, size, size, predictedRegion, 1.0, 0.7);
        ctx.fillStyle = orientationBugActive
          ? 'rgba(244, 63, 94, 0.24)'
          : 'rgba(6, 182, 212, 0.26)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = orientationBugActive ? '#f43f5e' : '#22d3ee';
        ctx.stroke();
        ctx.restore();

        // If unetMaskImageUrl is provided, draw the real U-Net mask PNG
        if (unetMaskImageUrl) {
          const unetMask = new Image();
          unetMask.onload = () => {
            ctx.save();
            ctx.globalAlpha = 0.7;
            ctx.drawImage(unetMask, 0, 0, size, size);
            ctx.restore();
          };
          unetMask.src = unetMaskImageUrl;
        }
      }
    }

    ctx.restore();
  }, [
    imgLoaded,
    showGradCam,
    gradCamOpacity,
    gradCamMode,
    gradCamImageUrl,
    gradCamLoaded,
    showUnetMask,
    showGroundTruth,
    orientationBugActive,
    tumorRegion,
    contrast,
    brightness,
    zoom,
    compact,
    unetMaskImageUrl,
    unetMaskLoaded,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!showCrosshairHud || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const ctx = canvasRef.current.getContext('2d');
    let lum = 0;
    if (ctx) {
      const px = Math.floor(nx * (canvasRef.current.width - 1));
      const py = Math.floor(ny * (canvasRef.current.height - 1));
      const d = ctx.getImageData(px, py, 1, 1).data;
      lum = Math.round(0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2]);
    }
    setProbe({ x: nx, y: ny, lum });
  };

  if (imgError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#05070B] border border-slate-800 rounded-lg text-slate-400 p-6 ${className}`}
      >
        <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
          MRI Asset Unavailable
        </span>
        <span className="text-sm text-slate-300 mt-1">{altLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={`relative bg-[#05070B] border border-slate-800 rounded-lg overflow-hidden select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-label={altLabel}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setProbe(null)}
        className="w-full h-full block object-contain cursor-crosshair"
      />

      {!imgLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#05070B]">
          <span className="text-xs font-mono text-slate-400">
            Loading slice buffer...
          </span>
        </div>
      )}

      {showCrosshairHud && !compact && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300 bg-[#07090E]/85 border border-slate-800/90 px-2.5 py-1.5 rounded">
          <span>
            {probe
              ? `X ${probe.x.toFixed(3)} · Y ${probe.y.toFixed(3)} · INT ${probe.lum}`
              : 'Hover scan to inspect coordinates & intensity'}
          </span>
          <span className="text-slate-400">224×224 Tensor · {zoom.toFixed(1)}×</span>
        </div>
      )}
    </div>
  );
};
