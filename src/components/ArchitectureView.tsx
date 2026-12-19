import React, { useState } from 'react';
import { RTL_FILES } from '../data/rtlRepo';

interface IsaRow {
  mnemonic: string;
  format: 'R' | 'I' | 'S' | 'B' | 'U' | 'J';
  opcode: string;
  funct3: string;
  funct7: string;
  aluOp: string;
  operation: string;
  uses: string;
}

const ISA_ROWS: IsaRow[] = [
  { mnemonic: 'ADD', format: 'R', opcode: '0110011', funct3: '000', funct7: '0000000', aluOp: 'ADD', operation: 'rd = rs1 + rs2', uses: 'rs1, rs2' },
  { mnemonic: 'SUB', format: 'R', opcode: '0110011', funct3: '000', funct7: '0100000', aluOp: 'SUB', operation: 'rd = rs1 − rs2', uses: 'rs1, rs2' },
  { mnemonic: 'AND', format: 'R', opcode: '0110011', funct3: '111', funct7: '0000000', aluOp: 'AND', operation: 'rd = rs1 & rs2', uses: 'rs1, rs2' },
  { mnemonic: 'OR', format: 'R', opcode: '0110011', funct3: '110', funct7: '0000000', aluOp: 'OR', operation: 'rd = rs1 | rs2', uses: 'rs1, rs2' },
  { mnemonic: 'XOR', format: 'R', opcode: '0110011', funct3: '100', funct7: '0000000', aluOp: 'XOR', operation: 'rd = rs1 ^ rs2', uses: 'rs1, rs2' },
  { mnemonic: 'SLT', format: 'R', opcode: '0110011', funct3: '010', funct7: '0000000', aluOp: 'SLT', operation: 'rd = (signed rs1 < rs2) ? 1 : 0', uses: 'rs1, rs2' },
  { mnemonic: 'ADDI', format: 'I', opcode: '0010011', funct3: '000', funct7: '—', aluOp: 'ADD', operation: 'rd = rs1 + sext(imm12)', uses: 'rs1' },
  { mnemonic: 'ANDI', format: 'I', opcode: '0010011', funct3: '111', funct7: '—', aluOp: 'AND', operation: 'rd = rs1 & sext(imm12)', uses: 'rs1' },
  { mnemonic: 'ORI', format: 'I', opcode: '0010011', funct3: '110', funct7: '—', aluOp: 'OR', operation: 'rd = rs1 | sext(imm12)', uses: 'rs1' },
  { mnemonic: 'XORI', format: 'I', opcode: '0010011', funct3: '100', funct7: '—', aluOp: 'XOR', operation: 'rd = rs1 ^ sext(imm12)', uses: 'rs1' },
  { mnemonic: 'LW', format: 'I', opcode: '0000011', funct3: '010', funct7: '—', aluOp: 'ADD', operation: 'rd = Mem[rs1 + sext(imm12)]', uses: 'rs1' },
  { mnemonic: 'SW', format: 'S', opcode: '0100011', funct3: '010', funct7: '—', aluOp: 'ADD', operation: 'Mem[rs1 + sext(imm12)] = rs2', uses: 'rs1, rs2' },
  { mnemonic: 'BEQ', format: 'B', opcode: '1100011', funct3: '000', funct7: '—', aluOp: 'SUB', operation: 'if (rs1 == rs2) PC += imm13', uses: 'rs1, rs2' },
  { mnemonic: 'BNE', format: 'B', opcode: '1100011', funct3: '001', funct7: '—', aluOp: 'SUB', operation: 'if (rs1 != rs2) PC += imm13', uses: 'rs1, rs2' },
  { mnemonic: 'LUI', format: 'U', opcode: '0110111', funct3: '—', funct7: '—', aluOp: 'PASS_B', operation: 'rd = imm20 << 12', uses: 'none' },
  { mnemonic: 'AUIPC', format: 'U', opcode: '0010111', funct3: '—', funct7: '—', aluOp: 'ADD', operation: 'rd = PC + (imm20 << 12)', uses: 'none' },
  { mnemonic: 'JAL', format: 'J', opcode: '1101111', funct3: '—', funct7: '—', aluOp: 'ADD', operation: 'rd = PC + 4; PC += imm21', uses: 'none' },
];

const HAZARD_RULES = [
  {
    scenario: 'EX/MEM → EX Data Hazard',
    condition: 'ex_mem.reg_write && !ex_mem.mem_read && ex_mem.rd != 0 && ex_mem.rd == id_ex.rs',
    action: 'Forward 2\'b10 (highest priority) from EX/MEM ALU result or JAL PC+4.',
    penalty: '0 cycles',
  },
  {
    scenario: 'MEM/WB → EX Data Hazard',
    condition: 'mem_wb.reg_write && mem_wb.rd != 0 && mem_wb.rd == id_ex.rs',
    action: 'Forward 2\'b01 from WB mux output (ALU, loaded word, or JAL link).',
    penalty: '0 cycles',
  },
  {
    scenario: 'WB → ID Same-Cycle Access',
    condition: 'mem_wb.reg_write && mem_wb.rd != 0 && mem_wb.rd == if_id.rs',
    action: 'Internal write-first bypass inside register_file.v returns rd_data.',
    penalty: '0 cycles',
  },
  {
    scenario: 'Load-Use Data Hazard',
    condition: 'id_ex.mem_read && id_ex.rd != 0 && match on used ID rs1/rs2',
    action: 'pc_write = 0, if_id_write = 0, inject bubble into ID/EX.',
    penalty: '1 cycle stall',
  },
  {
    scenario: 'Taken Branch / JAL in EX',
    condition: 'pc_src == 1 (BEQ/BNE taken or unconditional JAL)',
    action: 'Redirect PC to PC+imm, flush IF/ID & ID/EX (overrides stall).',
    penalty: '2 cycle flush',
  },
];

export const ArchitectureView: React.FC = () => {
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'R' | 'I' | 'S' | 'B' | 'U' | 'J'>('ALL');
  const filteredIsa =
    formatFilter === 'ALL' ? ISA_ROWS : ISA_ROWS.filter((r) => r.format === formatFilter);

  return (
    <div className="space-y-6">
      {/* RV32I Instruction Set Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Supported RV32I Instruction Subset (17 Instructions)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Exact opcodes, function fields, ALU modes, and operand-use masks matching rtl/control_unit.v
            </p>
          </div>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(['ALL', 'R', 'I', 'S', 'B', 'U', 'J'] as const).map((fmt) => (
              <button
                type="button"
                key={fmt}
                onClick={() => setFormatFilter(fmt)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  formatFilter === fmt
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse font-mono tabular-nums">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Mnemonic</th>
                <th className="text-center px-3 py-2 font-medium">Fmt</th>
                <th className="text-left px-3 py-2 font-medium">Opcode</th>
                <th className="text-left px-3 py-2 font-medium">funct3</th>
                <th className="text-left px-3 py-2 font-medium">funct7</th>
                <th className="text-left px-3 py-2 font-medium">ALU Op</th>
                <th className="text-left px-3 py-2 font-medium">Uses</th>
                <th className="text-left px-4 py-2 font-medium">Operation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredIsa.map((r) => (
                <tr key={r.mnemonic} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2 font-semibold text-slate-900">{r.mnemonic}</td>
                  <td className="px-3 py-2 text-center text-slate-600">{r.format}</td>
                  <td className="px-3 py-2 text-slate-600">{r.opcode}</td>
                  <td className="px-3 py-2 text-slate-600">{r.funct3}</td>
                  <td className="px-3 py-2 text-slate-600">{r.funct7}</td>
                  <td className="px-3 py-2 text-blue-700">{r.aluOp}</td>
                  <td className="px-3 py-2 text-slate-500">{r.uses}</td>
                  <td className="px-4 py-2 font-sans text-slate-800">{r.operation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hazard & Forwarding Resolution Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Hazard Detection, Forwarding &amp; Branch Policy
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Scenario</th>
                <th className="text-left px-4 py-2 font-medium">Condition</th>
                <th className="text-left px-4 py-2 font-medium">Hardware Action</th>
                <th className="text-right px-4 py-2 font-medium">Penalty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {HAZARD_RULES.map((h) => (
                <tr key={h.scenario} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                    {h.scenario}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                    {h.condition}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">{h.action}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-900 whitespace-nowrap tabular-nums">
                    {h.penalty}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 15 RTL Modules Inventory */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Verilog-2001 Hardware Module Inventory ({RTL_FILES.length} Modules)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Module File</th>
                <th className="text-left px-4 py-2 font-medium">Responsibility</th>
                <th className="text-left px-4 py-2 font-medium">Key Interface Ports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {RTL_FILES.map((m) => (
                <tr key={m.path} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {m.path}
                  </td>
                  <td className="px-4 py-2 text-slate-700">{m.summary}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500">
                    {m.ports}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
