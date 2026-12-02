export type CloudMode = 'local' | 'cloud'

export interface CloudConfigView {
  mode: CloudMode
  baseUrl: string
  dbName: string
  autoSync: boolean
  hasToken: boolean
  caPemPath: string
  lastVersion: number
  lastSha256: string
  lastSyncedAt: string
}

export interface CloudConfigUpdate {
  mode: CloudMode
  baseUrl?: string
  dbName?: string
  autoSync?: boolean
  caPemPath?: string
}

export interface CloudStatusView {
  mode: CloudMode
  localVersion: number
  remoteVersion: number | null
  localSha256: string
  remoteSha256: string
  lastSyncedAt: string
  pendingChanges: boolean
  lastError: string | null
}

export interface CloudTestView {
  ok: boolean
  service: string
  remoteVersion: number | null
  latencyMs: number
}

export interface CloudPushView {
  version: number
  sha256: string
  bytes: number
}

export interface CloudPullView {
  version: number
  sha256: string
  backupPath: string
}
