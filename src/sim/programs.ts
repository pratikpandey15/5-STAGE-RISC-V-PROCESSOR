export interface ProgramAssertion {
  label: string;
  type: 'reg' | 'mem' | 'metric';
  target: number | 'stalls' | 'flushes' | 'forwards';
  expected: number;
  compare?: 'eq' | 'gte';
}

export interface TestProgram {
  id: string;
  name: string;
  category: string;
  summary: string;
  code: string;
  assertions: ProgramAssertion[];
}

export const TEST_PROGRAMS: TestProgram[] = [
  {
    id: 'rv32i-smoke',
    name: 'All RV32I Instructions',
    category: 'ISA Coverage',
    summary: 'Exercises all 17 supported instructions: R, I, S, B, U, and J types with self-checking assertions.',
    code: `# All 17 RV32I Instructions Verification
ADDI  x1, x0, 10        # x1 = 10
ADDI  x2, x0, 20        # x2 = 20
ADD   x3, x1, x2        # x3 = 30 (forwarding)
SUB   x4, x2, x1        # x4 = 10
AND   x5, x3, x2        # x5 = 30 & 20 = 20
OR    x6, x1, x2        # x6 = 10 | 20 = 30
XOR   x7, x1, x2        # x7 = 10 ^ 20 = 30
SLT   x8, x1, x2        # x8 = (10 < 20) = 1
ANDI  x9, x3, 15        # x9 = 30 & 15 = 14
ORI   x10, x1, 5        # x10 = 10 | 5 = 15
XORI  x11, x1, 15       # x11 = 10 ^ 15 = 5
SW    x3, 0(x0)         # mem[0] = 30
LW    x12, 0(x0)        # x12 = 30
ADD   x13, x12, x1      # x13 = 40 (load-use stall!)
LUI   x14, 0x12345      # x14 = 0x12345000
AUIPC x15, 1            # x15 = PC(60) + 0x1000
BEQ   x1, x4, eq_ok     # 10 == 10 (taken, flushes next)
ADDI  x16, x0, 99       # flushed! must stay 0
eq_ok:
BNE   x1, x2, bne_ok    # 10 != 20 (taken, flushes next)
ADDI  x17, x0, 99       # flushed! must stay 0
bne_ok:
JAL   x18, done         # x18 = PC+4, jump to done
ADDI  x19, x0, 99       # flushed! must stay 0
done:
ADDI  x20, x0, 42       # final marker x20 = 42`,
    assertions: [
      { label: 'x3 = ADD(10, 20)', type: 'reg', target: 3, expected: 30 },
      { label: 'x4 = SUB(20, 10)', type: 'reg', target: 4, expected: 10 },
      { label: 'x5 = AND(30, 20)', type: 'reg', target: 5, expected: 20 },
      { label: 'x6 = OR(10, 20)', type: 'reg', target: 6, expected: 30 },
      { label: 'x7 = XOR(10, 20)', type: 'reg', target: 7, expected: 30 },
      { label: 'x8 = SLT(10, 20)', type: 'reg', target: 8, expected: 1 },
      { label: 'x9 = ANDI(30, 15)', type: 'reg', target: 9, expected: 14 },
      { label: 'x10 = ORI(10, 5)', type: 'reg', target: 10, expected: 15 },
      { label: 'x11 = XORI(10, 15)', type: 'reg', target: 11, expected: 5 },
      { label: 'mem[0] = SW(30)', type: 'mem', target: 0, expected: 30 },
      { label: 'x12 = LW(mem[0])', type: 'reg', target: 12, expected: 30 },
      { label: 'x13 = 30 + 10 (after stall)', type: 'reg', target: 13, expected: 40 },
      { label: 'x14 = LUI 0x12345', type: 'reg', target: 14, expected: 0x12345000 | 0 },
      { label: 'x15 = AUIPC(PC=60, 1)', type: 'reg', target: 15, expected: (60 + 0x1000) | 0 },
      { label: 'x16 flushed on BEQ', type: 'reg', target: 16, expected: 0 },
      { label: 'x17 flushed on BNE', type: 'reg', target: 17, expected: 0 },
      { label: 'x18 = JAL link (PC+4=84)', type: 'reg', target: 18, expected: 84 },
      { label: 'x19 flushed on JAL', type: 'reg', target: 19, expected: 0 },
      { label: 'x20 = 42', type: 'reg', target: 20, expected: 42 },
    ],
  },
  {
    id: 'forwarding-stress',
    name: 'Forwarding & Double Hazards',
    category: 'Data Hazards',
    summary: 'Back-to-back ALU dependencies testing EX/MEM priority over MEM/WB, WB→ID bypass, and x0 guard.',
    code: `# Forwarding Priority & x0 Guard
ADDI x1, x0, 5          # x1 = 5
ADDI x1, x1, 7          # EX/MEM fwd -> x1 = 12
ADD  x1, x1, x1         # EX/MEM fwd on both A & B -> x1 = 24
SUB  x2, x1, x1         # x2 = 0
ADDI x3, x0, 1          # x3 = 1
ADD  x4, x1, x3         # MEM/WB fwd x1=24, EX/MEM fwd x3=1 -> x4 = 25
ADDI x0, x0, 999        # illegal write to x0 must be ignored
ADD  x5, x0, x4         # x5 = 0 + 25 = 25 (x0 guard!)
SW   x5, 4(x0)          # forwarded rs2 -> mem[4] = 25`,
    assertions: [
      { label: 'x1 = double hazard result', type: 'reg', target: 1, expected: 24 },
      { label: 'x2 = 24 - 24', type: 'reg', target: 2, expected: 0 },
      { label: 'x4 = 24 + 1 (MEM/WB + EX/MEM)', type: 'reg', target: 4, expected: 25 },
      { label: 'x0 remains hardwired 0', type: 'reg', target: 0, expected: 0 },
      { label: 'x5 = 0 + 25 (no x0 forward)', type: 'reg', target: 5, expected: 25 },
      { label: 'mem[4] = 25 (store fwd)', type: 'mem', target: 1, expected: 25 },
      { label: 'Forwarding events >= 6', type: 'metric', target: 'forwards', expected: 6, compare: 'gte' },
      { label: 'Zero unnecessary stalls', type: 'metric', target: 'stalls', expected: 0 },
    ],
  },
  {
    id: 'load-use-stall',
    name: 'Load-Use Hazard & Stall',
    category: 'Pipeline Control',
    summary: 'Verifies hardware stall insertion for LW→ADD and LW→SW dependencies and zero false stalls on LUI.',
    code: `# Load-Use Hazard Detection
ADDI x1, x0, 100        # x1 = 100
SW   x1, 0(x0)          # mem[0] = 100
LW   x2, 0(x0)          # x2 = 100 (load)
ADD  x3, x2, x1         # STALL 1 cycle! x3 = 200
SW   x3, 4(x0)          # mem[4] = 200
LW   x4, 4(x0)          # x4 = 200 (load)
LUI  x5, 2              # NO stall (LUI does not read rs1/rs2)
ADD  x6, x4, x5         # x6 = 200 + 0x2000 = 8392
LW   x7, 0(x0)          # x7 = 100 (load)
SW   x7, 8(x0)          # STALL 1 cycle for rs2! mem[8] = 100`,
    assertions: [
      { label: 'x2 = LW(mem[0])', type: 'reg', target: 2, expected: 100 },
      { label: 'x3 = 100 + 100', type: 'reg', target: 3, expected: 200 },
      { label: 'mem[4] = 200', type: 'mem', target: 1, expected: 200 },
      { label: 'x4 = LW(mem[4])', type: 'reg', target: 4, expected: 200 },
      { label: 'x6 = 200 + 8192', type: 'reg', target: 6, expected: 8392 },
      { label: 'mem[8] = 100 (after stall)', type: 'mem', target: 2, expected: 100 },
      { label: 'Exactly 2 stall cycles (no false stall)', type: 'metric', target: 'stalls', expected: 2 },
    ],
  },
  {
    id: 'branch-loop',
    name: 'Branch Loop (Sum 1..5)',
    category: 'Control Flow',
    summary: 'Computes 1+2+3+4+5 = 15 in a BNE loop, verifying repeated branch flushes and fall-through exit.',
    code: `# Sum 1 + 2 + 3 + 4 + 5 = 15
ADDI x1, x0, 0          # sum = 0
ADDI x2, x0, 1          # i = 1
ADDI x3, x0, 6          # limit = 6
loop:
ADD  x1, x1, x2         # sum += i
ADDI x2, x2, 1          # i++
BNE  x2, x3, loop       # while (i != 6)
SW   x1, 0(x0)          # mem[0] = 15
ADDI x4, x1, 5          # x4 = 20`,
    assertions: [
      { label: 'x1 = sum(1..5) = 15', type: 'reg', target: 1, expected: 15 },
      { label: 'x2 = final counter 6', type: 'reg', target: 2, expected: 6 },
      { label: 'mem[0] = 15', type: 'mem', target: 0, expected: 15 },
      { label: 'x4 = 20', type: 'reg', target: 4, expected: 20 },
      { label: 'Exactly 4 branch flushes', type: 'metric', target: 'flushes', expected: 4 },
    ],
  },
  {
    id: 'array-memory',
    name: 'Memory Array Read / Write',
    category: 'Memory Stage',
    summary: 'Writes four consecutive 32-bit words, reads them back with offsets, and verifies negative SLT.',
    code: `# Word-Addressed Data Memory Test
ADDI x1, x0, 16         # base address = 16
ADDI x2, x0, 7          # a = 7
ADDI x3, x0, -3         # b = -3
SW   x2, 0(x1)          # mem[16] = 7
SW   x3, 4(x1)          # mem[20] = -3
ADD  x4, x2, x3         # x4 = 4
SW   x4, 8(x1)          # mem[24] = 4
LW   x5, 0(x1)          # x5 = 7
LW   x6, 4(x1)          # x6 = -3
SLT  x7, x6, x5         # (-3 < 7) signed = 1
SLT  x8, x5, x6         # (7 < -3) signed = 0
SW   x7, 12(x1)         # mem[28] = 1`,
    assertions: [
      { label: 'mem[16] = 7', type: 'mem', target: 4, expected: 7 },
      { label: 'mem[20] = -3', type: 'mem', target: 5, expected: -3 },
      { label: 'mem[24] = 4', type: 'mem', target: 6, expected: 4 },
      { label: 'x7 = SLT(-3, 7) = 1', type: 'reg', target: 7, expected: 1 },
      { label: 'x8 = SLT(7, -3) = 0', type: 'reg', target: 8, expected: 0 },
      { label: 'mem[28] = 1', type: 'mem', target: 7, expected: 1 },
    ],
  },
];
