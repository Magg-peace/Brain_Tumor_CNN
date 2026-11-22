import { TUMOR_CLASSES, TumorClass } from '../data/projectData';

export class NotMriImageError extends Error {
  constructor(detail: string) {
    super(detail.startsWith('Not an MRI image') ? detail : 'Not an MRI image: this upload did not pass the MRI safety check.');
    this.name = 'NotMriImageError';
  }
}

export interface MlPrediction {
  predictedClass: TumorClass;
  probabilities: Record<TumorClass, number>;
  modelName: string;
  inferenceMs: number;
  gradCamImageUrl: string;
  gradCamTarget: TumorClass;
  segmentationAvailable: boolean;
  segmentationMaskImageUrl: string | null;
  segmentationWeights: string | null;
  segmentationThreshold: number;
}

interface MlPredictionResponse {
  predicted_class: string;
  probabilities: Record<string, number>;
  model_name: string;
  inference_ms: number;
  gradcam_png_base64: string;
  gradcam_target: string;
  segmentation_available: boolean;
  segmentation_mask_png_base64: string | null;
  segmentation_weights: string | null;
  segmentation_threshold: number;
}

interface MlHealthResponse {
  status: string;
  class_order: string[];
}

const apiBaseUrl = (import.meta.env.VITE_ML_API_URL || 'http://127.0.0.1:8000')
  .replace(/\/$/, '');

export async function checkMlApi(): Promise<boolean> {
  try {
    const response = await fetch(`${apiBaseUrl}/health`);
    if (!response.ok) return false;
    const result = (await response.json()) as MlHealthResponse;
    return (
      result.status === 'ready' &&
      result.class_order.join(',') === 'glioma,meningioma,notumor,pituitary'
    );
  } catch {
    return false;
  }
}

export async function predictMri(file: File): Promise<MlPrediction> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${apiBaseUrl}/predict`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    if (response.status === 422 || (body?.detail?.startsWith('Not an MRI image') ?? false)) {
      throw new NotMriImageError(body?.detail ?? 'Not an MRI image');
    }
    throw new Error(body?.detail || `ML service returned HTTP ${response.status}.`);
  }

  const result = (await response.json()) as MlPredictionResponse;
  const predictedClass = TUMOR_CLASSES.find(
    (tumorClass) => tumorClass === result.predicted_class
  );
  const gradCamTarget = TUMOR_CLASSES.find(
    (tumorClass) => tumorClass === result.gradcam_target
  );

  if (
    !predictedClass ||
    !gradCamTarget ||
    !result.probabilities ||
    !result.gradcam_png_base64
  ) {
    throw new Error('ML service returned an unsupported prediction response.');
  }

  const probabilities = Object.fromEntries(
    TUMOR_CLASSES.map((tumorClass) => {
      const value = Number(result.probabilities[tumorClass]);
      if (!Number.isFinite(value)) {
        throw new Error(`ML service omitted a valid ${tumorClass} probability.`);
      }
      return [tumorClass, value];
    })
  ) as Record<TumorClass, number>;

  return {
    predictedClass,
    probabilities,
    modelName: result.model_name || 'Notebook Keras model',
    inferenceMs: Number(result.inference_ms) || 0,
    gradCamImageUrl: `data:image/png;base64,${result.gradcam_png_base64}`,
    gradCamTarget,
    segmentationAvailable: Boolean(result.segmentation_available),
    segmentationMaskImageUrl: result.segmentation_mask_png_base64
      ? `data:image/png;base64,${result.segmentation_mask_png_base64}`
      : null,
    segmentationWeights: result.segmentation_weights ?? null,
    segmentationThreshold: Number(result.segmentation_threshold) || 0.5,
  };
}