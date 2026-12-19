import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, Folder, FileCode } from 'lucide-react';
import { ALL_REPO_FILES, downloadTextFile, downloadProjectZip } from '../data/rtlRepoExtra';
import { RepoFile } from '../data/rtlRepo';

interface RtlBrowserViewProps {
  currentHex: string;
}

const FOLDER_ORDER: { key: RepoFile['folder']; label: string }[] = [
  { key: 'rtl', label: 'rtl/' },
  { key: 'testbench', label: 'testbench/' },
  { key: 'simulation', label: 'simulation/' },
  { key: 'waveforms', label: 'waveforms/' },
  { key: 'docs', label: 'docs/' },
  { key: 'root', label: 'Root' },
];

const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'input', 'output', 'wire', 'reg', 'parameter', 'localparam',
  'always', 'posedge', 'negedge', 'begin', 'end', 'if', 'else', 'case', 'endcase',
  'default', 'assign', 'integer', 'for', 'initial', 'task', 'endtask', 'repeat',
]);

function highlightLine(line: string, language: RepoFile['language']): React.ReactNode {
  if (language !== 'verilog') {
    return line;
  }
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const tokens = codePart.split(/(\b[a-zA-Z_][a-zA-Z0-9_]*\b|\b\d+'[hbdo][0-9a-fA-F_]+\b)/g);

  return (
    <>
      {tokens.map((tok, i) => {
        if (VERILOG_KEYWORDS.has(tok)) {
          return (
            <span key={i} className="text-sky-300 font-medium">
              {tok}
            </span>
          );
        }
        if (/^\d+'[hbdo][0-9a-fA-F_]+$/.test(tok)) {
          return (
            <span key={i} className="text-amber-300">
              {tok}
            </span>
          );
        }
        return <span key={i}>{tok}</span>;
      })}
      {commentPart && <span className="text-slate-500">{commentPart}</span>}
    </>
  );
}

export const RtlBrowserView: React.FC<RtlBrowserViewProps> = ({ currentHex }) => {
  const [selectedPath, setSelectedPath] = useState<string>('rtl/riscv_pipeline_top.v');
  const [copied, setCopied] = useState(false);

  const selectedFile = useMemo(
    () => ALL_REPO_FILES.find((f) => f.path === selectedPath) || ALL_REPO_FILES[0],
    [selectedPath]
  );

  const displayContent =
    selectedFile.path === 'simulation/program.hex'
      ? currentHex + '\n'
      : selectedFile.content;

  const lines = useMemo(() => displayContent.split('\n'), [displayContent]);

  const handleCopy = () => {
    navigator.clipboard.writeText(displayContent).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[600px]">
      {/* File Tree Sidebar */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900">Project Files</span>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {ALL_REPO_FILES.length} files
          </span>
        </div>
        <div className="overflow-y-auto max-h-[640px] py-2 flex-1">
          {FOLDER_ORDER.map(({ key, label }) => {
            const files = ALL_REPO_FILES.filter((f) => f.folder === key);
            if (!files.length) return null;
            return (
              <div key={key} className="mb-2">
                <div className="px-4 py-1 flex items-center gap-1.5 text-[11px] font-mono font-medium text-slate-500">
                  <Folder className="w-3.5 h-3.5 text-slate-400" />
                  {label}
                </div>
                {files.map((f) => {
                  const shortName = f.path.split('/').pop() || f.path;
                  const active = f.path === selectedFile.path;
                  return (
                    <button
                      type="button"
                      key={f.path}
                      onClick={() => setSelectedPath(f.path)}
                      className={`w-full text-left pl-8 pr-3 py-1.5 flex items-center gap-2 text-xs font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <FileCode className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-slate-300' : 'text-slate-400'}`} />
                      <span className="truncate">{shortName}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => downloadProjectZip(currentHex)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Repository (.zip)
          </button>
        </div>
      </aside>

      {/* Code Viewer */}
      <div className="lg:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-sm font-semibold text-slate-900 truncate">
                {selectedFile.path}
              </h2>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs text-slate-500">{selectedFile.status}</span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">{selectedFile.summary}</p>
            {selectedFile.ports && (
              <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                Ports: {selectedFile.ports}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(selectedFile.path.split('/').pop() || 'file.v', displayContent)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save File
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-950 text-slate-100 overflow-auto max-h-[600px] dark-scroll">
          <pre className="py-4 text-xs font-mono leading-relaxed tabular-nums">
            <code>
              {lines.map((line, i) => (
                <div key={i} className="flex hover:bg-slate-900/80 px-4">
                  <span className="w-10 shrink-0 text-right pr-4 text-slate-600 select-none">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre">{highlightLine(line, selectedFile.language)}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
};
