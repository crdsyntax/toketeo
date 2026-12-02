import {
  Plus,
  FileUp,
  Save,
  Layout,
  Play,
  Loader2,
  Square,
  Clock,
  Copy,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRef } from 'react';
import type { Connection } from '@/types/database';

interface EditorToolbarProps {
  onNew: () => void;
  onOpen: (content: string, fileName: string) => void;
  onSave: () => void;
  onExecute: () => void;
  onCancel: () => void;
  isExecuting: boolean;
  showLayoutMenu: boolean;
  setShowLayoutMenu: (show: boolean) => void;
  connections: Connection[];
  currentConnectionId?: string;
  onConnectionChange: (connectionId: string) => void;
  onHistoryToggle: () => void;
  showHistory: boolean;
  historyCount: number;
  onNewWithConnection: () => void;
  executionTime?: number;
  query?: string;
}

function formatMs(ms: number) {
  if (!Number.isFinite(ms)) return '—'
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`
  return `${ms < 100 ? Number(ms.toFixed(1)) : Math.round(ms)}ms`
}

export function EditorToolbar({
  onNew,
  onOpen,
  onSave,
  onExecute,
  onCancel,
  isExecuting,
  showLayoutMenu,
  setShowLayoutMenu,
  connections,
  currentConnectionId,
  onConnectionChange,
  onHistoryToggle,
  showHistory,
  historyCount,
  onNewWithConnection,
  executionTime,
  query,
}: EditorToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        onOpen(content, file.name);
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-chrome)] h-11 shrink-0">
      <div className="flex items-center gap-1.5">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept=".sql,.json,.txt,.csv"
        />

        <div className="flex items-center">
          <button
            onClick={() => onNew()}
            className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-active)] rounded-l-[var(--radius-sm)] transition-all"
            title="Create a new query tab"
          >
            <Plus className="w-3.5 h-3.5" />
            New Script
          </button>
          <button
            onClick={() => onNewWithConnection()}
            className="flex items-center h-8 px-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-active)] rounded-r-[var(--radius-sm)] transition-all border-l border-[var(--border-soft)]"
            title="New Script with connection and database"
          >
            <span className="text-[var(--ch-text-10)] leading-none">▼</span>
          </button>
        </div>

        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-active)] rounded-[var(--radius-sm)] transition-all"
          title="Open a local SQL or text file"
        >
          <FileUp className="w-3.5 h-3.5" />
          Open
        </button>

        <button
          onClick={onSave}
          className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-active)] rounded-[var(--radius-sm)] transition-all"
          title="Save the current script as a file"
        >
          <Save className="w-3.5 h-3.5" />
          Save
        </button>

        <div className="w-[1px] h-4 bg-[var(--border-soft)] mx-1" />

        <select
          value={currentConnectionId || ''}
          onChange={(e) => onConnectionChange(e.target.value)}
          className="h-8 bg-[var(--panel)] border border-[var(--border-soft)] text-[var(--text-h)] px-2.5 rounded-[var(--radius-sm)] text-xs font-medium mr-1 outline-none cursor-pointer hover:border-[var(--border)] focus:ring-1 focus:ring-[var(--accent)] transition-colors"
          title="Connection for this query tab"
        >
          <option value="">No connection</option>
          {connections.map(c => <option key={c.id} value={c.id}>{c.database ? `${c.name} / ${c.database}` : c.name}</option>)}
        </select>

        {connections.find(c => c.id === currentConnectionId)?.readOnly && (
          <span className="px-1.5 py-0.5 bg-[color-mix(in_srgb,var(--warn)_12%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_35%,transparent)] text-[var(--ch-text-9)] font-bold tracking-wider uppercase rounded mr-1 flex items-center select-none">
            Read-Only
          </span>
        )}

        <button
          onClick={() => onExecute()}
          disabled={isExecuting}
          className="h-8 flex items-center gap-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-3.5 rounded-[var(--radius-sm)] font-semibold shadow-[0_4px_14px_-2px_rgba(21,112,239,0.4)] hover:shadow-[0_6px_16px_-2px_rgba(21,112,239,0.5)] font-display transition-all disabled:opacity-50 text-xs select-none"
          title="Execute the entire script (Run All)"
        >
          {isExecuting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          {isExecuting ? 'Running...' : 'Run Query'}
        </button>

        {executionTime !== undefined && !isExecuting && (
          <span className="text-xs font-bold text-emerald-400 font-mono ml-1">
            {formatMs(executionTime)}
          </span>
        )}

        {isExecuting && (
          <button
            onClick={onCancel}
            className="h-8 flex items-center gap-1.5 bg-[color-mix(in_srgb,var(--danger)_15%,transparent)] text-[var(--danger)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] px-2.5 rounded-[var(--radius-sm)] text-xs font-semibold hover:bg-[color-mix(in_srgb,var(--danger)_25%,transparent)] transition-colors shadow-sm"
          >
            <Square className="w-3 h-3 fill-current" /> Stop
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 p-0.5 bg-[var(--bg)] rounded-[var(--radius-sm)] border border-[var(--border-soft)]">
        <button
          onClick={() => {
            if (query) navigator.clipboard.writeText(query).catch(() => undefined);
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
          title="Copy query to clipboard"
        >
          <Copy className="w-3.5 h-3.5" />
          Copy
        </button>
        <button
          onClick={onHistoryToggle}
          className={cn(
            'relative p-1.5 rounded-md transition-all duration-200',
            showHistory
              ? 'bg-amber-500/15 text-amber-500 dark:bg-amber-500/20 shadow-sm'
              : 'text-muted-foreground hover:bg-amber-500/10 hover:text-amber-500',
          )}
          title="Query History"
        >
          <Clock className="w-4 h-4" />
          {historyCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] bg-amber-500 text-white text-[var(--ch-text-8)] font-bold rounded-full flex items-center justify-center px-0.5">
              {historyCount > 99 ? '99+' : historyCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setShowLayoutMenu(!showLayoutMenu)}
          className={cn(
            'p-1.5 rounded-md transition-all duration-200',
            showLayoutMenu
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 dark:bg-blue-500/20 shadow-sm'
              : 'text-muted-foreground hover:bg-blue-500/10 hover:text-blue-500',
          )}
          title="Toggle Panels"
        >
          <Layout className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
