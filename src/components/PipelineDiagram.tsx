import React from 'react';
import { CycleSnapshot, toHex32 } from '../sim/pipelineSim';

export type StageKey = 'IF' | 'ID' | 'EX' | 'MEM' | 'WB';

interface PipelineDiagramProps {
  snapshot: CycleSnapshot;
  selectedStage: StageKey;
  onSelectStage: (stage: StageKey) => void;
}

const SHORT_ASM = (text: string) => (text.length > 18 ? text.slice(0, 17) + '…' : text);

export const PipelineDiagram: React.FC<PipelineDiagramProps> = ({
  snapshot,
  selectedStage,
  onSelectStage,
}) => {
  const { hazards, ifid, idex, exmem, memwb } = snapshot;

  const fwdAEx = hazards.forwardA === 2;
  const fwdAMem = hazards.forwardA === 1;
  const fwdBEx = hazards.forwardB === 2;
  const fwdBMem = hazards.forwardB === 1;
  const hasExFwd = fwdAEx || fwdBEx;
  const hasMemFwd = fwdAMem || fwdBMem;
  const isStall = hazards.stallActive;
  const isFlush = hazards.pcSrc;

  const stageBorder = (stage: StageKey, special?: 'stall' | 'flush' | 'active') => {
    if (selectedStage === stage) return '#0f172a';
    if (special === 'flush') return '#b91c1c';
    if (special === 'stall') return '#b45309';
    if (special === 'active') return '#1d4ed8';
    return '#cbd5e1';
  };

  const stageFill = (stage: StageKey, special?: 'stall' | 'flush') => {
    if (special === 'flush') return '#fef2f2';
    if (special === 'stall') return '#fffbeb';
    if (selectedStage === stage) return '#f1f5f9';
    return '#ffffff';
  };

  const regFill = (flushed: boolean, stalled = false) => {
    if (flushed) return '#fee2e2';
    if (stalled) return '#fef3c7';
    return '#e2e8f0';
  };

  const regStroke = (flushed: boolean, stalled = false) => {
    if (flushed) return '#b91c1c';
    if (stalled) return '#b45309';
    return '#64748b';
  };

  return (
    <div className="w-full overflow-x-auto bg-white border border-slate-200 rounded-lg">
      <div className="min-w-[980px] p-4">
        {/* Compact semantic legend row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 mb-3 border-b border-slate-100 text-xs text-slate-600">
          <div className="flex items-center gap-4">
            <span className="font-medium text-slate-900">5-Stage RV32I Datapath</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>Click any stage to inspect latched pipeline registers</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
            <span className="flex items-center gap-1.5 text-blue-700">
              <span className="inline-block w-3 h-0.5 bg-blue-700" /> EX/MEM → EX
            </span>
            <span className="flex items-center gap-1.5 text-teal-700">
              <span className="inline-block w-3 h-0.5 bg-teal-700" /> MEM/WB → EX
            </span>
            <span className="flex items-center gap-1.5 text-amber-700">
              <span className="inline-block w-3 h-0.5 bg-amber-700" /> STALL
            </span>
            <span className="flex items-center gap-1.5 text-red-700">
              <span className="inline-block w-3 h-0.5 bg-red-700" /> FLUSH
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 1120 355"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Interactive 5-stage RV32I pipelined processor datapath diagram"
        >
          <defs>
            <marker id="arrow-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
            </marker>
            <marker id="arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d4ed8" />
            </marker>
            <marker id="arrow-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e" />
            </marker>
            <marker id="arrow-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#b91c1c" />
            </marker>
            <marker id="arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#b45309" />
            </marker>
          </defs>

          {/* Subtle blueprint background dot grid */}
          <pattern id="draft-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="#e2e8f0" />
          </pattern>
          <rect x="0" y="0" width="1120" height="355" fill="url(#draft-grid)" opacity="0.65" />

          {/* Main horizontal data flow buses between stages */}
          <line x1="194" y1="152" x2="218" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="252" y1="152" x2="274" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="428" y1="152" x2="452" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="486" y1="152" x2="508" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="664" y1="152" x2="688" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="722" y1="152" x2="744" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="896" y1="152" x2="920" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />
          <line x1="954" y1="152" x2="976" y2="152" stroke="#64748b" strokeWidth="1.75" markerEnd="url(#arrow-slate)" />

          {/* WB -> ID writeback return path (bottom routing) */}
          <path
            d="M 1036 226 L 1036 322 L 350 322 L 350 229"
            fill="none"
            stroke={snapshot.wbWriteEn ? '#0f766e' : '#94a3b8'}
            strokeWidth={snapshot.wbWriteEn ? 2 : 1.25}
            strokeDasharray={snapshot.wbWriteEn ? undefined : '4 3'}
            markerEnd={snapshot.wbWriteEn ? 'url(#arrow-teal)' : 'url(#arrow-slate)'}
          />
          <text
            x="694"
            y="314"
            textAnchor="middle"
            className="font-mono"
            fontSize="10.5"
            fill={snapshot.wbWriteEn ? '#0f766e' : '#64748b'}
          >
            {snapshot.wbWriteEn
              ? `WB Write: x${snapshot.wbWriteReg} ← ${snapshot.wbWriteData | 0} (${toHex32(snapshot.wbWriteData)})`
              : 'WB Write-Back Bus (idle)'}
          </text>

          {/* Branch Redirect & Flush Path (top routing from EX back to PC, IF/ID, ID/EX) */}
          <path
            d="M 586 78 L 586 30 L 116 30 L 116 74"
            fill="none"
            stroke={isFlush ? '#b91c1c' : '#cbd5e1'}
            strokeWidth={isFlush ? 2.4 : 1.2}
            strokeDasharray={isFlush ? undefined : '5 4'}
            markerEnd={isFlush ? 'url(#arrow-red)' : 'url(#arrow-slate)'}
          />
          {/* Flush taps down to IF/ID and ID/EX */}
          <line
            x1="235"
            y1="30"
            x2="235"
            y2="71"
            stroke={hazards.ifidFlush ? '#b91c1c' : '#cbd5e1'}
            strokeWidth={hazards.ifidFlush ? 2 : 1}
            strokeDasharray={hazards.ifidFlush ? undefined : '4 3'}
            markerEnd={hazards.ifidFlush ? 'url(#arrow-red)' : undefined}
          />
          <line
            x1="469"
            y1="30"
            x2="469"
            y2="71"
            stroke={isFlush ? '#b91c1c' : '#cbd5e1'}
            strokeWidth={isFlush ? 2 : 1}
            strokeDasharray={isFlush ? undefined : '4 3'}
            markerEnd={isFlush ? 'url(#arrow-red)' : undefined}
          />
          <text
            x="351"
            y="22"
            textAnchor="middle"
            className="font-mono"
            fontSize="10.5"
            fontWeight={isFlush ? '600' : '400'}
            fill={isFlush ? '#b91c1c' : '#64748b'}
          >
            {isFlush
              ? `pc_src = 1 · Redirect ${toHex32(hazards.branchTarget)} · Flush IF/ID & ID/EX`
              : 'Branch / JAL Redirect Path (pc_src = 0)'}
          </text>

          {/* Hazard Detection Stall Lines (ID -> PC, IF/ID, ID/EX) */}
          <path
            d="M 350 78 L 350 54 L 152 54 L 152 74"
            fill="none"
            stroke={isStall ? '#b45309' : '#e2e8f0'}
            strokeWidth={isStall ? 2 : 1}
            markerEnd={isStall ? 'url(#arrow-amber)' : undefined}
          />
          <line
            x1="224"
            y1="54"
            x2="224"
            y2="71"
            stroke={isStall ? '#b45309' : '#e2e8f0'}
            strokeWidth={isStall ? 2 : 1}
            markerEnd={isStall ? 'url(#arrow-amber)' : undefined}
          />
          <line
            x1="458"
            y1="54"
            x2="458"
            y2="71"
            stroke={isStall ? '#b45309' : '#e2e8f0'}
            strokeWidth={isStall ? 2 : 1}
            markerEnd={isStall ? 'url(#arrow-amber)' : undefined}
          />
          {isStall && (
            <text
              x="295"
              y="48"
              textAnchor="middle"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill="#b45309"
            >
              STALL: pc_write=0 · if_id_write=0 · bubble→ID/EX
            </text>
          )}

          {/* Forwarding Arc: EX/MEM -> EX */}
          <path
            d="M 705 228 L 705 262 L 602 262 L 602 229"
            fill="none"
            stroke={hasExFwd ? '#1d4ed8' : '#cbd5e1'}
            strokeWidth={hasExFwd ? 2.4 : 1.2}
            strokeDasharray={hasExFwd ? undefined : '4 3'}
            markerEnd={hasExFwd ? 'url(#arrow-blue)' : 'url(#arrow-slate)'}
          />
          <text
            x="654"
            y="255"
            textAnchor="middle"
            className="font-mono"
            fontSize="9.8"
            fontWeight={hasExFwd ? '600' : '400'}
            fill={hasExFwd ? '#1d4ed8' : '#64748b'}
          >
            {hasExFwd
              ? `EX/MEM FWD (${fwdAEx ? 'A' : ''}${fwdAEx && fwdBEx ? '+' : ''}${fwdBEx ? 'B' : ''})`
              : 'EX/MEM→EX'}
          </text>

          {/* Forwarding Arc: MEM/WB -> EX */}
          <path
            d="M 937 228 L 937 290 L 570 290 L 570 229"
            fill="none"
            stroke={hasMemFwd ? '#0f766e' : '#cbd5e1'}
            strokeWidth={hasMemFwd ? 2.4 : 1.2}
            strokeDasharray={hasMemFwd ? undefined : '4 3'}
            markerEnd={hasMemFwd ? 'url(#arrow-teal)' : 'url(#arrow-slate)'}
          />
          <text
            x="764"
            y="283"
            textAnchor="middle"
            className="font-mono"
            fontSize="9.8"
            fontWeight={hasMemFwd ? '600' : '400'}
            fill={hasMemFwd ? '#0f766e' : '#64748b'}
          >
            {hasMemFwd
              ? `MEM/WB FWD (${fwdAMem ? 'A' : ''}${fwdAMem && fwdBMem ? '+' : ''}${fwdBMem ? 'B' : ''})`
              : 'MEM/WB→EX'}
          </text>

          {/* ================= STAGE 1: IF ================= */}
          <g onClick={() => onSelectStage('IF')} style={{ cursor: 'pointer' }}>
            <rect
              x="40"
              y="78"
              width="154"
              height="148"
              rx="6"
              fill={stageFill('IF', isStall ? 'stall' : undefined)}
              stroke={stageBorder('IF', isStall ? 'stall' : snapshot.ifValid ? 'active' : undefined)}
              strokeWidth={selectedStage === 'IF' ? 2.2 : 1.3}
            />
            <text x="54" y="99" className="font-sans" fontSize="12" fontWeight="700" fill="#0f172a">
              IF
            </text>
            <text x="72" y="99" className="font-sans" fontSize="11" fill="#64748b">
              Instruction Fetch
            </text>
            <line x1="52" y1="108" x2="182" y2="108" stroke="#e2e8f0" strokeWidth="1" />
            <text x="54" y="128" className="font-mono" fontSize="10.5" fill="#475569">
              PC: {toHex32(snapshot.pc)}
            </text>
            <text x="54" y="148" className="font-mono" fontSize="10.5" fill="#475569">
              IR: {toHex32(snapshot.ifInstr)}
            </text>
            <rect x="52" y="162" width="130" height="28" rx="4" fill="#f1f5f9" />
            <text x="117" y="180" textAnchor="middle" className="font-mono" fontSize="10.5" fontWeight="600" fill="#0f172a">
              {SHORT_ASM(snapshot.ifAsm)}
            </text>
            <text
              x="54"
              y="212"
              className="font-mono"
              fontSize="10"
              fill={isStall ? '#b45309' : '#64748b'}
            >
              {isStall ? 'pc_write = 0 (HOLD)' : `next: ${toHex32(isFlush ? hazards.branchTarget : snapshot.pc + 4)}`}
            </text>
          </g>

          {/* ================= IF/ID REGISTER ================= */}
          <g>
            <rect
              x="218"
              y="74"
              width="34"
              height="154"
              rx="4"
              fill={regFill(ifid.flushed || hazards.ifidFlush, isStall)}
              stroke={regStroke(ifid.flushed || hazards.ifidFlush, isStall)}
              strokeWidth="1.3"
            />
            <text
              x="235"
              y="151"
              textAnchor="middle"
              transform="rotate(-90 235 151)"
              className="font-mono"
              fontSize="10.5"
              fontWeight="600"
              fill="#0f172a"
            >
              IF / ID
            </text>
          </g>

          {/* ================= STAGE 2: ID ================= */}
          <g onClick={() => onSelectStage('ID')} style={{ cursor: 'pointer' }}>
            <rect
              x="274"
              y="78"
              width="154"
              height="148"
              rx="6"
              fill={stageFill('ID', hazards.ifidFlush ? 'flush' : isStall ? 'stall' : undefined)}
              stroke={stageBorder('ID', hazards.ifidFlush ? 'flush' : isStall ? 'stall' : ifid.valid ? 'active' : undefined)}
              strokeWidth={selectedStage === 'ID' ? 2.2 : 1.3}
            />
            <text x="288" y="99" className="font-sans" fontSize="12" fontWeight="700" fill="#0f172a">
              ID
            </text>
            <text x="307" y="99" className="font-sans" fontSize="11" fill="#64748b">
              Decode & Regs
            </text>
            <line x1="286" y1="108" x2="416" y2="108" stroke="#e2e8f0" strokeWidth="1" />
            <text x="288" y="128" className="font-mono" fontSize="10.5" fill="#475569">
              PC: {ifid.valid ? toHex32(ifid.pc) : '—'}
            </text>
            <text x="288" y="148" className="font-mono" fontSize="10.5" fill="#475569">
              RegFile · ImmGen
            </text>
            <rect
              x="286"
              y="162"
              width="130"
              height="28"
              rx="4"
              fill={ifid.flushed ? '#fee2e2' : '#f1f5f9'}
            />
            <text x="351" y="180" textAnchor="middle" className="font-mono" fontSize="10.5" fontWeight="600" fill="#0f172a">
              {SHORT_ASM(ifid.asm)}
            </text>
            <text
              x="288"
              y="212"
              className="font-mono"
              fontSize="10"
              fill={hazards.ifidFlush ? '#b91c1c' : isStall ? '#b45309' : '#64748b'}
            >
              {hazards.ifidFlush ? 'FLUSH → NOP' : isStall ? 'HAZARD STALL' : 'Hazard Unit: OK'}
            </text>
          </g>

          {/* ================= ID/EX REGISTER ================= */}
          <g>
            <rect
              x="452"
              y="74"
              width="34"
              height="154"
              rx="4"
              fill={regFill(idex.flushed || isFlush, isStall || idex.bubble)}
              stroke={regStroke(idex.flushed || isFlush, isStall || idex.bubble)}
              strokeWidth="1.3"
            />
            <text
              x="469"
              y="151"
              textAnchor="middle"
              transform="rotate(-90 469 151)"
              className="font-mono"
              fontSize="10.5"
              fontWeight="600"
              fill="#0f172a"
            >
              ID / EX
            </text>
          </g>

          {/* ================= STAGE 3: EX ================= */}
          <g onClick={() => onSelectStage('EX')} style={{ cursor: 'pointer' }}>
            <rect
              x="508"
              y="78"
              width="156"
              height="148"
              rx="6"
              fill={stageFill('EX', isFlush ? 'flush' : undefined)}
              stroke={stageBorder('EX', isFlush ? 'flush' : idex.valid ? 'active' : undefined)}
              strokeWidth={selectedStage === 'EX' ? 2.2 : 1.3}
            />
            <text x="522" y="99" className="font-sans" fontSize="12" fontWeight="700" fill="#0f172a">
              EX
            </text>
            <text x="543" y="99" className="font-sans" fontSize="11" fill="#64748b">
              ALU & Branch
            </text>
            <line x1="520" y1="108" x2="652" y2="108" stroke="#e2e8f0" strokeWidth="1" />
            <text x="522" y="128" className="font-mono" fontSize="10.5" fill="#475569">
              {idex.valid ? `Op: ${snapshot.aluOpName}` : 'Op: —'}
            </text>
            <text x="522" y="148" className="font-mono" fontSize="10.5" fill="#475569">
              {idex.valid ? `Res: ${snapshot.aluResult | 0}` : 'Res: —'}
            </text>
            <rect x="520" y="162" width="132" height="28" rx="4" fill={idex.bubble ? '#fef3c7' : '#f1f5f9'} />
            <text x="586" y="180" textAnchor="middle" className="font-mono" fontSize="10.5" fontWeight="600" fill="#0f172a">
              {SHORT_ASM(idex.asm)}
            </text>
            <text
              x="522"
              y="212"
              className="font-mono"
              fontSize="10"
              fill={hasExFwd ? '#1d4ed8' : hasMemFwd ? '#0f766e' : '#64748b'}
            >
              {`fwdA=${hazards.forwardA.toString(2).padStart(2, '0')} fwdB=${hazards.forwardB.toString(2).padStart(2, '0')}`}
            </text>
          </g>

          {/* ================= EX/MEM REGISTER ================= */}
          <g>
            <rect x="688" y="74" width="34" height="154" rx="4" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.3" />
            <text
              x="705"
              y="151"
              textAnchor="middle"
              transform="rotate(-90 705 151)"
              className="font-mono"
              fontSize="10.5"
              fontWeight="600"
              fill="#0f172a"
            >
              EX / MEM
            </text>
          </g>

          {/* ================= STAGE 4: MEM ================= */}
          <g onClick={() => onSelectStage('MEM')} style={{ cursor: 'pointer' }}>
            <rect
              x="744"
              y="78"
              width="152"
              height="148"
              rx="6"
              fill={stageFill('MEM')}
              stroke={stageBorder('MEM', exmem.valid ? 'active' : undefined)}
              strokeWidth={selectedStage === 'MEM' ? 2.2 : 1.3}
            />
            <text x="758" y="99" className="font-sans" fontSize="12" fontWeight="700" fill="#0f172a">
              MEM
            </text>
            <text x="792" y="99" className="font-sans" fontSize="11" fill="#64748b">
              Data Memory
            </text>
            <line x1="756" y1="108" x2="884" y2="108" stroke="#e2e8f0" strokeWidth="1" />
            <text x="758" y="128" className="font-mono" fontSize="10.5" fill="#475569">
              {exmem.valid ? `Addr: ${exmem.aluResult | 0}` : 'Addr: —'}
            </text>
            <text x="758" y="148" className="font-mono" fontSize="10.5" fill="#475569">
              {exmem.memWrite ? `SW: ${exmem.writeData | 0}` : exmem.memRead ? `LW: ${snapshot.memReadVal | 0}` : 'No Mem Op'}
            </text>
            <rect x="756" y="162" width="128" height="28" rx="4" fill="#f1f5f9" />
            <text x="820" y="180" textAnchor="middle" className="font-mono" fontSize="10.5" fontWeight="600" fill="#0f172a">
              {SHORT_ASM(exmem.asm)}
            </text>
            <text x="758" y="212" className="font-mono" fontSize="10" fill="#64748b">
              {exmem.memRead ? 'mem_read = 1' : exmem.memWrite ? 'mem_write = 1' : 'bypass'}
            </text>
          </g>

          {/* ================= MEM/WB REGISTER ================= */}
          <g>
            <rect x="920" y="74" width="34" height="154" rx="4" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.3" />
            <text
              x="937"
              y="151"
              textAnchor="middle"
              transform="rotate(-90 937 151)"
              className="font-mono"
              fontSize="10.5"
              fontWeight="600"
              fill="#0f172a"
            >
              MEM / WB
            </text>
          </g>

          {/* ================= STAGE 5: WB ================= */}
          <g onClick={() => onSelectStage('WB')} style={{ cursor: 'pointer' }}>
            <rect
              x="976"
              y="78"
              width="120"
              height="148"
              rx="6"
              fill={stageFill('WB')}
              stroke={stageBorder('WB', memwb.valid ? 'active' : undefined)}
              strokeWidth={selectedStage === 'WB' ? 2.2 : 1.3}
            />
            <text x="990" y="99" className="font-sans" fontSize="12" fontWeight="700" fill="#0f172a">
              WB
            </text>
            <text x="1015" y="99" className="font-sans" fontSize="11" fill="#64748b">
              Write Back
            </text>
            <line x1="988" y1="108" x2="1084" y2="108" stroke="#e2e8f0" strokeWidth="1" />
            <text x="990" y="128" className="font-mono" fontSize="10.5" fill="#475569">
              {snapshot.wbWriteEn ? `rd: x${snapshot.wbWriteReg}` : 'rd: —'}
            </text>
            <text x="990" y="148" className="font-mono" fontSize="10.5" fill="#475569">
              {snapshot.wbWriteEn ? `val: ${snapshot.wbWriteData | 0}` : 'we: 0'}
            </text>
            <rect x="988" y="162" width="96" height="28" rx="4" fill="#f1f5f9" />
            <text x="1036" y="180" textAnchor="middle" className="font-mono" fontSize="10" fontWeight="600" fill="#0f172a">
              {SHORT_ASM(memwb.asm).slice(0, 12)}
            </text>
            <text x="990" y="212" className="font-mono" fontSize="10" fill={snapshot.wbWriteEn ? '#0f766e' : '#64748b'}>
              {snapshot.wbWriteEn ? 'reg_write = 1' : 'idle'}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
