import React, { useMemo, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Check,
  Copy,
  AlertCircle,
} from 'lucide-react';
import { SimulationTrace, CycleSnapshot, toHex32 } from '../sim/pipelineSim';
import { AssembledProgram, REG_ABI_NAMES } from '../sim/rv32i';
import { TEST_PROGRAMS, TestProgram } from '../sim/programs';
import { PipelineDiagram, StageKey } from './PipelineDiagram';

interface PipelineWorkbenchProps {
  selectedProgram: TestProgram;
  onSelectProgram: (prog: TestProgram) => void;
  sourceCode: string;
  onChangeSource: (code: string) => void;
  assembled: AssembledProgram;
  trace: SimulationTrace;
  cycleIdx: number;
  onChangeCycle: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  speedMs: number;
  onChangeSpeed: (ms: number) => void;
}

const STAGE_CELL_STYLE: Record<string, string> = {
  IF: 'bg-slate-100 text-slate-800',
  ID: 'bg-slate-200/80 text-slate-900',
  EX: 'bg-blue-50 text-blue-800 font-semibold',
  MEM: 'bg-teal-50 text-teal-800',
  WB: 'bg-emerald-50 text-emerald-800',
  STALL: 'bg-amber-100 text-amber-900 font-semibold',
  FLUSH: 'bg-red-100 text-red-900 font-semibold',
};

export const PipelineWorkbench: React.FC<PipelineWorkbenchProps> = ({
  selectedProgram,
  onSelectProgram,
  sourceCode,
  onChangeSource,
  assembled,
  trace,
  cycleIdx,
  onChangeCycle,
  isPlaying,
  onTogglePlay,
  speedMs,
  onChangeSpeed,
}) => {
  const [selectedStage, setSelectedStage] = useState<StageKey>('EX');
  const [rightTab, setRightTab] = useState<'regs' | 'mem' | 'stage'>('regs');
  const [leftTab, setLeftTab] = useState<'timeline' | 'editor'>('timeline');
  const [copiedHex, setCopiedHex] = useState(false);

  const safeIdx = Math.min(Math.max(cycleIdx, 0), Math.max(trace.snapshots.length - 1, 0));
  const snapshot: CycleSnapshot | undefined = trace.snapshots[safeIdx];
  const totalCycles = trace.snapshots.length;

  const nonZeroMem = useMemo(() => {
    if (!snapshot) return [];
    const rows: { wordIdx: number; addr: number; val: number; changed: boolean }[] = [];
    for (let i = 0; i < snapshot.dmem.length; i++) {
      if (snapshot.dmem[i] !== 0 || snapshot.changedMemWords.includes(i) || i < 8) {
        rows.push({
          wordIdx: i,
          addr: i * 4,
          val: snapshot.dmem[i],
          changed: snapshot.changedMemWords.includes(i),
        });
      }
    }
    return rows;
  }, [snapshot]);

  const handleCopyHex = () => {
    navigator.clipboard.writeText(assembled.hex).catch(() => {});
    setCopiedHex(true);
    setTimeout(() => setCopiedHex(false), 1500);
  };

  if (!snapshot) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        No instructions assembled. Enter valid RV32I assembly in the editor or select a test program.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="program-select" className="text-xs font-medium text-slate-500">
            Program
          </label>
          <select
            id="program-select"
            value={selectedProgram.id}
            onChange={(e) => {
              const found = TEST_PROGRAMS.find((p) => p.id === e.target.value);
              if (found) onSelectProgram(found);
            }}
            className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            {TEST_PROGRAMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <span className="hidden xl:inline text-xs text-slate-500">
            {selectedProgram.category} · {assembled.words.length} instructions
          </span>
        </div>

        {/* Playback controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeCycle(0)}
            title="Reset to Cycle 1"
            className="p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeCycle(Math.max(0, safeIdx - 1))}
            disabled={safeIdx === 0}
            title="Step Back"
            className="p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => onChangeCycle(Math.min(totalCycles - 1, safeIdx + 1))}
            disabled={safeIdx >= totalCycles - 1}
            title="Step Forward"
            className="p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 pl-2 ml-1 border-l border-slate-200">
            <label htmlFor="cycle-scrubber" className="text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
              Cycle {snapshot.cycle}/{totalCycles}
            </label>
            <input
              id="cycle-scrubber"
              type="range"
              min={0}
              max={Math.max(0, totalCycles - 1)}
              value={safeIdx}
              onChange={(e) => onChangeCycle(Number(e.target.value))}
              className="w-28 accent-blue-700 cursor-pointer"
            />
          </div>

          <select
            aria-label="Playback speed"
            value={speedMs}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 focus:outline-none"
          >
            <option value={900}>0.9s</option>
            <option value={500}>0.5s</option>
            <option value={250}>0.25s</option>
          </select>
        </div>
      </div>

      {/* 4-column unboxed summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Program Counter</div>
          <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {toHex32(snapshot.pc)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono truncate">
            {snapshot.ifAsm}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Instructions Retired</div>
          <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {snapshot.retiredCount} <span className="text-xs font-normal text-slate-400">/ {trace.metrics.retired}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            Total CPI {trace.metrics.cpi}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Hazard Events</div>
          <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {snapshot.stallCount} <span className="text-xs font-normal text-slate-500">stalls</span>
            <span className="mx-1.5 text-slate-300">·</span>
            {snapshot.flushCount} <span className="text-xs font-normal text-slate-500">flushes</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {snapshot.forwardCount} operand forwards
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Cycle Event</div>
          <div
            className={`mt-1 text-sm font-medium leading-snug ${
              snapshot.hazards.pcSrc
                ? 'text-red-700'
                : snapshot.hazards.stallActive
                ? 'text-amber-700'
                : snapshot.hazards.forwardA !== 0 || snapshot.hazards.forwardB !== 0
                ? 'text-blue-700'
                : 'text-slate-900'
            }`}
          >
            {snapshot.eventNote}
          </div>
        </div>
      </div>

      {/* Interactive 5-stage Datapath Diagram */}
      <PipelineDiagram
        snapshot={snapshot}
        selectedStage={selectedStage}
        onSelectStage={(s) => {
          setSelectedStage(s);
          setRightTab('stage');
        }}
      />

      {/* Lower 2-column split: Timeline / Editor  |  Registers / Memory / Stage Latch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Timeline or Assembly Editor */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-slate-200">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setLeftTab('timeline')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leftTab === 'timeline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Execution Timeline
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('editor')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leftTab === 'editor'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Assembly Editor
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyHex}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedHex ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedHex ? 'Copied hex' : 'Copy program.hex'}
            </button>
          </div>

          {leftTab === 'timeline' ? (
            <div className="overflow-auto max-h-[380px]">
              <table className="w-full text-xs border-collapse font-mono tabular-nums">
                <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                  <tr>
                    <th className="sticky left-0 bg-slate-50 text-left px-3 py-2 font-medium text-slate-600 min-w-[165px] border-r border-slate-200">
                      Instruction
                    </th>
                    {trace.snapshots.map((s, idx) => (
                      <th
                        key={s.cycle}
                        onClick={() => onChangeCycle(idx)}
                        className={`px-1.5 py-2 text-center font-medium min-w-[44px] cursor-pointer transition-colors ${
                          idx === safeIdx
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        C{s.cycle}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trace.timeline.slice(0, 40).map((entry) => (
                    <tr key={entry.tag} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 bg-white px-3 py-1.5 text-slate-900 border-r border-slate-200 whitespace-nowrap">
                        <span className="text-slate-400 mr-2">
                          {entry.pc.toString(16).padStart(2, '0')}
                        </span>
                        {entry.asm}
                      </td>
                      {trace.snapshots.map((s, idx) => {
                        const st = entry.stages[s.cycle];
                        return (
                          <td
                            key={s.cycle}
                            onClick={() => onChangeCycle(idx)}
                            className={`px-1 py-1 text-center cursor-pointer border-r border-slate-100 ${
                              idx === safeIdx ? 'ring-1 ring-inset ring-slate-900/30' : ''
                            } ${st ? STAGE_CELL_STYLE[st] || '' : ''}`}
                          >
                            {st ? (st === 'STALL' ? 'STL' : st === 'FLUSH' ? 'FLS' : st) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 flex flex-col gap-3 flex-1">
              <textarea
                value={sourceCode}
                onChange={(e) => onChangeSource(e.target.value)}
                spellCheck={false}
                className="w-full flex-1 min-h-[260px] font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 rounded-md p-3 border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                aria-label="RV32I Assembly Source Editor"
              />
              {assembled.errors.length > 0 ? (
                <div className="flex flex-col gap-1 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                  {assembled.errors.map((err, i) => (
                    <div key={i} className="flex items-center gap-1.5 font-mono">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Line {err.line}: {err.message}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                  <span>Assembled {assembled.words.length} words cleanly · labels: {Object.keys(assembled.labels).length}</span>
                  <span>Supports R, I, S, B, U, J + NOP</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Register File / Data Memory / Stage Latch Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  ['regs', 'Registers'],
                  ['mem', 'Data Memory'],
                  ['stage', `Stage: ${selectedStage}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    rightTab === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {rightTab === 'regs' && (
            <div className="overflow-auto max-h-[380px] p-3">
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-xs tabular-nums">
                {snapshot.regs.map((val, idx) => {
                  const isChanged = snapshot.changedRegs.includes(idx);
                  return (
                    <div
                      key={idx}
                      className={`flex items-center justify-between px-2 py-1 rounded ${
                        isChanged ? 'bg-teal-50 text-teal-900 font-semibold' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-slate-500">
                        x{idx}
                        <span className="text-slate-400 ml-1">{REG_ABI_NAMES[idx]}</span>
                      </span>
                      <span className={val !== 0 ? 'text-slate-900' : 'text-slate-400'}>
                        {val | 0}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 px-2">
                Highlighted rows indicate WB writes latching at this posedge clk. x0 is hardwired to 0.
              </div>
            </div>
          )}

          {rightTab === 'mem' && (
            <div className="overflow-auto max-h-[380px]">
              <table className="w-full text-xs font-mono tabular-nums border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Addr</th>
                    <th className="text-right px-3 py-2 font-medium text-slate-600">Decimal</th>
                    <th className="text-right px-3 py-2 font-medium text-slate-600">Hex</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nonZeroMem.map((row) => (
                    <tr
                      key={row.wordIdx}
                      className={row.changed ? 'bg-blue-50 text-blue-900 font-semibold' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-1.5 text-slate-500">{toHex32(row.addr)}</td>
                      <td className="px-3 py-1.5 text-right">{row.val | 0}</td>
                      <td className="px-3 py-1.5 text-right text-slate-600">{toHex32(row.val)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {rightTab === 'stage' && (
            <div className="p-4 overflow-auto max-h-[380px] space-y-3 text-xs font-mono">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-sans text-sm font-semibold text-slate-900">
                  {selectedStage} Stage Signals
                </span>
                <span className="text-slate-500">Cycle {snapshot.cycle}</span>
              </div>
              {selectedStage === 'IF' && (
                <SignalRows
                  rows={[
                    ['pc_curr', toHex32(snapshot.pc)],
                    ['if_instr', toHex32(snapshot.ifInstr)],
                    ['disassembly', snapshot.ifAsm],
                    ['pc_write', snapshot.hazards.pcWrite ? '1' : '0'],
                    ['pc_src', snapshot.hazards.pcSrc ? '1' : '0'],
                    ['branch_target', toHex32(snapshot.hazards.branchTarget)],
                  ]}
                />
              )}
              {selectedStage === 'ID' && (
                <SignalRows
                  rows={[
                    ['if_id.pc', toHex32(snapshot.ifid.pc)],
                    ['if_id.instr', toHex32(snapshot.ifid.instr)],
                    ['disassembly', snapshot.ifid.asm],
                    ['if_id_write', snapshot.hazards.ifidWrite ? '1' : '0'],
                    ['if_id_flush', snapshot.hazards.ifidFlush ? '1' : '0'],
                    ['stall_active', snapshot.hazards.stallActive ? '1' : '0'],
                    ['stall_reason', snapshot.hazards.stallReason || 'None'],
                  ]}
                />
              )}
              {selectedStage === 'EX' && (
                <SignalRows
                  rows={[
                    ['id_ex.asm', snapshot.idex.asm],
                    ['id_ex.pc', toHex32(snapshot.idex.pc)],
                    ['rs1 / rs2 / rd', `x${snapshot.idex.rs1} / x${snapshot.idex.rs2} / x${snapshot.idex.rd}`],
                    ['forward_a', `${snapshot.hazards.forwardA.toString(2).padStart(2, '0')} (${snapshot.hazards.forwardAReason || 'reg'})`],
                    ['forward_b', `${snapshot.hazards.forwardB.toString(2).padStart(2, '0')} (${snapshot.hazards.forwardBReason || 'reg'})`],
                    ['alu_op', snapshot.aluOpName],
                    ['operand_a', `${snapshot.aluOperandA | 0} (${toHex32(snapshot.aluOperandA)})`],
                    ['operand_b', `${snapshot.aluOperandB | 0} (${toHex32(snapshot.aluOperandB)})`],
                    ['alu_result', `${snapshot.aluResult | 0} (${toHex32(snapshot.aluResult)})`],
                    ['branch_taken', snapshot.hazards.branchTaken ? '1' : '0'],
                    ['jump_taken', snapshot.hazards.jumpTaken ? '1' : '0'],
                  ]}
                />
              )}
              {selectedStage === 'MEM' && (
                <SignalRows
                  rows={[
                    ['ex_mem.asm', snapshot.exmem.asm],
                    ['alu_result (addr)', toHex32(snapshot.exmem.aluResult)],
                    ['write_data (fwd rs2)', `${snapshot.exmem.writeData | 0}`],
                    ['mem_read', snapshot.exmem.memRead ? '1' : '0'],
                    ['mem_write', snapshot.exmem.memWrite ? '1' : '0'],
                    ['mem_read_data', `${snapshot.memReadVal | 0}`],
                    ['ex_mem.rd', `x${snapshot.exmem.rd}`],
                  ]}
                />
              )}
              {selectedStage === 'WB' && (
                <SignalRows
                  rows={[
                    ['mem_wb.asm', snapshot.memwb.asm],
                    ['mem_to_reg', snapshot.memwb.memToReg ? '1' : '0'],
                    ['jump (link)', snapshot.memwb.jump ? '1' : '0'],
                    ['wb_write_en', snapshot.wbWriteEn ? '1' : '0'],
                    ['wb_rd', `x${snapshot.wbWriteReg}`],
                    ['wb_data', `${snapshot.wbWriteData | 0} (${toHex32(snapshot.wbWriteData)})`],
                  ]}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SignalRows: React.FC<{ rows: [string, string][] }> = ({ rows }) => (
  <dl className="divide-y divide-slate-100">
    {rows.map(([k, v]) => (
      <div key={k} className="flex items-start justify-between gap-4 py-1.5">
        <dt className="text-slate-500 shrink-0">{k}</dt>
        <dd className="text-slate-900 text-right break-all">{v}</dd>
      </div>
    ))}
  </dl>
);
