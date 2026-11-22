import React, { useState } from 'react';
import {
  EPOCH_CURVES,
  MODEL_SPECS,
  ModelId,
  SEGMENTATION_BENCHMARKS,
  TUMOR_CLASSES,
} from '../data/projectData';

export const BenchmarksReport: React.FC = () => {
  const [activeMatrixModel, setActiveMatrixModel] = useState<ModelId>(
    'finetuned_mobilenetv2'
  );
  const [hoverEpochIdx, setHoverEpochIdx] = useState<number | null>(null);

  const modelOrder: ModelId[] = [
    'finetuned_mobilenetv2',
    'mobilenetv2',
    'efficientnetb0',
    'custom_cnn',
  ];

  const activeSpec = MODEL_SPECS[activeMatrixModel];

  // SVG Training & Validation Accuracy Chart geometry
  const chartW = 680;
  const chartH = 260;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const xForIdx = (idx: number) =>
    padL + (idx / (EPOCH_CURVES.length - 1)) * innerW;
  const yForAcc = (acc: number) =>
    padT + ((100 - Math.max(76, Math.min(100, acc))) / 24) * innerH;

  const buildPolyline = (
    getter: (d: (typeof EPOCH_CURVES)[number]) => number | null
  ) => {
    const pts: string[] = [];
    EPOCH_CURVES.forEach((d, idx) => {
      const val = getter(d);
      if (val !== null) {
        pts.push(`${xForIdx(idx).toFixed(1)},${yForAcc(val).toFixed(1)}`);
      }
    });
    return pts.join(' ');
  };

  const hoveredEpoch =
    hoverEpochIdx !== null ? EPOCH_CURVES[hoverEpochIdx] : null;

  return (
    <div className="space-y-8">
      {/* Top Quantitative Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Fine-tuned MobileNetV2
          </div>
          <div className="text-3xl font-mono font-bold tabular-nums text-cyan-400 mt-1.5">
            95.91%
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            1,291 / 1,346 test images · +21.69% vs Custom CNN
          </div>
        </div>

        <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Macro F1-Score (4-Class)
          </div>
          <div className="text-3xl font-mono font-bold tabular-nums text-slate-100 mt-1.5">
            95.86%
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            Glioma 95.02 · Meningioma 92.17
          </div>
        </div>

        <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            2D U-Net Test Dice / IoU
          </div>
          <div className="text-3xl font-mono font-bold tabular-nums text-slate-100 mt-1.5">
            0.6647
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            IoU 0.5482 · 420 patient-separated pairs
          </div>
        </div>

        <div className="bg-[#0D111A] border border-slate-800 rounded-lg p-5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Patient-Level 3-Class Eval
          </div>
          <div className="text-3xl font-mono font-bold tabular-nums text-amber-400 mt-1.5">
            {SEGMENTATION_BENCHMARKS.patientLevel3ClassClassification}%
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Figshare honest split check (Slide 14)
          </div>
        </div>
      </div>

      {/* Model Comparison Table + Class-wise F1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0D111A] border border-slate-800 rounded-lg p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-100">
            01. Four-Model Classification Benchmark (1,346 Test Images)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono">
                  <th className="py-2.5 pr-4 font-medium">Architecture</th>
                  <th className="py-2.5 px-3 text-right font-medium">Accuracy</th>
                  <th className="py-2.5 px-3 text-right font-medium">Macro F1</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Correct</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {modelOrder.map((id) => {
                  const m = MODEL_SPECS[id];
                  const isBest = id === 'finetuned_mobilenetv2';
                  return (
                    <tr
                      key={id}
                      onClick={() => setActiveMatrixModel(id)}
                      className={`transition-colors cursor-pointer ${
                        activeMatrixModel === id
                          ? 'bg-cyan-500/10'
                          : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-100">{m.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {m.architectureNote}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                          isBest ? 'text-cyan-400' : 'text-slate-200'
                        }`}
                      >
                        {m.testAccuracy.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                        {m.macroF1.toFixed(2)}%
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-400">
                        {m.correctCount} / {m.totalCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Class-wise F1 Breakdown */}
        <div className="lg:col-span-5 bg-[#0D111A] border border-slate-800 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Class-Wise F1-Score ({activeSpec.shortName})
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Click any model row on the left to inspect its per-class F1 and confusion
              matrix.
            </p>
          </div>

          <div className="space-y-4">
            {TUMOR_CLASSES.map((cls) => {
              const f1 = activeSpec.classF1[cls];
              const isWeakest = cls === 'Meningioma';
              return (
                <div key={cls} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-200 font-medium">
                      {cls}
                      {isWeakest && (
                        <span className="text-amber-400 font-normal ml-2">
                          (Hardest overlap)
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {f1.toFixed(2)}%
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-800 rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        isWeakest ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${f1}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Confusion Matrix + Training/Validation Curves */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Confusion Matrix */}
        <div className="lg:col-span-5 bg-[#0D111A] border border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-100">
              Confusion Matrix
            </h3>
            <span className="text-xs font-mono text-cyan-400">
              {activeSpec.shortName}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-center border-separate border-spacing-1 text-xs font-mono tabular-nums">
              <thead>
                <tr>
                  <th className="p-1.5 text-left text-[10px] text-slate-500">
                    Actual \ Pred
                  </th>
                  {TUMOR_CLASSES.map((c) => (
                    <th
                      key={c}
                      className="p-1.5 text-[10px] text-slate-400 font-medium"
                    >
                      {c === 'No Tumor' ? 'NoTum' : c.slice(0, 5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeSpec.confusionMatrix.map((row, rIdx) => {
                  const rowSum = row.reduce((a, b) => a + b, 0);
                  return (
                    <tr key={TUMOR_CLASSES[rIdx]}>
                      <td className="p-1.5 text-left text-[11px] text-slate-300 font-medium whitespace-nowrap">
                        {TUMOR_CLASSES[rIdx]}
                      </td>
                      {row.map((val, cIdx) => {
                        const isDiag = rIdx === cIdx;
                        const intensity = val / Math.max(1, rowSum);
                        return (
                          <td
                            key={cIdx}
                            className="p-2.5 rounded text-xs font-semibold"
                            style={{
                              backgroundColor: isDiag
                                ? `rgba(6, 182, 212, ${0.15 + intensity * 0.55})`
                                : val > 15
                                ? `rgba(245, 158, 11, ${0.12 + intensity * 0.6})`
                                : 'rgba(15, 23, 42, 0.7)',
                              color: isDiag
                                ? '#f8fafc'
                                : val > 15
                                ? '#fde68a'
                                : '#94a3b8',
                            }}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive Training & Validation Accuracy Curves */}
        <div className="lg:col-span-7 bg-[#0D111A] border border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Training & Validation Accuracy Curves (Epochs 1–15)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Fine-tuned MobileNetV2 converged rapidly via early stopping at Epoch 8.
              </p>
            </div>
            {hoveredEpoch && (
              <div className="text-[11px] font-mono tabular-nums text-slate-200 bg-[#07090E] border border-slate-800 px-2.5 py-1 rounded">
                Ep {hoveredEpoch.epoch}: MNv2 Val {hoveredEpoch.mobilenetVal}% · EffNet Val{' '}
                {hoveredEpoch.effVal}%
                {hoveredEpoch.ftVal !== null ? ` · FT Val ${hoveredEpoch.ftVal}%` : ''}
              </div>
            )}
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-auto overflow-visible"
            onMouseLeave={() => setHoverEpochIdx(null)}
          >
            {/* Horizontal grid lines */}
            {[80, 85, 90, 95, 100].map((tick) => {
              const y = yForAcc(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    {tick}%
                  </text>
                </g>
              );
            })}

            {/* Epoch X ticks */}
            {[1, 4, 8, 12, 15].map((ep) => {
              const x = xForIdx(ep - 1);
              return (
                <text
                  key={ep}
                  x={x}
                  y={chartH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  Ep {ep}
                </text>
              );
            })}

            {/* MobileNetV2 Validation (Dashed Cyan) */}
            <polyline
              fill="none"
              stroke="#06b6d4"
              strokeWidth="2"
              strokeDasharray="5 4"
              points={buildPolyline((d) => d.mobilenetVal)}
            />
            {/* MobileNetV2 Training (Solid Cyan) */}
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2"
              points={buildPolyline((d) => d.mobilenetTrain)}
            />
            {/* EfficientNetB0 Validation (Dashed Amber) */}
            <polyline
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeDasharray="5 4"
              points={buildPolyline((d) => d.effVal)}
            />
            {/* Fine-tuned MobileNetV2 Validation (Solid Emerald) */}
            <polyline
              fill="none"
              stroke="#34d399"
              strokeWidth="2.5"
              points={buildPolyline((d) => d.ftVal)}
            />

            {/* Crosshair hover targets */}
            {hoverEpochIdx !== null && (
              <line
                x1={xForIdx(hoverEpochIdx)}
                x2={xForIdx(hoverEpochIdx)}
                y1={padT}
                y2={chartH - padB}
                stroke="#475569"
                strokeWidth="1"
              />
            )}

            {EPOCH_CURVES.map((d, idx) => (
              <rect
                key={d.epoch}
                x={xForIdx(idx) - innerW / 30}
                y={padT}
                width={innerW / 15}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverEpochIdx(idx)}
              />
            ))}
          </svg>

          <div className="flex flex-wrap items-center gap-5 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-2">
              <span className="inline-block w-4 h-0.5 bg-emerald-400" />
              <span>Fine-tuned MobileNetV2 (Val)</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="inline-block w-4 h-0.5 bg-sky-400" />
              <span>MobileNetV2 (Train)</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="inline-block w-4 h-0.5 border-t-2 border-dashed border-cyan-400" />
              <span>MobileNetV2 (Val)</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="inline-block w-4 h-0.5 border-t-2 border-dashed border-amber-400" />
              <span>EfficientNetB0 (Val)</span>
            </span>
          </div>
        </div>
      </div>

      {/* Testing Verification Matrix (Slide 11) + Literature Survey (Slide 3) */}
    </div>
  );
};
