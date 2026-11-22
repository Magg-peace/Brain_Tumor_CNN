import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Microscope,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import { MODEL_SPECS, SAMPLE_SCANS } from '../data/projectData';

export type WorkspaceTarget = 'workbench' | 'segmentation3d' | 'performance';

interface LandingPageProps {
  onNavigateWorkspace: (target: WorkspaceTarget, sampleId?: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigateWorkspace,
}) => {
  const [previewIdx, setPreviewIdx] = useState<number>(0);
  const previewScan = SAMPLE_SCANS[previewIdx] ?? SAMPLE_SCANS[0];
  const previewPred = previewScan.predictions.finetuned_mobilenetv2;
  const previewConfidence = previewPred.probabilities[previewPred.predicted];

  return (
    <div className="relative overflow-hidden">
      {/* HERO SECTION — Airy, Uncrowded Layout */}
      <section className="relative bg-neuro-grid border-b border-slate-800/60">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-[600px] h-[600px] rounded-full bg-indigo-600/12 blur-[130px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-1/4 w-[380px] h-[380px] rounded-full bg-cyan-500/10 blur-[120px]"
        />

        <div className="max-w-[1320px] mx-auto px-6 lg:px-10 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column */}
            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-5">
                <h1 className="text-[clamp(2.75rem,5vw,4.35rem)] font-bold leading-[1.03] tracking-tight text-slate-50 [text-wrap:balance]">
                  CNN-Powered
                  <br />
                  <span className="bg-gradient-to-r from-indigo-400 via-sky-400 to-cyan-400 bg-clip-text text-transparent">
                    Brain Tumor
                  </span>
                  <br />
                  Detection
                  <br />
                  System
                </h1>

                <p className="text-base sm:text-[17px] text-slate-300/90 max-w-lg leading-relaxed">
                  MRI classification using the notebook's fine-tuned MobileNetV2.
                  Review probabilities for four tumor categories alongside the original scan.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigateWorkspace('workbench')}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 rounded-lg shadow-lg shadow-indigo-500/20 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Microscope className="w-4 h-4" />
                  <span>Start Analysis</span>
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-medium text-slate-200 bg-[#0D1322] hover:bg-[#131B30] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <PlayCircle className="w-4 h-4 text-slate-300" />
                  <span>See How It Works</span>
                </a>
              </div>

              {/* Clean 4-Metric Strip */}
              <div className="bg-[#0B101D]/90 border border-slate-800/90 rounded-xl px-6 py-5 max-w-xl">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-50">
                      95.91%
                    </div>
                    <div className="text-[11px] font-mono tracking-wider uppercase text-slate-400 mt-1">
                      Accuracy
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-50">
                      95.86%
                    </div>
                    <div className="text-[11px] font-mono tracking-wider uppercase text-slate-400 mt-1">
                      Macro F1
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-50">
                      4
                    </div>
                    <div className="text-[11px] font-mono tracking-wider uppercase text-slate-400 mt-1">
                      Classes
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-50">
                      1,346
                    </div>
                    <div className="text-[11px] font-mono tracking-wider uppercase text-slate-400 mt-1">
                      Test Scans
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Clean MRI Analysis Console Window */}
            <div className="lg:col-span-5">
              <div className="bg-[#0B101E]/95 border border-slate-800 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800/80 bg-[#0E1426]/80">
                  <div className="flex items-center gap-2" aria-hidden="true">
                    <span className="w-3 h-3 rounded-full bg-[#EF4444]" />
                    <span className="w-3 h-3 rounded-full bg-[#F59E0B]" />
                    <span className="w-3 h-3 rounded-full bg-[#22C55E]" />
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    MRI Analysis Console
                  </span>
                </div>

                <div className="p-7 space-y-7">
                  {/* Minimal Scan Preview */}
                  <div className="relative mx-auto w-56 h-56 rounded-full flex items-center justify-center bg-[#060912] border border-slate-800/90 overflow-hidden">
                    <img
                      src={previewScan.imageUrl}
                      alt={previewScan.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-radial from-transparent via-transparent to-[#0B101E]/85"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_16px_rgba(34,211,238,0.85)] animate-scan-sweep"
                    />
                  </div>

                  {/* Quick Sample Switcher */}
                  <div className="flex items-center justify-center gap-2">
                    {SAMPLE_SCANS.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPreviewIdx(idx)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                          previewIdx === idx
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {s.groundTruth}
                      </button>
                    ))}
                  </div>

                  {/* Readout */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Analysis Complete · {previewPred.predicted}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateWorkspace('workbench', previewScan.id)
                        }
                        className="text-cyan-400 hover:text-cyan-300 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Confidence</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-100">
                          {previewConfidence.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-200"
                          style={{ width: `${previewConfidence}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SIMPLE 3-STEP HOW IT WORKS SECTION */}
      <section
        id="how-it-works"
        className="max-w-[1320px] mx-auto px-6 lg:px-10 py-20 border-b border-slate-800/60 space-y-10"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
              How It Works
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Upload a supported brain MRI image for safety validation and
              classification by the connected Keras model.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateWorkspace('workbench')}
            className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Try With Sample MRI</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-[#0B101D] border border-slate-800/80 rounded-xl p-7 space-y-2.5">
            <div className="text-xs font-mono text-indigo-400">01</div>
            <h3 className="text-base font-semibold text-slate-100">
              Upload & Safety Check
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Validates image format, rejects non-MRI uploads automatically, and
              normalizes scans to 224×224 tensors.
            </p>
          </div>

          <div className="bg-[#0B101D] border border-slate-800/80 rounded-xl p-7 space-y-2.5">
            <div className="text-xs font-mono text-indigo-400">02</div>
            <h3 className="text-base font-semibold text-slate-100">
              4-Class CNN Prediction
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Fine-tuned MobileNetV2 returns probabilities for Glioma, Meningioma,
              Pituitary, and No Tumor.
            </p>
          </div>

          <div className="bg-[#0B101D] border border-slate-800/80 rounded-xl p-7 space-y-2.5">
            <div className="text-xs font-mono text-indigo-400">03</div>
            <h3 className="text-base font-semibold text-slate-100">
              Class Probabilities
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Shows the model's four classification scores alongside the original scan.
            </p>
          </div>
        </div>
      </section>

      {/* CLEAN TECHNOLOGY SUMMARY */}
      <section
        id="technology"
        className="max-w-[1320px] mx-auto px-6 lg:px-10 py-20 space-y-8"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
              Models & Research Foundation
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Trained and evaluated across four CNN architectures and a patient-separated
              2D U-Net segmentation track.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateWorkspace('performance')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-100 bg-[#0D1322] hover:bg-[#131B30] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View Full Performance</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {(
            [
              'finetuned_mobilenetv2',
              'mobilenetv2',
              'efficientnetb0',
              'custom_cnn',
            ] as const
          ).map((id) => {
            const spec = MODEL_SPECS[id];
            return (
              <div
                key={id}
                className="bg-[#0B101D] border border-slate-800/80 rounded-xl p-6 space-y-2"
              >
                <div className="text-xs font-mono text-slate-400">
                  {spec.shortName}
                </div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    id === 'finetuned_mobilenetv2'
                      ? 'text-cyan-400'
                      : 'text-slate-100'
                  }`}
                >
                  {spec.testAccuracy.toFixed(2)}%
                </div>
                <div className="text-xs text-slate-400">
                  Macro F1: {spec.macroF1.toFixed(2)}%
                </div>
              </div>
            );
          })}
        </div>

        {/* Clinical-Safe Information Band */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-r from-[#0B101D] via-[#0D1322] to-[#09111B] px-5 py-5 sm:px-7">
          <div aria-hidden="true" className="absolute right-0 top-0 h-full w-1/3 bg-cyan-500/5 blur-2xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-emerald-400">Pipeline Ready</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">MRI analysis workspace</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                'Image Safety',
                'CNN Classification',
                'Grad-CAM',
                'U-Net Segmentation',
              ].map((step, index) => (
                <React.Fragment key={step}>
                  <span className="rounded-md border border-slate-700/80 bg-[#080C16] px-3 py-2 font-medium text-slate-300">
                    {step}
                  </span>
                  {index < 3 && <ArrowRight className="h-3.5 w-3.5 text-slate-600" />}
                </React.Fragment>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onNavigateWorkspace('workbench')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-400"
            >
              <Microscope className="h-4 w-4" />
              <span>Open Workbench</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
