# 5-Stage Pipelined RISC-V (RV32I) Processor — RV32I Pipeline Lab

[![ISA](https://img.shields.io/badge/ISA-RISC--V%20RV32I%20(17%20Instr)-003262.svg)](https://riscv.org/technical/specifications/)
[![HDL](https://img.shields.io/badge/HDL-Verilog--2001-blue.svg)](#hardware-modules)
[![Pipeline](https://img.shields.io/badge/Pipeline-5--Stage%20(IF%7CID%7CEX%7CMEM%7CWB)-informational.svg)](#pipeline-architecture)
[![Browser Model](https://img.shields.io/badge/Browser%20Model-45%2F45%20Assertions%20Pass-brightgreen.svg)](#verification-status)
[![RTL Sim](https://img.shields.io/badge/Icarus%20Verilog-Pending%20Local%20Run-yellow.svg)](#verification-status)
[![Synthesis](https://img.shields.io/badge/FPGA%20Synthesis-Pending-lightgrey.svg)](#verification-status)

A modular, synthesizable **32-bit 5-stage pipelined RISC-V (RV32I) processor** written in **Verilog-2001**, paired with an interactive browser-based pipeline simulator, a GTKWave-style waveform analyzer, a built-in two-pass assembler, a self-checking verification suite, and a one-click RTL repository exporter.

---

## Table of Contents

- [Overview & Highlights](#overview--highlights)
- [Pipeline Architecture](#pipeline-architecture)
  - [Datapath & Hazard-Control Diagram](#datapath--hazard-control-diagram)
  - [Stage-by-Stage Breakdown](#stage-by-stage-breakdown)
  - [Hazard Detection, Forwarding & Control Flow](#hazard-detection-forwarding--control-flow)
  - [Pipeline Execution Timing Examples](#pipeline-execution-timing-examples)
- [Supported RV32I Instruction Set (17)](#supported-rv32i-instruction-set-17)
  - [Instruction Encoding & Semantics](#instruction-encoding--semantics)
  - [Built-In Two-Pass Assembler](#built-in-two-pass-assembler)
- [Hardware Modules](#hardware-modules)
- [Interactive Web Workbench](#interactive-web-workbench)
- [Exported RTL Repository Structure](#exported-rtl-repository-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Running the Web Workbench](#running-the-web-workbench)
  - [Running the Verilog Simulation Locally](#running-the-verilog-simulation-locally)
  - [Viewing Waveforms](#viewing-waveforms)
- [Verification Status](#verification-status)
  - [Test Suites](#test-suites)
  - [Verification Matrix](#verification-matrix)
- [Scope & Limitations](#scope--limitations)
- [Documentation](#documentation)

---

## Overview & Highlights

- **Classic 5-Stage In-Order RV32I Core**: Implements `IF`, `ID`, `EX`, `MEM`, and `WB` stages separated by dedicated pipeline registers (`IF/ID`, `ID/EX`, `EX/MEM`, `MEM/WB`).
- **Complete Hazard Mitigation**:
  - Full data forwarding from `EX/MEM → EX` and `MEM/WB → EX` (plus forwarded `rs2` store data for `SW`).
  - Write-first `WB → ID` register-file bypass to eliminate same-cycle read-after-write conflicts.
  - Hardware load-use hazard detection with automatic 1-cycle stall/bubble insertion.
  - `EX`-stage branch and jump resolution (`BEQ`, `BNE`, `JAL`) with pipeline flush on taken redirects.
- **17 Core RV32I Instructions**: Covers all six standard base instruction formats (`R`, `I`, `S`, `B`, `U`, `J`), plus the `NOP` pseudo-instruction in the assembler.
- **15 Synthesizable Verilog-2001 Modules**: Cleanly partitioned RTL compatible with `iverilog -g2001`, Vivado, Yosys, and Quartus, accompanied by 3 standalone testbenches.
- **Zero-Setup Browser Lab**: Assemble, step, scrub, inspect latches, visualize forwarding arcs, inspect GTKWave-style waveforms, export real `.vcd` traces, and download the complete RTL repository as `riscv-rv32i-5stage-pipeline.zip`.

---

## Pipeline Architecture

### Datapath & Hazard-Control Diagram

```text
               +-----------------------------------------------------------------+
               |              Branch / Jump Redirect (PC + Flush)                |
               v                                                                 |
  +--------+  [ ]  +--------+  [ ]  +--------------+  [ ]  +--------+  [ ]  +----+---+
  |   IF   |  [I]  |   ID   |  [I]  |      EX      |  [E]  |  MEM   |  [M]  |   WB   |
  |        |  [F]  |        |  [D]  |              |  [X]  |        |  [E]  |        |
  |  PC    |  [/]  | Ctrl   |  [/]  | Fwd Mux A/B  |  [/]  | Data   |  [/]  | WB Mux |
  |  PC+4  |->[I]->| RegFile|->[E]->| ALU          |->[M]->| Memory |->[W]->| ALU /  |
  |  IMEM  |  [D]  | ImmGen |  [X]  | Branch Ctrl  |  [E]  | (LW/SW)|  [B]  | MEM /  |
  +---+----+  [ ]  +---+----+  [ ]  +------+-------+  [M]  +---+----+  [ ]  | PC+4   |
      ^                |  ^                ^   ^               |            +----+---+
      | stall          |  | WB->ID bypass  |   |               |                 |
      |                v  +----------------)---)---------------)-----------------+
      |        +---------------+           |   |               |  EX/MEM -> EX   |
      +--------|    Hazard     |           |   +---------------+                 |
               | Detection Unit|           |                      MEM/WB -> EX   |
               +---------------+           +-------------------------------------+
                                                      (Forwarding Unit)
```

### Stage-by-Stage Breakdown

| Stage | Name | Primary Responsibilities | Key Modules |
|---|---|---|---|
| **IF** | Instruction Fetch | Fetches 32-bit instructions from instruction memory, computes `PC + 4`, and redirects `PC` on taken branches/jumps. | `program_counter.v`, `instruction_memory.v`, `if_id_reg.v` |
| **ID** | Instruction Decode | Decodes opcodes and control signals, reads the 32 × 32-bit register file (with write-first `WB → ID` bypass), sign-extends immediates, and detects load-use hazards. | `control_unit.v`, `register_file.v`, `imm_gen.v`, `hazard_detection_unit.v`, `id_ex_reg.v` |
| **EX** | Execute | Selects ALU operands via `EX/MEM` and `MEM/WB` forwarding muxes, executes ALU operations, and resolves `BEQ`, `BNE`, and `JAL` targets. | `alu.v`, `forwarding_unit.v`, `branch_control_unit.v`, `ex_mem_reg.v` |
| **MEM** | Memory Access | Performs word-aligned reads (`LW`) and writes (`SW`) against data memory, using forwarded `rs2` data for `SW`. | `data_memory.v`, `mem_wb_reg.v` |
| **WB** | Write Back | Selects between ALU result, loaded memory word, or `PC + 4` link address (`JAL`) and writes back to `rd` (`x0` hardwired to `0`). | `register_file.v`, `riscv_pipeline_top.v` |

### Hazard Detection, Forwarding & Control Flow

| Hazard Type | Trigger Condition | Resolution Mechanism | Penalty |
|---|---|---|---|
| **EX Data Hazard (RAW)** | Producer in `EX/MEM` writes `rd != x0` matching consumer `rs1`/`rs2` in `EX` | Forward `EX/MEM` result directly to `EX` ALU operand mux (highest priority) | `0` cycles |
| **MEM Data Hazard (RAW)** | Producer in `MEM/WB` writes `rd != x0` matching consumer `rs1`/`rs2` in `EX` (not superseded by `EX/MEM`) | Forward `MEM/WB` write-back value to `EX` ALU operand mux | `0` cycles |
| **Store-Data Hazard** | `SW` depends on a preceding instruction's `rd` for its `rs2` store value | Forward updated `rs2` data to `MEM` write-data path | `0` cycles |
| **WB/ID Same-Cycle RAW** | Instruction in `WB` writes `rd != x0` while instruction in `ID` reads the same register | Write-first `WB → ID` bypass inside `register_file.v` | `0` cycles |
| **Load-Use Hazard** | `LW` in `ID/EX` writes `rd != x0` consumed by the immediately following instruction in `ID` | Hold `PC` and `IF/ID`, insert a bubble (`NOP`) into `ID/EX`, then forward from `MEM/WB` | `1` cycle |
| **Control Hazard** | Taken `BEQ`, `BNE`, or `JAL` resolved in `EX` | Redirect `PC` to branch/jump target and flush wrong-path instructions in `IF/ID` and `ID/EX` | `2` cycles (taken) |

### Pipeline Execution Timing Examples

**Load-Use Stall + Forwarding (1-cycle bubble):**

```text
Cycle:          1     2     3     4     5     6     7
LW  x1, 0(x2)  [IF]  [ID]  [EX]  [MEM] [WB]
                                    \____ MEM/WB -> EX forward
ADD x3, x1, x4       [IF]  [ID]  [ * ] [EX]  [MEM] [WB]
                                 stall
```

**Taken Branch / Jump (resolved in `EX`):**

```text
Cycle:          1     2     3     4     5     6
BEQ x1, x2, L  [IF]  [ID]  [EX]  [MEM] [WB]   (taken -> redirect PC to L)
instr + 4            [IF]  [ID]  [ X ]        (flushed)
instr + 8                  [IF]  [ X ]        (flushed)
L: target                        [IF]  [ID]  [EX]
```

---

## Supported RV32I Instruction Set (17)

### Instruction Encoding & Semantics

| Format | Mnemonic | Opcode | `funct3` | `funct7` | Operation |
|---|---|---|---|---|---|
| **R-type** | `ADD` | `0110011` | `000` | `0000000` | `rd = rs1 + rs2` |
| **R-type** | `SUB` | `0110011` | `000` | `0100000` | `rd = rs1 - rs2` |
| **R-type** | `AND` | `0110011` | `111` | `0000000` | `rd = rs1 & rs2` |
| **R-type** | `OR` | `0110011` | `110` | `0000000` | `rd = rs1 \| rs2` |
| **R-type** | `XOR` | `0110011` | `100` | `0000000` | `rd = rs1 ^ rs2` |
| **R-type** | `SLT` | `0110011` | `010` | `0000000` | `rd = (signed(rs1) < signed(rs2)) ? 1 : 0` |
| **I-type** | `ADDI` | `0010011` | `000` | — | `rd = rs1 + sext(imm)` |
| **I-type** | `ANDI` | `0010011` | `111` | — | `rd = rs1 & sext(imm)` |
| **I-type** | `ORI` | `0010011` | `110` | — | `rd = rs1 \| sext(imm)` |
| **I-type** | `XORI` | `0010011` | `100` | — | `rd = rs1 ^ sext(imm)` |
| **I-type** | `LW` | `0000011` | `010` | — | `rd = MEM[rs1 + sext(imm)][31:0]` |
| **S-type** | `SW` | `0100011` | `010` | — | `MEM[rs1 + sext(imm)][31:0] = rs2` |
| **B-type** | `BEQ` | `1100011` | `000` | — | `if (rs1 == rs2) PC = PC + sext(imm)` |
| **B-type** | `BNE` | `1100011` | `001` | — | `if (rs1 != rs2) PC = PC + sext(imm)` |
| **U-type** | `LUI` | `0110111` | — | — | `rd = imm << 12` |
| **U-type** | `AUIPC` | `0010111` | — | — | `rd = PC + (imm << 12)` |
| **J-type** | `JAL` | `1101111` | — | — | `rd = PC + 4; PC = PC + sext(imm)` |

### Built-In Two-Pass Assembler

The browser workbench includes a two-pass RV32I assembler supporting:

- **Pseudo-instruction**: `NOP` (expands to `ADDI x0, x0, 0`).
- **Labels**: Forward and backward branch/jump label resolution across two passes.
- **Immediates**: Decimal and hexadecimal literals.
- **Register names**: Architectural names (`x0`–`x31`) and standard ABI aliases:
  - `zero` (`x0`), `ra` (`x1`), `sp` (`x2`)
  - `t0`–`t6` (temporaries)
  - `s0`–`s11` (saved registers)
  - `a0`–`a7` (function arguments / return values)

---

## Hardware Modules

All **15 synthesizable Verilog-2001 RTL files** can be inspected in the **RTL Source** tab and exported together via **Download Project**.

| Category | File | Responsibility |
|---|---|---|
| **Top-Level** | `rtl/riscv_pipeline_top.v` | Integrates all 5 stages, pipeline registers, forwarding, hazard detection, and branch control. |
| **Fetch & Memory** | `rtl/program_counter.v` | 32-bit PC register supporting reset, stall hold, `PC + 4`, and branch/jump redirect. |
| **Fetch & Memory** | `rtl/instruction_memory.v` | 32-bit instruction memory (initialized for simulation via `simulation/program.hex`). |
| **Fetch & Memory** | `rtl/data_memory.v` | Word-aligned 32-bit read/write data memory for `LW` and `SW`. |
| **Decode & Datapath** | `rtl/control_unit.v` | Main opcode/funct decoder generating ALU, memory, branch, and write-back control signals. |
| **Decode & Datapath** | `rtl/register_file.v` | 32 × 32-bit general-purpose register file with `x0` hardwired to `0` and write-first `WB → ID` bypass. |
| **Decode & Datapath** | `rtl/imm_gen.v` | Immediate extractor and sign-extender for `I`, `S`, `B`, `U`, and `J` formats. |
| **Decode & Datapath** | `rtl/alu.v` | 32-bit arithmetic/logic unit supporting `ADD`, `SUB`, `AND`, `OR`, `XOR`, and `SLT` (plus address/upper-imm ops). |
| **Pipeline Registers** | `rtl/if_id_reg.v` | `IF/ID` pipeline register with stall enable and flush support. |
| **Pipeline Registers** | `rtl/id_ex_reg.v` | `ID/EX` pipeline register with bubble/flush clearing for load-use stalls and taken branches. |
| **Pipeline Registers** | `rtl/ex_mem_reg.v` | `EX/MEM` pipeline register carrying ALU result, forwarded store data, `rd`, and control signals. |
| **Pipeline Registers** | `rtl/mem_wb_reg.v` | `MEM/WB` pipeline register carrying ALU result, loaded word, `PC + 4`, `rd`, and WB controls. |
| **Hazard & Control** | `rtl/hazard_detection_unit.v` | Detects load-use dependencies and generates PC/IF-ID stall and ID-EX bubble signals. |
| **Hazard & Control** | `rtl/forwarding_unit.v` | Computes `EX/MEM → EX` and `MEM/WB → EX` forwarding mux selects with `x0` suppression and priority. |
| **Hazard & Control** | `rtl/branch_control_unit.v` | Evaluates `BEQ`, `BNE`, and `JAL` conditions in `EX` and drives PC redirect/flush signals. |

---

## Interactive Web Workbench

| Tab | Capabilities |
|---|---|
| **Pipeline** | Cycle-by-cycle interactive 5-stage datapath schematic with live forwarding arcs (`EX/MEM → EX`, `MEM/WB → EX`), stall/flush highlights, playback scrubber, execution timeline matrix, live RV32I assembly editor, register file viewer, data memory viewer, and per-stage signal latch inspector. |
| **Waveforms** | GTKWave-style digital timing analyzer synchronized to the simulation cursor, featuring zoom controls and real `.vcd` trace export. |
| **Verification** | Live execution of 5 self-checking test suites (45 assertions total) alongside an RTL edge-case and root-cause bug log. |
| **RTL Source** | Syntax-highlighted file browser for every Verilog module, testbench, Makefile, script, GTKWave layout, and doc file, with **Copy**, **Save File**, and full `.zip` export (`riscv-rv32i-5stage-pipeline.zip`). |
| **Architecture** | Filterable 17-instruction encoding reference, hazard/forwarding policy matrix, and 15-module port inventory. |

---

## Exported RTL Repository Structure

```text
riscv-rv32i-5stage-pipeline/
├── rtl/
│   ├── program_counter.v         # PC register with stall & redirect
│   ├── instruction_memory.v      # 32-bit instruction memory
│   ├── register_file.v           # 32x32 register file (write-first WB->ID bypass)
│   ├── control_unit.v            # Opcode/funct control decoder
│   ├── alu.v                     # 32-bit ALU
│   ├── imm_gen.v                 # I/S/B/U/J immediate generator
│   ├── data_memory.v             # Word-aligned data memory
│   ├── if_id_reg.v               # IF/ID pipeline latch
│   ├── id_ex_reg.v               # ID/EX pipeline latch
│   ├── ex_mem_reg.v              # EX/MEM pipeline latch
│   ├── mem_wb_reg.v              # MEM/WB pipeline latch
│   ├── hazard_detection_unit.v   # Load-use stall/bubble controller
│   ├── forwarding_unit.v         # EX/MEM and MEM/WB forwarding controller
│   ├── branch_control_unit.v     # EX-stage BEQ/BNE/JAL resolution
│   └── riscv_pipeline_top.v      # Top-level 5-stage processor wrapper
├── testbench/
│   ├── tb_riscv_pipeline.v       # Full-core integration testbench
│   ├── tb_alu.v                  # Unit testbench for the ALU
│   └── tb_hazard_forwarding.v    # Directed hazard & forwarding testbench
├── simulation/
│   ├── Makefile                  # Make-based compile/sim/wave flow
│   ├── run_sim.sh                # Shell runner for Icarus Verilog
│   └── program.hex               # Sample machine-code image
├── waveforms/
│   └── pipeline_view.gtkw        # Pre-configured GTKWave signal layout
├── docs/
│   ├── architecture.md           # Microarchitecture & design notes
│   └── verification_plan.md      # Verification strategy & test plan
└── README.md
```

---

## Getting Started

### Prerequisites

| Workflow | Required Tools |
|---|---|
| **Web Workbench** | Node.js and `npm` |
| **Local RTL Simulation** | Icarus Verilog (`iverilog` with `-g2001` support, `vvp`), GNU Make (optional) |
| **Waveform Inspection** | GTKWave (optional; also opens `.vcd` files exported from the browser) |

Install the open-source EDA tools on Ubuntu/Debian:

```bash
sudo apt update
sudo apt install -y iverilog gtkwave make
```

### Running the Web Workbench

```bash
# Install dependencies
npm install

# Start the local development server
npm run dev

# Build for production
npm run build
```

### Running the Verilog Simulation Locally

1. Click **Download Project** in the workbench top bar.
2. Unzip `riscv-rv32i-5stage-pipeline.zip` and enter the extracted directory.
3. Run the simulation using either the shell script or `make`:

**Using the shell script:**

```bash
chmod +x simulation/run_sim.sh
./simulation/run_sim.sh
```

**Using `make`:**

```bash
make -f simulation/Makefile all
make -f simulation/Makefile wave
```

### Viewing Waveforms

Open the VCD generated by the local simulation with the included GTKWave save file:

```bash
gtkwave waveforms/riscv_pipeline.vcd waveforms/pipeline_view.gtkw
```

Alternatively, export a `.vcd` trace directly from the **Waveforms** tab in the browser workbench and open it in GTKWave:

```bash
gtkwave <exported-trace>.vcd
```

---

## Verification Status

### Test Suites

The browser-based cycle-accurate model runs **5 self-checking test suites** totaling **45 assertions**:

| Suite | Focus Area |
|---|---|
| `rv32i-smoke` | Baseline functional checks across supported RV32I instructions and `x0` immutability |
| `forwarding-stress` | Back-to-back RAW dependencies exercising `EX/MEM → EX`, `MEM/WB → EX`, and `WB → ID` paths |
| `load-use-stall` | `LW` followed immediately by dependent instructions, verifying stall/bubble timing |
| `branch-loop` | Taken and not-taken `BEQ`/`BNE` branches, `JAL` link writes, and wrong-path flushes |
| `array-memory` | Word-aligned `LW`/`SW` sequences and forwarded `rs2` store-data handling |

### Verification Matrix

| Target | Status | Details |
|---|---|---|
| **Cycle-accurate browser model** | **Verified** | **45 / 45 assertions passing** across all 5 test suites (`rv32i-smoke`, `forwarding-stress`, `load-use-stall`, `branch-loop`, `array-memory`). |
| **Icarus Verilog (`iverilog -g2001`)** | **Pending local run** | All 15 RTL modules and 3 testbenches (`tb_riscv_pipeline.v`, `tb_alu.v`, `tb_hazard_forwarding.v`) are authored; EDA binaries are not installed in the web container. |
| **FPGA synthesis & timing closure** | **Pending** | Synthesizable Verilog-2001 ready for Vivado, Yosys, or Quartus. |

---

## Scope & Limitations

- **RV32I Subset**: Implements 17 core RV32I instructions. Shifts (`SLL`/`SRL`/`SRA` and immediate variants), unsigned comparisons (`SLTU`/`SLTIU`), `SLTI`, remaining branches (`BLT`/`BGE`/`BLTU`/`BGEU`), `JALR`, sub-word loads/stores (`LB`/`LH`/`LBU`/`LHU`/`SB`/`SH`), `FENCE`, and `ECALL`/`EBREAK`/CSRs are not included.
- **Word-Aligned Memory Only**: `LW` and `SW` operate on word-aligned 32-bit accesses; misaligned-access traps are not implemented.
- **No Dynamic Branch Prediction**: Branches and `JAL` are resolved in `EX` (static not-taken fetch), incurring a flush penalty when taken.
- **Single-Cycle Memory Model**: Instruction and data memories are modeled without caches or multi-cycle bus wait states.
- **Independent RTL Sign-Off**: While the browser model passes 45/45 assertions, run `simulation/run_sim.sh` and your target synthesis tool locally to sign off the exported Verilog-2001 RTL.

---

## Documentation

| Document | Contents |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | Detailed microarchitecture, datapath, and module-level design documentation (included in the exported RTL repo). |
| [`docs/verification_plan.md`](docs/verification_plan.md) | Verification strategy, testbench coverage, and edge-case checklist (included in the exported RTL repo). |
