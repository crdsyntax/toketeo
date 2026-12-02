import { useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  LayoutGrid, Terminal, FileText, PanelLeftClose, PanelLeftOpen,
  GitBranch, Palette, CalendarClock, Sparkles, Flame, Shield, Star, Gauge,
  Server, ChevronDown, Wrench, Lock
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { DatabaseType, Environment } from '@/types/database'
import { useAppStore } from '@/store/useAppStore'
import { useAssistantStore } from '@/store/assistantStore'
import { useGamificationStore } from '@/store/gamificationStore'
import { APP_PERKS } from '@/lib/gamification'
import { getEngineConfig } from '@/lib/engine-icons'
import { NotificationBell } from './NotificationBell'
import { Logo } from './Logo'
import type { NavItem, AppHeaderProps } from '@/types/layout'

export type { NavItem, AppHeaderProps } from '@/types/layout'

const primaryNav: NavItem[] = [
  { name: 'Connections', icon: Server, path: '/', perkId: null },
  { name: 'Explorer', icon: LayoutGrid, path: '/explorer', perkId: null },
  { name: 'Query', icon: Terminal, path: '/query', perkId: null },
  { name: 'Diagram', icon: GitBranch, path: '/diagram', perkId: 'schema_diagram' },
  { name: 'Monitor', icon: Gauge, path: '/monitor', perkId: null },
  { name: 'Audit', icon: FileText, path: '/audit', perkId: null },
]

const toolItems: NavItem[] = [
  { name: 'Scheduler', icon: CalendarClock, path: '/scheduler', perkId: 'query_scheduler' },
  { name: 'DB Compare', icon: GitBranch, path: '/compare', perkId: 'multi_connection' },
  { name: 'Cross-DB Sync', icon: Star, path: '/cross-db-sync', perkId: 'multi_connection' },
  { name: 'Security', icon: Shield, path: '/security', perkId: null },
]

export function AppHeader({ onOpenGamification }: AppHeaderProps) {
  const location = useLocation()
  const { activeConnection, isSidebarOpen, toggleSidebar } = useAppStore()
  const unlockedPerks = useGamificationStore((s) => s.unlockedPerks)
  const { level, streak } = useGamificationStore()
  const showAssistant = useAssistantStore((s) => s.showAssistant)
  const [toolsOpen, setToolsOpen] = useState(false)
  const toolsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!toolsOpen) return
    const handleClick = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [toolsOpen])

  const isToolActive = toolItems.some((t) => t.path === location.pathname)

  const enginePills: DatabaseType[] = [
    DatabaseType.POSTGRES,
    DatabaseType.MARIADB,
    DatabaseType.MYSQL,
    DatabaseType.MONGODB,
    DatabaseType.SQLSERVER,
    DatabaseType.SQLITE,
    DatabaseType.REDIS,
  ]

  return (
    <header className="h-12 border-b border-[var(--border-soft)] bg-[var(--bg-chrome)] flex items-center justify-between px-3 shrink-0 relative z-40 select-none">
      {/* Brand & Sidebar Toggle */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          onClick={toggleSidebar}
          className="p-1.5 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-soft)] transition-all"
          title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-label={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {isSidebarOpen ? (
            <PanelLeftClose className="w-3.5 h-3.5" />
          ) : (
            <PanelLeftOpen className="w-3.5 h-3.5" />
          )}
        </button>

        <Link to="/" className="flex items-center gap-2 group select-none">
          <Logo size={24} />
          <span className="font-bold text-xs tracking-tight text-[var(--text-h)] group-hover:text-[var(--accent)] transition-colors font-display">
            Toketeo
          </span>
          <span className="text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded-[var(--radius-xs)] bg-[var(--surface-2)] text-[var(--muted-2)] border border-[var(--border-soft)] uppercase tracking-wider">
            STUDIO
          </span>
        </Link>
      </div>

      {/* Active Host Chip (Nexshell-inspired) */}
      <div className="hidden xl:flex items-center mx-2 shrink-1 min-w-0">
        {activeConnection ? (
          <div className="flex items-center gap-2 h-7 px-2.5 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--panel)] text-xs shadow-2xs min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] animate-pulse shrink-0" />
            <span className={cn(
              'text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded-[var(--radius-xs)] border uppercase tracking-wider shrink-0',
              activeConnection.environment === Environment.PRODUCTION
                ? 'text-[var(--danger)] bg-[var(--danger)]/10 border-[var(--danger)]/30'
                : activeConnection.environment === Environment.STAGING
                  ? 'text-[var(--warn)] bg-[var(--warn)]/10 border-[var(--warn)]/30'
                  : 'text-[var(--accent)] bg-[var(--accent)]/10 border-[var(--accent)]/30'
            )}>
              {activeConnection.environment ? activeConnection.environment.slice(0, 3).toUpperCase() : 'DEV'}
            </span>
            <span className="font-semibold text-xs text-[var(--text-h)] truncate max-w-[120px]">
              {activeConnection.name}
            </span>
            <span className="text-[10.5px] font-mono text-[var(--muted)] truncate max-w-[130px]">
              {activeConnection.host}:{activeConnection.port}
            </span>
            {(activeConnection.database || activeConnection.defaultDatabase) && (
              <span className="text-[10.5px] font-mono text-[var(--muted-2)] truncate max-w-[100px] pl-1.5 border-l border-[var(--border-soft)]">
                {activeConnection.database || activeConnection.defaultDatabase}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 h-7 px-2 rounded-[var(--radius-xs)] border border-dashed border-[var(--border-soft)] text-[9px] font-mono text-[var(--muted-2)] uppercase tracking-wider">
            No Session Active
          </div>
        )}
      </div>

      {/* Central Navigation Menu */}
      <nav className="flex items-center gap-1">
        {/* Core Workspace Tabs */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-[var(--radius-xs)] bg-[var(--surface-2)] border border-[var(--border-soft)]">
          {primaryNav.map((item) => {
            const isUnlocked = item.perkId ? unlockedPerks.includes(item.perkId) : true
            const isLocked = item.perkId !== null && !isUnlocked
            const perk = item.perkId ? APP_PERKS.find((p) => p.id === item.perkId) : null
            const requiredLevel = perk?.requiredLevel ?? 0
            const active = location.pathname === item.path
            const Icon = item.icon

            return (
              <Link
                key={item.path}
                to={isLocked ? location.pathname : item.path}
                onClick={(e) => { if (isLocked) e.preventDefault() }}
                title={isLocked ? `${item.name} — Unlock at Level ${requiredLevel}` : undefined}
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-xs)] text-xs font-medium transition-all whitespace-nowrap',
                  active
                    ? 'bg-[var(--panel)] text-[var(--text-h)] font-semibold border border-[var(--border)] shadow-xs'
                    : isLocked
                      ? 'text-[var(--muted-2)]/40 cursor-not-allowed border border-transparent'
                      : 'text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--panel)]/60 border border-transparent'
                )}
              >
                <Icon className={cn('w-3.5 h-3.5 shrink-0', active ? 'text-[var(--accent)]' : 'opacity-75')} />
                <span className="hidden md:inline leading-none">{item.name}</span>
                {isLocked && <Lock className="w-2.5 h-2.5 opacity-50 ml-0.5" />}
              </Link>
            )
          })}
        </div>

        {/* Secondary Tools Dropdown */}
        <div className="relative" ref={toolsRef}>
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-xs)] text-xs font-medium transition-all border',
              isToolActive
                ? 'bg-[var(--panel)] text-[var(--accent)] border-[var(--border)] shadow-xs font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border-transparent'
            )}
            title="Additional database tools"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span className="hidden lg:inline leading-none">Tools</span>
            <ChevronDown className={cn('w-3 h-3 transition-transform duration-150', toolsOpen && 'rotate-180')} />
          </button>

          {toolsOpen && (
            <div className="absolute right-0 top-full mt-1 w-48 py-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--panel)] shadow-xl z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--muted-2)] border-b border-[var(--border-soft)] mb-1">
                Database Utilities
              </div>
              {toolItems.map((item) => {
                const isUnlocked = item.perkId ? unlockedPerks.includes(item.perkId) : true
                const isLocked = item.perkId !== null && !isUnlocked
                const perk = item.perkId ? APP_PERKS.find((p) => p.id === item.perkId) : null
                const requiredLevel = perk?.requiredLevel ?? 0
                const active = location.pathname === item.path
                const Icon = item.icon

                return (
                  <Link
                    key={item.path}
                    to={isLocked ? location.pathname : item.path}
                    onClick={(e) => {
                      if (isLocked) {
                        e.preventDefault()
                      } else {
                        setToolsOpen(false)
                      }
                    }}
                    title={isLocked ? `${item.name} — Unlock at Level ${requiredLevel}` : undefined}
                    className={cn(
                      'flex items-center justify-between px-3 py-1.5 text-xs transition-colors',
                      active
                        ? 'text-[var(--accent)] font-semibold bg-[var(--surface-hover)]'
                        : isLocked
                          ? 'text-[var(--muted-2)]/40 cursor-not-allowed'
                          : 'text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.name}</span>
                    </div>
                    {isLocked && (
                      <span className="text-[9.5px] font-mono opacity-60">Lvl {requiredLevel}</span>
                    )}
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        {/* Settings Shortcut */}
        <Link
          to="/settings"
          title="Settings & Themes"
          aria-label="Settings"
          className={cn(
            'p-1.5 rounded-[var(--radius-xs)] border transition-all',
            location.pathname === '/settings'
              ? 'bg-[var(--panel)] text-[var(--accent)] border-[var(--border)] shadow-xs'
              : 'text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border-transparent'
          )}
        >
          <Palette className="w-3.5 h-3.5" />
        </Link>
      </nav>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Engine Pills */}
        <div className="hidden 2xl:flex items-center gap-0.5 p-0.5 bg-[var(--surface-2)] border border-[var(--border-soft)] rounded-[var(--radius-xs)]">
          {enginePills.map((type) => {
            const config = getEngineConfig(type)
            const isActive = activeConnection?.type === type
            return (
              <span
                key={type}
                title={config.label}
                className={cn(
                  'px-1.5 py-0.5 rounded-[var(--radius-xs)] text-[9px] font-mono font-bold uppercase select-none transition-all',
                  isActive
                    ? 'bg-[var(--panel)] text-[var(--accent)] border border-[var(--border)] font-semibold shadow-2xs'
                    : 'text-[var(--muted-2)]'
                )}
              >
                {type.toUpperCase()}
              </span>
            )
          })}
        </div>

        {/* AI Assistant Toggle */}
        <button
          onClick={() => useAssistantStore.getState().setShowAssistant(!showAssistant)}
          className={cn(
            'p-1.5 rounded-[var(--radius-xs)] border transition-all',
            showAssistant
              ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30 shadow-2xs'
              : 'text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border-transparent'
          )}
          title="AI Assistant (Ctrl+I)"
          aria-label="AI Assistant"
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>

        {/* Notifications */}
        <NotificationBell />

        {/* Gamification Level Pill */}
        <div
          className="flex items-center gap-1.5 cursor-pointer hover:border-[var(--border)] transition-all select-none px-2 py-1 rounded-[var(--radius-xs)] border border-transparent bg-[var(--surface-2)]"
          onClick={onOpenGamification}
          title={`Level ${level} — ${streak} day streak`}
        >
          <span className="text-[11px] font-mono font-bold text-[var(--text-h)]">Lvl {level}</span>
          <span className="flex items-center gap-0.5 text-[10px] font-mono font-bold text-amber-500">
            <Flame className="w-2.5 h-2.5" />
            {streak}
          </span>
        </div>
      </div>
    </header>
  )
}
