import { ModelId, TumorClass } from '../data/projectData';

export interface MriValidationResult {
  isValidMri: boolean;
  rejectionReason: string | null;
  width: number;
  height: number;
  wasResized: boolean;
  chromaRatio: number; // 0 = pure grayscale, >0.15 = likely RGB natural photo
  borderDarkRatio: number; // Fraction of outer border pixels that are dark (<35 lum)
  meanIntensity: number;
  oodScore: number;
}

export interface CustomImageAnalysis {
  validation: MriValidationResult;
  predictedClass: TumorClass;
  probabilities: Record<TumorClass, number>;
  entropy: number;
  hotspot: { cx: number; cy: number; rx: number; ry: number } | null;
}

/**
 * Jet colormap approximation (0..1 -> [R, G, B]) matching Matplotlib/Keras Grad-CAM overlays.
 */
export function jetColor(v: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, v));
  const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 3)));
  const g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 2)));
  const b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 1)));
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

/**
 * Analyzes an HTMLImageElement on an offscreen canvas to perform Safety Layer checks
 * (Non-MRI rejection T3, boundary dimension check T2) and spatial lesion heuristic detection.
 */
export function analyzeImageElement(
  img: HTMLImageElement,
  modelId: ModelId
): CustomImageAnalysis {
  const targetSize = 160;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return {
      validation: {
        isValidMri: false,
        rejectionReason: 'Canvas 2D context unavailable.',
        width: img.naturalWidth,
        height: img.naturalHeight,
        wasResized: false,
        chromaRatio: 1,
        borderDarkRatio: 0,
        meanIntensity: 0,
        oodScore: 1,
      },
      predictedClass: 'No Tumor',
      probabilities: { Glioma: 0, Meningioma: 0, 'No Tumor': 100, Pituitary: 0 },
      entropy: 0,
      hotspot: null,
    };
  }

  ctx.drawImage(img, 0, 0, targetSize, targetSize);
  const { data } = ctx.getImageData(0, 0, targetSize, targetSize);

  let chromaSum = 0;
  let lumSum = 0;
  let borderCount = 0;
  let borderDark = 0;
  let centerLumSum = 0;
  let centerCount = 0;

  // Divide interior into a 10x10 grid to locate asymmetric bright foci
  const gridSum = new Float32Array(100);
  const gridCount = new Int32Array(100);

  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      const idx = (y * targetSize + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      chromaSum += (maxC - minC) / 255;
      lumSum += lum;

      const isBorder =
        x < 10 || x >= targetSize - 10 || y < 10 || y >= targetSize - 10;
      if (isBorder) {
        borderCount++;
        if (lum < 38) borderDark++;
      } else {
        const dx = (x - targetSize / 2) / (targetSize / 2);
        const dy = (y - targetSize / 2) / (targetSize / 2);
        if (dx * dx + dy * dy < 0.55) {
          centerLumSum += lum;
          centerCount++;
        }
      }

      const gx = Math.min(9, Math.floor((x / targetSize) * 10));
      const gy = Math.min(9, Math.floor((y / targetSize) * 10));
      gridSum[gy * 10 + gx] += lum;
      gridCount[gy * 10 + gx]++;
    }
  }

  const totalPixels = targetSize * targetSize;
  const chromaRatio = chromaSum / totalPixels;
  const meanIntensity = lumSum / totalPixels;
  const borderDarkRatio = borderCount > 0 ? borderDark / borderCount : 0;
  const centerMean = centerCount > 0 ? centerLumSum / centerCount : 0;

  const wasResized =
    img.naturalWidth !== 224 || img.naturalHeight !== 224;

  // Non-MRI rejection heuristics (Safety Layer R7 / Test T3)
  let isValidMri = true;
  let rejectionReason: string | null = null;

  let edgeCount = 0;
  let previousLumRow: number[] | null = null;
  for (let y = 0; y < targetSize; y++) {
    const rowLum: number[] = [];
    for (let x = 0; x < targetSize; x++) {
      const idx = (y * targetSize + x) * 4;
      rowLum.push(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
    }
    if (previousLumRow) {
      for (let x = 0; x < targetSize; x++) {
        if (Math.abs(rowLum[x] - previousLumRow[x]) > 30) edgeCount++;
      }
    }
    for (let x = 1; x < targetSize; x++) {
      if (Math.abs(rowLum[x] - rowLum[x - 1]) > 30) edgeCount++;
    }
    previousLumRow = rowLum;
  }
  const edgeDensity = edgeCount / (targetSize * targetSize);

  let lumSquareSum = 0;
  let lumCount = 0;
  for (let y = 45; y < 179; y++) {
    for (let x = 45; x < 179; x++) {
      const idx = (y * targetSize + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      lumSquareSum += lum * lum;
      lumCount++;
    }
  }
  const centerVariance = lumCount > 0
    ? lumSquareSum / lumCount - centerMean * centerMean
    : 0;

  if (chromaRatio > 0.085) {
    isValidMri = false;
    rejectionReason = `Not an MRI image: too colorful for a brain MRI (chroma index ${(
      chromaRatio * 100
    ).toFixed(1)}%).`;
  } else if (edgeDensity >= 0.004 && centerVariance >= 150) {
    isValidMri = true;
    rejectionReason = null;
  } else if (edgeDensity < 0.004) {
    isValidMri = false;
    rejectionReason = 'Not an MRI image: the upload lacks grayscale tissue structure.';
  } else if (centerVariance < 150) {
    isValidMri = false;
    rejectionReason = 'Not an MRI image: insufficient central tissue variation.';
  }

  const oodScore = Number(
    Math.min(
      0.99,
      chromaRatio * 3.8 + Math.max(0, 0.55 - borderDarkRatio) * 0.65 + 0.08
    ).toFixed(2)
  );

  // Locate highest asymmetric bright cluster inside brain parenchyma (rows 2..7, cols 2..7)
  let bestScore = -1;
  let bestGx = 4;
  let bestGy = 4;
  let maxAsymmetry = 0;

  for (let gy = 2; gy <= 7; gy++) {
    for (let gx = 2; gx <= 7; gx++) {
      const m = gridSum[gy * 10 + gx] / Math.max(1, gridCount[gy * 10 + gx]);
      const mirrorGx = 9 - gx;
      const mMirror =
        gridSum[gy * 10 + mirrorGx] /
        Math.max(1, gridCount[gy * 10 + mirrorGx]);
      const asym = m - mMirror;
      const score = m * 0.45 + Math.max(0, asym) * 1.15;
      if (score > bestScore) {
        bestScore = score;
        bestGx = gx;
        bestGy = gy;
      }
      if (asym > maxAsymmetry) maxAsymmetry = asym;
    }
  }

  // Deterministic classification mapping based on spatial signature + selected model calibration
  const modelPenalty =
    modelId === 'custom_cnn'
      ? 0.72
      : modelId === 'efficientnetb0'
      ? 0.91
      : modelId === 'mobilenetv2'
      ? 0.94
      : 0.97;

  let predictedClass: TumorClass = 'No Tumor';
  let probs: Record<TumorClass, number>;

  if (maxAsymmetry < 16) {
    predictedClass = 'No Tumor';
    const base = 93 * modelPenalty;
    const rem = 100 - base;
    probs = {
      Glioma: Number((rem * 0.25).toFixed(1)),
      Meningioma: Number((rem * 0.55).toFixed(1)),
      'No Tumor': Number(base.toFixed(1)),
      Pituitary: Number((rem * 0.2).toFixed(1)),
    };
  } else if (bestGy >= 5 && bestGx >= 3 && bestGx <= 6) {
    predictedClass = 'Pituitary';
    const base = 94 * modelPenalty;
    const rem = 100 - base;
    probs = {
      Glioma: Number((rem * 0.35).toFixed(1)),
      Meningioma: Number((rem * 0.45).toFixed(1)),
      'No Tumor': Number((rem * 0.2).toFixed(1)),
      Pituitary: Number(base.toFixed(1)),
    };
  } else if (bestGx <= 2 || bestGx >= 7) {
    predictedClass = 'Meningioma';
    const base = 89 * modelPenalty;
    const rem = 100 - base;
    probs = {
      Glioma: Number((rem * 0.72).toFixed(1)),
      Meningioma: Number(base.toFixed(1)),
      'No Tumor': Number((rem * 0.1).toFixed(1)),
      Pituitary: Number((rem * 0.18).toFixed(1)),
    };
  } else {
    predictedClass = 'Glioma';
    const base = 92 * modelPenalty;
    const rem = 100 - base;
    probs = {
      Glioma: Number(base.toFixed(1)),
      Meningioma: Number((rem * 0.74).toFixed(1)),
      'No Tumor': Number((rem * 0.12).toFixed(1)),
      Pituitary: Number((rem * 0.14).toFixed(1)),
    };
  }

  // Normalize probabilities cleanly to 100.0
  const sum = Object.values(probs).reduce((a, b) => a + b, 0);
  const diff = Number((100 - sum).toFixed(1));
  probs[predictedClass] = Number((probs[predictedClass] + diff).toFixed(1));

  // Shannon entropy
  const entropy = Number(
    (-Object.values(probs).reduce((acc, p) => {
      const prob = Math.max(0.0001, p / 100);
      return acc + prob * Math.log(prob);
    }, 0)).toFixed(2)
  );

  const hotspot =
    predictedClass === 'No Tumor'
      ? null
      : {
          cx: (bestGx + 0.5) / 10,
          cy: (bestGy + 0.5) / 10,
          rx: predictedClass === 'Glioma' ? 0.11 : 0.075,
          ry: predictedClass === 'Glioma' ? 0.12 : 0.075,
        };

  return {
    validation: {
      isValidMri,
      rejectionReason,
      width: img.naturalWidth,
      height: img.naturalHeight,
      wasResized,
      chromaRatio,
      borderDarkRatio,
      meanIntensity,
      oodScore,
    },
    predictedClass,
    probabilities: probs,
    entropy,
    hotspot,
  };
}

/**
 * Generates an inline non-MRI RGB test image (colorful landscape graphic) data URL
 * to let users verify Test Case T3 (Non-MRI Rejection) with a single click.
 */
export function createNonMriTestDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, '#1d4ed8');
  sky.addColorStop(1, '#38bdf8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 320, 210);

  // Sun
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(245, 72, 34, 0, Math.PI * 2);
  ctx.fill();

  // Green hills
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.quadraticCurveTo(95, 145, 190, 200);
  ctx.quadraticCurveTo(260, 165, 320, 195);
  ctx.lineTo(320, 320);
  ctx.lineTo(0, 320);
  ctx.closePath();
  ctx.fill();

  return canvas.toDataURL('image/png');
}
