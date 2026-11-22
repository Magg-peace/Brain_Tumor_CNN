import React, { useState } from 'react';
import {
  MISCLASSIFICATION_CASES,
  MODEL_SPECS,
  ModelId,
  SAMPLE_SCANS,
} from '../data/projectData';
import { GradCamMode, MriCanvasStage } from './MriCanvasStage';

export const ExplainabilityLab: React.FC = () => {
  const [selectedScanId, setSelectedScanId] = useState<string>(SAMPLE_SCANS[0].id);
  const [investigateEdgeBug, setInvestigateEdgeBug] = useState<boolean>(false);
  const [opacity, setOpacity] = useState<number>(0.7);

  const scan =
    SAMPLE_SCANS.find((s) => s.id === selectedScanId) ?? SAMPLE_SCANS[0];

  const models: ModelId[] = [
    'custom_cnn',
    'mobilenetv2',
    'efficientnetb0',
    'finetuned_mobilenetv2',
  ];

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-lg font-semibold text-slate-100">
            Grad-CAM Multi-Architecture Explainability
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Compares spatial attention maps across all 4 CNN models (92 heatmap overlays
            generated from 23 MRI images). Toggle the border-activation inspection mode
            to examine edge artifacts identified during Phase-1 analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#07090E] border border-slate-800 rounded-md">
            {SAMPLE_SCANS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedScanId(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedScanId === item.id
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.groundTruth}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setInvestigateEdgeBug((prev) => !prev)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              investigateEdgeBug
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-[#07090E] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {investigateEdgeBug
              ? 'Showing Border Activation Anomaly'
              : 'Simulate Edge Activation Artifact'}
          </button>
        </div>
      </div>

      <div
        role="status"
        className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
      >
        This multi-model comparison uses illustrative overlays and saved sample predictions.
        The live gradient-based Grad-CAM is shown on the uploaded scan's Analysis Result.
      </div>

      {/* 4-Architecture Side-by-Side Comparison */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4 px-1">
          <div className="text-xs text-slate-400 font-mono">
            Active MRI: <span className="text-slate-200">{scan.filename}</span> · Ground
            Truth: <span className="text-cyan-400">{scan.groundTruth}</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono text-slate-400">
            <span>Heatmap Intensity</span>
            <input
              type="range"
              min={0.25}
              max={0.95}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(parseFloat(e.target.value))}
              className="w-32 clinical-slider"
            />
            <span className="tabular-nums w-9 text-right">
              {Math.round(opacity * 100)}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {models.map((modelId) => {
            const spec = MODEL_SPECS[modelId];
            const pred = scan.predictions[modelId];
            const isCorrect = pred.predicted === scan.groundTruth;
            const mode: GradCamMode = investigateEdgeBug
              ? modelId === 'finetuned_mobilenetv2'
                ? pred.gradCamMode
                : 'border_artifact'
              : pred.gradCamMode;

            return (
              <div
                key={modelId}
                className="bg-[#0D111A] border border-slate-800 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100 truncate">
                    {spec.shortName}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {spec.testAccuracy.toFixed(2)}%
                  </span>
                </div>

                <MriCanvasStage
                  imageUrl={scan.imageUrl}
                  altLabel={`${spec.name} Grad-CAM`}
                  showGradCam={true}
                  gradCamOpacity={opacity}
                  gradCamMode={mode}
                  showUnetMask={false}
                  tumorRegion={scan.tumorRegion}
                  showCrosshairHud={false}
                  compact={true}
                  className="aspect-square w-full"
                />

                <div className="pt-1 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Predicted</span>
                    <span
                      className={`font-mono font-medium ${
                        isCorrect ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {pred.predicted} ({pred.probabilities[pred.predicted].toFixed(1)}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Activation Profile</span>
                    <span className="font-mono text-slate-300">
                      {mode === 'focal'
                        ? 'Lesion-Centered'
                        : mode === 'border_artifact'
                        ? 'Border Spillover'
                        : mode === 'diffuse'
                        ? 'Diffuse Cortex'
                        : 'Symmetric Baseline'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Misclassification Evaluation (Slide 10) */}
      <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Misclassification Audit & Meningioma Confusion Cases
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl leading-relaxed">
              Documented error cases from Slide 10 & Slide 14. Telling visually similar
              tumors apart—particularly Meningioma vs. Glioma—accounts for the largest
              share of test-set errors (Meningioma F1: 92.17%).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-amber-300 shrink-0">
            55 / 1,346 Test Errors Audited
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {MISCLASSIFICATION_CASES.map((item) => (
            <div
              key={item.id}
              className="bg-[#080B11] border border-slate-800/90 rounded-lg p-4 flex gap-4 items-start"
            >
              <div className="w-20 h-20 rounded bg-[#05070B] border border-slate-800 overflow-hidden shrink-0">
                <img
                  src={item.imageUrl}
                  alt={item.filename}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="text-xs font-mono text-slate-200 truncate">
                  {item.filename}
                </div>
                <div className="text-xs flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400">Actual:</span>
                  <span className="text-emerald-400 font-medium">{item.actual}</span>
                  <span className="text-slate-600" aria-hidden="true">
                    →
                  </span>
                  <span className="text-rose-400 font-medium">
                    {item.predicted} ({item.confidence.toFixed(2)}%)
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {item.reason}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
