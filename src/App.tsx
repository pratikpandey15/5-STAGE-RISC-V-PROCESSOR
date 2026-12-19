/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { TEST_PROGRAMS, TestProgram } from './sim/programs';
import { assemble } from './sim/rv32i';
import { runPipelineSimulation } from './sim/pipelineSim';
import { downloadProjectZip } from './data/rtlRepoExtra';
import { PipelineWorkbench } from './components/PipelineWorkbench';
import { WaveformViewer } from './components/WaveformViewer';
import { VerificationView } from './components/VerificationView';
import { RtlBrowserView } from './components/RtlBrowserView';
import { ArchitectureView } from './components/ArchitectureView';

type TabKey = 'pipeline' | 'waveforms' | 'verification' | 'rtl' | 'architecture';

const NAV_ITEMS: { key: TabKey; label: string }[] = [
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'waveforms', label: 'Waveforms' },
  { key: 'verification', label: 'Verification' },
  { key: 'rtl', label: 'RTL Source' },
  { key: 'architecture', label: 'Architecture' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('pipeline');
  const [selectedProgram, setSelectedProgram] = useState<TestProgram>(TEST_PROGRAMS[0]);
  const [sourceCode, setSourceCode] = useState<string>(TEST_PROGRAMS[0].code);
  const [cycleIdx, setCycleIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMs, setSpeedMs] = useState<number>(500);

  const assembled = useMemo(() => assemble(sourceCode), [sourceCode]);
  const trace = useMemo(() => runPipelineSimulation(assembled.words), [assembled.words]);

  useEffect(() => {
    if (!isPlaying) return;
    if (trace.snapshots.length === 0) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setCycleIdx((prev) => {
        if (prev >= trace.snapshots.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMs, trace.snapshots.length]);

  const handleSelectProgram = (prog: TestProgram) => {
    setSelectedProgram(prog);
    setSourceCode(prog.code);
    setCycleIdx(0);
    setIsPlaying(false);
  };

  const handleSourceChange = (code: string) => {
    setSourceCode(code);
    setCycleIdx(0);
    setIsPlaying(false);
  };

  const handleLoadInPipeline = (prog: TestProgram) => {
    handleSelectProgram(prog);
    setActiveTab('pipeline');
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('pipeline')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            RV32I Pipeline
          </button>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  type="button"
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => downloadProjectZip(assembled.hex)}
            className="hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Project
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {activeTab === 'pipeline' && (
          <PipelineWorkbench
            selectedProgram={selectedProgram}
            onSelectProgram={handleSelectProgram}
            sourceCode={sourceCode}
            onChangeSource={handleSourceChange}
            assembled={assembled}
            trace={trace}
            cycleIdx={cycleIdx}
            onChangeCycle={(idx) => {
              setIsPlaying(false);
              setCycleIdx(idx);
            }}
            isPlaying={isPlaying}
            onTogglePlay={() => {
              if (!isPlaying && cycleIdx >= trace.snapshots.length - 1) {
                setCycleIdx(0);
              }
              setIsPlaying((p) => !p);
            }}
            speedMs={speedMs}
            onChangeSpeed={setSpeedMs}
          />
        )}

        {activeTab === 'waveforms' && (
          <WaveformViewer
            trace={trace}
            cycleIdx={cycleIdx}
            onChangeCycle={(idx) => {
              setIsPlaying(false);
              setCycleIdx(idx);
            }}
            programName={selectedProgram.name}
          />
        )}

        {activeTab === 'verification' && (
          <VerificationView onLoadProgramInPipeline={handleLoadInPipeline} />
        )}

        {activeTab === 'rtl' && <RtlBrowserView currentHex={assembled.hex} />}

        {activeTab === 'architecture' && <ArchitectureView />}
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-slate-200 bg-white mt-6">
        <div className="max-w-[1440px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>RV32I 5-Stage Pipelined Processor · Verilog-2001 RTL &amp; Interactive Workbench</span>
          <span>17 RV32I instructions · 15 hardware modules · Full forwarding &amp; hazard control</span>
        </div>
      </footer>
    </div>
  );
}
