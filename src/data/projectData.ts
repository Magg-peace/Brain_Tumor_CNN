export type TumorClass = 'Glioma' | 'Meningioma' | 'Pituitary' | 'No Tumor';

export type ModelId =
  | 'finetuned_mobilenetv2'
  | 'mobilenetv2'
  | 'efficientnetb0'
  | 'custom_cnn';

export interface ModelSpec {
  id: ModelId;
  name: string;
  shortName: string;
  testAccuracy: number;
  macroF1: number;
  correctCount: number;
  totalCount: number;
  architectureNote: string;
  confusionMatrix: number[][]; // [Actual][Predicted] in order: Glioma, Meningioma, No Tumor, Pituitary
  classF1: Record<TumorClass, number>;
}

export interface SampleScan {
  id: string;
  filename: string;
  label: string;
  plane: 'Axial T1+C' | 'Sagittal T1+C' | 'Axial T1';
  patientCode: string;
  groundTruth: TumorClass;
  imageUrl: string;
  isNonMriTest?: boolean;
  // Normalized tumor center & radii (0-1) for Grad-CAM / U-Net overlays
  tumorRegion: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    angleDeg: number;
    irregularity: number;
  } | null;
  // Per-model prediction behavior grounded in presentation findings
  predictions: Record<
    ModelId,
    {
      predicted: TumorClass;
      probabilities: Record<TumorClass, number>;
      entropy: number;
      oodDistance: number;
      gradCamMode: 'focal' | 'border_artifact' | 'diffuse' | 'healthy_symmetry';
      diceEstimate: number | null;
      iouEstimate: number | null;
    }
  >;
  clinicalNote: string;
}

export const TUMOR_CLASSES: TumorClass[] = [
  'Glioma',
  'Meningioma',
  'No Tumor',
  'Pituitary',
];

export const MODEL_SPECS: Record<ModelId, ModelSpec> = {
  finetuned_mobilenetv2: {
    id: 'finetuned_mobilenetv2',
    name: 'Fine-tuned MobileNetV2',
    shortName: 'MobileNetV2 (FT)',
    testAccuracy: 95.91,
    macroF1: 95.86,
    correctCount: 1291,
    totalCount: 1346,
    architectureNote:
      'Transfer learning with unblocked upper layers, early stopping, checkpointing, and fixed seed 42.',
    confusionMatrix: [
      [305, 19, 0, 0],
      [11, 306, 4, 6],
      [0, 6, 340, 1],
      [2, 6, 0, 340],
    ],
    classF1: {
      Glioma: 95.02,
      Meningioma: 92.17,
      'No Tumor': 98.41,
      Pituitary: 97.84,
    },
  },
  mobilenetv2: {
    id: 'mobilenetv2',
    name: 'MobileNetV2 Baseline',
    shortName: 'MobileNetV2',
    testAccuracy: 95.25,
    macroF1: 95.18,
    correctCount: 1282,
    totalCount: 1346,
    architectureNote:
      'Frozen ImageNet backbone with custom classification head and tf.data prefetch pipeline.',
    confusionMatrix: [
      [304, 19, 0, 1],
      [20, 296, 4, 7],
      [0, 6, 341, 0],
      [2, 5, 0, 341],
    ],
    classF1: {
      Glioma: 93.54,
      Meningioma: 90.66,
      'No Tumor': 98.55,
      Pituitary: 97.99,
    },
  },
  efficientnetb0: {
    id: 'efficientnetb0',
    name: 'EfficientNetB0',
    shortName: 'EfficientNetB0',
    testAccuracy: 94.8,
    macroF1: 94.71,
    correctCount: 1276,
    totalCount: 1346,
    architectureNote:
      'Compound-scaled backbone evaluated under identical 4-class splits and preprocessing.',
    confusionMatrix: [
      [299, 23, 0, 2],
      [17, 299, 2, 9],
      [2, 12, 333, 0],
      [0, 3, 0, 345],
    ],
    classF1: {
      Glioma: 93.15,
      Meningioma: 90.06,
      'No Tumor': 97.65,
      Pituitary: 97.73,
    },
  },
  custom_cnn: {
    id: 'custom_cnn',
    name: 'Custom 4-Class CNN',
    shortName: 'Custom CNN',
    testAccuracy: 74.22,
    macroF1: 73.18,
    correctCount: 999,
    totalCount: 1346,
    architectureNote:
      'From-scratch convolutional baseline (Week 8) showing higher meningioma-glioma confusion.',
    confusionMatrix: [
      [216, 60, 18, 30],
      [49, 167, 55, 56],
      [3, 14, 317, 13],
      [18, 20, 11, 299],
    ],
    classF1: {
      Glioma: 71.0,
      Meningioma: 57.0,
      'No Tumor': 85.0,
      Pituitary: 80.0,
    },
  },
};

export const SAMPLE_SCANS: SampleScan[] = [
  {
    id: 'glioma-001',
    filename: 'glioma_00418.jpg',
    label: 'Glioma — Right Hemisphere',
    plane: 'Axial T1+C',
    patientCode: 'PT-FIG-0418',
    groundTruth: 'Glioma',
    imageUrl: '/src/assets/images/mri_glioma_axial_1795158709362.jpg',
    tumorRegion: {
      cx: 0.31,
      cy: 0.47,
      rx: 0.115,
      ry: 0.13,
      angleDeg: -18,
      irregularity: 0.24,
    },
    predictions: {
      finetuned_mobilenetv2: {
        predicted: 'Glioma',
        probabilities: { Glioma: 96.4, Meningioma: 2.9, 'No Tumor': 0.2, Pituitary: 0.5 },
        entropy: 0.18,
        oodDistance: 0.14,
        gradCamMode: 'focal',
        diceEstimate: 0.618,
        iouEstimate: 0.492,
      },
      mobilenetv2: {
        predicted: 'Glioma',
        probabilities: { Glioma: 91.8, Meningioma: 6.7, 'No Tumor': 0.4, Pituitary: 1.1 },
        entropy: 0.34,
        oodDistance: 0.18,
        gradCamMode: 'focal',
        diceEstimate: 0.618,
        iouEstimate: 0.492,
      },
      efficientnetb0: {
        predicted: 'Glioma',
        probabilities: { Glioma: 88.5, Meningioma: 9.8, 'No Tumor': 0.5, Pituitary: 1.2 },
        entropy: 0.42,
        oodDistance: 0.21,
        gradCamMode: 'border_artifact',
        diceEstimate: 0.618,
        iouEstimate: 0.492,
      },
      custom_cnn: {
        predicted: 'Meningioma',
        probabilities: { Glioma: 39.2, Meningioma: 49.6, 'No Tumor': 4.1, Pituitary: 7.1 },
        entropy: 1.04,
        oodDistance: 0.38,
        gradCamMode: 'diffuse',
        diceEstimate: 0.618,
        iouEstimate: 0.492,
      },
    },
    clinicalNote:
      'Heterogeneous intra-axial enhancing mass with peritumoral edema. 2D U-Net glioma segmentation remains more challenging than well-circumscribed meningioma.',
  },
  {
    id: 'meningioma-001',
    filename: 'meningioma_00241.jpg',
    label: 'Meningioma — Left Convexity',
    plane: 'Axial T1+C',
    patientCode: 'PT-FIG-0241',
    groundTruth: 'Meningioma',
    imageUrl: '/src/assets/images/mri_meningioma_axial_1795158708369.jpg',
    tumorRegion: {
      cx: 0.265,
      cy: 0.415,
      rx: 0.068,
      ry: 0.075,
      angleDeg: 10,
      irregularity: 0.07,
    },
    predictions: {
      finetuned_mobilenetv2: {
        predicted: 'Meningioma',
        probabilities: { Glioma: 5.4, Meningioma: 92.8, 'No Tumor': 0.6, Pituitary: 1.2 },
        entropy: 0.31,
        oodDistance: 0.16,
        gradCamMode: 'focal',
        diceEstimate: 0.742,
        iouEstimate: 0.619,
      },
      mobilenetv2: {
        predicted: 'Meningioma',
        probabilities: { Glioma: 11.2, Meningioma: 85.4, 'No Tumor': 1.1, Pituitary: 2.3 },
        entropy: 0.51,
        oodDistance: 0.22,
        gradCamMode: 'focal',
        diceEstimate: 0.742,
        iouEstimate: 0.619,
      },
      efficientnetb0: {
        predicted: 'Meningioma',
        probabilities: { Glioma: 14.9, Meningioma: 81.6, 'No Tumor': 1.2, Pituitary: 2.3 },
        entropy: 0.59,
        oodDistance: 0.24,
        gradCamMode: 'border_artifact',
        diceEstimate: 0.742,
        iouEstimate: 0.619,
      },
      custom_cnn: {
        predicted: 'Glioma',
        probabilities: { Glioma: 52.4, Meningioma: 36.8, 'No Tumor': 5.3, Pituitary: 5.5 },
        entropy: 1.07,
        oodDistance: 0.41,
        gradCamMode: 'diffuse',
        diceEstimate: 0.742,
        iouEstimate: 0.619,
      },
    },
    clinicalNote:
      'Well-circumscribed dural-based extra-axial mass. Meningioma exhibits the highest inter-class confusion with glioma (F1 92.17%), while baseline U-Net segments its crisp borders more reliably.',
  },
  {
    id: 'pituitary-001',
    filename: 'pituitary_00109.jpg',
    label: 'Pituitary — Sella Turcica',
    plane: 'Sagittal T1+C',
    patientCode: 'PT-FIG-0109',
    groundTruth: 'Pituitary',
    imageUrl: '/src/assets/images/mri_pituitary_sagittal_1795158709115.jpg',
    tumorRegion: {
      cx: 0.435,
      cy: 0.538,
      rx: 0.052,
      ry: 0.048,
      angleDeg: -12,
      irregularity: 0.09,
    },
    predictions: {
      finetuned_mobilenetv2: {
        predicted: 'Pituitary',
        probabilities: { Glioma: 0.9, Meningioma: 1.2, 'No Tumor': 0.1, Pituitary: 97.8 },
        entropy: 0.12,
        oodDistance: 0.11,
        gradCamMode: 'focal',
        diceEstimate: 0.688,
        iouEstimate: 0.556,
      },
      mobilenetv2: {
        predicted: 'Pituitary',
        probabilities: { Glioma: 1.4, Meningioma: 1.9, 'No Tumor': 0.2, Pituitary: 96.5 },
        entropy: 0.17,
        oodDistance: 0.14,
        gradCamMode: 'focal',
        diceEstimate: 0.688,
        iouEstimate: 0.556,
      },
      efficientnetb0: {
        predicted: 'Pituitary',
        probabilities: { Glioma: 1.8, Meningioma: 2.1, 'No Tumor': 0.2, Pituitary: 95.9 },
        entropy: 0.19,
        oodDistance: 0.15,
        gradCamMode: 'focal',
        diceEstimate: 0.688,
        iouEstimate: 0.556,
      },
      custom_cnn: {
        predicted: 'Pituitary',
        probabilities: { Glioma: 9.2, Meningioma: 8.6, 'No Tumor': 2.1, Pituitary: 80.1 },
        entropy: 0.69,
        oodDistance: 0.29,
        gradCamMode: 'diffuse',
        diceEstimate: 0.688,
        iouEstimate: 0.556,
      },
    },
    clinicalNote:
      'Midline sellar/suprasellar mass. Strong sagittal anatomical landmarks yield 97.84% F1 on Fine-tuned MobileNetV2.',
  },
  {
    id: 'notumor-001',
    filename: 'notumor_00892.jpg',
    label: 'No Tumor — Normal Axial',
    plane: 'Axial T1',
    patientCode: 'PT-CTL-0892',
    groundTruth: 'No Tumor',
    imageUrl: '/src/assets/images/mri_healthy_axial_1795158709559.jpg',
    tumorRegion: null,
    predictions: {
      finetuned_mobilenetv2: {
        predicted: 'No Tumor',
        probabilities: { Glioma: 0.2, Meningioma: 0.8, 'No Tumor': 98.7, Pituitary: 0.3 },
        entropy: 0.08,
        oodDistance: 0.09,
        gradCamMode: 'healthy_symmetry',
        diceEstimate: null,
        iouEstimate: null,
      },
      mobilenetv2: {
        predicted: 'No Tumor',
        probabilities: { Glioma: 0.3, Meningioma: 1.1, 'No Tumor': 98.2, Pituitary: 0.4 },
        entropy: 0.11,
        oodDistance: 0.11,
        gradCamMode: 'healthy_symmetry',
        diceEstimate: null,
        iouEstimate: null,
      },
      efficientnetb0: {
        predicted: 'No Tumor',
        probabilities: { Glioma: 0.5, Meningioma: 1.8, 'No Tumor': 97.1, Pituitary: 0.6 },
        entropy: 0.16,
        oodDistance: 0.13,
        gradCamMode: 'healthy_symmetry',
        diceEstimate: null,
        iouEstimate: null,
      },
      custom_cnn: {
        predicted: 'No Tumor',
        probabilities: { Glioma: 3.1, Meningioma: 6.8, 'No Tumor': 86.4, Pituitary: 3.7 },
        entropy: 0.54,
        oodDistance: 0.26,
        gradCamMode: 'border_artifact',
        diceEstimate: null,
        iouEstimate: null,
      },
    },
    clinicalNote:
      'Symmetric cerebral parenchyma and normal ventricular geometry. Fine-tuned MobileNetV2 reaches 98.41% F1 on No Tumor scans.',
  },
];

// Epoch 1-15 training & validation accuracy curves digitized from Slide 9
export const EPOCH_CURVES = [
  { epoch: 1, mobilenetTrain: 78.2, mobilenetVal: 89.2, effTrain: 79.4, effVal: 88.6, ftTrain: 98.7, ftVal: 99.1 },
  { epoch: 2, mobilenetTrain: 87.6, mobilenetVal: 90.2, effTrain: 88.8, effVal: 90.1, ftTrain: 99.3, ftVal: 99.2 },
  { epoch: 3, mobilenetTrain: 90.3, mobilenetVal: 91.1, effTrain: 90.5, effVal: 90.9, ftTrain: 99.2, ftVal: 99.4 },
  { epoch: 4, mobilenetTrain: 92.8, mobilenetVal: 91.6, effTrain: 91.2, effVal: 93.2, ftTrain: 99.1, ftVal: 99.0 },
  { epoch: 5, mobilenetTrain: 93.7, mobilenetVal: 92.4, effTrain: 92.6, effVal: 91.9, ftTrain: 99.1, ftVal: 99.2 },
  { epoch: 6, mobilenetTrain: 95.3, mobilenetVal: 93.2, effTrain: 93.8, effVal: 93.7, ftTrain: 99.4, ftVal: 99.3 },
  { epoch: 7, mobilenetTrain: 95.8, mobilenetVal: 93.3, effTrain: 93.6, effVal: 93.0, ftTrain: 99.4, ftVal: 99.6 },
  { epoch: 8, mobilenetTrain: 96.4, mobilenetVal: 94.1, effTrain: 94.4, effVal: 93.8, ftTrain: 99.5, ftVal: 99.5 },
  { epoch: 9, mobilenetTrain: 96.9, mobilenetVal: 94.7, effTrain: 94.7, effVal: 94.4, ftTrain: null, ftVal: null },
  { epoch: 10, mobilenetTrain: 97.6, mobilenetVal: 94.8, effTrain: 95.6, effVal: 94.6, ftTrain: null, ftVal: null },
  { epoch: 11, mobilenetTrain: 98.1, mobilenetVal: 95.4, effTrain: 95.7, effVal: 94.2, ftTrain: null, ftVal: null },
  { epoch: 12, mobilenetTrain: 98.4, mobilenetVal: 95.1, effTrain: 96.2, effVal: 93.9, ftTrain: null, ftVal: null },
  { epoch: 13, mobilenetTrain: 98.7, mobilenetVal: 95.3, effTrain: 96.5, effVal: 94.5, ftTrain: null, ftVal: null },
  { epoch: 14, mobilenetTrain: 98.8, mobilenetVal: 95.6, effTrain: 96.8, effVal: 94.2, ftTrain: null, ftVal: null },
  { epoch: 15, mobilenetTrain: 99.1, mobilenetVal: 95.4, effTrain: 97.1, effVal: 95.1, ftTrain: null, ftVal: null },
];

export const MISCLASSIFICATION_CASES = [
  {
    id: 'mc-1',
    filename: 'glioma_00025.jpg',
    actual: 'Glioma' as TumorClass,
    predicted: 'Meningioma' as TumorClass,
    confidence: 91.14,
    imageUrl: '/src/assets/images/mri_glioma_axial_1795158709362.jpg',
    reason: 'Peripheral cortical proximity resembled dural attachment on axial slice.',
  },
  {
    id: 'mc-2',
    filename: 'glioma_00219.jpg',
    actual: 'Glioma' as TumorClass,
    predicted: 'Meningioma' as TumorClass,
    confidence: 98.55,
    imageUrl: '/src/assets/images/mri_glioma_axial_1795158709362.jpg',
    reason: 'Well-demarcated contrast ring mimicked meningioma boundary profile.',
  },
  {
    id: 'mc-3',
    filename: 'meningioma_00066.jpg',
    actual: 'Meningioma' as TumorClass,
    predicted: 'Glioma' as TumorClass,
    confidence: 96.84,
    imageUrl: '/src/assets/images/mri_meningioma_axial_1795158708369.jpg',
    reason: 'Sagittal slice edema pattern caused inter-class feature overlap with high-grade glioma.',
  },
  {
    id: 'mc-4',
    filename: 'meningioma_00152.jpg',
    actual: 'Meningioma' as TumorClass,
    predicted: 'No Tumor' as TumorClass,
    confidence: 80.2,
    imageUrl: '/src/assets/images/mri_meningioma_axial_1795158708369.jpg',
    reason: 'Isointense lesion contrast blended into adjacent gray matter signal.',
  },
  {
    id: 'mc-5',
    filename: 'pituitary_00217.jpg',
    actual: 'Pituitary' as TumorClass,
    predicted: 'Glioma' as TumorClass,
    confidence: 63.03,
    imageUrl: '/src/assets/images/mri_pituitary_sagittal_1795158709115.jpg',
    reason: 'Suprasellar extension produced low-confidence ambiguity (63.03%).',
  },
  {
    id: 'mc-6',
    filename: 'pituitary_00250.jpg',
    actual: 'Pituitary' as TumorClass,
    predicted: 'Meningioma' as TumorClass,
    confidence: 78.82,
    imageUrl: '/src/assets/images/mri_pituitary_sagittal_1795158709115.jpg',
    reason: 'Dural tail appearance near sphenoid ridge overlapped with meningioma.',
  },
];

export const SEGMENTATION_BENCHMARKS = {
  baselineTest: { dice: 0.6647, iou: 0.5482 },
  baselineVal: { dice: 0.6952, iou: 0.5957 },
  experimentalVal: { dice: 0.6933, iou: 0.6076 },
  exploratoryExternal: { accuracy: 48.28, sampleSize: 435 },
  patientSplitCounts: { train: 2150, validation: 494, test: 420 },
  patientLevel3ClassClassification: 62.86,
};

export const LITERATURE_SURVEY = [
  {
    paper: 'Cheng et al., 2015, PLOS ONE',
    approach: 'Handcrafted features (histogram, GLCM, BoW) + SVM on Figshare CE-MRI',
    strength: 'Public dataset: 3,064 slices, 233 patients; 91.28% accuracy',
    limitation: 'Classical features; 3 classes, no No-Tumor class',
  },
  {
    paper: 'Abiwinanda et al., 2019, WCMPBE',
    approach: 'CNN from scratch, 3 tumor types (Figshare)',
    strength: 'Simple CNN baseline; 84.19% validation accuracy',
    limitation: 'Simple architecture; below later transfer-learning results',
  },
  {
    paper: 'Badža & Barjaktarović, 2020, Applied Sciences',
    approach: 'Custom CNN, record-wise and subject-wise 10-fold CV',
    strength: '96.56% record-wise; tests patient-level generalization',
    limitation: 'Subject-wise only 88.48%; slice-level splits overestimate',
  },
  {
    paper: 'Deepak & Ameer, 2019, Comput. Biol. Med.',
    approach: 'Pretrained GoogLeNet features + SVM / kNN',
    strength: 'About 98% mean accuracy; patient-level 5-fold CV',
    limitation: '3 classes, Figshare only; no independent 4-class data',
  },
  {
    paper: 'Swati et al., 2019, CMIG',
    approach: 'VGG19 transfer learning, block-wise fine-tuning',
    strength: '94.82% average accuracy (5-fold CV)',
    limitation: '3-class benchmark; no external validation',
  },
  {
    paper: 'Ullah et al., 2023, PLOS ONE (TumorDetNet)',
    approach: 'Unified detection + classification on several public datasets',
    strength: '99.27% (Kaggle), 98.47% (Figshare)',
    limitation: 'About 22 h training; image-level Figshare split',
  },
  {
    paper: 'Bukaita & Vadde, 2025, Med. Res. Archives',
    approach: 'Custom CNN vs ResNet18 transfer learning, 4-class Kaggle',
    strength: 'ResNet18 99.54% vs custom CNN 97.84%',
    limitation: 'Single dataset, image-level split; no external validation',
  },
];

export const TEST_MATRIX = [
  {
    id: 'T1',
    category: 'Functional',
    input: 'Valid MRI, one of 4 classes',
    expected: 'Predicted tumor class',
    actual: '1,291 / 1,346 correct (95.91%)',
    result: 'Pass',
  },
  {
    id: 'T2',
    category: 'Boundary',
    input: 'Very small or very large MRI',
    expected: 'Resized and processed, or rejected',
    actual: 'Resized to 224x224 and processed',
    result: 'Pass',
  },
  {
    id: 'T3',
    category: 'Negative',
    input: 'Non-MRI image',
    expected: 'Rejected with clear error',
    actual: 'Clear safety gate error shown',
    result: 'Pass',
  },
  {
    id: 'T4',
    category: 'Segmentation',
    input: 'MRI with ground-truth mask',
    expected: 'Mask; Dice and IoU',
    actual: 'Dice 0.6647, IoU 0.5482',
    result: 'Pass',
  },
];

export const ROADMAP_ITEMS = [
  {
    phase: 'Phase 1 (70% Complete)',
    week: 'Week 8',
    title: 'Core CNN Implementation',
    detail: 'Custom four-class CNN baseline (74.22%); MRI preprocessing and training-only augmentation.',
    status: 'Completed',
  },
  {
    phase: 'Phase 1',
    week: 'Week 10',
    title: 'Transfer Learning & First Grad-CAM',
    detail: 'MobileNetV2 and EfficientNetB0 training; overfitting analysis; patient-level 3-class split prepared.',
    status: 'Completed',
  },
  {
    phase: 'Phase 1',
    week: 'Week 14',
    title: 'Consolidation & 2D U-Net Baseline',
    detail: 'Four-model comparison (Fine-tuned MobileNetV2: 95.91%); 92 Grad-CAM overlays across 4 models; near-duplicate audit.',
    status: 'Completed',
  },
  {
    phase: 'Phase 2 (Remaining 30%)',
    week: 'Weeks 15–16',
    title: 'External Validation & Meningioma Analysis',
    detail: 'Independent 4-class evaluation, meningioma confusion ablation, and refined glioma segmentation.',
    status: 'In Progress',
  },
  {
    phase: 'Phase 2',
    week: 'Weeks 17–18',
    title: 'Unified Application & Pipeline Integration',
    detail: 'Validate -> Classify -> Grad-CAM -> Segment -> Show Together in an interactive diagnostic UI.',
    status: 'Prototype Ready',
  },
  {
    phase: 'Phase 2',
    week: 'Weeks 19–20',
    title: 'DICOM / NIfTI 3D Viewer & Safety Calibration',
    detail: 'Slice navigation, 3D tumor reconstruction, probability calibration, OOD detection, and viva verification.',
    status: 'Prototype Ready',
  },
];

export const TEAM_MEMBERS = [
  {
    name: 'Meghana S',
    id: 'R23EF137',
    role: 'Dataset collection, requirements, Custom CNN, MobileNetV2 & EfficientNetB0 fine-tuning, model comparison',
  },
  {
    name: 'Sharmily H',
    id: 'REVA CSE',
    role: 'Dataset reliability analysis, near-duplicate audit, and split integrity checks',
  },
  {
    name: 'Ramya V K',
    id: 'REVA CSE',
    role: 'Grad-CAM explainability overlays across 4 architectures and literature survey',
  },
  {
    name: 'Sai Tarun Tej S & Kavya Arora',
    id: 'REVA CSE',
    role: '2D U-Net tumor localization, segmentation evaluation (Dice/IoU), and mask alignment checks',
  },
];
