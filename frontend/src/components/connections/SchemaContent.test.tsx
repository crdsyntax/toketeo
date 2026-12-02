import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { SchemaContent } from './ConnectionsSidebar'
import { DatabaseType, Environment } from '@/types/database'
import type { Connection } from '@/types/database'
import { schemaService } from '@/services/schema.service'

vi.mock('@/services/schema.service', () => ({
  schemaService: {
    getSchemas: vi.fn(),
    getDatabases: vi.fn(),
    switchDatabase: vi.fn(),
    switchSchema: vi.fn(),
  },
}))

const connection: Connection = {
  id: 'mongo-1',
  name: 'DOJO',
  type: DatabaseType.MONGODB,
  environment: Environment.PRODUCTION,
  host: '127.0.0.1',
  port: 27017,
  user: '',
  database: 'dojo',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function renderSchemaContent(onOpenCredentials?: (conn: Connection, database: string) => void) {
  return render(
    <SchemaContent
      conn={connection}
      activeConnection={null}
      onSelect={vi.fn()}
      onSchemaContextMenu={vi.fn()}
      onOpenCredentials={onOpenCredentials}
    />,
    { wrapper },
  )
}

describe('SchemaContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the backend error instead of an empty list', async () => {
    vi.mocked(schemaService.getSchemas).mockRejectedValue(
      new Error('MongoDB requires authentication to list databases.'),
    )

    renderSchemaContent()

    expect(await screen.findByText('Cannot list databases')).toBeInTheDocument()
    expect(
      screen.getByText('MongoDB requires authentication to list databases.'),
    ).toBeInTheDocument()
  })

  it('retries the schema query', async () => {
    vi.mocked(schemaService.getSchemas)
      .mockRejectedValueOnce(new Error('MongoDB requires authentication to list databases.'))
      .mockResolvedValueOnce(['dojo'])

    renderSchemaContent()

    const retry = await screen.findByRole('button', { name: /retry/i })
    await userEvent.click(retry)

    expect(await screen.findByText('dojo')).toBeInTheDocument()
    expect(schemaService.getSchemas).toHaveBeenCalledTimes(2)
  })

  it('opens the credentials modal for the configured MongoDB database', async () => {
    vi.mocked(schemaService.getSchemas).mockRejectedValue(
      new Error('MongoDB requires authentication to list databases.'),
    )
    const onOpenCredentials = vi.fn()

    renderSchemaContent(onOpenCredentials)

    await userEvent.click(await screen.findByRole('button', { name: /credentials/i }))

    expect(onOpenCredentials).toHaveBeenCalledWith(connection, 'dojo')
  })
})
