import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SAMPLE_SCANS } from '../data/projectData';
import { MriCanvasStage } from './MriCanvasStage';

export const VolumeViewer3D: React.FC = () => {
  const tumorScans = SAMPLE_SCANS.filter((s) => s.tumorRegion !== null);
  const [selectedId, setSelectedId] = useState<string>(tumorScans[0].id);
  const [sliceIndex, setSliceIndex] = useState<number>(12); // 1..24
  const [yaw, setYaw] = useState<number>(0.55);
  const [pitch, setPitch] = useState<number>(0.42);
  const [showSkullMesh, setShowSkullMesh] = useState<boolean>(true);
  const [showSlicePlane, setShowSlicePlane] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  const scan = tumorScans.find((s) => s.id === selectedId) ?? tumorScans[0];

  // Cross-sectional area bell curve centered around slice 12
  const sliceZNorm = (sliceIndex - 12.5) / 11.5; // -1..1
  const sliceTumorScale = Math.max(0, 1 - Math.pow(sliceZNorm / 0.65, 2));
  const scaledRegion =
    scan.tumorRegion && sliceTumorScale > 0.08
      ? {
          ...scan.tumorRegion,
          rx: scan.tumorRegion.rx * Math.sqrt(sliceTumorScale),
          ry: scan.tumorRegion.ry * Math.sqrt(sliceTumorScale),
        }
      : null;

  const estimatedVolumeCm3 =
    scan.groundTruth === 'Glioma'
      ? 28.4
      : scan.groundTruth === 'Meningioma'
      ? 14.2
      : 6.8;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 520;
    const h = 420;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, w, h);

    // Subtle 3D coordinate grid
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 40; i < w; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
    for (let j = 40; j < h; j += 40) {
      ctx.beginPath();
      ctx.moveTo(0, j);
      ctx.lineTo(w, j);
      ctx.stroke();
    }

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (x: number, y: number, z: number) => {
      // Rotate Y (yaw)
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      // Rotate X (pitch)
      const y2 = y * cosP - z1 * sinP;
      const z2 = y * sinP + z1 * cosP;
      const scale = 340 / (3.4 + z2);
      return {
        sx: w / 2 + x1 * scale,
        sy: h / 2 + y2 * scale,
        depth: z2,
      };
    };

    const points: {
      sx: number;
      sy: number;
      depth: number;
      type: 'skull' | 'tumor' | 'slice';
      alpha: number;
    }[] = [];

    // Generate cranial ellipsoid wireframe points
    if (showSkullMesh) {
      for (let lat = -Math.PI / 2; lat <= Math.PI / 2; lat += Math.PI / 10) {
        const rLat = Math.cos(lat);
        const y = Math.sin(lat) * 0.85;
        for (let lon = 0; lon < Math.PI * 2; lon += Math.PI / 12) {
          const x = rLat * Math.cos(lon) * 0.92;
          const z = rLat * Math.sin(lon) * 1.12;
          const p = project(x, y, z);
          points.push({ ...p, type: 'skull', alpha: 0.35 });
        }
      }
    }

    // Generate segmented 3D tumor volumetric cloud from active scan geometry
    const region = scan.tumorRegion;
    if (region) {
      const tx = (region.cx - 0.5) * 1.65;
      const tz = (region.cy - 0.5) * 1.9;
      const ty = scan.groundTruth === 'Pituitary' ? 0.32 : -0.05;
      const tr = region.rx * 2.1;

      for (let lat = -Math.PI / 2; lat <= Math.PI / 2; lat += Math.PI / 12) {
        for (let lon = 0; lon < Math.PI * 2; lon += Math.PI / 12) {
          const wobble =
            1 +
            region.irregularity *
              0.4 *
              Math.sin(3 * lon + lat * 2) *
              Math.cos(2 * lat);
          const x = tx + Math.cos(lat) * Math.cos(lon) * tr * wobble;
          const y = ty + Math.sin(lat) * tr * 0.9 * wobble;
          const z = tz + Math.cos(lat) * Math.sin(lon) * tr * wobble;
          const p = project(x, y, z);
          points.push({ ...p, type: 'tumor', alpha: 0.92 });
        }
      }
    }

    // Sort back-to-front (painter's algorithm)
    points.sort((a, b) => b.depth - a.depth);

    for (const pt of points) {
      if (pt.type === 'skull') {
        ctx.fillStyle = `rgba(148, 163, 184, ${pt.alpha})`;
        ctx.fillRect(pt.sx - 1, pt.sy - 1, 2, 2);
      } else if (pt.type === 'tumor') {
        const glow = Math.max(0.45, Math.min(1, 0.85 - pt.depth * 0.2));
        ctx.fillStyle = `rgba(6, 182, 212, ${glow})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active Axial Slice Plane Indicator
    if (showSlicePlane) {
      const sliceY = sliceZNorm * 0.72;
      const corners = [
        project(-1.05, sliceY, -1.2),
        project(1.05, sliceY, -1.2),
        project(1.05, sliceY, 1.2),
        project(-1.05, sliceY, 1.2),
      ];
      ctx.beginPath();
      ctx.moveTo(corners[0].sx, corners[0].sy);
      corners.slice(1).forEach((c) => ctx.lineTo(c.sx, c.sy));
      ctx.closePath();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }, [scan, yaw, pitch, sliceIndex, sliceZNorm, showSkullMesh, showSlicePlane]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = { active: true, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.x;
    const dy = e.clientY - draggingRef.current.y;
    draggingRef.current.x = e.clientX;
    draggingRef.current.y = e.clientY;
    setYaw((prev) => prev + dx * 0.01);
    setPitch((prev) => Math.max(-1.2, Math.min(1.2, prev + dy * 0.01)));
  };

  const handlePointerUp = () => {
    draggingRef.current.active = false;
  };

  return (
    <div className="space-y-6">
      <div
        role="status"
        className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
      >
        Demonstration view: this 3D reconstruction uses sample geometry, not a loaded
        volumetric scan or segmentation-model output.
      </div>

      <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-lg font-semibold text-slate-100">
            DICOM / NIfTI Slice Explorer & 3D Tumor Reconstruction
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Requirement R6 multi-slice stack navigation and 3D tumor volume rendering.
            Scrub through axial Z-slices to inspect tumor cross-section extent and drag
            the 3D viewport to orbit the cranial mesh.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#07090E] border border-slate-800 rounded-md">
          {tumorScans.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedId(s.id);
                setSliceIndex(12);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedId === s.id
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {s.groundTruth}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 2D Slice Stack Scrubber */}
        <div className="lg:col-span-5 bg-[#0D111A] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              2D Axial Stack Slice
            </span>
            <span className="font-mono tabular-nums text-amber-400">
              Slice {String(sliceIndex).padStart(2, '0')} / 24 · Z ={' '}
              {(sliceZNorm * 42).toFixed(1)} mm
            </span>
          </div>

          <MriCanvasStage
            imageUrl={scan.imageUrl}
            altLabel={`${scan.label} Slice ${sliceIndex}`}
            showGradCam={false}
            gradCamOpacity={0}
            gradCamMode="focal"
            showUnetMask={scaledRegion !== null}
            tumorRegion={scaledRegion}
            contrast={1 - Math.abs(sliceZNorm) * 0.15}
            brightness={-Math.abs(sliceZNorm) * 14}
            showCrosshairHud={false}
            compact={true}
            className="aspect-square w-full"
          />

          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-xs font-mono text-slate-400">
              <span>Inferior (Base)</span>
              <span>Superior (Vertex)</span>
            </div>
            <input
              type="range"
              min={1}
              max={24}
              step={1}
              value={sliceIndex}
              onChange={(e) => setSliceIndex(parseInt(e.target.value, 10))}
              className="w-full clinical-slider"
            />
            <div className="flex justify-between text-xs text-slate-400 pt-1">
              <span>Cross-Section Status</span>
              <span className="font-mono text-cyan-300">
                {scaledRegion
                  ? `Lesion Visible (${Math.round(sliceTumorScale * 100)}% max area)`
                  : 'Outside Tumor Z-Bounds'}
              </span>
            </div>
          </div>
        </div>

        {/* 3D Interactive Reconstruction Stage */}
        <div className="lg:col-span-7 bg-[#0D111A] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                3D Volumetric Tumor Reconstruction
              </h3>
              <p className="text-xs text-slate-400">
                Drag inside viewport to orbit · Amber plane tracks active 2D slice
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSkullMesh}
                  onChange={(e) => setShowSkullMesh(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Cranial Mesh</span>
              </label>
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSlicePlane}
                  onChange={(e) => setShowSlicePlane(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Slice Plane</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setYaw(0.55);
                  setPitch(0.42);
                }}
                className="text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="border border-slate-800 rounded-lg overflow-hidden bg-[#05070B]">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-[380px] block cursor-grab active:cursor-grabbing"
            />
          </div>

          <div className="grid grid-cols-3 gap-4 pt-1 text-xs">
            <div className="bg-[#07090E] border border-slate-800 rounded p-3">
              <div className="text-[11px] font-mono text-slate-400">
                Estimated Volume
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-cyan-400 mt-0.5">
                {estimatedVolumeCm3.toFixed(1)} cm³
              </div>
            </div>
            <div className="bg-[#07090E] border border-slate-800 rounded p-3">
              <div className="text-[11px] font-mono text-slate-400">
                Z-Axis Span
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                Slices 06–19
              </div>
            </div>
            <div className="bg-[#07090E] border border-slate-800 rounded p-3">
              <div className="text-[11px] font-mono text-slate-400">
                Stack Resolution
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                224×224×24
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
