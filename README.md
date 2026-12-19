# 5-Stage Pipelined RISC-V (RV32I) Processor — RV32I Pipeline Lab

A modular, synthesizable **32-bit 5-stage pipelined RISC-V (RV32I) processor** in Verilog-2001 paired with an interactive browser-based pipeline simulator, GTKWave-style waveform analyzer, self-checking verification suite, and one-click RTL repository exporter.

---

## Project Objective

Design and verify a classic five-stage pipelined RV32I processor demonstrating:

1. **IF – Instruction Fetch**: Fetch 32-bit instructions from instruction memory, compute `PC + 4`, and redirect on taken branches/jumps.
2. **ID – Instruction Decode**: Decode opcodes/control signals, read the 32 × 32-bit register file (with write-first WB → ID bypass), sign-extend immediates, and detect load-use hazards.
3. **EX – Execute**: Apply EX/MEM and MEM/WB operand forwarding muxes, execute ALU operations, and resolve `BEQ`, `BNE`, and `JAL` targets.
4. **MEM – Memory Access**: Perform word-aligned reads and writes against data memory (using forwarded `rs2` data for `SW`).
5. **WB – Write Back**: Select between ALU result, loaded memory word, or `PC + 4` link address (`JAL`) and write back to `rd` (`x0` hardwired to `0`).

---

## Supported RV32I Instructions (17)

| Format | Instructions |
|--------|--------------|
| **R-type** | `ADD`, `SUB`, `AND`, `OR`, `XOR`, `SLT` |
| **I-type** | `ADDI`, `ANDI`, `ORI`, `XORI`, `LW` |
| **S-type** | `SW` |
| **B-type** | `BEQ`, `BNE` |
| **U-type** | `LUI`, `AUIPC` |
| **J-type** | `JAL` |

The built-in two-pass assembler also supports `NOP` (`ADDI x0, x0, 0`), labels, decimal/hex immediates, and standard ABI register aliases (`zero`, `ra`, `sp`, `t0`–`t6`, `s0`–`s11`, `a0`–`a7`).

---

## Hardware Modules Included (15 Verilog-2001 Files)

All synthesizable RTL modules are browsable in the **RTL Source** tab and downloadable as a complete `.zip` archive via **Download Project**:

```text
├── rtl/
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
├── testbench/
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
```

---

## Interactive Workbench Features

- **Pipeline**: Cycle-by-cycle interactive 5-stage datapath schematic with live forwarding arcs (`EX/MEM → EX`, `MEM/WB → EX`), stall/flush highlights, playback scrubber, execution timeline matrix, live RV32I assembly editor, register file, data memory viewer, and per-stage signal latch inspector.
- **Waveforms**: GTKWave-style digital timing analyzer synced to the simulation cursor with zoom controls and real `.vcd` export.
- **Verification**: Live execution of 5 self-checking test suites (45 assertions total) plus an RTL edge-case & root-cause bug log.
- **RTL Source**: Syntax-highlighted file browser for every Verilog module, testbench, Makefile, script, GTKWave config, and doc file, with Copy, Save File, and full `.zip` export.
- **Architecture**: Filterable 17-instruction encoding reference, hazard/forwarding policy matrix, and 15-module port inventory.

---

## Running the Web Workbench

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

---

## Running the Verilog Simulation Locally (Icarus Verilog + GTKWave)

Click **Download Project** in the top bar, unzip `riscv-rv32i-5stage-pipeline.zip`, and run:

```bash
chmod +x simulation/run_sim.sh
./simulation/run_sim.sh
gtkwave waveforms/riscv_pipeline.vcd waveforms/pipeline_view.gtkw
```

Or using `make`:

```bash
make -f simulation/Makefile all
make -f simulation/Makefile wave
```

You can also export a `.vcd` trace directly from the **Waveforms** tab and open it locally in GTKWave.

---

## Verification Status

| Target | Status | Details |
|--------|--------|---------|
| **Cycle-accurate browser model** | Verified | **45 / 45 assertions passing** across all 5 test suites (`rv32i-smoke`, `forwarding-stress`, `load-use-stall`, `branch-loop`, `array-memory`) |
| **Icarus Verilog (`iverilog -g2001`)** | Pending local run | All 15 RTL modules and 3 testbenches authored; EDA binaries are not installed in this web container |
| **FPGA synthesis & timing closure** | Pending | Synthesizable Verilog-2001 ready for Vivado, Yosys, or Quartus |
