import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { SimulationTrace, generateVcd, toHex32 } from '../sim/pipelineSim';
import { downloadTextFile } from '../data/rtlRepoExtra';

interface WaveformViewerProps {
  trace: SimulationTrace;
  cycleIdx: number;
  onChangeCycle: (idx: number) => void;
  programName: string;
}

type SignalRow =
  | { kind: 'clk'; name: string; width: string }
  | { kind: 'bit'; name: string; width: string; color: string; get: (s: SimulationTrace['snapshots'][number]) => boolean }
  | { kind: 'bus'; name: string; width: string; color: string; get: (s: SimulationTrace['snapshots'][number]) => string };

const SIGNAL_ROWS: SignalRow[] = [
  { kind: 'clk', name: 'clk', width: '1b' },
  { kind: 'bus', name: 'pc', width: '32b', color: '#38bdf8', get: (s) => '0x' + (s.pc >>> 0).toString(16).padStart(2, '0').toUpperCase() },
  { kind: 'bus', name: 'if_instr', width: '32b', color: '#94a3b8', get: (s) => s.ifAsm.split(' ')[0] },
  { kind: 'bus', name: 'id_instr', width: '32b', color: '#cbd5e1', get: (s) => s.ifid.asm.split(' ')[0] },
  { kind: 'bus', name: 'alu_result', width: '32b', color: '#a78bfa', get: (s) => String(s.aluResult | 0) },
  { kind: 'bus', name: 'forward_a', width: '2b', color: '#60a5fa', get: (s) => s.hazards.forwardA.toString(2).padStart(2, '0') },
  { kind: 'bus', name: 'forward_b', width: '2b', color: '#2dd4bf', get: (s) => s.hazards.forwardB.toString(2).padStart(2, '0') },
  { kind: 'bit', name: 'stall', width: '1b', color: '#fbbf24', get: (s) => s.hazards.stallActive },
  { kind: 'bit', name: 'flush', width: '1b', color: '#f87171', get: (s) => s.hazards.ifidFlush },
  { kind: 'bit', name: 'pc_src', width: '1b', color: '#fb7185', get: (s) => s.hazards.pcSrc },
  { kind: 'bit', name: 'wb_we', width: '1b', color: '#34d399', get: (s) => s.wbWriteEn },
  { kind: 'bus', name: 'wb_rd', width: '5b', color: '#34d399', get: (s) => (s.wbWriteEn ? `x${s.wbWriteReg}` : '—') },
  { kind: 'bus', name: 'wb_data', width: '32b', color: '#34d399', get: (s) => (s.wbWriteEn ? String(s.wbWriteData | 0) : '—') },
];

export const WaveformViewer: React.FC<WaveformViewerProps> = ({
  trace,
  cycleIdx,
  onChangeCycle,
  programName,
}) => {
  const [cellWidth, setCellWidth] = useState<number>(68);
  const safeIdx = Math.min(Math.max(cycleIdx, 0), Math.max(trace.snapshots.length - 1, 0));
  const snap = trace.snapshots[safeIdx];
  const totalWidth = trace.snapshots.length * cellWidth;

  const vcdText = useMemo(() => generateVcd(trace), [trace]);

  const handleDownloadVcd = () => {
    downloadTextFile('riscv_pipeline.vcd', vcdText, 'application/octet-stream');
  };

  if (!snap) return null;

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Timing Waveform Analyzer</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {programName} · {trace.snapshots.length} clock cycles (10 ns period) · Click any cycle column to move the cursor
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="wave-zoom" className="text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
              Zoom: {cellWidth}px
            </label>
            <input
              id="wave-zoom"
              type="range"
              min={44}
              max={112}
              value={cellWidth}
              onChange={(e) => setCellWidth(Number(e.target.value))}
              className="w-24 accent-blue-700 cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={handleDownloadVcd}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .vcd
          </button>
        </div>
      </div>

      {/* GTKWave-inspired obsidian logic analyzer pane */}
      <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden text-slate-200 font-mono text-xs">
        <div className="flex overflow-x-auto dark-scroll">
          {/* Sticky Signal Names Column */}
          <div className="sticky left-0 z-20 bg-slate-900 border-r border-slate-800 shrink-0 w-[180px]">
            <div className="h-9 px-3 flex items-center justify-between border-b border-slate-800 text-[11px] text-slate-400">
              <span>Signal</span>
              <span>Cursor C{snap.cycle}</span>
            </div>
            {SIGNAL_ROWS.map((row) => {
              const curVal =
                row.kind === 'clk'
                  ? '1'
                  : row.kind === 'bit'
                  ? row.get(snap)
                    ? '1'
                    : '0'
                  : row.get(snap);
              return (
                <div
                  key={row.name}
                  className="h-9 px-3 flex items-center justify-between gap-2 border-b border-slate-800/70"
                >
                  <div className="truncate">
                    <span className="text-slate-100">{row.name}</span>
                    <span className="text-slate-500 text-[10px] ml-1">{row.width}</span>
                  </div>
                  <span
                    className="text-[11px] tabular-nums shrink-0 truncate max-w-[66px]"
                    style={{ color: row.kind === 'clk' ? '#4ade80' : row.color }}
                  >
                    {curVal}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Waveforms Canvas Area */}
          <div className="relative" style={{ width: totalWidth, minWidth: totalWidth }}>
            {/* Time ruler */}
            <div className="h-9 flex border-b border-slate-800 bg-slate-900/60">
              {trace.snapshots.map((s, i) => (
                <button
                  type="button"
                  key={s.cycle}
                  onClick={() => onChangeCycle(i)}
                  style={{ width: cellWidth }}
                  className={`shrink-0 h-full px-1.5 flex flex-col justify-center border-r border-slate-800/60 text-left cursor-pointer transition-colors ${
                    i === safeIdx ? 'bg-blue-600/25 text-blue-200' : 'text-slate-400 hover:bg-slate-800/60'
                  }`}
                >
                  <span className="text-[10px] leading-none tabular-nums">C{s.cycle}</span>
                  <span className="text-[9px] leading-tight text-slate-500 tabular-nums">{i * 10}ns</span>
                </button>
              ))}
            </div>

            {/* Active vertical cursor highlight line */}
            <div
              className="pointer-events-none absolute top-9 bottom-0 bg-blue-500/10 border-l border-r border-blue-400/50 z-10"
              style={{ left: safeIdx * cellWidth, width: cellWidth }}
            />

            {/* Signal tracks */}
            {SIGNAL_ROWS.map((row) => (
              <div
                key={row.name}
                className="h-9 border-b border-slate-800/70 relative flex items-center"
              >
                <svg
                  width={totalWidth}
                  height={36}
                  className="block"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - rect.left;
                    const idx = Math.floor(x / cellWidth);
                    if (idx >= 0 && idx < trace.snapshots.length) {
                      onChangeCycle(idx);
                    }
                  }}
                >
                  {/* Subtle vertical gridlines */}
                  {trace.snapshots.map((s, i) => (
                    <line
                      key={s.cycle}
                      x1={i * cellWidth}
                      y1={0}
                      x2={i * cellWidth}
                      y2={36}
                      stroke="#1e293b"
                      strokeWidth="1"
                    />
                  ))}

                  {row.kind === 'clk' &&
                    trace.snapshots.map((s, i) => {
                      const x0 = i * cellWidth;
                      const xm = x0 + cellWidth / 2;
                      const x1 = x0 + cellWidth;
                      return (
                        <path
                          key={s.cycle}
                          d={`M ${x0} 26 L ${x0} 10 L ${xm} 10 L ${xm} 26 L ${x1} 26`}
                          fill="none"
                          stroke="#4ade80"
                          strokeWidth="1.5"
                        />
                      );
                    })}

                  {row.kind === 'bit' && (() => {
                    let d = '';
                    trace.snapshots.forEach((s, i) => {
                      const x0 = i * cellWidth;
                      const x1 = x0 + cellWidth;
                      const val = row.get(s);
                      const y = val ? 9 : 27;
                      if (i === 0) {
                        d += `M ${x0} ${y} L ${x1} ${y}`;
                      } else {
                        const prevY = row.get(trace.snapshots[i - 1]) ? 9 : 27;
                        if (prevY !== y) d += ` L ${x0} ${y}`;
                        d += ` L ${x1} ${y}`;
                      }
                    });
                    return (
                      <>
                        {trace.snapshots.map((s, i) =>
                          row.get(s) ? (
                            <rect
                              key={s.cycle}
                              x={i * cellWidth}
                              y={9}
                              width={cellWidth}
                              height={18}
                              fill={row.color}
                              opacity="0.16"
                            />
                          ) : null
                        )}
                        <path d={d} fill="none" stroke={row.color} strokeWidth="1.75" />
                      </>
                    );
                  })()}

                  {row.kind === 'bus' &&
                    trace.snapshots.map((s, i) => {
                      const x0 = i * cellWidth;
                      const x1 = x0 + cellWidth;
                      const val = row.get(s);
                      const bevel = 4;
                      const isActive = val !== '—' && val !== '00' && val !== 'END' && val !== 'BUBBLE';
                      return (
                        <g key={s.cycle}>
                          <polygon
                            points={`${x0 + bevel},7 ${x1 - bevel},7 ${x1},18 ${x1 - bevel},29 ${x0 + bevel},29 ${x0},18`}
                            fill={isActive ? row.color : '#0f172a'}
                            fillOpacity={isActive ? 0.14 : 0.6}
                            stroke={isActive ? row.color : '#334155'}
                            strokeWidth="1.1"
                          />
                          <text
                            x={x0 + cellWidth / 2}
                            y={21.5}
                            textAnchor="middle"
                            fontSize="10"
                            fill={isActive ? '#f8fafc' : '#64748b'}
                          >
                            {val.length > Math.floor(cellWidth / 7.5)
                              ? val.slice(0, Math.max(2, Math.floor(cellWidth / 7.5)))
                              : val}
                          </text>
                        </g>
                      );
                    })}
                </svg>
              </div>
            ))}
          </div>
        </div>

        {/* Cursor detail strip */}
        <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span>Cycle {snap.cycle} ({(snap.cycle - 1) * 10} ns)</span>
            <span className="text-slate-600">|</span>
            <span>PC {toHex32(snap.pc)}</span>
            <span className="text-slate-600">|</span>
            <span>IF: {snap.ifAsm}</span>
            <span className="text-slate-600">|</span>
            <span>EX: {snap.idex.asm}</span>
          </div>
          <span className="text-slate-400">
            Open exported file locally: gtkwave riscv_pipeline.vcd waveforms/pipeline_view.gtkw
          </span>
        </div>
      </div>
    </div>
  );
};
