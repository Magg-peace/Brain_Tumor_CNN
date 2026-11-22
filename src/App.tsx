import { useState } from 'react';
import {
  BarChart3,
  Brain,
  Layers,
  LogOut,
  Upload,
  User,
} from 'lucide-react';
import { LandingPage, WorkspaceTarget } from './components/LandingPage';
import { DiagnosticWorkbench } from './components/DiagnosticWorkbench';
import { ExplainabilityLab } from './components/ExplainabilityLab';
import { SegmentationLab } from './components/SegmentationLab';
import { VolumeViewer3D } from './components/VolumeViewer3D';
import { BenchmarksReport } from './components/BenchmarksReport';

type AppView = 'landing' | WorkspaceTarget;

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [uploadTrigger, setUploadTrigger] = useState<number>(0);
  const [initialSampleId, setInitialSampleId] = useState<string | undefined>(
    undefined
  );
  const [segTab, setSegTab] = useState<'segmentation' | 'explainability' | 'viewer3d'>(
    'segmentation'
  );

  const navigateWorkspace = (target: WorkspaceTarget, sampleId?: string) => {
    setInitialSampleId(sampleId);
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (view === 'landing') {
    return (
      <div className="min-h-screen flex flex-col bg-[#060913] text-slate-100">
        {/* Clean 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 bg-[#060913]/90 backdrop-blur border-b border-slate-800/70">
          <div className="max-w-[1320px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
            >
              <Brain className="w-5 h-5 text-indigo-400 shrink-0" />
              <span>
                NeuroScan <span className="text-indigo-400">AI</span>
              </span>
            </a>

            <nav
              aria-label="Primary sections"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
            >
              <a
                href="#how-it-works"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </a>
              <a
                href="#technology"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Technology
              </a>
              <button
                type="button"
                onClick={() => navigateWorkspace('performance')}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Performance
              </button>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={() => navigateWorkspace('workbench')}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Analysis
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          <LandingPage onNavigateWorkspace={navigateWorkspace} />
        </main>
      </div>
    );
  }

  // WORKSPACE SHELL — Clean Left Sidebar matching reference screenshots
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#060913] text-slate-100">
      {/* Left Sidebar */}
      <aside className="w-full md:w-60 bg-[#0A0F1C] border-b md:border-b-0 md:border-r border-slate-800/80 flex flex-col justify-between shrink-0">
        <div>
          {/* Sidebar Brand */}
          <div className="h-16 px-5 flex items-center border-b border-slate-800/70">
            <button
              type="button"
              onClick={() => setView('landing')}
              className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-50 cursor-pointer"
            >
              <Brain className="w-5 h-5 text-indigo-400 shrink-0" />
              <span>
                NeuroScan <span className="text-indigo-400">AI</span>
              </span>
            </button>
          </div>

          {/* Minimal Sidebar Links */}
          <nav className="p-3 space-y-1">
            <button
              type="button"
              onClick={() => navigateWorkspace('workbench')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                view === 'workbench'
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Upload & Analyze</span>
            </button>

            <button
              type="button"
              onClick={() => navigateWorkspace('segmentation3d')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                view === 'segmentation3d'
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">U-Net & 3D View</span>
            </button>

            <button
              type="button"
              onClick={() => navigateWorkspace('performance')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                view === 'performance'
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Performance</span>
            </button>
          </nav>
        </div>

        {/* Sidebar Bottom Attribution */}
        <div className="hidden md:flex items-center justify-between px-4 py-4 border-t border-slate-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100 truncate">
                Meghana S
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                REVA CSE · R23EF137
              </div>
            </div>
          </div>
          <button
            type="button"
            title="Return to Home Page"
            onClick={() => setView('landing')}
            className="text-slate-400 hover:text-slate-100 p-1.5 rounded cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <main className="flex-1 px-6 lg:px-10 py-8 overflow-y-auto">
        {view === 'workbench' && (
          <DiagnosticWorkbench
            externalUploadTrigger={uploadTrigger}
            initialSampleId={initialSampleId}
            onOpenPerformance={() => navigateWorkspace('performance')}
          />
        )}

        {view === 'segmentation3d' && (
          <div className="max-w-[1200px] mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-50">
                  Segmentation, Explainability & 3D Viewer
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Explore the segmentation and architecture-comparison demonstrations;
                  live classifier Grad-CAM appears with analysis results
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#0B101E] border border-slate-800 rounded-lg">
                {(
                  [
                    { id: 'segmentation', label: '2D U-Net' },
                    { id: 'explainability', label: 'Grad-CAM Compare' },
                    { id: 'viewer3d', label: '3D Slices' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSegTab(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      segTab === t.id
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {segTab === 'segmentation' && <SegmentationLab />}
            {segTab === 'explainability' && <ExplainabilityLab />}
            {segTab === 'viewer3d' && <VolumeViewer3D />}
          </div>
        )}

        {view === 'performance' && (
          <div className="max-w-[1200px] mx-auto space-y-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-50">
                Model Performance & Evaluation
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Confusion matrices, training curves, class-wise F1, and testing
                results across 4 CNN architectures
              </p>
            </div>
            <BenchmarksReport />
          </div>
        )}
      </main>
    </div>
  );
}
