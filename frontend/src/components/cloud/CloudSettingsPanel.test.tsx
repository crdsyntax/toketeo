import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudSettingsPanel } from './CloudSettingsPanel'
import { SettingsPage } from '@/pages/SettingsPage'
import { cloudService } from '@/services/cloud.service'
import type { CloudConfigView, CloudStatusView } from '@/types/cloud'

vi.mock('@/services/cloud.service', () => ({
  cloudService: {
    getConfig: vi.fn(),
    setConfig: vi.fn(),
    status: vi.fn(),
    test: vi.fn(),
    push: vi.fn(),
    pull: vi.fn(),
  },
}))

const config: CloudConfigView = {
  mode: 'local',
  baseUrl: 'https://201.32.132.155:8443',
  dbName: 'toketeo.db',
  autoSync: false,
  hasToken: true,
  caPemPath: '/tmp/dbhub-ca.pem',
  lastVersion: 0,
  lastSha256: '',
  lastSyncedAt: '',
}

const status: CloudStatusView = {
  mode: 'local',
  localVersion: 0,
  remoteVersion: null,
  localSha256: '',
  remoteSha256: '',
  lastSyncedAt: '',
  pendingChanges: false,
  lastError: null,
}

const mocked = vi.mocked(cloudService)

beforeEach(() => {
  vi.clearAllMocks()
  mocked.getConfig.mockResolvedValue(config)
  mocked.status.mockResolvedValue(status)
  mocked.setConfig.mockResolvedValue(config)
})

describe('CloudSettingsPanel', () => {
  it('defaults to Local, masks the token and reports a successful connection', async () => {
    // AC11: Cloud tab defaults to Local and renders every action state.
    mocked.test.mockResolvedValue({
      ok: true,
      service: 'dbhub',
      remoteVersion: 3,
      latencyMs: 42,
    })
    render(<CloudSettingsPanel />)

    expect(await screen.findByTestId('cloud-settings')).toBeInTheDocument()
    expect(screen.getByTestId('cloud-mode-local')).toHaveClass('bg-accent-muted')
    expect(screen.getByTestId('cloud-mode-cloud')).not.toHaveClass('bg-accent-muted')
    expect(screen.getByTestId('cloud-token')).toHaveAttribute('placeholder', '••••••••')
    expect(screen.getByTestId('cloud-test')).toBeDisabled()

    await userEvent.click(screen.getByTestId('cloud-mode-cloud'))
    await userEvent.click(screen.getByTestId('cloud-test'))

    expect(await screen.findByText(/Connected to dbhub/)).toBeInTheDocument()
    expect(mocked.setConfig).toHaveBeenCalled()
  })

  it('renders a textual error without a stack trace', async () => {
    // AC11: errors are shown as text.
    mocked.test.mockRejectedValue(new Error('network error: connection failed'))
    render(<CloudSettingsPanel />)

    await screen.findByTestId('cloud-settings')
    await userEvent.click(screen.getByTestId('cloud-mode-cloud'))
    await userEvent.click(screen.getByTestId('cloud-test'))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('network error: connection failed')
  })

  it('is reachable from the Settings screen Cloud tab', async () => {
    // AC11: the Cloud tab exists inside Settings.
    render(<SettingsPage />)
    const tab = await screen.findByTitle('Cloud')
    await userEvent.click(tab)
    await waitFor(() => expect(screen.getByTestId('cloud-settings')).toBeInTheDocument())
  })
})
