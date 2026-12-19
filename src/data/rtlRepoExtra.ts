import JSZip from 'jszip';
import { assemble } from '../sim/rv32i';
import { TEST_PROGRAMS } from '../sim/programs';
import { RTL_FILES, RepoFile } from './rtlRepo';

const DEFAULT_HEX = assemble(TEST_PROGRAMS[0].code).hex;

export const EXTRA_REPO_FILES: RepoFile[] = [
  {
    path: 'testbench/tb_riscv_pipeline.v',
    folder: 'testbench',
    language: 'verilog',
    summary: 'Self-checking top-level testbench running program.hex with VCD dump and pass/fail checks.',
    status: 'Verilog Written (Pending iverilog)',
    content: `\`timescale 1ns/1ps
// =============================================================================
// Testbench   : tb_riscv_pipeline
// Description : Top-level self-checking testbench for the 5-stage RV32I core.
//               Generates waveforms/riscv_pipeline.vcd for GTKWave inspection.
// =============================================================================
module tb_riscv_pipeline;

    reg         clk;
    reg         rst;
    wire [31:0] dbg_pc;
    wire [31:0] dbg_if_instr;
    wire [31:0] dbg_alu_result;
    wire        dbg_stall;
    wire        dbg_flush;
    wire        dbg_pc_src;
    wire [1:0]  dbg_forward_a;
    wire [1:0]  dbg_forward_b;

    integer errors = 0;
    integer cycle  = 0;

    riscv_pipeline_top #(
        .IMEM_WORDS (256),
        .DMEM_WORDS (256),
        .MEM_FILE   ("simulation/program.hex")
    ) dut (
        .clk            (clk),
        .rst            (rst),
        .dbg_pc         (dbg_pc),
        .dbg_if_instr   (dbg_if_instr),
        .dbg_alu_result (dbg_alu_result),
        .dbg_stall      (dbg_stall),
        .dbg_flush      (dbg_flush),
        .dbg_pc_src     (dbg_pc_src),
        .dbg_forward_a  (dbg_forward_a),
        .dbg_forward_b  (dbg_forward_b)
    );

    // 100 MHz clock (10 ns period)
    initial clk = 1'b0;
    always #5 clk = ~clk;

    task check_reg;
        input [4:0]  idx;
        input [31:0] expected;
        input [127:0] label;
        begin
            if (dut.u_rf.regs[idx] !== expected) begin
                $display("[FAIL] %0s | x%0d = 0x%08h (expected 0x%08h)",
                         label, idx, dut.u_rf.regs[idx], expected);
                errors = errors + 1;
            end else begin
                $display("[PASS] %0s | x%0d = 0x%08h", label, idx, expected);
            end
        end
    endtask

    task check_mem;
        input [31:0] word_idx;
        input [31:0] expected;
        input [127:0] label;
        begin
            if (dut.u_dmem.mem[word_idx] !== expected) begin
                $display("[FAIL] %0s | mem[%0d] = 0x%08h (expected 0x%08h)",
                         label, word_idx * 4, dut.u_dmem.mem[word_idx], expected);
                errors = errors + 1;
            end else begin
                $display("[PASS] %0s | mem[%0d] = 0x%08h", label, word_idx * 4, expected);
            end
        end
    endtask

    initial begin
        $dumpfile("waveforms/riscv_pipeline.vcd");
        $dumpvars(0, tb_riscv_pipeline);

        rst = 1'b1;
        repeat (2) @(posedge clk);
        rst = 1'b0;

        // Run enough cycles for smoke program to retire through WB
        repeat (40) begin
            @(posedge clk);
            cycle = cycle + 1;
            if (dbg_stall)
                $display("  [CYC %02d] STALL asserted at PC=0x%08h", cycle, dbg_pc);
            if (dbg_flush)
                $display("  [CYC %02d] FLUSH asserted (pc_src=%b) at PC=0x%08h", cycle, dbg_pc_src, dbg_pc);
        end

        $display("---------------------------------------------------------");
        $display("RV32I Smoke Test Assertions (simulation/program.hex)");
        $display("---------------------------------------------------------");
        check_reg(5'd3,  32'd30,         "ADD x3");
        check_reg(5'd4,  32'd10,         "SUB x4");
        check_reg(5'd5,  32'd20,         "AND x5");
        check_reg(5'd6,  32'd30,         "OR  x6");
        check_reg(5'd7,  32'd30,         "XOR x7");
        check_reg(5'd8,  32'd1,          "SLT x8");
        check_reg(5'd9,  32'd14,         "ANDI x9");
        check_reg(5'd10, 32'd15,         "ORI x10");
        check_reg(5'd11, 32'd5,          "XORI x11");
        check_mem(32'd0, 32'd30,         "SW mem[0]");
        check_reg(5'd12, 32'd30,         "LW x12");
        check_reg(5'd13, 32'd40,         "Load-Use ADD x13");
        check_reg(5'd14, 32'h1234_5000,  "LUI x14");
        check_reg(5'd15, 32'd4156,       "AUIPC x15");
        check_reg(5'd16, 32'd0,          "BEQ flush x16");
        check_reg(5'd17, 32'd0,          "BNE flush x17");
        check_reg(5'd18, 32'd84,         "JAL link x18");
        check_reg(5'd19, 32'd0,          "JAL flush x19");
        check_reg(5'd20, 32'd42,         "Final x20");

        if (errors == 0) begin
            $display("SUMMARY: ALL 19 ASSERTIONS PASSED.");
        end else begin
            $display("SUMMARY: %0d ASSERTION(S) FAILED.", errors);
        end
        $finish;
    end

endmodule
`,
  },
  {
    path: 'testbench/tb_alu.v',
    folder: 'testbench',
    language: 'verilog',
    summary: 'Unit testbench verifying all ALU operations including signed SLT edge cases and zero flag.',
    status: 'Verilog Written (Pending iverilog)',
    content: `\`timescale 1ns/1ps
module tb_alu;
    reg  [31:0] a, b;
    reg  [3:0]  op;
    wire [31:0] y;
    wire        zero;
    integer     errors = 0;

    alu dut (.operand_a(a), .operand_b(b), .alu_op(op), .result(y), .zero(zero));

    task verify;
        input [31:0] ia, ib;
        input [3:0]  iop;
        input [31:0] exp;
        input [63:0] name;
        begin
            a = ia; b = ib; op = iop; #5;
            if (y !== exp) begin
                $display("[FAIL] %0s: got 0x%08h exp 0x%08h", name, y, exp);
                errors = errors + 1;
            end
        end
    endtask

    initial begin
        verify(32'd10,   32'd20,   4'b0000, 32'd30,        "ADD");
        verify(32'd20,   32'd20,   4'b0001, 32'd0,         "SUB0");
        if (!zero) begin $display("[FAIL] zero flag not set"); errors = errors + 1; end
        verify(32'h00FF, 32'h0F0F, 4'b0010, 32'h000F,      "AND");
        verify(32'h00F0, 32'h0F00, 4'b0011, 32'h0FF0,      "OR");
        verify(32'h00FF, 32'h0F0F, 4'b0100, 32'h0FF0,      "XOR");
        verify(-32'sd3,  32'sd7,   4'b0101, 32'd1,         "SLTS");
        verify(32'sd7,  -32'sd3,   4'b0101, 32'd0,         "SLTF");
        verify(32'd999,  32'hABCD, 4'b0110, 32'hABCD,      "PASSB");
        $display("tb_alu completed with %0d error(s).", errors);
        $finish;
    end
endmodule
`,
  },
  {
    path: 'testbench/tb_hazard_forwarding.v',
    folder: 'testbench',
    language: 'verilog',
    summary: 'Unit testbench checking EX/MEM vs MEM/WB priority, x0 guard, load-use stall, and flush override.',
    status: 'Verilog Written (Pending iverilog)',
    content: `\`timescale 1ns/1ps
module tb_hazard_forwarding;
    reg  [4:0] id_ex_rs1, id_ex_rs2, ex_mem_rd, mem_wb_rd, id_ex_rd, if_id_rs1, if_id_rs2;
    reg        id_ex_uses_rs1, id_ex_uses_rs2, ex_mem_rw, ex_mem_mr, mem_wb_rw;
    reg        id_ex_mr, id_uses_rs1, id_uses_rs2, pc_src;
    wire [1:0] fwd_a, fwd_b;
    wire       pc_write, if_id_write, if_id_flush, id_ex_flush, stall;
    integer    errors = 0;

    forwarding_unit u_fwd (
        .id_ex_rs1(id_ex_rs1), .id_ex_rs2(id_ex_rs2),
        .id_ex_uses_rs1(id_ex_uses_rs1), .id_ex_uses_rs2(id_ex_uses_rs2),
        .ex_mem_reg_write(ex_mem_rw), .ex_mem_mem_read(ex_mem_mr), .ex_mem_rd(ex_mem_rd),
        .mem_wb_reg_write(mem_wb_rw), .mem_wb_rd(mem_wb_rd),
        .forward_a(fwd_a), .forward_b(fwd_b)
    );

    hazard_detection_unit u_haz (
        .id_ex_mem_read(id_ex_mr), .id_ex_rd(id_ex_rd),
        .if_id_rs1(if_id_rs1), .if_id_rs2(if_id_rs2),
        .id_uses_rs1(id_uses_rs1), .id_uses_rs2(id_uses_rs2),
        .pc_src(pc_src),
        .pc_write(pc_write), .if_id_write(if_id_write),
        .if_id_flush(if_id_flush), .id_ex_flush(id_ex_flush),
        .stall_active(stall)
    );

    initial begin
        // Case 1: Double hazard -> EX/MEM (2'b10) must win over MEM/WB (2'b01)
        id_ex_rs1 = 5'd1; id_ex_rs2 = 5'd2;
        id_ex_uses_rs1 = 1; id_ex_uses_rs2 = 1;
        ex_mem_rw = 1; ex_mem_mr = 0; ex_mem_rd = 5'd1;
        mem_wb_rw = 1; mem_wb_rd = 5'd1;
        #5;
        if (fwd_a !== 2'b10) begin $display("[FAIL] EX/MEM priority"); errors = errors + 1; end

        // Case 2: x0 guard -> never forward x0
        id_ex_rs1 = 5'd0; ex_mem_rd = 5'd0; mem_wb_rd = 5'd0;
        #5;
        if (fwd_a !== 2'b00) begin $display("[FAIL] x0 guard"); errors = errors + 1; end

        // Case 3: Load-use stall
        id_ex_mr = 1; id_ex_rd = 5'd5; if_id_rs1 = 5'd5; if_id_rs2 = 5'd0;
        id_uses_rs1 = 1; id_uses_rs2 = 0; pc_src = 0;
        #5;
        if (!stall || pc_write || if_id_write || !id_ex_flush) begin
            $display("[FAIL] load-use stall"); errors = errors + 1;
        end

        // Case 4: Branch flush overrides load-use stall
        pc_src = 1;
        #5;
        if (stall || !if_id_flush || !id_ex_flush) begin
            $display("[FAIL] flush override"); errors = errors + 1;
        end

        $display("tb_hazard_forwarding completed with %0d error(s).", errors);
        $finish;
    end
endmodule
`,
  },
  {
    path: 'simulation/Makefile',
    folder: 'simulation',
    language: 'makefile',
    summary: 'Icarus Verilog & GTKWave build targets for top-level and unit simulations.',
    status: 'Documentation',
    content: `IVERILOG = iverilog
VVP      = vvp
GTKWAVE  = gtkwave

RTL_SRCS = $(wildcard rtl/*.v)

.PHONY: all unit sim wave clean

all: unit sim

unit:
\t@mkdir -p simulation waveforms
\t$(IVERILOG) -g2001 -o simulation/tb_alu.vvp rtl/alu.v testbench/tb_alu.v
\t$(VVP) simulation/tb_alu.vvp
\t$(IVERILOG) -g2001 -o simulation/tb_haz.vvp rtl/forwarding_unit.v rtl/hazard_detection_unit.v testbench/tb_hazard_forwarding.v
\t$(VVP) simulation/tb_haz.vvp

sim:
\t@mkdir -p simulation waveforms
\t$(IVERILOG) -g2001 -Wall -o simulation/pipeline.vvp $(RTL_SRCS) testbench/tb_riscv_pipeline.v
\t$(VVP) simulation/pipeline.vvp

wave:
\t$(GTKWAVE) waveforms/riscv_pipeline.vcd waveforms/pipeline_view.gtkw &

clean:
\trm -f simulation/*.vvp waveforms/*.vcd
`,
  },
  {
    path: 'simulation/run_sim.sh',
    folder: 'simulation',
    language: 'shell',
    summary: 'One-command Linux/macOS script to compile with Icarus Verilog and open GTKWave.',
    status: 'Documentation',
    content: `#!/usr/bin/env bash
set -euo pipefail

echo "Compiling unit testbenches..."
iverilog -g2001 -o simulation/tb_alu.vvp rtl/alu.v testbench/tb_alu.v
vvp simulation/tb_alu.vvp

iverilog -g2001 -o simulation/tb_haz.vvp rtl/forwarding_unit.v rtl/hazard_detection_unit.v testbench/tb_hazard_forwarding.v
vvp simulation/tb_haz.vvp

echo "Compiling 5-stage RV32I pipeline..."
iverilog -g2001 -Wall -o simulation/pipeline.vvp rtl/*.v testbench/tb_riscv_pipeline.v
vvp simulation/pipeline.vvp

echo "Waveform written to waveforms/riscv_pipeline.vcd"
echo "Inspect with: gtkwave waveforms/riscv_pipeline.vcd waveforms/pipeline_view.gtkw"
`,
  },
  {
    path: 'simulation/program.hex',
    folder: 'simulation',
    language: 'verilog',
    summary: 'Assembled RV32I machine code image for instruction_memory $readmemh initialization.',
    status: 'Verified in JS Model',
    content: DEFAULT_HEX + '\n',
  },
  {
    path: 'waveforms/pipeline_view.gtkw',
    folder: 'waveforms',
    language: 'gtkw',
    summary: 'Pre-configured GTKWave signal group layout for PC, ALU, forwarding, stall, and flush.',
    status: 'Documentation',
    content: `[dumpfile] "waveforms/riscv_pipeline.vcd"
[savefile] "waveforms/pipeline_view.gtkw"
@28
tb_riscv_pipeline.clk
tb_riscv_pipeline.rst
@22
tb_riscv_pipeline.dbg_pc[31:0]
tb_riscv_pipeline.dbg_if_instr[31:0]
tb_riscv_pipeline.dbg_alu_result[31:0]
@28
tb_riscv_pipeline.dbg_forward_a[1:0]
tb_riscv_pipeline.dbg_forward_b[1:0]
tb_riscv_pipeline.dbg_stall
tb_riscv_pipeline.dbg_flush
tb_riscv_pipeline.dbg_pc_src
`,
  },
  {
    path: 'docs/architecture.md',
    folder: 'docs',
    language: 'markdown',
    summary: 'Stage-by-stage microarchitecture guide covering forwarding, stalls, and branch resolution.',
    status: 'Documentation',
    content: `# 5-Stage Pipelined RV32I Architecture

## Pipeline Stages
1. **IF (Instruction Fetch)** — Fetches 32-bit instruction word from instruction memory at \`pc_curr\`, computes \`pc_plus4\`, and selects next PC from \`branch_target\` when \`pc_src = 1\`.
2. **ID (Instruction Decode)** — Decodes opcode/funct3/funct7, reads \`rs1\` and \`rs2\` from the 32x32 register file (with write-first WB→ID bypass), sign-extends immediates, and runs load-use hazard detection.
3. **EX (Execute)** — Applies EX/MEM and MEM/WB operand forwarding muxes, executes ALU operation (\`ADD\`, \`SUB\`, \`AND\`, \`OR\`, \`XOR\`, \`SLT\`, \`PASS_B\`), and resolves \`BEQ\`, \`BNE\`, and \`JAL\` targets.
4. **MEM (Memory Access)** — Reads or writes word-aligned 32-bit data memory using ALU result as address and forwarded \`rs2\` as store data.
5. **WB (Write Back)** — Selects between \`alu_result\`, \`mem_read_data\`, and \`pc_plus4\` (for \`JAL\`), writing back to \`rd\` (when \`rd != 0\`).

## Hazard Resolution Policies
- **EX/MEM → EX Forwarding (\`2'b10\`)**: Highest priority for ALU-to-ALU back-to-back dependencies. Skips loads still in MEM.
- **MEM/WB → EX Forwarding (\`2'b01\`)**: Resolves 2-cycle gaps and forwarded load results after a 1-cycle stall.
- **WB → ID Internal Bypass**: Register file returns \`rd_data\` directly when WB writes the same non-zero register ID reads on the same cycle.
- **Load-Use Stall**: Freezes \`PC\` and \`IF/ID\` for one cycle and clears \`ID/EX\` controls into a bubble.
- **Branch/Jump Flush**: Resolving taken \`BEQ\`/\`BNE\` or \`JAL\` in EX flushes both \`IF/ID\` and \`ID/EX\` (2-cycle branch penalty). Branch flush overrides any load-use stall on the wrong-path ID instruction.
`,
  },
  {
    path: 'docs/verification_plan.md',
    folder: 'docs',
    language: 'markdown',
    summary: 'Verification matrix separating verified JS RTL-model checks from pending EDA tool runs.',
    status: 'Documentation',
    content: `# Verification Plan & Honest Status

| Area | Interactive JS Cycle-Accurate Model | Icarus Verilog (\`iverilog\`) | FPGA Synthesis |
|------|-------------------------------------|-----------------------------|----------------|
| All 17 RV32I instructions | Verified (19/19 assertions pass) | Pending local tool run | Pending |
| Forwarding priority & x0 guard | Verified (8/8 assertions pass) | Pending local tool run | Pending |
| Load-use stalls & no false stall | Verified (7/7 assertions pass) | Pending local tool run | Pending |
| Branch loops & flushes | Verified (5/5 assertions pass) | Pending local tool run | Pending |
| Word-addressed memory & signed SLT | Verified (6/6 assertions pass) | Pending local tool run | Pending |

## Known Edge Cases Caught & Fixed
1. **False load-use stalls on U-type / J-type**: Added \`uses_rs1\` / \`uses_rs2\` flags to \`control_unit.v\` so \`LUI\`, \`AUIPC\`, and \`JAL\` never falsely stall on immediate bits overlapping \`rs1\`/\`rs2\` field positions.
2. **Branch flush vs. stall conflict**: Gated \`stall_active = load_use_hazard && !pc_src\` so a taken branch in EX always overrides a stall triggered by the wrong-path instruction sitting in ID.
3. **Store-data hazard (\`SW\` after \`ADD\`/\`LW\`)**: Connected \`ex_mem_reg.write_data_in\` to \`fwd_rs2_val\` rather than raw \`ex_rs2_data\`.
4. **EX/MEM load forwarding bug**: Guarded EX/MEM forwarding with \`!ex_mem_mem_read\` so a load in MEM does not forward its address calculation as loaded data.
`,
  },
  {
    path: 'README.md',
    folder: 'root',
    language: 'markdown',
    summary: 'Project overview, repository layout, simulation commands, and supported RV32I subset.',
    status: 'Documentation',
    content: `# 5-Stage Pipelined RISC-V (RV32I) Processor

A modular, synthesizable **32-bit 5-stage pipelined RISC-V processor** written in Verilog-2001, paired with a self-checking testbench suite and GTKWave waveform configuration.

## Repository Structure
\`\`\`text
├── rtl/                        # 15 synthesizable Verilog-2001 modules
│   ├── program_counter.v
│   ├── instruction_memory.v
│   ├── register_file.v
│   ├── control_unit.v
│   ├── alu.v
│   ├── imm_gen.v
│   ├── data_memory.v
│   ├── if_id_reg.v
│   ├── id_ex_reg.v
│   ├── ex_mem_reg.v
│   ├── mem_wb_reg.v
│   ├── hazard_detection_unit.v
│   ├── forwarding_unit.v
│   ├── branch_control_unit.v
│   └── riscv_pipeline_top.v
├── testbench/                  # Top-level & unit testbenches
│   ├── tb_riscv_pipeline.v
│   ├── tb_alu.v
│   └── tb_hazard_forwarding.v
├── simulation/
│   ├── Makefile
│   ├── run_sim.sh
│   └── program.hex
├── waveforms/
│   └── pipeline_view.gtkw
├── docs/
│   ├── architecture.md
│   └── verification_plan.md
└── README.md
\`\`\`

## Supported RV32I Instructions (17)
- **R-type**: \`ADD\`, \`SUB\`, \`AND\`, \`OR\`, \`XOR\`, \`SLT\`
- **I-type**: \`ADDI\`, \`ANDI\`, \`ORI\`, \`XORI\`, \`LW\`
- **S-type**: \`SW\`
- **B-type**: \`BEQ\`, \`BNE\`
- **U-type**: \`LUI\`, \`AUIPC\`
- **J-type**: \`JAL\`

## Quick Start (Icarus Verilog + GTKWave)
\`\`\`bash
chmod +x simulation/run_sim.sh
./simulation/run_sim.sh
gtkwave waveforms/riscv_pipeline.vcd waveforms/pipeline_view.gtkw
\`\`\`

## Verification Status
- **Verified in cycle-accurate browser model**: All 5 self-checking test suites (45 total assertions) executed and passing.
- **Pending local EDA run**: Compile and simulate with Icarus Verilog (\`iverilog -g2001\`) because EDA binaries are not pre-installed in the web build container.
- **Pending hardware step**: FPGA synthesis, timing closure, and board bring-up.
`,
  },
];

export const ALL_REPO_FILES: RepoFile[] = [...RTL_FILES, ...EXTRA_REPO_FILES];

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadProjectZip(customProgramHex?: string) {
  const zip = new JSZip();
  for (const file of ALL_REPO_FILES) {
    const content =
      file.path === 'simulation/program.hex' && customProgramHex
        ? customProgramHex + '\n'
        : file.content;
    zip.file(file.path, content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'riscv-rv32i-5stage-pipeline.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
