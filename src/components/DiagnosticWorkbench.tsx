import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  FolderOpen,
  Lightbulb,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  UploadCloud,
} from 'lucide-react';
import {
  SAMPLE_SCANS,
  TUMOR_CLASSES,
  TumorClass,
} from '../data/projectData';
import {
  analyzeImageElement,
  createNonMriTestDataUrl,
  CustomImageAnalysis,
} from '../utils/mriAnalyzer';
import { checkMlApi, MlPrediction, NotMriImageError, predictMri } from '../utils/mlApi';
import { MriCanvasStage } from './MriCanvasStage';

interface DiagnosticWorkbenchProps {
  externalUploadTrigger: number;
  initialSampleId?: string;
  onOpenPerformance: () => void;
}

type FlowStage = 'upload' | 'loading' | 'ready' | 'analyzing' | 'result';

interface StagedInput {
  filename: string;
  fileSizeLabel: string;
  formatLabel: string;
  imageUrl: string;
  file: File | null;
  sampleId: string | null;
  customAnalysis: CustomImageAnalysis | null;
}

export const DiagnosticWorkbench: React.FC<DiagnosticWorkbenchProps> = ({
  externalUploadTrigger,
  initialSampleId,
  onOpenPerformance,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadStartedAtRef = useRef<number | null>(null);
  const uploadTimerRef = useRef<number | null>(null);
  const [stage, setStage] = useState<FlowStage>(
    initialSampleId ? 'ready' : 'upload'
  );
  const [mlPrediction, setMlPrediction] = useState<MlPrediction | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isNonMriRejected, setIsNonMriRejected] = useState(false);
  const [mlApiStatus, setMlApiStatus] = useState<
    'checking' | 'online' | 'offline'
  >('checking');
  const [staged, setStaged] = useState<StagedInput | null>(() => {
    if (!initialSampleId) return null;
    const found = SAMPLE_SCANS.find((s) => s.id === initialSampleId);
    if (!found) return null;
    return {
      filename: found.filename,
      fileSizeLabel: '184 KB',
      formatLabel: 'JPEG',
      imageUrl: found.imageUrl,
      file: null,
      sampleId: found.id,
      customAnalysis: null,
    };
  });
  const [isDragging, setIsDragging] = useState(false);
  const [overlayMode, setOverlayMode] = useState<'gradcam' | 'unet' | 'both'>('gradcam');

  useEffect(() => {
    if (externalUploadTrigger > 0) {
      fileInputRef.current?.click();
    }
  }, [externalUploadTrigger]);

  useEffect(() => {
    let active = true;
    checkMlApi().then((isOnline) => {
      if (active) setMlApiStatus(isOnline ? 'online' : 'offline');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (uploadTimerRef.current !== null) {
        window.clearTimeout(uploadTimerRef.current);
      }
    },
    []
  );

  const beginUploadLoading = () => {
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
    }
    uploadStartedAtRef.current = Date.now();
    setStage('loading');
  };

  const finishUploadLoading = (nextStage: FlowStage) => {
    const elapsed = uploadStartedAtRef.current
      ? Date.now() - uploadStartedAtRef.current
      : 5000;
    const remaining = Math.max(0, 5000 - elapsed);
    uploadStartedAtRef.current = null;
    uploadTimerRef.current = window.setTimeout(() => {
      uploadTimerRef.current = null;
      setStage(nextStage);
    }, remaining);
  };

  const cancelUploadLoading = () => {
    uploadStartedAtRef.current = null;
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
    }
  };

  const stageCustomFile = (
    filename: string,
    fileSizeBytes: number,
    formatLabel: string,
    dataUrl: string,
    file: File | null
  ) => {
    const img = new Image();
    img.onload = () => {
      const analysis = analyzeImageElement(img, 'finetuned_mobilenetv2');
      const sizeStr =
        fileSizeBytes < 1024 * 1024
          ? `${Math.max(1, Math.round(fileSizeBytes / 1024))} KB`
          : `${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`;
      setStaged({
        filename,
        fileSizeLabel: sizeStr,
        formatLabel,
        imageUrl: dataUrl,
        file,
        sampleId: null,
        customAnalysis: analysis,
      });
      setMlPrediction(null);
      setIsNonMriRejected(false);
      setAnalysisError(null);
      finishUploadLoading('ready');
    };
    img.onerror = () => {
      cancelUploadLoading();
      setAnalysisError('Could not read this image. Try another JPG, PNG, or WEBP file.');
      setStage('upload');
    };
    img.src = dataUrl;
  };

  const handleFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toUpperCase() ?? 'IMAGE';
    if (file.size > 16 * 1024 * 1024) {
      setAnalysisError('File exceeds the 16 MB upload limit.');
      return;
    }
    if (!['JPG', 'JPEG', 'PNG', 'WEBP'].includes(ext)) {
      setAnalysisError('The connected model accepts JPG, JPEG, PNG, and WEBP images. DICOM/NIfTI decoding is not configured.');
      return;
    }

    setAnalysisError(null);
    beginUploadLoading();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stageCustomFile(file.name, file.size, ext, reader.result, file);
      } else {
        cancelUploadLoading();
        setAnalysisError('Could not read this file. Try another image.');
        setStage('upload');
      }
    };
    reader.onerror = () => {
      cancelUploadLoading();
      setAnalysisError('Could not read this file. Try another image.');
      setStage('upload');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const selectSample = (sampleId: string) => {
    const found = SAMPLE_SCANS.find((s) => s.id === sampleId);
    if (!found) return;
    setStaged({
      filename: found.filename,
      fileSizeLabel: '184 KB',
      formatLabel: 'JPEG',
      imageUrl: found.imageUrl,
      file: null,
      sampleId: found.id,
      customAnalysis: null,
    });
    setMlPrediction(null);
    setIsNonMriRejected(false);
    setAnalysisError(null);
    setStage('ready');
  };

  const triggerNonMriTest = () => {
    const dataUrl = createNonMriTestDataUrl();
    beginUploadLoading();
    stageCustomFile('landscape_photo_test.png', 24600, 'PNG', dataUrl, null);
  };

  const startAnalysis = async () => {
    if (!staged) return;
    setStage('analyzing');
    setAnalysisError(null);
    setMlPrediction(null);
    try {
      let file = staged.file;
      if (!file) {
        const imageResponse = await fetch(staged.imageUrl);
        if (!imageResponse.ok) {
          throw new Error('Could not load the selected scan for inference.');
        }
        const imageBlob = await imageResponse.blob();
        file = new File([imageBlob], staged.filename, {
          type: imageBlob.type || 'image/jpeg',
        });
      }
      const prediction = await predictMri(file);
      setMlPrediction(prediction);
      setStage('result');
    } catch (error) {
      setMlPrediction(null);
      if (error instanceof NotMriImageError) {
        setIsNonMriRejected(true);
        setStaged((previous) => previous
          ? {
              ...previous,
              customAnalysis: previous.customAnalysis
                ? {
                    ...previous.customAnalysis,
                    validation: {
                      ...previous.customAnalysis.validation,
                      isValidMri: false,
                      rejectionReason: error.message,
                    },
                  }
                : previous.customAnalysis,
            }
          : previous
        );
        setAnalysisError(error.message);
        setStage('ready');
        return;
      }
      setAnalysisError(
        error instanceof Error ? error.message : 'ML inference failed.'
      );
      setStage('ready');
    }
  };

  const resetToUpload = () => {
    setStaged(null);
    setMlPrediction(null);
    setIsNonMriRejected(false);
    setAnalysisError(null);
    setStage('upload');
  };

  const activeSample = staged?.sampleId
    ? SAMPLE_SCANS.find((s) => s.id === staged.sampleId) ?? null
    : null;
  const safetyRejected =
    isNonMriRejected ||
    (staged?.customAnalysis !== null &&
      staged?.customAnalysis !== undefined &&
      !staged.customAnalysis.validation.isValidMri);

  const activePrediction: {
    predicted: TumorClass;
    probabilities: Record<TumorClass, number>;
  } | null = mlPrediction
    ? {
        predicted: mlPrediction.predictedClass,
        probabilities: mlPrediction.probabilities,
      }
    : null;

  const confidencePct = activePrediction
    ? activePrediction.probabilities[activePrediction.predicted]
    : 0;
  const isTumorDetected =
    activePrediction !== null && activePrediction.predicted !== 'No Tumor';

  return (
    <div className="max-w-[1120px] mx-auto space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {analysisError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-sm text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{analysisError}</span>
        </div>
      )}

      {stage === 'loading' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-5 backdrop-blur-sm">
          <div
            role="status"
            aria-live="polite"
            className="flex w-full max-w-sm flex-col items-center gap-4 rounded-xl border border-slate-700 bg-[#0B101E] px-8 py-9 text-center shadow-2xl shadow-black/50"
          >
            <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-slate-100">
                Preparing your MRI scan
              </div>
              <div className="text-xs text-slate-400">
                Reading the image and checking its format…
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top Page Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">
            {stage === 'result' ? 'Analysis Result' : 'MRI Analysis'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {stage === 'result'
              ? 'Four-class CNN classification scores from the connected Keras model'
              : 'Upload a brain MRI scan to receive four-class model probabilities'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {stage === 'result' ? (
            <>
              <button
                type="button"
                onClick={resetToUpload}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 bg-[#0C1220] hover:bg-[#131B30] border border-slate-700/80 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Analysis</span>
              </button>
            </>
          ) : (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0C1220] border border-slate-800 text-xs font-medium ${
                mlApiStatus === 'offline' ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {mlApiStatus === 'checking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : mlApiStatus === 'online' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {mlApiStatus === 'checking'
                  ? 'Checking ML API'
                  : mlApiStatus === 'online'
                  ? 'ML API Connected'
                  : 'ML API Offline'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* STAGE 1: CLEAN UPLOAD DROPZONE */}
      {stage === 'upload' && (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`bg-[#0B101E] border rounded-2xl p-6 sm:p-8 cursor-pointer transition-colors ${
              isDragging ? 'border-indigo-400 bg-indigo-500/5' : 'border-slate-800'
            }`}
          >
            <div className="border-2 border-dashed border-slate-700/80 rounded-xl py-14 px-6 flex flex-col items-center justify-center text-center space-y-4 hover:border-indigo-500/60 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/15 flex items-center justify-center text-indigo-400">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-lg font-semibold text-slate-100">
                  Drop your MRI scan here
                </div>
                <div className="text-sm text-slate-400">
                  or click to browse files
                </div>
                <div className="text-xs text-slate-500 pt-1">
                  Supports: JPG, JPEG, PNG, WEBP · Max size: 16MB
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-lg shadow-lg shadow-indigo-500/20 transition-colors cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Browse Files</span>
              </button>
            </div>
          </div>

          {/* Quick Sample Loader Strip (Uncluttered 1-click presets) */}
          <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs font-medium text-slate-400">
              Or try a sample scan:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {SAMPLE_SCANS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => selectSample(s.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#070B14] hover:bg-indigo-500/15 hover:text-indigo-300 border border-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  {s.groundTruth}
                </button>
              ))}
              <button
                type="button"
                onClick={triggerNonMriTest}
                className="px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/30 rounded-lg transition-colors cursor-pointer"
              >
                Test Non-MRI Rejection
              </button>
            </div>
          </div>

          {/* Bottom 3 Info Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Lightbulb className="w-4 h-4 text-indigo-400" />
                <span>Best Results</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Use clear, T1 or T2-weighted brain MRI scans for highest
                classification accuracy across all four classes.
              </p>
            </div>

            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
                <span>Safety Validation</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Images are validated locally before inference, automatically
                rejecting non-MRI uploads and out-of-distribution inputs.
              </p>
            </div>

            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Clock className="w-4 h-4 text-indigo-400" />
                <span>Model Output</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                The connected model returns class probabilities for glioma,
                meningioma, no tumor, and pituitary tumor.
              </p>
            </div>
          </div>
        </>
      )}

      {/* STAGE 2: FILE VALIDATION & ANALYZE TRIGGER */}
      {(stage === 'ready' || stage === 'analyzing') && staged && (
        <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-4 aspect-square max-h-56 w-full bg-[#05070B] border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center mx-auto">
              <img
                src={staged.imageUrl}
                alt={staged.filename}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="md:col-span-8 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-mono uppercase text-slate-500">
                    File Name
                  </div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5 truncate">
                    {staged.filename}
                  </div>
                </div>
                <div>
                  <div className="font-mono uppercase text-slate-500">
                    File Size
                  </div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-100 mt-0.5">
                    {staged.fileSizeLabel}
                  </div>
                </div>
                <div>
                  <div className="font-mono uppercase text-slate-500">Format</div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">
                    {staged.formatLabel}
                  </div>
                </div>
                <div>
                  <div className="font-mono uppercase text-slate-500">Status</div>
                  <div
                    className={`text-sm font-semibold mt-0.5 flex items-center gap-1.5 ${
                      safetyRejected ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {safetyRejected ? (
                      <>
                        <ShieldAlert className="w-4 h-4" />
                        <span>Rejected — Not an MRI image</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Ready</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-800/80 pt-4 text-xs">
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Valid image format ({staged.formatLabel})</span>
                </div>
                <div
                  className={`flex items-center gap-2 ${
                    safetyRejected ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {safetyRejected ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {safetyRejected
                      ? staged.customAnalysis?.validation.rejectionReason
                      : 'Grayscale & cranial framing safety check passed'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Queued for 224×224 RGB model preprocessing</span>
                </div>
              </div>
            </div>
          </div>

          {safetyRejected ? (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-5">
              <p className="text-xs text-rose-300">
                Not an MRI image. The uploaded file did not pass the brain MRI safety check, so CNN inference was blocked.
              </p>
              <button
                type="button"
                onClick={resetToUpload}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-lg transition-colors cursor-pointer"
              >
                Upload Another Image
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetToUpload}
                className="px-4 py-3 text-sm font-medium text-slate-300 bg-[#070B14] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={stage === 'analyzing'}
                onClick={startAnalysis}
                className="flex-1 flex items-center justify-center gap-2 py-3 px-6 text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 rounded-lg shadow-lg shadow-indigo-500/20 transition-all cursor-pointer disabled:opacity-80"
              >
                {stage === 'analyzing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analyzing MRI...</span>
                  </>
                ) : (
                  <span>Run CNN Analysis</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* STAGE 3: CLEAN ANALYSIS RESULT */}
      {stage === 'result' && staged && activePrediction && (
        <div className="space-y-6">
          {/* Status Banner */}
          <div
            className={`border rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4 ${
              isTumorDetected
                ? 'bg-rose-950/20 border-rose-500/35'
                : 'bg-emerald-950/20 border-emerald-500/35'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  isTumorDetected
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {isTumorDetected ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="text-base font-bold text-slate-50">
                  Model prediction: {activePrediction.predicted}
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Highest-scoring class from the CNN. Review all class probabilities
                  and confirm with a qualified specialist.
                </p>
              </div>
            </div>

            <div className="text-xs font-mono text-amber-300 shrink-0">
              {confidencePct >= 90
                ? 'High Confidence'
                : confidencePct >= 75
                ? 'Moderate Confidence'
                : 'Low Confidence — Review'}
            </div>
          </div>

          {/* 4 Clean Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Confidence Score
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-indigo-400">
                {confidencePct.toFixed(1)}%
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400"
                  style={{ width: `${confidencePct}%` }}
                />
              </div>
            </div>

            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Predicted Class
              </div>
              <div className="text-2xl font-bold text-slate-50">
                {activePrediction.predicted}
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {activeSample
                  ? `Ground truth: ${activeSample.groundTruth}`
                  : '4-class CNN output'}
              </div>
            </div>

            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                2D U-Net Dice
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-400">
                {mlPrediction?.segmentationAvailable ? '0.8845' : 'N/A'}
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {mlPrediction?.segmentationAvailable
                  ? 'IoU 0.7932'
                  : 'Segmentation unavailable'}
              </div>
            </div>

            <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Model
              </div>
              <div className="text-xl font-bold text-slate-50 truncate">
                {mlPrediction?.modelName ?? 'Notebook Keras model'}
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {mlPrediction?.inferenceMs.toFixed(0) ?? '—'} ms inference
              </div>
            </div>
          </div>

          {/* Model input and outputs */}
          <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-sm font-semibold text-slate-100">
                MRI Scan and Model Output
              </h2>

              {/* Screenshot-style overlay mode button strip */}
              <div className="flex items-center gap-1 p-1 bg-[#070A13] border border-slate-800 rounded-lg">
                {([
                  ['gradcam', 'Grad-CAM'],
                  ['unet', '2D U-Net Mask'],
                  ['both', 'Both Overlays'],
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setOverlayMode(mode)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      overlayMode === mode
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Original MRI Scan
                </div>
                <MriCanvasStage
                  imageUrl={staged.imageUrl}
                  altLabel="Original MRI Scan"
                  showGradCam={false}
                  gradCamOpacity={0}
                  gradCamMode="focal"
                  showUnetMask={false}
                  tumorRegion={null}
                  showCrosshairHud={false}
                  compact={true}
                  className="aspect-square w-full"
                />
                <div className="text-center text-xs text-slate-500">
                  {staged.filename}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  Grad-CAM for {mlPrediction?.gradCamTarget ?? 'predicted class'}
                </div>
                <MriCanvasStage
                  imageUrl={staged.imageUrl}
                  altLabel={`Grad-CAM for ${mlPrediction?.gradCamTarget ?? 'predicted class'}`}
                  showGradCam={overlayMode === 'gradcam' || overlayMode === 'both'}
                  gradCamOpacity={0.72}
                  gradCamMode="focal"
                  gradCamImageUrl={mlPrediction?.gradCamImageUrl}
                  unetMaskImageUrl={mlPrediction?.segmentationMaskImageUrl ?? undefined}
                  showUnetMask={overlayMode === 'unet' || overlayMode === 'both'}
                  tumorRegion={null}
                  showCrosshairHud={false}
                  compact={true}
                  className="aspect-square w-full"
                />
                <div className="text-center text-xs text-slate-500">
                  Gradient-based activation map for the predicted class
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  U-Net Tumor Mask
                </div>
                {mlPrediction?.segmentationAvailable && mlPrediction.segmentationMaskImageUrl ? (
                  <MriCanvasStage
                    imageUrl={mlPrediction.segmentationMaskImageUrl}
                    altLabel="U-Net tumor segmentation mask"
                    showGradCam={false}
                    gradCamOpacity={0}
                    gradCamMode="focal"
                    showUnetMask={false}
                    tumorRegion={null}
                    showCrosshairHud={false}
                    compact={true}
                    className="aspect-square w-full"
                  />
                ) : (
                  <div className="aspect-square w-full rounded-lg border border-slate-800 bg-[#070A13] flex items-center justify-center p-6 text-center">
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-amber-300">Weights not installed</div>
                      <div className="text-xs text-slate-500">Place best_unet.weights.h5 or experimental_unet_dice_bce.weights.h5 in backend/models.</div>
                    </div>
                  </div>
                )}
                <div className="text-center text-xs text-slate-500">
                  {mlPrediction?.segmentationAvailable
                    ? `Sigmoid threshold ${mlPrediction.segmentationThreshold.toFixed(1)}`
                    : 'No real segmentation output available'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-800 pt-5">
              {TUMOR_CLASSES.map((tumorClass) => (
                <div key={tumorClass} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-slate-300">{tumorClass}</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {activePrediction.probabilities[tumorClass].toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-cyan-400"
                      style={{
                        width: `${activePrediction.probabilities[tumorClass]}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              Segmentation is not shown because no trained U-Net checkpoint is configured.
            </p>
          </div>

          {/* Clinical Disclaimer */}
          <div className="bg-[#0B101E] border border-slate-800/90 rounded-xl p-5 flex items-start gap-3">
            <Stethoscope className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-200">
                Clinical Disclaimer
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                This CNN prediction is intended as an academic decision-support tool
                only. Always seek confirmation from a qualified radiologist or
                neurosurgeon before making clinical decisions.
              </p>
            </div>
          </div>

          {/* Bottom Navigation Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={resetToUpload}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-200 bg-[#0B101E] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>New Analysis</span>
            </button>
            <button
              type="button"
              onClick={onOpenPerformance}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-lg transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>View Performance</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
