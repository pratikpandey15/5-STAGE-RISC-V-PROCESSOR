export interface RepoFile {
  path: string;
  folder: 'rtl' | 'testbench' | 'simulation' | 'waveforms' | 'docs' | 'root';
  language: 'verilog' | 'makefile' | 'markdown' | 'shell' | 'gtkw';
  summary: string;
  status: 'Verified in JS Model' | 'Verilog Written (Pending iverilog)' | 'Documentation';
  ports?: string;
  content: string;
}

export const RTL_FILES: RepoFile[] = [
  {
    path: 'rtl/program_counter.v',
    folder: 'rtl',
    language: 'verilog',
    summary: '32-bit synchronous Program Counter with active-high reset and stall write-enable.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, pc_write, pc_next[31:0] → pc_out[31:0]',
    content: `// =============================================================================
// Module      : program_counter
// Description : 32-bit synchronous Program Counter for RV32I 5-stage pipeline.
//               Supports stall freeze via active-high pc_write enable.
// =============================================================================
module program_counter (
    input  wire        clk,
    input  wire        rst,
    input  wire        pc_write,
    input  wire [31:0] pc_next,
    output reg  [31:0] pc_out
);

    always @(posedge clk) begin
        if (rst) begin
            pc_out <= 32'h0000_0000;
        end else if (pc_write) begin
            pc_out <= pc_next;
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/instruction_memory.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Word-addressed synchronous-init / combinational-read instruction ROM loaded via $readmemh.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'addr[31:0] → instr[31:0]',
    content: `// =============================================================================
// Module      : instruction_memory
// Description : Word-addressed RV32I instruction memory (default 256 words).
//               Loads hex program image from MEM_FILE when specified.
// =============================================================================
module instruction_memory #(
    parameter WORDS    = 256,
    parameter MEM_FILE = "simulation/program.hex"
) (
    input  wire [31:0] addr,
    output wire [31:0] instr
);

    localparam ADDR_LSB = 2;
    localparam ADDR_MSB = $clog2(WORDS) + 1;

    reg [31:0] mem [0:WORDS-1];
    integer i;

    initial begin
        for (i = 0; i < WORDS; i = i + 1) begin
            mem[i] = 32'h0000_0013; // NOP (ADDI x0, x0, 0)
        end
        if (MEM_FILE != "") begin
            $readmemh(MEM_FILE, mem);
        end
    end

    assign instr = (addr[31:2] < WORDS) ? mem[addr[ADDR_MSB:ADDR_LSB]] : 32'h0000_0013;

endmodule
`,
  },
  {
    path: 'rtl/register_file.v',
    folder: 'rtl',
    language: 'verilog',
    summary: '32 x 32-bit register file with hardwired x0=0 and internal WB→ID write-first bypass.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, we, rs1[4:0], rs2[4:0], rd[4:0], wd[31:0] → rd1[31:0], rd2[31:0]',
    content: `// =============================================================================
// Module      : register_file
// Description : 32 x 32-bit RV32I general-purpose register file.
//               - x0 is hardwired to zero.
//               - Two combinational read ports with WB->ID write-first bypass
//                 to eliminate 3-cycle-apart structural/data hazards.
//               - One synchronous write port on posedge clk.
// =============================================================================
module register_file (
    input  wire        clk,
    input  wire        rst,
    input  wire        reg_write,
    input  wire [4:0]  rs1_addr,
    input  wire [4:0]  rs2_addr,
    input  wire [4:0]  rd_addr,
    input  wire [31:0] rd_data,
    output wire [31:0] rs1_data,
    output wire [31:0] rs2_data
);

    reg [31:0] regs [0:31];
    integer i;

    always @(posedge clk) begin
        if (rst) begin
            for (i = 0; i < 32; i = i + 1) begin
                regs[i] <= 32'h0000_0000;
            end
        end else if (reg_write && (rd_addr != 5'd0)) begin
            regs[rd_addr] <= rd_data;
        end
    end

    // Write-first bypass: if WB writes the same register ID reads, forward wd
    assign rs1_data = (rs1_addr == 5'd0) ? 32'h0000_0000 :
                      (reg_write && (rd_addr == rs1_addr)) ? rd_data :
                      regs[rs1_addr];

    assign rs2_data = (rs2_addr == 5'd0) ? 32'h0000_0000 :
                      (reg_write && (rd_addr == rs2_addr)) ? rd_data :
                      regs[rs2_addr];

endmodule
`,
  },
  {
    path: 'rtl/control_unit.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Main decoder generating ALU, memory, branch, jump, and rs1/rs2-usage control lines.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'opcode[6:0], funct3[2:0], funct7[6:0] → reg_write, mem_read, mem_write, alu_op[3:0], ...',
    content: `// =============================================================================
// Module      : control_unit
// Description : Combinational RV32I main control decoder supporting R, I, S, B,
//               U (LUI/AUIPC), and J (JAL) instruction formats.
//               Also emits uses_rs1/uses_rs2 to prevent false load-use stalls.
// =============================================================================
module control_unit (
    input  wire [6:0] opcode,
    input  wire [2:0] funct3,
    input  wire [6:0] funct7,
    output reg        reg_write,
    output reg        mem_read,
    output reg        mem_write,
    output reg        mem_to_reg,
    output reg        alu_src,
    output reg  [1:0] alu_src_a,   // 00: rs1, 01: PC, 10: ZERO
    output reg  [3:0] alu_op,
    output reg        branch,
    output reg        branch_bne,
    output reg        jump,
    output reg        uses_rs1,
    output reg        uses_rs2
);

    localparam OP_R_TYPE = 7'b0110011;
    localparam OP_I_ALU  = 7'b0010011;
    localparam OP_LOAD   = 7'b0000011;
    localparam OP_STORE  = 7'b0100011;
    localparam OP_BRANCH = 7'b1100011;
    localparam OP_LUI    = 7'b0110111;
    localparam OP_AUIPC  = 7'b0010111;
    localparam OP_JAL    = 7'b1101111;

    localparam ALU_ADD    = 4'b0000;
    localparam ALU_SUB    = 4'b0001;
    localparam ALU_AND    = 4'b0010;
    localparam ALU_OR     = 4'b0011;
    localparam ALU_XOR    = 4'b0100;
    localparam ALU_SLT    = 4'b0101;
    localparam ALU_PASS_B = 4'b0110;

    always @(*) begin
        // Safe defaults
        reg_write  = 1'b0;
        mem_read   = 1'b0;
        mem_write  = 1'b0;
        mem_to_reg = 1'b0;
        alu_src    = 1'b0;
        alu_src_a  = 2'b00;
        alu_op     = ALU_ADD;
        branch     = 1'b0;
        branch_bne = 1'b0;
        jump       = 1'b0;
        uses_rs1   = 1'b0;
        uses_rs2   = 1'b0;

        case (opcode)
            OP_R_TYPE: begin
                reg_write = 1'b1;
                uses_rs1  = 1'b1;
                uses_rs2  = 1'b1;
                case (funct3)
                    3'b000: alu_op = (funct7 == 7'b0100000) ? ALU_SUB : ALU_ADD;
                    3'b111: alu_op = ALU_AND;
                    3'b110: alu_op = ALU_OR;
                    3'b100: alu_op = ALU_XOR;
                    3'b010: alu_op = ALU_SLT;
                    default: alu_op = ALU_ADD;
                endcase
            end

            OP_I_ALU: begin
                reg_write = 1'b1;
                alu_src   = 1'b1;
                uses_rs1  = 1'b1;
                case (funct3)
                    3'b000: alu_op = ALU_ADD;
                    3'b111: alu_op = ALU_AND;
                    3'b110: alu_op = ALU_OR;
                    3'b100: alu_op = ALU_XOR;
                    default: alu_op = ALU_ADD;
                endcase
            end

            OP_LOAD: begin
                reg_write  = 1'b1;
                mem_read   = 1'b1;
                mem_to_reg = 1'b1;
                alu_src    = 1'b1;
                alu_op     = ALU_ADD;
                uses_rs1   = 1'b1;
            end

            OP_STORE: begin
                mem_write = 1'b1;
                alu_src   = 1'b1;
                alu_op    = ALU_ADD;
                uses_rs1  = 1'b1;
                uses_rs2  = 1'b1;
            end

            OP_BRANCH: begin
                branch     = 1'b1;
                branch_bne = (funct3 == 3'b001);
                alu_op     = ALU_SUB;
                uses_rs1   = 1'b1;
                uses_rs2   = 1'b1;
            end

            OP_LUI: begin
                reg_write = 1'b1;
                alu_src   = 1'b1;
                alu_src_a = 2'b10; // ZERO
                alu_op    = ALU_PASS_B;
            end

            OP_AUIPC: begin
                reg_write = 1'b1;
                alu_src   = 1'b1;
                alu_src_a = 2'b01; // PC
                alu_op    = ALU_ADD;
            end

            OP_JAL: begin
                reg_write = 1'b1;
                jump      = 1'b1;
                alu_src_a = 2'b01; // PC
                alu_op    = ALU_ADD;
            end

            default: begin
                // NOP / unsupported opcode holds safe defaults
            end
        endcase
    end

endmodule
`,
  },
  {
    path: 'rtl/alu.v',
    folder: 'rtl',
    language: 'verilog',
    summary: '32-bit combinational ALU supporting ADD, SUB, AND, OR, XOR, signed SLT, and PASS_B.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'operand_a[31:0], operand_b[31:0], alu_op[3:0] → result[31:0], zero',
    content: `// =============================================================================
// Module      : alu
// Description : 32-bit combinational Arithmetic Logic Unit for RV32I.
// =============================================================================
module alu (
    input  wire [31:0] operand_a,
    input  wire [31:0] operand_b,
    input  wire [3:0]  alu_op,
    output reg  [31:0] result,
    output wire        zero
);

    localparam ALU_ADD    = 4'b0000;
    localparam ALU_SUB    = 4'b0001;
    localparam ALU_AND    = 4'b0010;
    localparam ALU_OR     = 4'b0011;
    localparam ALU_XOR    = 4'b0100;
    localparam ALU_SLT    = 4'b0101;
    localparam ALU_PASS_B = 4'b0110;

    always @(*) begin
        case (alu_op)
            ALU_ADD:    result = operand_a + operand_b;
            ALU_SUB:    result = operand_a - operand_b;
            ALU_AND:    result = operand_a & operand_b;
            ALU_OR:     result = operand_a | operand_b;
            ALU_XOR:    result = operand_a ^ operand_b;
            ALU_SLT:    result = ($signed(operand_a) < $signed(operand_b)) ? 32'd1 : 32'd0;
            ALU_PASS_B: result = operand_b;
            default:    result = 32'h0000_0000;
        endcase
    end

    assign zero = (result == 32'h0000_0000);

endmodule
`,
  },
  {
    path: 'rtl/imm_gen.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Sign-extending immediate generator for RV32I I, S, B, U, and J instruction formats.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'instr[31:0] → imm_out[31:0]',
    content: `// =============================================================================
// Module      : imm_gen
// Description : Extracts and sign-extends 32-bit immediates for RV32I formats.
// =============================================================================
module imm_gen (
    input  wire [31:0] instr,
    output reg  [31:0] imm_out
);

    wire [6:0] opcode = instr[6:0];

    always @(*) begin
        case (opcode)
            // I-type (ADDI, ANDI, ORI, XORI, LW)
            7'b0010011,
            7'b0000011: imm_out = {{20{instr[31]}}, instr[31:20]};

            // S-type (SW)
            7'b0100011: imm_out = {{20{instr[31]}}, instr[31:25], instr[11:7]};

            // B-type (BEQ, BNE)
            7'b1100011: imm_out = {{19{instr[31]}}, instr[31], instr[7],
                                   instr[30:25], instr[11:8], 1'b0};

            // U-type (LUI, AUIPC)
            7'b0110111,
            7'b0010111: imm_out = {instr[31:12], 12'b0};

            // J-type (JAL)
            7'b1101111: imm_out = {{11{instr[31]}}, instr[31], instr[19:12],
                                   instr[20], instr[30:21], 1'b0};

            default:    imm_out = 32'h0000_0000;
        endcase
    end

endmodule
`,
  },
  {
    path: 'rtl/data_memory.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Word-addressed 32-bit data RAM with synchronous write and combinational read.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, mem_read, mem_write, addr[31:0], write_data[31:0] → read_data[31:0]',
    content: `// =============================================================================
// Module      : data_memory
// Description : Word-addressed data RAM (default 256 words / 1 KB).
//               Synchronous write on posedge clk, combinational read for MEM stage.
// =============================================================================
module data_memory #(
    parameter WORDS = 256
) (
    input  wire        clk,
    input  wire        mem_read,
    input  wire        mem_write,
    input  wire [31:0] addr,
    input  wire [31:0] write_data,
    output wire [31:0] read_data
);

    localparam ADDR_LSB = 2;
    localparam ADDR_MSB = $clog2(WORDS) + 1;

    reg [31:0] mem [0:WORDS-1];
    integer i;

    initial begin
        for (i = 0; i < WORDS; i = i + 1) begin
            mem[i] = 32'h0000_0000;
        end
    end

    always @(posedge clk) begin
        if (mem_write && (addr[31:2] < WORDS)) begin
            mem[addr[ADDR_MSB:ADDR_LSB]] <= write_data;
        end
    end

    assign read_data = (mem_read && (addr[31:2] < WORDS)) ? mem[addr[ADDR_MSB:ADDR_LSB]] : 32'h0000_0000;

endmodule
`,
  },
  {
    path: 'rtl/if_id_reg.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'IF/ID pipeline register supporting stall hold (if_id_write=0) and flush to NOP.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, write_en, flush, pc_in, pc4_in, instr_in → pc_out, pc4_out, instr_out',
    content: `// =============================================================================
// Module      : if_id_reg
// Description : IF/ID Pipeline Register with stall enable and synchronous flush.
// =============================================================================
module if_id_reg (
    input  wire        clk,
    input  wire        rst,
    input  wire        if_id_write,
    input  wire        flush,
    input  wire [31:0] pc_in,
    input  wire [31:0] pc_plus4_in,
    input  wire [31:0] instr_in,
    output reg  [31:0] pc_out,
    output reg  [31:0] pc_plus4_out,
    output reg  [31:0] instr_out
);

    localparam NOP = 32'h0000_0013;

    always @(posedge clk) begin
        if (rst || flush) begin
            pc_out       <= 32'h0000_0000;
            pc_plus4_out <= 32'h0000_0000;
            instr_out    <= NOP;
        end else if (if_id_write) begin
            pc_out       <= pc_in;
            pc_plus4_out <= pc_plus4_in;
            instr_out    <= instr_in;
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/id_ex_reg.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'ID/EX pipeline register latching operands, immediates, register indices, and control lines.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, flush, control & data inputs → EX-stage latched outputs',
    content: `// =============================================================================
// Module      : id_ex_reg
// Description : ID/EX Pipeline Register. Synchronous flush injects a bubble by
//               clearing all side-effecting control signals.
// =============================================================================
module id_ex_reg (
    input  wire        clk,
    input  wire        rst,
    input  wire        flush,
    // Data inputs
    input  wire [31:0] pc_in,
    input  wire [31:0] pc_plus4_in,
    input  wire [31:0] rs1_data_in,
    input  wire [31:0] rs2_data_in,
    input  wire [31:0] imm_in,
    input  wire [4:0]  rs1_addr_in,
    input  wire [4:0]  rs2_addr_in,
    input  wire [4:0]  rd_addr_in,
    // Control inputs
    input  wire        reg_write_in,
    input  wire        mem_read_in,
    input  wire        mem_write_in,
    input  wire        mem_to_reg_in,
    input  wire        alu_src_in,
    input  wire [1:0]  alu_src_a_in,
    input  wire [3:0]  alu_op_in,
    input  wire        branch_in,
    input  wire        branch_bne_in,
    input  wire        jump_in,
    input  wire        uses_rs1_in,
    input  wire        uses_rs2_in,
    // Data outputs
    output reg  [31:0] pc_out,
    output reg  [31:0] pc_plus4_out,
    output reg  [31:0] rs1_data_out,
    output reg  [31:0] rs2_data_out,
    output reg  [31:0] imm_out,
    output reg  [4:0]  rs1_addr_out,
    output reg  [4:0]  rs2_addr_out,
    output reg  [4:0]  rd_addr_out,
    // Control outputs
    output reg         reg_write_out,
    output reg         mem_read_out,
    output reg         mem_write_out,
    output reg         mem_to_reg_out,
    output reg         alu_src_out,
    output reg  [1:0]  alu_src_a_out,
    output reg  [3:0]  alu_op_out,
    output reg         branch_out,
    output reg         branch_bne_out,
    output reg         jump_out,
    output reg         uses_rs1_out,
    output reg         uses_rs2_out
);

    always @(posedge clk) begin
        if (rst || flush) begin
            pc_out         <= 32'h0;
            pc_plus4_out   <= 32'h0;
            rs1_data_out   <= 32'h0;
            rs2_data_out   <= 32'h0;
            imm_out        <= 32'h0;
            rs1_addr_out   <= 5'd0;
            rs2_addr_out   <= 5'd0;
            rd_addr_out    <= 5'd0;
            reg_write_out  <= 1'b0;
            mem_read_out   <= 1'b0;
            mem_write_out  <= 1'b0;
            mem_to_reg_out <= 1'b0;
            alu_src_out    <= 1'b0;
            alu_src_a_out  <= 2'b00;
            alu_op_out     <= 4'b0000;
            branch_out     <= 1'b0;
            branch_bne_out <= 1'b0;
            jump_out       <= 1'b0;
            uses_rs1_out   <= 1'b0;
            uses_rs2_out   <= 1'b0;
        end else begin
            pc_out         <= pc_in;
            pc_plus4_out   <= pc_plus4_in;
            rs1_data_out   <= rs1_data_in;
            rs2_data_out   <= rs2_data_in;
            imm_out        <= imm_in;
            rs1_addr_out   <= rs1_addr_in;
            rs2_addr_out   <= rs2_addr_in;
            rd_addr_out    <= rd_addr_in;
            reg_write_out  <= reg_write_in;
            mem_read_out   <= mem_read_in;
            mem_write_out  <= mem_write_in;
            mem_to_reg_out <= mem_to_reg_in;
            alu_src_out    <= alu_src_in;
            alu_src_a_out  <= alu_src_a_in;
            alu_op_out     <= alu_op_in;
            branch_out     <= branch_in;
            branch_bne_out <= branch_bne_in;
            jump_out       <= jump_in;
            uses_rs1_out   <= uses_rs1_in;
            uses_rs2_out   <= uses_rs2_in;
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/ex_mem_reg.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'EX/MEM pipeline register passing ALU result, forwarded store data, and MEM/WB control.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, alu_result, write_data, rd, pc_plus4, control → MEM-stage outputs',
    content: `// =============================================================================
// Module      : ex_mem_reg
// Description : EX/MEM Pipeline Register.
// =============================================================================
module ex_mem_reg (
    input  wire        clk,
    input  wire        rst,
    input  wire [31:0] alu_result_in,
    input  wire [31:0] write_data_in,
    input  wire [31:0] pc_plus4_in,
    input  wire [4:0]  rd_addr_in,
    input  wire        reg_write_in,
    input  wire        mem_read_in,
    input  wire        mem_write_in,
    input  wire        mem_to_reg_in,
    input  wire        jump_in,
    output reg  [31:0] alu_result_out,
    output reg  [31:0] write_data_out,
    output reg  [31:0] pc_plus4_out,
    output reg  [4:0]  rd_addr_out,
    output reg         reg_write_out,
    output reg         mem_read_out,
    output reg         mem_write_out,
    output reg         mem_to_reg_out,
    output reg         jump_out
);

    always @(posedge clk) begin
        if (rst) begin
            alu_result_out <= 32'h0;
            write_data_out <= 32'h0;
            pc_plus4_out   <= 32'h0;
            rd_addr_out    <= 5'd0;
            reg_write_out  <= 1'b0;
            mem_read_out   <= 1'b0;
            mem_write_out  <= 1'b0;
            mem_to_reg_out <= 1'b0;
            jump_out       <= 1'b0;
        end else begin
            alu_result_out <= alu_result_in;
            write_data_out <= write_data_in;
            pc_plus4_out   <= pc_plus4_in;
            rd_addr_out    <= rd_addr_in;
            reg_write_out  <= reg_write_in;
            mem_read_out   <= mem_read_in;
            mem_write_out  <= mem_write_in;
            mem_to_reg_out <= mem_to_reg_in;
            jump_out       <= jump_in;
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/mem_wb_reg.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'MEM/WB pipeline register latching read data, ALU result, link PC+4, and WB controls.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst, mem_data, alu_result, pc_plus4, rd, reg_write, mem_to_reg, jump → WB outputs',
    content: `// =============================================================================
// Module      : mem_wb_reg
// Description : MEM/WB Pipeline Register.
// =============================================================================
module mem_wb_reg (
    input  wire        clk,
    input  wire        rst,
    input  wire [31:0] alu_result_in,
    input  wire [31:0] mem_data_in,
    input  wire [31:0] pc_plus4_in,
    input  wire [4:0]  rd_addr_in,
    input  wire        reg_write_in,
    input  wire        mem_to_reg_in,
    input  wire        jump_in,
    output reg  [31:0] alu_result_out,
    output reg  [31:0] mem_data_out,
    output reg  [31:0] pc_plus4_out,
    output reg  [4:0]  rd_addr_out,
    output reg         reg_write_out,
    output reg         mem_to_reg_out,
    output reg         jump_out
);

    always @(posedge clk) begin
        if (rst) begin
            alu_result_out <= 32'h0;
            mem_data_out   <= 32'h0;
            pc_plus4_out   <= 32'h0;
            rd_addr_out    <= 5'd0;
            reg_write_out  <= 1'b0;
            mem_to_reg_out <= 1'b0;
            jump_out       <= 1'b0;
        end else begin
            alu_result_out <= alu_result_in;
            mem_data_out   <= mem_data_in;
            pc_plus4_out   <= pc_plus4_in;
            rd_addr_out    <= rd_addr_in;
            reg_write_out  <= reg_write_in;
            mem_to_reg_out <= mem_to_reg_in;
            jump_out       <= jump_in;
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/hazard_detection_unit.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Detects load-use hazards, emits stall/bubble controls, and resolves branch flush priority.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'id_ex_mem_read, id_ex_rd, if_id_rs1/rs2, id_uses_rs1/rs2, pc_src → pc_write, if_id_write, flushes',
    content: `// =============================================================================
// Module      : hazard_detection_unit
// Description : Detects load-use data hazards between ID and EX stages.
//               - Checks uses_rs1/uses_rs2 so U-type/J-type never false-stall.
//               - Branch/jump flush (pc_src) overrides stalls for wrong-path ID.
// =============================================================================
module hazard_detection_unit (
    input  wire       id_ex_mem_read,
    input  wire [4:0] id_ex_rd,
    input  wire [4:0] if_id_rs1,
    input  wire [4:0] if_id_rs2,
    input  wire       id_uses_rs1,
    input  wire       id_uses_rs2,
    input  wire       pc_src,
    output wire       pc_write,
    output wire       if_id_write,
    output wire       if_id_flush,
    output wire       id_ex_flush,
    output wire       stall_active
);

    wire load_use_hazard = id_ex_mem_read &&
                           (id_ex_rd != 5'd0) &&
                           ((id_uses_rs1 && (id_ex_rd == if_id_rs1)) ||
                            (id_uses_rs2 && (id_ex_rd == if_id_rs2)));

    assign stall_active = load_use_hazard && !pc_src;
    assign pc_write     = !stall_active;
    assign if_id_write  = !stall_active;
    assign if_id_flush  = pc_src;
    assign id_ex_flush  = stall_active || pc_src;

endmodule
`,
  },
  {
    path: 'rtl/forwarding_unit.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'EX-stage operand bypass unit prioritizing EX/MEM (10) over MEM/WB (01) with x0 guard.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'id_ex_rs1/rs2, id_ex_uses_rs1/rs2, ex_mem_*, mem_wb_* → forward_a[1:0], forward_b[1:0]',
    content: `// =============================================================================
// Module      : forwarding_unit
// Description : Resolves EX-stage RAW data hazards by forwarding from EX/MEM
//               (priority, 2'b10) or MEM/WB (2'b01). Skips load instructions
//               still in EX/MEM (handled by load-use stall + MEM/WB forward).
// =============================================================================
module forwarding_unit (
    input  wire [4:0] id_ex_rs1,
    input  wire [4:0] id_ex_rs2,
    input  wire       id_ex_uses_rs1,
    input  wire       id_ex_uses_rs2,
    input  wire       ex_mem_reg_write,
    input  wire       ex_mem_mem_read,
    input  wire [4:0] ex_mem_rd,
    input  wire       mem_wb_reg_write,
    input  wire [4:0] mem_wb_rd,
    output reg  [1:0] forward_a,
    output reg  [1:0] forward_b
);

    always @(*) begin
        forward_a = 2'b00;
        forward_b = 2'b00;

        // Forward A (rs1)
        if (id_ex_uses_rs1 && (id_ex_rs1 != 5'd0)) begin
            if (ex_mem_reg_write && !ex_mem_mem_read && (ex_mem_rd == id_ex_rs1)) begin
                forward_a = 2'b10; // EX/MEM -> EX
            end else if (mem_wb_reg_write && (mem_wb_rd == id_ex_rs1)) begin
                forward_a = 2'b01; // MEM/WB -> EX
            end
        end

        // Forward B (rs2 — also drives forwarded SW store data)
        if (id_ex_uses_rs2 && (id_ex_rs2 != 5'd0)) begin
            if (ex_mem_reg_write && !ex_mem_mem_read && (ex_mem_rd == id_ex_rs2)) begin
                forward_b = 2'b10; // EX/MEM -> EX
            end else if (mem_wb_reg_write && (mem_wb_rd == id_ex_rs2)) begin
                forward_b = 2'b01; // MEM/WB -> EX
            end
        end
    end

endmodule
`,
  },
  {
    path: 'rtl/branch_control_unit.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'EX-stage branch evaluator (BEQ/BNE) and JAL target generator producing pc_src redirect.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'branch, branch_bne, jump, rs1_val, rs2_val, pc, imm → pc_src, branch_taken, branch_target',
    content: `// =============================================================================
// Module      : branch_control_unit
// Description : Evaluates BEQ/BNE conditions using forwarded operands in EX
//               and computes PC-relative target for branches and JAL.
// =============================================================================
module branch_control_unit (
    input  wire        branch,
    input  wire        branch_bne,
    input  wire        jump,
    input  wire [31:0] rs1_val,
    input  wire [31:0] rs2_val,
    input  wire [31:0] pc_in,
    input  wire [31:0] imm_in,
    output wire        branch_taken,
    output wire        pc_src,
    output wire [31:0] branch_target
);

    wire eq_match = (rs1_val == rs2_val);

    assign branch_taken  = branch && (branch_bne ? !eq_match : eq_match);
    assign pc_src        = branch_taken || jump;
    assign branch_target = pc_in + imm_in;

endmodule
`,
  },
  {
    path: 'rtl/riscv_pipeline_top.v',
    folder: 'rtl',
    language: 'verilog',
    summary: 'Top-level structural integration connecting all 5 pipeline stages, forwarding, and hazards.',
    status: 'Verilog Written (Pending iverilog)',
    ports: 'clk, rst → dbg_pc, dbg_if_instr, dbg_alu_result, dbg_stall, dbg_flush, dbg_forward_a/b',
    content: `// =============================================================================
// Module      : riscv_pipeline_top
// Description : Top-level 32-bit 5-stage pipelined RV32I processor.
//               Integrates IF, ID, EX, MEM, WB stages with full forwarding,
//               load-use hazard stalling, and EX-stage branch/jump flushing.
// =============================================================================
module riscv_pipeline_top #(
    parameter IMEM_WORDS = 256,
    parameter DMEM_WORDS = 256,
    parameter MEM_FILE   = "simulation/program.hex"
) (
    input  wire        clk,
    input  wire        rst,
    // Observable debug outputs for waveform inspection
    output wire [31:0] dbg_pc,
    output wire [31:0] dbg_if_instr,
    output wire [31:0] dbg_alu_result,
    output wire        dbg_stall,
    output wire        dbg_flush,
    output wire        dbg_pc_src,
    output wire [1:0]  dbg_forward_a,
    output wire [1:0]  dbg_forward_b
);

    // IF stage wires
    wire [31:0] pc_curr, pc_plus4, pc_next, if_instr;
    wire        pc_write, if_id_write, if_id_flush, id_ex_flush;
    wire        pc_src, branch_taken, stall_active;
    wire [31:0] branch_target;

    // IF/ID outputs
    wire [31:0] id_pc, id_pc_plus4, id_instr;
    wire [6:0]  id_opcode = id_instr[6:0];
    wire [2:0]  id_funct3 = id_instr[14:12];
    wire [6:0]  id_funct7 = id_instr[31:25];
    wire [4:0]  id_rs1    = id_instr[19:15];
    wire [4:0]  id_rs2    = id_instr[24:20];
    wire [4:0]  id_rd     = id_instr[11:7];

    // ID control & datapath wires
    wire        id_reg_write, id_mem_read, id_mem_write, id_mem_to_reg;
    wire        id_alu_src, id_branch, id_branch_bne, id_jump;
    wire        id_uses_rs1, id_uses_rs2;
    wire [1:0]  id_alu_src_a;
    wire [3:0]  id_alu_op;
    wire [31:0] id_rs1_data, id_rs2_data, id_imm;

    // ID/EX outputs
    wire [31:0] ex_pc, ex_pc_plus4, ex_rs1_data, ex_rs2_data, ex_imm;
    wire [4:0]  ex_rs1, ex_rs2, ex_rd;
    wire        ex_reg_write, ex_mem_read, ex_mem_write, ex_mem_to_reg;
    wire        ex_alu_src, ex_branch, ex_branch_bne, ex_jump;
    wire        ex_uses_rs1, ex_uses_rs2;
    wire [1:0]  ex_alu_src_a;
    wire [3:0]  ex_alu_op;

    // Forwarding & EX wires
    wire [1:0]  forward_a, forward_b;
    wire [31:0] fwd_rs1_val, fwd_rs2_val;
    wire [31:0] alu_op_a, alu_op_b, ex_alu_result;
    wire        ex_alu_zero;

    // EX/MEM outputs
    wire [31:0] mem_alu_result, mem_write_data, mem_pc_plus4, mem_read_data;
    wire [4:0]  mem_rd;
    wire        mem_reg_write, mem_mem_read, mem_mem_write, mem_mem_to_reg, mem_jump;
    wire [31:0] ex_mem_fwd_val = mem_jump ? mem_pc_plus4 : mem_alu_result;

    // MEM/WB outputs & WB wires
    wire [31:0] wb_alu_result, wb_mem_data, wb_pc_plus4;
    wire [4:0]  wb_rd;
    wire        wb_reg_write, wb_mem_to_reg, wb_jump;
    wire [31:0] wb_write_data = wb_jump       ? wb_pc_plus4 :
                                wb_mem_to_reg ? wb_mem_data :
                                                wb_alu_result;

    // -------------------------------------------------------------------------
    // Stage 1: IF (Instruction Fetch)
    // -------------------------------------------------------------------------
    assign pc_plus4 = pc_curr + 32'd4;
    assign pc_next  = pc_src ? branch_target : pc_plus4;

    program_counter u_pc (
        .clk      (clk),
        .rst      (rst),
        .pc_write (pc_write),
        .pc_next  (pc_next),
        .pc_out   (pc_curr)
    );

    instruction_memory #(
        .WORDS    (IMEM_WORDS),
        .MEM_FILE (MEM_FILE)
    ) u_imem (
        .addr  (pc_curr),
        .instr (if_instr)
    );

    if_id_reg u_if_id (
        .clk          (clk),
        .rst          (rst),
        .if_id_write  (if_id_write),
        .flush        (if_id_flush),
        .pc_in        (pc_curr),
        .pc_plus4_in  (pc_plus4),
        .instr_in     (if_instr),
        .pc_out       (id_pc),
        .pc_plus4_out (id_pc_plus4),
        .instr_out    (id_instr)
    );

    // -------------------------------------------------------------------------
    // Stage 2: ID (Instruction Decode)
    // -------------------------------------------------------------------------
    control_unit u_ctrl (
        .opcode     (id_opcode),
        .funct3     (id_funct3),
        .funct7     (id_funct7),
        .reg_write  (id_reg_write),
        .mem_read   (id_mem_read),
        .mem_write  (id_mem_write),
        .mem_to_reg (id_mem_to_reg),
        .alu_src    (id_alu_src),
        .alu_src_a  (id_alu_src_a),
        .alu_op     (id_alu_op),
        .branch     (id_branch),
        .branch_bne (id_branch_bne),
        .jump       (id_jump),
        .uses_rs1   (id_uses_rs1),
        .uses_rs2   (id_uses_rs2)
    );

    register_file u_rf (
        .clk       (clk),
        .rst       (rst),
        .reg_write (wb_reg_write),
        .rs1_addr  (id_rs1),
        .rs2_addr  (id_rs2),
        .rd_addr   (wb_rd),
        .rd_data   (wb_write_data),
        .rs1_data  (id_rs1_data),
        .rs2_data  (id_rs2_data)
    );

    imm_gen u_imm_gen (
        .instr   (id_instr),
        .imm_out (id_imm)
    );

    hazard_detection_unit u_hazard (
        .id_ex_mem_read (ex_mem_read),
        .id_ex_rd       (ex_rd),
        .if_id_rs1      (id_rs1),
        .if_id_rs2      (id_rs2),
        .id_uses_rs1    (id_uses_rs1),
        .id_uses_rs2    (id_uses_rs2),
        .pc_src         (pc_src),
        .pc_write       (pc_write),
        .if_id_write    (if_id_write),
        .if_id_flush    (if_id_flush),
        .id_ex_flush    (id_ex_flush),
        .stall_active   (stall_active)
    );

    id_ex_reg u_id_ex (
        .clk            (clk),
        .rst            (rst),
        .flush          (id_ex_flush),
        .pc_in          (id_pc),
        .pc_plus4_in    (id_pc_plus4),
        .rs1_data_in    (id_rs1_data),
        .rs2_data_in    (id_rs2_data),
        .imm_in         (id_imm),
        .rs1_addr_in    (id_rs1),
        .rs2_addr_in    (id_rs2),
        .rd_addr_in     (id_rd),
        .reg_write_in   (id_reg_write),
        .mem_read_in    (id_mem_read),
        .mem_write_in   (id_mem_write),
        .mem_to_reg_in  (id_mem_to_reg),
        .alu_src_in     (id_alu_src),
        .alu_src_a_in   (id_alu_src_a),
        .alu_op_in      (id_alu_op),
        .branch_in      (id_branch),
        .branch_bne_in  (id_branch_bne),
        .jump_in        (id_jump),
        .uses_rs1_in    (id_uses_rs1),
        .uses_rs2_in    (id_uses_rs2),
        .pc_out         (ex_pc),
        .pc_plus4_out   (ex_pc_plus4),
        .rs1_data_out   (ex_rs1_data),
        .rs2_data_out   (ex_rs2_data),
        .imm_out        (ex_imm),
        .rs1_addr_out   (ex_rs1),
        .rs2_addr_out   (ex_rs2),
        .rd_addr_out    (ex_rd),
        .reg_write_out  (ex_reg_write),
        .mem_read_out   (ex_mem_read),
        .mem_write_out  (ex_mem_write),
        .mem_to_reg_out (ex_mem_to_reg),
        .alu_src_out    (ex_alu_src),
        .alu_src_a_out  (ex_alu_src_a),
        .alu_op_out     (ex_alu_op),
        .branch_out     (ex_branch),
        .branch_bne_out (ex_branch_bne),
        .jump_out       (ex_jump),
        .uses_rs1_out   (ex_uses_rs1),
        .uses_rs2_out   (ex_uses_rs2)
    );

    // -------------------------------------------------------------------------
    // Stage 3: EX (Execute)
    // -------------------------------------------------------------------------
    forwarding_unit u_fwd (
        .id_ex_rs1        (ex_rs1),
        .id_ex_rs2        (ex_rs2),
        .id_ex_uses_rs1   (ex_uses_rs1),
        .id_ex_uses_rs2   (ex_uses_rs2),
        .ex_mem_reg_write (mem_reg_write),
        .ex_mem_mem_read  (mem_mem_read),
        .ex_mem_rd        (mem_rd),
        .mem_wb_reg_write (wb_reg_write),
        .mem_wb_rd        (wb_rd),
        .forward_a        (forward_a),
        .forward_b        (forward_b)
    );

    assign fwd_rs1_val = (forward_a == 2'b10) ? ex_mem_fwd_val :
                         (forward_a == 2'b01) ? wb_write_data  :
                                                ex_rs1_data;

    assign fwd_rs2_val = (forward_b == 2'b10) ? ex_mem_fwd_val :
                         (forward_b == 2'b01) ? wb_write_data  :
                                                ex_rs2_data;

    assign alu_op_a = (ex_alu_src_a == 2'b01) ? ex_pc        :
                      (ex_alu_src_a == 2'b10) ? 32'h0000_0000 :
                                                fwd_rs1_val;

    assign alu_op_b = ex_alu_src ? ex_imm : fwd_rs2_val;

    alu u_alu (
        .operand_a (alu_op_a),
        .operand_b (alu_op_b),
        .alu_op    (ex_alu_op),
        .result    (ex_alu_result),
        .zero      (ex_alu_zero)
    );

    branch_control_unit u_branch (
        .branch        (ex_branch),
        .branch_bne    (ex_branch_bne),
        .jump          (ex_jump),
        .rs1_val       (fwd_rs1_val),
        .rs2_val       (fwd_rs2_val),
        .pc_in         (ex_pc),
        .imm_in        (ex_imm),
        .branch_taken  (branch_taken),
        .pc_src        (pc_src),
        .branch_target (branch_target)
    );

    ex_mem_reg u_ex_mem (
        .clk            (clk),
        .rst            (rst),
        .alu_result_in  (ex_alu_result),
        .write_data_in  (fwd_rs2_val),
        .pc_plus4_in    (ex_pc_plus4),
        .rd_addr_in     (ex_rd),
        .reg_write_in   (ex_reg_write),
        .mem_read_in    (ex_mem_read),
        .mem_write_in   (ex_mem_write),
        .mem_to_reg_in  (ex_mem_to_reg),
        .jump_in        (ex_jump),
        .alu_result_out (mem_alu_result),
        .write_data_out (mem_write_data),
        .pc_plus4_out   (mem_pc_plus4),
        .rd_addr_out    (mem_rd),
        .reg_write_out  (mem_reg_write),
        .mem_read_out   (mem_mem_read),
        .mem_write_out  (mem_mem_write),
        .mem_to_reg_out (mem_mem_to_reg),
        .jump_out       (mem_jump)
    );

    // -------------------------------------------------------------------------
    // Stage 4: MEM (Memory Access)
    // -------------------------------------------------------------------------
    data_memory #(
        .WORDS (DMEM_WORDS)
    ) u_dmem (
        .clk        (clk),
        .mem_read   (mem_mem_read),
        .mem_write  (mem_mem_write),
        .addr       (mem_alu_result),
        .write_data (mem_write_data),
        .read_data  (mem_read_data)
    );

    mem_wb_reg u_mem_wb (
        .clk            (clk),
        .rst            (rst),
        .alu_result_in  (mem_alu_result),
        .mem_data_in    (mem_read_data),
        .pc_plus4_in    (mem_pc_plus4),
        .rd_addr_in     (mem_rd),
        .reg_write_in   (mem_reg_write),
        .mem_to_reg_in  (mem_mem_to_reg),
        .jump_in        (mem_jump),
        .alu_result_out (wb_alu_result),
        .mem_data_out   (wb_mem_data),
        .pc_plus4_out   (wb_pc_plus4),
        .rd_addr_out    (wb_rd),
        .reg_write_out  (wb_reg_write),
        .mem_to_reg_out (wb_mem_to_reg),
        .jump_out       (wb_jump)
    );

    // -------------------------------------------------------------------------
    // Debug / Waveform Outputs
    // -------------------------------------------------------------------------
    assign dbg_pc         = pc_curr;
    assign dbg_if_instr   = if_instr;
    assign dbg_alu_result = ex_alu_result;
    assign dbg_stall      = stall_active;
    assign dbg_flush      = if_id_flush;
    assign dbg_pc_src     = pc_src;
    assign dbg_forward_a  = forward_a;
    assign dbg_forward_b  = forward_b;

endmodule
`,
  },
];
