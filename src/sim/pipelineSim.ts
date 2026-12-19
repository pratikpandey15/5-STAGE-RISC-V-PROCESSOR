import {
  ALU_OP,
  ALU_OP_NAMES,
  NOP_WORD,
  OPCODE,
  decodeInstruction,
  toHex32,
  toHexRaw32,
} from './rv32i';

export interface ControlSignals {
  regWrite: boolean;
  memRead: boolean;
  memWrite: boolean;
  memToReg: boolean;
  aluSrc: boolean;
  branch: boolean;
  branchBne: boolean;
  jump: boolean;
  aluOp: number;
  aluSrcA: 'RS1' | 'PC' | 'ZERO';
  usesRs1: boolean;
  usesRs2: boolean;
}

export interface IFIDReg {
  valid: boolean;
  flushed: boolean;
  pc: number;
  pcPlus4: number;
  instr: number;
  asm: string;
  tag: number; // instruction instance id for timeline matrix
}

export interface IDEXReg {
  valid: boolean;
  bubble: boolean;
  flushed: boolean;
  pc: number;
  pcPlus4: number;
  instr: number;
  asm: string;
  tag: number;
  rs1: number;
  rs2: number;
  rd: number;
  rs1Data: number;
  rs2Data: number;
  imm: number;
  ctrl: ControlSignals;
}

export interface EXMEMReg {
  valid: boolean;
  pc: number;
  pcPlus4: number;
  instr: number;
  asm: string;
  tag: number;
  rd: number;
  aluResult: number;
  writeData: number;
  regWrite: boolean;
  memRead: boolean;
  memWrite: boolean;
  memToReg: boolean;
  jump: boolean;
}

export interface MEMWBReg {
  valid: boolean;
  pc: number;
  pcPlus4: number;
  instr: number;
  asm: string;
  tag: number;
  rd: number;
  aluResult: number;
  memData: number;
  regWrite: boolean;
  memToReg: boolean;
  jump: boolean;
}

export interface HazardSignals {
  pcWrite: boolean;
  ifidWrite: boolean;
  ifidFlush: boolean;
  idexFlush: boolean;
  stallActive: boolean;
  stallReason: string | null;
  branchTaken: boolean;
  jumpTaken: boolean;
  pcSrc: boolean;
  branchTarget: number;
  forwardA: 0 | 1 | 2; // 00=reg, 10=EX/MEM, 01=MEM/WB
  forwardB: 0 | 1 | 2;
  forwardAReason: string | null;
  forwardBReason: string | null;
}

export interface CycleSnapshot {
  cycle: number;
  pc: number;
  ifInstr: number;
  ifAsm: string;
  ifValid: boolean;
  ifTag: number;
  ifid: IFIDReg;
  idex: IDEXReg;
  exmem: EXMEMReg;
  memwb: MEMWBReg;
  hazards: HazardSignals;
  aluOperandA: number;
  aluOperandB: number;
  aluResult: number;
  aluOpName: string;
  wbWriteReg: number;
  wbWriteData: number;
  wbWriteEn: boolean;
  memReadVal: number;
  regs: number[];
  changedRegs: number[];
  dmem: number[]; // first 32 words (128 bytes)
  changedMemWords: number[];
  retiredCount: number;
  stallCount: number;
  flushCount: number;
  forwardCount: number;
  eventNote: string;
}

export interface TimelineEntry {
  tag: number;
  pc: number;
  asm: string;
  stages: Record<number, string>; // cycle -> 'IF' | 'ID' | 'EX' | 'MEM' | 'WB' | 'STALL' | 'FLUSH'
}

export interface SimulationTrace {
  snapshots: CycleSnapshot[];
  timeline: TimelineEntry[];
  finalRegs: number[];
  finalMem: number[];
  metrics: {
    cycles: number;
    retired: number;
    stalls: number;
    flushes: number;
    forwards: number;
    cpi: number;
  };
}

const ZERO_CTRL: ControlSignals = {
  regWrite: false,
  memRead: false,
  memWrite: false,
  memToReg: false,
  aluSrc: false,
  branch: false,
  branchBne: false,
  jump: false,
  aluOp: ALU_OP.ADD,
  aluSrcA: 'RS1',
  usesRs1: false,
  usesRs2: false,
};

export function decodeControl(word: number): ControlSignals {
  const u = word >>> 0;
  const opcode = u & 0x7f;
  const funct3 = (u >>> 12) & 0x7;
  const funct7 = (u >>> 25) & 0x7f;

  switch (opcode) {
    case OPCODE.R_TYPE: {
      let aluOp: number = ALU_OP.ADD;
      if (funct3 === 0b000 && funct7 === 0x20) aluOp = ALU_OP.SUB;
      else if (funct3 === 0b111) aluOp = ALU_OP.AND;
      else if (funct3 === 0b110) aluOp = ALU_OP.OR;
      else if (funct3 === 0b100) aluOp = ALU_OP.XOR;
      else if (funct3 === 0b010) aluOp = ALU_OP.SLT;
      return {
        ...ZERO_CTRL,
        regWrite: true,
        aluOp,
        usesRs1: true,
        usesRs2: true,
      };
    }
    case OPCODE.I_ALU: {
      let aluOp: number = ALU_OP.ADD;
      if (funct3 === 0b111) aluOp = ALU_OP.AND;
      else if (funct3 === 0b110) aluOp = ALU_OP.OR;
      else if (funct3 === 0b100) aluOp = ALU_OP.XOR;
      return {
        ...ZERO_CTRL,
        regWrite: true,
        aluSrc: true,
        aluOp,
        usesRs1: true,
        usesRs2: false,
      };
    }
    case OPCODE.LOAD:
      return {
        ...ZERO_CTRL,
        regWrite: true,
        memRead: true,
        memToReg: true,
        aluSrc: true,
        aluOp: ALU_OP.ADD,
        usesRs1: true,
        usesRs2: false,
      };
    case OPCODE.STORE:
      return {
        ...ZERO_CTRL,
        memWrite: true,
        aluSrc: true,
        aluOp: ALU_OP.ADD,
        usesRs1: true,
        usesRs2: true,
      };
    case OPCODE.BRANCH:
      return {
        ...ZERO_CTRL,
        branch: true,
        branchBne: funct3 === 0b001,
        aluOp: ALU_OP.SUB,
        usesRs1: true,
        usesRs2: true,
      };
    case OPCODE.LUI:
      return {
        ...ZERO_CTRL,
        regWrite: true,
        aluSrc: true,
        aluOp: ALU_OP.PASS_B,
        aluSrcA: 'ZERO',
        usesRs1: false,
        usesRs2: false,
      };
    case OPCODE.AUIPC:
      return {
        ...ZERO_CTRL,
        regWrite: true,
        aluSrc: true,
        aluOp: ALU_OP.ADD,
        aluSrcA: 'PC',
        usesRs1: false,
        usesRs2: false,
      };
    case OPCODE.JAL:
      return {
        ...ZERO_CTRL,
        regWrite: true,
        jump: true,
        aluOp: ALU_OP.ADD,
        aluSrcA: 'PC',
        usesRs1: false,
        usesRs2: false,
      };
    default:
      return { ...ZERO_CTRL };
  }
}

function aluExec(a: number, b: number, op: number): number {
  const ai = a | 0;
  const bi = b | 0;
  switch (op) {
    case ALU_OP.ADD: return (ai + bi) | 0;
    case ALU_OP.SUB: return (ai - bi) | 0;
    case ALU_OP.AND: return ai & bi;
    case ALU_OP.OR: return ai | bi;
    case ALU_OP.XOR: return ai ^ bi;
    case ALU_OP.SLT: return ai < bi ? 1 : 0;
    case ALU_OP.PASS_B: return bi;
    default: return 0;
  }
}

const emptyIFID = (): IFIDReg => ({
  valid: false,
  flushed: false,
  pc: 0,
  pcPlus4: 0,
  instr: NOP_WORD,
  asm: 'BUBBLE',
  tag: -1,
});

const emptyIDEX = (bubble = false, flushed = false): IDEXReg => ({
  valid: false,
  bubble,
  flushed,
  pc: 0,
  pcPlus4: 0,
  instr: NOP_WORD,
  asm: flushed ? 'FLUSH' : bubble ? 'STALL' : 'BUBBLE',
  tag: -1,
  rs1: 0,
  rs2: 0,
  rd: 0,
  rs1Data: 0,
  rs2Data: 0,
  imm: 0,
  ctrl: { ...ZERO_CTRL },
});

const emptyEXMEM = (): EXMEMReg => ({
  valid: false,
  pc: 0,
  pcPlus4: 0,
  instr: NOP_WORD,
  asm: 'BUBBLE',
  tag: -1,
  rd: 0,
  aluResult: 0,
  writeData: 0,
  regWrite: false,
  memRead: false,
  memWrite: false,
  memToReg: false,
  jump: false,
});

const emptyMEMWB = (): MEMWBReg => ({
  valid: false,
  pc: 0,
  pcPlus4: 0,
  instr: NOP_WORD,
  asm: 'BUBBLE',
  tag: -1,
  rd: 0,
  aluResult: 0,
  memData: 0,
  regWrite: false,
  memToReg: false,
  jump: false,
});

export function runPipelineSimulation(programWords: number[], maxCycles = 120): SimulationTrace {
  const DMEM_WORDS = 64;
  const dmem = new Array<number>(DMEM_WORDS).fill(0);
  const regs = new Array<number>(32).fill(0);

  let pc = 0;
  let ifid: IFIDReg = emptyIFID();
  let idex: IDEXReg = emptyIDEX();
  let exmem: EXMEMReg = emptyEXMEM();
  let memwb: MEMWBReg = emptyMEMWB();

  let nextTag = 1;
  let retiredCount = 0;
  let stallCount = 0;
  let flushCount = 0;
  let forwardCount = 0;

  const snapshots: CycleSnapshot[] = [];
  const timelineMap = new Map<number, TimelineEntry>();

  const recordTimeline = (tag: number, entryPc: number, asm: string, cycle: number, stage: string) => {
    if (tag < 0) return;
    let entry = timelineMap.get(tag);
    if (!entry) {
      entry = { tag, pc: entryPc, asm, stages: {} };
      timelineMap.set(tag, entry);
    }
    entry.stages[cycle] = stage;
  };

  for (let cycle = 1; cycle <= maxCycles; cycle++) {
    // 1. Combinational IF fetch
    const wordIdx = pc >>> 2;
    const ifValid = pc >= 0 && pc % 4 === 0 && wordIdx < programWords.length;
    const ifInstr = ifValid ? programWords[wordIdx] : NOP_WORD;
    const ifAsm = ifValid ? decodeInstruction(ifInstr).asm : 'END';
    const ifTag = ifValid ? nextTag : -1;

    // 2. Combinational WB write-back value
    const wbWriteData = memwb.jump
      ? memwb.pcPlus4
      : memwb.memToReg
      ? memwb.memData
      : memwb.aluResult;
    const wbWriteEn = memwb.valid && memwb.regWrite && memwb.rd !== 0;

    // 3. Combinational Forwarding Unit (targets EX stage operands)
    let forwardA: 0 | 1 | 2 = 0;
    let forwardB: 0 | 1 | 2 = 0;
    let forwardAReason: string | null = null;
    let forwardBReason: string | null = null;

    if (idex.valid && idex.ctrl.usesRs1 && idex.rs1 !== 0) {
      if (exmem.valid && exmem.regWrite && !exmem.memRead && exmem.rd === idex.rs1) {
        forwardA = 2;
        forwardAReason = `EX/MEM.x${exmem.rd} → EX.A`;
      } else if (memwb.valid && memwb.regWrite && memwb.rd === idex.rs1) {
        forwardA = 1;
        forwardAReason = `MEM/WB.x${memwb.rd} → EX.A`;
      }
    }

    if (idex.valid && idex.ctrl.usesRs2 && idex.rs2 !== 0) {
      if (exmem.valid && exmem.regWrite && !exmem.memRead && exmem.rd === idex.rs2) {
        forwardB = 2;
        forwardBReason = `EX/MEM.x${exmem.rd} → EX.B`;
      } else if (memwb.valid && memwb.regWrite && memwb.rd === idex.rs2) {
        forwardB = 1;
        forwardBReason = `MEM/WB.x${memwb.rd} → EX.B`;
      }
    }

    const exmemFwdVal = exmem.jump ? exmem.pcPlus4 : exmem.aluResult;

    const fwdRs1Val =
      forwardA === 2 ? exmemFwdVal : forwardA === 1 ? wbWriteData : idex.rs1Data;
    const fwdRs2Val =
      forwardB === 2 ? exmemFwdVal : forwardB === 1 ? wbWriteData : idex.rs2Data;

    // 4. Combinational EX stage ALU & Branch Control
    const aluOperandA =
      idex.ctrl.aluSrcA === 'PC' ? idex.pc : idex.ctrl.aluSrcA === 'ZERO' ? 0 : fwdRs1Val;
    const aluOperandB = idex.ctrl.aluSrc ? idex.imm : fwdRs2Val;
    const aluResult = idex.valid ? aluExec(aluOperandA, aluOperandB, idex.ctrl.aluOp) : 0;

    const branchEq = fwdRs1Val === fwdRs2Val;
    const branchTaken =
      idex.valid &&
      idex.ctrl.branch &&
      ((!idex.ctrl.branchBne && branchEq) || (idex.ctrl.branchBne && !branchEq));
    const jumpTaken = idex.valid && idex.ctrl.jump;
    const pcSrc = branchTaken || jumpTaken;
    const branchTarget = (idex.pc + idex.imm) | 0;

    // 5. Combinational Hazard Detection Unit (Load-Use check)
    const idDecoded = decodeInstruction(ifid.instr);
    const idCtrl = decodeControl(ifid.instr);
    const loadUseMatch =
      ifid.valid &&
      idex.valid &&
      idex.ctrl.memRead &&
      idex.rd !== 0 &&
      ((idCtrl.usesRs1 && idex.rd === idDecoded.rs1) ||
        (idCtrl.usesRs2 && idex.rd === idDecoded.rs2));

    // Branch/Jump resolved in EX overrides any load-use stall for the wrong-path ID instruction
    const stallActive = loadUseMatch && !pcSrc;
    const pcWrite = !stallActive;
    const ifidWrite = !stallActive;
    const ifidFlush = pcSrc;
    const idexFlush = stallActive || pcSrc;

    const stallReason = stallActive
      ? `Load-use hazard: LW x${idex.rd} in EX needed by ${idDecoded.mnemonic} in ID`
      : null;

    // 6. Combinational MEM stage read
    const memWordIdx = (exmem.aluResult >>> 2) % DMEM_WORDS;
    const memReadVal =
      exmem.valid && exmem.memRead && exmem.aluResult >= 0 && memWordIdx < DMEM_WORDS
        ? dmem[memWordIdx]
        : 0;

    // Record timeline for what occupies each stage during this cycle
    if (ifValid && !pcSrc) {
      recordTimeline(ifTag, pc, ifAsm, cycle, 'IF');
    } else if (ifValid && pcSrc) {
      recordTimeline(ifTag, pc, ifAsm, cycle, 'FLUSH');
    }
    if (ifid.valid) {
      recordTimeline(
        ifid.tag,
        ifid.pc,
        ifid.asm,
        cycle,
        pcSrc ? 'FLUSH' : stallActive ? 'STALL' : 'ID'
      );
    }
    if (idex.valid) recordTimeline(idex.tag, idex.pc, idex.asm, cycle, 'EX');
    if (exmem.valid) recordTimeline(exmem.tag, exmem.pc, exmem.asm, cycle, 'MEM');
    if (memwb.valid) recordTimeline(memwb.tag, memwb.pc, memwb.asm, cycle, 'WB');

    // Update running event counters
    if (memwb.valid) retiredCount += 1;
    if (stallActive) stallCount += 1;
    if (pcSrc) flushCount += 1;
    if (forwardA !== 0) forwardCount += 1;
    if (forwardB !== 0) forwardCount += 1;

    // Build clear event annotation
    const notes: string[] = [];
    if (jumpTaken) notes.push(`JAL jumps to ${toHex32(branchTarget)} and flushes IF/ID + ID/EX`);
    else if (branchTaken) notes.push(`Branch taken to ${toHex32(branchTarget)}; flushed IF/ID + ID/EX`);
    if (stallActive) notes.push(`Stalled 1 cycle for load-use on x${idex.rd}`);
    if (forwardAReason) notes.push(forwardAReason);
    if (forwardBReason) notes.push(forwardBReason);
    const eventNote = notes.length > 0 ? notes.join(' · ') : 'Normal pipeline advance';

    // Track register/memory diffs caused on this posedge
    const changedRegs: number[] = [];
    const changedMemWords: number[] = [];

    // 7. Capture current cycle snapshot (showing pipeline state BEFORE posedge updates)
    const regsView = regs.slice();
    const dmemView = dmem.slice(0, 32);

    // Determine what changes at posedge (for clear highlight on this cycle)
    if (wbWriteEn && regs[memwb.rd] !== wbWriteData) {
      changedRegs.push(memwb.rd);
    }
    if (exmem.valid && exmem.memWrite && exmem.aluResult >= 0 && memWordIdx < DMEM_WORDS) {
      if (dmem[memWordIdx] !== exmem.writeData) {
        changedMemWords.push(memWordIdx);
      }
    }

    snapshots.push({
      cycle,
      pc,
      ifInstr,
      ifAsm,
      ifValid,
      ifTag,
      ifid: { ...ifid },
      idex: { ...idex, ctrl: { ...idex.ctrl } },
      exmem: { ...exmem },
      memwb: { ...memwb },
      hazards: {
        pcWrite,
        ifidWrite,
        ifidFlush,
        idexFlush,
        stallActive,
        stallReason,
        branchTaken,
        jumpTaken,
        pcSrc,
        branchTarget,
        forwardA,
        forwardB,
        forwardAReason,
        forwardBReason,
      },
      aluOperandA,
      aluOperandB,
      aluResult,
      aluOpName: ALU_OP_NAMES[idex.ctrl.aluOp] || 'ADD',
      wbWriteReg: wbWriteEn ? memwb.rd : 0,
      wbWriteData,
      wbWriteEn,
      memReadVal,
      regs: regsView,
      changedRegs,
      dmem: dmemView,
      changedMemWords,
      retiredCount,
      stallCount,
      flushCount,
      forwardCount,
      eventNote,
    });

    // 8. Clock edge (posedge clk) state updates
    // WB writes register file
    if (wbWriteEn) {
      regs[memwb.rd] = wbWriteData | 0;
    }
    regs[0] = 0; // x0 hardwired to zero

    // MEM writes data memory
    if (exmem.valid && exmem.memWrite && exmem.aluResult >= 0 && memWordIdx < DMEM_WORDS) {
      dmem[memWordIdx] = exmem.writeData | 0;
    }

    // Read ID stage registers WITH write-first internal forwarding (mirrors register_file.v)
    const idRs1Val =
      idDecoded.rs1 === 0
        ? 0
        : wbWriteEn && memwb.rd === idDecoded.rs1
        ? wbWriteData
        : regs[idDecoded.rs1];
    const idRs2Val =
      idDecoded.rs2 === 0
        ? 0
        : wbWriteEn && memwb.rd === idDecoded.rs2
        ? wbWriteData
        : regs[idDecoded.rs2];

    // Advance MEM/WB <- EX/MEM
    const nextMEMWB: MEMWBReg = exmem.valid
      ? {
          valid: true,
          pc: exmem.pc,
          pcPlus4: exmem.pcPlus4,
          instr: exmem.instr,
          asm: exmem.asm,
          tag: exmem.tag,
          rd: exmem.rd,
          aluResult: exmem.aluResult,
          memData: memReadVal,
          regWrite: exmem.regWrite,
          memToReg: exmem.memToReg,
          jump: exmem.jump,
        }
      : emptyMEMWB();

    // Advance EX/MEM <- ID/EX
    const nextEXMEM: EXMEMReg = idex.valid
      ? {
          valid: true,
          pc: idex.pc,
          pcPlus4: idex.pcPlus4,
          instr: idex.instr,
          asm: idex.asm,
          tag: idex.tag,
          rd: idex.rd,
          aluResult,
          writeData: fwdRs2Val, // Forwarded rs2 ensures SW right after ALU/LW stores the right value
          regWrite: idex.ctrl.regWrite,
          memRead: idex.ctrl.memRead,
          memWrite: idex.ctrl.memWrite,
          memToReg: idex.ctrl.memToReg,
          jump: idex.ctrl.jump,
        }
      : emptyEXMEM();

    // Advance ID/EX <- IF/ID (or insert bubble / flush)
    const nextIDEX: IDEXReg = idexFlush
      ? emptyIDEX(stallActive, pcSrc)
      : ifid.valid
      ? {
          valid: true,
          bubble: false,
          flushed: false,
          pc: ifid.pc,
          pcPlus4: ifid.pcPlus4,
          instr: ifid.instr,
          asm: ifid.asm,
          tag: ifid.tag,
          rs1: idDecoded.rs1,
          rs2: idDecoded.rs2,
          rd: idDecoded.rd,
          rs1Data: idRs1Val,
          rs2Data: idRs2Val,
          imm: idDecoded.imm,
          ctrl: idCtrl,
        }
      : emptyIDEX();

    // Advance IF/ID <- IF
    let nextIFID: IFIDReg = ifid;
    if (ifidFlush) {
      nextIFID = { ...emptyIFID(), flushed: true, asm: 'FLUSH' };
    } else if (ifidWrite) {
      if (ifValid) {
        nextIFID = {
          valid: true,
          flushed: false,
          pc,
          pcPlus4: pc + 4,
          instr: ifInstr,
          asm: ifAsm,
          tag: ifTag,
        };
        nextTag += 1;
      } else {
        nextIFID = emptyIFID();
      }
    }

    // Advance PC
    if (pcSrc) {
      pc = branchTarget;
    } else if (pcWrite) {
      pc = ifValid ? pc + 4 : pc + 4;
    }

    ifid = nextIFID;
    idex = nextIDEX;
    exmem = nextEXMEM;
    memwb = nextMEMWB;

    // Terminate cleanly when pipeline is completely drained and PC is past program end
    const drained =
      !ifValid && !ifid.valid && !idex.valid && !exmem.valid && !memwb.valid && !pcSrc;
    if (drained) {
      break;
    }
  }

  const last = snapshots[snapshots.length - 1];
  const cycles = snapshots.length;
  const retired = last ? last.retiredCount : 0;

  return {
    snapshots,
    timeline: Array.from(timelineMap.values()),
    finalRegs: regs,
    finalMem: dmem,
    metrics: {
      cycles,
      retired,
      stalls: last ? last.stallCount : 0,
      flushes: last ? last.flushCount : 0,
      forwards: last ? last.forwardCount : 0,
      cpi: retired > 0 ? Number((cycles / retired).toFixed(2)) : 0,
    },
  };
}

export function generateVcd(trace: SimulationTrace): string {
  const lines: string[] = [
    '$date',
    `  ${new Date().toISOString()}`,
    '$end',
    '$version',
    '  RV32I Pipeline Lab Simulator 1.0',
    '$end',
    '$timescale 1ns $end',
    '$scope module tb_riscv_pipeline $end',
    '$var wire 1 ! clk $end',
    '$var wire 32 " pc [31:0] $end',
    '$var wire 32 # if_instr [31:0] $end',
    '$var wire 32 $ id_instr [31:0] $end',
    '$var wire 32 % alu_result [31:0] $end',
    '$var wire 2 & forward_a [1:0] $end',
    '$var wire 2 \' forward_b [1:0] $end',
    '$var wire 1 ( stall $end',
    '$var wire 1 ) flush $end',
    '$var wire 1 * pc_src $end',
    '$var wire 1 + wb_we $end',
    '$var wire 5 , wb_rd [4:0] $end',
    '$var wire 32 - wb_data [31:0] $end',
    '$upscope $end',
    '$enddefinitions $end',
  ];

  const bin = (n: number, bits: number) => ((n >>> 0) & ((1 << bits) - 1)).toString(2).padStart(bits, '0');

  trace.snapshots.forEach((s, idx) => {
    const tRise = idx * 10;
    const tFall = tRise + 5;
    lines.push(`#${tRise}`);
    lines.push('1!');
    lines.push(`b${bin(s.pc, 32)} "`);
    lines.push(`b${bin(s.ifInstr, 32)} #`);
    lines.push(`b${bin(s.ifid.instr, 32)} $`);
    lines.push(`b${bin(s.aluResult, 32)} %`);
    lines.push(`b${bin(s.hazards.forwardA, 2)} &`);
    lines.push(`b${bin(s.hazards.forwardB, 2)} '`);
    lines.push(`${s.hazards.stallActive ? 1 : 0}(`);
    lines.push(`${s.hazards.ifidFlush ? 1 : 0})`);
    lines.push(`${s.hazards.pcSrc ? 1 : 0}*`);
    lines.push(`${s.wbWriteEn ? 1 : 0}+`);
    lines.push(`b${bin(s.wbWriteReg, 5)} ,`);
    lines.push(`b${bin(s.wbWriteData, 32)} -`);
    lines.push(`#${tFall}`);
    lines.push('0!');
  });

  return lines.join('\n') + '\n';
}

export function formatSignedOrHex(v: number): string {
  return `${v | 0} (${toHex32(v)})`;
}

export { toHex32, toHexRaw32 };
