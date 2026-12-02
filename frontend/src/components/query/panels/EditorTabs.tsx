import { X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { QueryTab } from '@/store/useAppStore';
import { ExecutionStatus, type Connection } from '@/types/database';

interface EditorTabsProps {
  tabs: QueryTab[];
  activeTabId: string | null;
  setActiveTabId: (id: string) => void;
  removeTab: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, tabId: string) => void;
  connections: Connection[];
  activeConnection: Connection | null;
}

export function EditorTabs({
  tabs,
  activeTabId,
  setActiveTabId,
  removeTab,
  onContextMenu,
  connections,
  activeConnection,
}: EditorTabsProps) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto min-h-[38px] border-b border-[var(--border-soft)] bg-[var(--bg-chrome)] px-2 pt-1.5">
      {tabs.map((tab) => {
        const tabConnection = activeConnection?.id === tab.connectionId
          ? activeConnection
          : connections.find(c => c.id === tab.connectionId) || activeConnection;
        const dbSuffix = tabConnection?.database ? ` / ${tabConnection.database}` : '';
        return (
        <div
          key={tab.id}
          onClick={() => setActiveTabId(tab.id)}
          onContextMenu={(e) => onContextMenu(e, tab.id)}
          className={cn(
            "group flex items-center gap-2 px-3 py-1.5 rounded-t-[var(--radius-sm)] text-xs font-medium cursor-pointer transition-colors border-x border-t",
            activeTabId === tab.id
              ? "bg-[var(--panel)] border-[var(--border)] text-[var(--accent)] shadow-sm font-semibold font-display"
              : "bg-transparent border-transparent text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-h)] font-display"
          )}
        >
          <div className="flex flex-col items-start gap-0.5">
            <span className="truncate max-w-[120px]">{tab.name}</span>
            {tabConnection && (
              <span className="truncate max-w-[120px] text-[var(--ch-text-9)] text-[var(--muted-2)] font-mono" title={`${tabConnection.name}${dbSuffix}`}>
                {tabConnection.name}{dbSuffix}
              </span>
            )}
          </div>
          {tab.status === ExecutionStatus.EXECUTING && <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />}
          <button
            onClick={(e) => { e.stopPropagation(); removeTab(tab.id); }}
            className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-[var(--surface-hover)] rounded transition-opacity"
          >
            <X className="w-3 h-3 text-[var(--muted-2)] hover:text-[var(--text-h)]" />
          </button>
        </div>
      )})}
    </div>
  );
}
