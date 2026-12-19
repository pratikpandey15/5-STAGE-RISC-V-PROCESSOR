export type InstrFormat = 'R' | 'I' | 'S' | 'B' | 'U' | 'J';

export type InstrMnemonic =
  | 'ADD'
  | 'SUB'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'SLT'
  | 'ADDI'
  | 'ANDI'
  | 'ORI'
  | 'XORI'
  | 'LW'
  | 'SW'
  | 'BEQ'
  | 'BNE'
  | 'LUI'
  | 'AUIPC'
  | 'JAL';

export const OPCODE = {
  R_TYPE: 0b0110011, // 0x33
  I_ALU: 0b0010011,  // 0x13
  LOAD: 0b0000011,   // 0x03
  STORE: 0b0100011,  // 0x23
  BRANCH: 0b1100011, // 0x63
  LUI: 0b0110111,    // 0x37
  AUIPC: 0b0010111,  // 0x17
  JAL: 0b1101111,    // 0x6F
} as const;

export const ALU_OP = {
  ADD: 0b0000,
  SUB: 0b0001,
  AND: 0b0010,
  OR: 0b0011,
  XOR: 0b0100,
  SLT: 0b0101,
  PASS_B: 0b0110,
} as const;

export type AluOpCode = (typeof ALU_OP)[keyof typeof ALU_OP];

export const ALU_OP_NAMES: Record<number, string> = {
  [ALU_OP.ADD]: 'ADD',
  [ALU_OP.SUB]: 'SUB',
  [ALU_OP.AND]: 'AND',
  [ALU_OP.OR]: 'OR',
  [ALU_OP.XOR]: 'XOR',
  [ALU_OP.SLT]: 'SLT',
  [ALU_OP.PASS_B]: 'PASS_B',
};

export interface DecodedInstr {
  word: number;
  opcode: number;
  rd: number;
  rs1: number;
  rs2: number;
  funct3: number;
  funct7: number;
  imm: number;
  format: InstrFormat;
  mnemonic: InstrMnemonic | 'UNKNOWN';
  asm: string;
}

export interface AssembledProgram {
  words: number[];
  sourceLines: { pc: number; word: number; asm: string; raw: string }[];
  labels: Record<string, number>;
  hex: string;
  errors: { line: number; message: string }[];
}

export const REG_ABI_NAMES: string[] = [
  'zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2',
  's0', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5',
  'a6', 'a7', 's2', 's3', 's4', 's5', 's6', 's7',
  's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6',
];

const ABI_TO_INDEX: Record<string, number> = {
  fp: 8,
};
REG_ABI_NAMES.forEach((name, idx) => {
  ABI_TO_INDEX[name] = idx;
});

export const NOP_WORD = 0x00000013; // ADDI x0, x0, 0

export function toHex32(val: number): string {
  return '0x' + (val >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

export function toHexRaw32(val: number): string {
  return (val >>> 0).toString(16).padStart(8, '0');
}

export function signExtend(value: number, bits: number): number {
  const shift = 32 - bits;
  return (value << shift) >> shift;
}

export function parseRegister(token: string): number | null {
  const clean = token.trim().toLowerCase();
  if (/^x([0-9]|[12][0-9]|3[01])$/.test(clean)) {
    return parseInt(clean.slice(1), 10);
  }
  if (clean in ABI_TO_INDEX) {
    return ABI_TO_INDEX[clean];
  }
  return null;
}

function parseImm(token: string): number | null {
  const clean = token.trim();
  if (/^-?0x[0-9a-fA-F]+$/.test(clean)) {
    return parseInt(clean, 16);
  }
  if (/^-?[0-9]+$/.test(clean)) {
    return parseInt(clean, 10);
  }
  return null;
}

export function encodeR(funct7: number, rs2: number, rs1: number, funct3: number, rd: number, opcode: number): number {
  return (
    ((funct7 & 0x7f) << 25) |
    ((rs2 & 0x1f) << 20) |
    ((rs1 & 0x1f) << 15) |
    ((funct3 & 0x7) << 12) |
    ((rd & 0x1f) << 7) |
    (opcode & 0x7f)
  ) >>> 0;
}

export function encodeI(imm: number, rs1: number, funct3: number, rd: number, opcode: number): number {
  return (
    ((imm & 0xfff) << 20) |
    ((rs1 & 0x1f) << 15) |
    ((funct3 & 0x7) << 12) |
    ((rd & 0x1f) << 7) |
    (opcode & 0x7f)
  ) >>> 0;
}

export function encodeS(imm: number, rs2: number, rs1: number, funct3: number, opcode: number): number {
  const imm11_5 = (imm >> 5) & 0x7f;
  const imm4_0 = imm & 0x1f;
  return (
    (imm11_5 << 25) |
    ((rs2 & 0x1f) << 20) |
    ((rs1 & 0x1f) << 15) |
    ((funct3 & 0x7) << 12) |
    (imm4_0 << 7) |
    (opcode & 0x7f)
  ) >>> 0;
}

export function encodeB(imm: number, rs2: number, rs1: number, funct3: number, opcode: number): number {
  const b12 = (imm >> 12) & 0x1;
  const b10_5 = (imm >> 5) & 0x3f;
  const b4_1 = (imm >> 1) & 0xf;
  const b11 = (imm >> 11) & 0x1;
  return (
    (b12 << 31) |
    (b10_5 << 25) |
    ((rs2 & 0x1f) << 20) |
    ((rs1 & 0x1f) << 15) |
    ((funct3 & 0x7) << 12) |
    (b4_1 << 8) |
    (b11 << 7) |
    (opcode & 0x7f)
  ) >>> 0;
}

export function encodeU(imm20: number, rd: number, opcode: number): number {
  return (((imm20 & 0xfffff) << 12) | ((rd & 0x1f) << 7) | (opcode & 0x7f)) >>> 0;
}

export function encodeJ(imm: number, rd: number, opcode: number): number {
  const b20 = (imm >> 20) & 0x1;
  const b10_1 = (imm >> 1) & 0x3ff;
  const b11 = (imm >> 11) & 0x1;
  const b19_12 = (imm >> 12) & 0xff;
  return (
    (b20 << 31) |
    (b10_1 << 21) |
    (b11 << 20) |
    (b19_12 << 12) |
    ((rd & 0x1f) << 7) |
    (opcode & 0x7f)
  ) >>> 0;
}

export function decodeInstruction(word: number): DecodedInstr {
  const u = word >>> 0;
  const opcode = u & 0x7f;
  const rd = (u >>> 7) & 0x1f;
  const funct3 = (u >>> 12) & 0x7;
  const rs1 = (u >>> 15) & 0x1f;
  const rs2 = (u >>> 20) & 0x1f;
  const funct7 = (u >>> 25) & 0x7f;

  if (u === NOP_WORD) {
    return {
      word: u,
      opcode,
      rd,
      rs1,
      rs2,
      funct3,
      funct7,
      imm: 0,
      format: 'I',
      mnemonic: 'ADDI',
      asm: 'NOP',
    };
  }

  switch (opcode) {
    case OPCODE.R_TYPE: {
      let mnemonic: InstrMnemonic | 'UNKNOWN' = 'UNKNOWN';
      if (funct3 === 0b000 && funct7 === 0x00) mnemonic = 'ADD';
      else if (funct3 === 0b000 && funct7 === 0x20) mnemonic = 'SUB';
      else if (funct3 === 0b111 && funct7 === 0x00) mnemonic = 'AND';
      else if (funct3 === 0b110 && funct7 === 0x00) mnemonic = 'OR';
      else if (funct3 === 0b100 && funct7 === 0x00) mnemonic = 'XOR';
      else if (funct3 === 0b010 && funct7 === 0x00) mnemonic = 'SLT';
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm: 0, format: 'R', mnemonic,
        asm: `${mnemonic} x${rd}, x${rs1}, x${rs2}`,
      };
    }
    case OPCODE.I_ALU: {
      const imm = signExtend((u >>> 20) & 0xfff, 12);
      let mnemonic: InstrMnemonic | 'UNKNOWN' = 'UNKNOWN';
      if (funct3 === 0b000) mnemonic = 'ADDI';
      else if (funct3 === 0b111) mnemonic = 'ANDI';
      else if (funct3 === 0b110) mnemonic = 'ORI';
      else if (funct3 === 0b100) mnemonic = 'XORI';
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm, format: 'I', mnemonic,
        asm: `${mnemonic} x${rd}, x${rs1}, ${imm}`,
      };
    }
    case OPCODE.LOAD: {
      const imm = signExtend((u >>> 20) & 0xfff, 12);
      const mnemonic: InstrMnemonic | 'UNKNOWN' = funct3 === 0b010 ? 'LW' : 'UNKNOWN';
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm, format: 'I', mnemonic,
        asm: `${mnemonic} x${rd}, ${imm}(x${rs1})`,
      };
    }
    case OPCODE.STORE: {
      const immRaw = (((u >>> 25) & 0x7f) << 5) | ((u >>> 7) & 0x1f);
      const imm = signExtend(immRaw, 12);
      const mnemonic: InstrMnemonic | 'UNKNOWN' = funct3 === 0b010 ? 'SW' : 'UNKNOWN';
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm, format: 'S', mnemonic,
        asm: `${mnemonic} x${rs2}, ${imm}(x${rs1})`,
      };
    }
    case OPCODE.BRANCH: {
      const b12 = (u >>> 31) & 0x1;
      const b11 = (u >>> 7) & 0x1;
      const b10_5 = (u >>> 25) & 0x3f;
      const b4_1 = (u >>> 8) & 0xf;
      const immRaw = (b12 << 12) | (b11 << 11) | (b10_5 << 5) | (b4_1 << 1);
      const imm = signExtend(immRaw, 13);
      let mnemonic: InstrMnemonic | 'UNKNOWN' = 'UNKNOWN';
      if (funct3 === 0b000) mnemonic = 'BEQ';
      else if (funct3 === 0b001) mnemonic = 'BNE';
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm, format: 'B', mnemonic,
        asm: `${mnemonic} x${rs1}, x${rs2}, ${imm >= 0 ? '+' : ''}${imm}`,
      };
    }
    case OPCODE.LUI: {
      const imm = u & 0xfffff000;
      const imm20 = u >>> 12;
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm: imm | 0, format: 'U', mnemonic: 'LUI',
        asm: `LUI x${rd}, 0x${imm20.toString(16).toUpperCase()}`,
      };
    }
    case OPCODE.AUIPC: {
      const imm = u & 0xfffff000;
      const imm20 = u >>> 12;
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm: imm | 0, format: 'U', mnemonic: 'AUIPC',
        asm: `AUIPC x${rd}, 0x${imm20.toString(16).toUpperCase()}`,
      };
    }
    case OPCODE.JAL: {
      const b20 = (u >>> 31) & 0x1;
      const b19_12 = (u >>> 12) & 0xff;
      const b11 = (u >>> 20) & 0x1;
      const b10_1 = (u >>> 21) & 0x3ff;
      const immRaw = (b20 << 20) | (b19_12 << 12) | (b11 << 11) | (b10_1 << 1);
      const imm = signExtend(immRaw, 21);
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm, format: 'J', mnemonic: 'JAL',
        asm: `JAL x${rd}, ${imm >= 0 ? '+' : ''}${imm}`,
      };
    }
    default:
      return {
        word: u, opcode, rd, rs1, rs2, funct3, funct7, imm: 0, format: 'I', mnemonic: 'UNKNOWN',
        asm: `WORD ${toHex32(u)}`,
      };
  }
}

export function assemble(source: string): AssembledProgram {
  const lines = source.split(/\r?\n/);
  const labels: Record<string, number> = {};
  const errors: { line: number; message: string }[] = [];
  const entries: { lineNum: number; pc: number; text: string; raw: string }[] = [];

  // Pass 1: strip comments and record labels
  let pc = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const withoutComment = raw.replace(/(#|;|\/\/).*$/, '').trim();
    if (!withoutComment) continue;

    let remainder = withoutComment;
    while (remainder.includes(':')) {
      const colonIdx = remainder.indexOf(':');
      const label = remainder.slice(0, colonIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(label)) {
        errors.push({ line: i + 1, message: `Invalid label "${label}"` });
        remainder = '';
        break;
      }
      if (label in labels) {
        errors.push({ line: i + 1, message: `Duplicate label "${label}"` });
      }
      labels[label] = pc;
      remainder = remainder.slice(colonIdx + 1).trim();
    }

    if (remainder) {
      entries.push({ lineNum: i + 1, pc, text: remainder, raw: withoutComment });
      pc += 4;
    }
  }

  // Pass 2: encode instructions
  const words: number[] = [];
  const sourceLines: { pc: number; word: number; asm: string; raw: string }[] = [];

  for (const entry of entries) {
    const parts = entry.text.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    const op = parts[0].toUpperCase();
    const args = parts.slice(1);
    let word = NOP_WORD;
    let err: string | null = null;

    const resolveOffset = (tok: string): number | null => {
      if (tok in labels) return labels[tok] - entry.pc;
      return parseImm(tok);
    };

    switch (op) {
      case 'NOP':
        word = NOP_WORD;
        break;
      case 'ADD':
      case 'SUB':
      case 'AND':
      case 'OR':
      case 'XOR':
      case 'SLT': {
        if (args.length !== 3) {
          err = `${op} expects 3 operands: rd, rs1, rs2`;
          break;
        }
        const rd = parseRegister(args[0]);
        const rs1 = parseRegister(args[1]);
        const rs2 = parseRegister(args[2]);
        if (rd === null || rs1 === null || rs2 === null) {
          err = `Invalid register operand in ${op}`;
          break;
        }
        const spec: Record<string, [number, number]> = {
          ADD: [0x00, 0b000],
          SUB: [0x20, 0b000],
          AND: [0x00, 0b111],
          OR: [0x00, 0b110],
          XOR: [0x00, 0b100],
          SLT: [0x00, 0b010],
        };
        const [f7, f3] = spec[op];
        word = encodeR(f7, rs2, rs1, f3, rd, OPCODE.R_TYPE);
        break;
      }
      case 'ADDI':
      case 'ANDI':
      case 'ORI':
      case 'XORI': {
        if (args.length !== 3) {
          err = `${op} expects 3 operands: rd, rs1, imm`;
          break;
        }
        const rd = parseRegister(args[0]);
        const rs1 = parseRegister(args[1]);
        const imm = parseImm(args[2]);
        if (rd === null || rs1 === null || imm === null) {
          err = `Invalid operand in ${op}`;
          break;
        }
        if (imm < -2048 || imm > 2047) {
          err = `Immediate ${imm} out of 12-bit signed range (-2048..2047)`;
          break;
        }
        const f3Map: Record<string, number> = {
          ADDI: 0b000,
          ANDI: 0b111,
          ORI: 0b110,
          XORI: 0b100,
        };
        word = encodeI(imm, rs1, f3Map[op], rd, OPCODE.I_ALU);
        break;
      }
      case 'LW':
      case 'SW': {
        if (args.length !== 2) {
          err = `${op} expects 2 operands: reg, imm(rs1)`;
          break;
        }
        const rReg = parseRegister(args[0]);
        const memMatch = args[1].match(/^(-?(?:0x[0-9a-fA-F]+|[0-9]+))?\(([^)]+)\)$/);
        if (rReg === null || !memMatch) {
          err = `Invalid memory operand "${args[1]}" (expected offset(base))`;
          break;
        }
        const imm = memMatch[1] ? parseImm(memMatch[1]) : 0;
        const rs1 = parseRegister(memMatch[2]);
        if (imm === null || rs1 === null) {
          err = `Invalid offset or base register in ${op}`;
          break;
        }
        if (imm < -2048 || imm > 2047) {
          err = `Offset ${imm} out of 12-bit signed range`;
          break;
        }
        word = op === 'LW'
          ? encodeI(imm, rs1, 0b010, rReg, OPCODE.LOAD)
          : encodeS(imm, rReg, rs1, 0b010, OPCODE.STORE);
        break;
      }
      case 'BEQ':
      case 'BNE': {
        if (args.length !== 3) {
          err = `${op} expects 3 operands: rs1, rs2, label_or_offset`;
          break;
        }
        const rs1 = parseRegister(args[0]);
        const rs2 = parseRegister(args[1]);
        const off = resolveOffset(args[2]);
        if (rs1 === null || rs2 === null || off === null) {
          err = `Invalid operand or unknown label "${args[2]}"`;
          break;
        }
        if (off % 2 !== 0 || off < -4096 || off > 4094) {
          err = `Branch offset ${off} out of range or misaligned`;
          break;
        }
        word = encodeB(off, rs2, rs1, op === 'BEQ' ? 0b000 : 0b001, OPCODE.BRANCH);
        break;
      }
      case 'LUI':
      case 'AUIPC': {
        if (args.length !== 2) {
          err = `${op} expects 2 operands: rd, imm20`;
          break;
        }
        const rd = parseRegister(args[0]);
        const imm20 = parseImm(args[1]);
        if (rd === null || imm20 === null) {
          err = `Invalid operand in ${op}`;
          break;
        }
        if (imm20 < 0 || imm20 > 0xfffff) {
          err = `Upper immediate ${imm20} out of 20-bit range (0..0xFFFFF)`;
          break;
        }
        word = encodeU(imm20, rd, op === 'LUI' ? OPCODE.LUI : OPCODE.AUIPC);
        break;
      }
      case 'JAL': {
        if (args.length !== 2) {
          err = `JAL expects 2 operands: rd, label_or_offset`;
          break;
        }
        const rd = parseRegister(args[0]);
        const off = resolveOffset(args[1]);
        if (rd === null || off === null) {
          err = `Invalid operand or unknown label "${args[1]}"`;
          break;
        }
        if (off % 2 !== 0 || off < -1048576 || off > 1048574) {
          err = `JAL offset ${off} out of 21-bit signed range`;
          break;
        }
        word = encodeJ(off, rd, OPCODE.JAL);
        break;
      }
      default:
        err = `Unsupported instruction "${op}"`;
    }

    if (err) {
      errors.push({ line: entry.lineNum, message: err });
    } else {
      const dec = decodeInstruction(word);
      words.push(word);
      sourceLines.push({ pc: entry.pc, word, asm: dec.asm, raw: entry.text });
    }
  }

  return {
    words,
    sourceLines,
    labels,
    hex: words.map(toHexRaw32).join('\n'),
    errors,
  };
}
