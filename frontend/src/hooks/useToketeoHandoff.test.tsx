import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'
import { useToketeoHandoff } from './useToketeoHandoff'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'react-hot-toast'
import { connectionService } from '@/services/connection.service'
import { DatabaseType, Environment } from '@/types/database'

type EventCallback<T> = (event: { payload: T }) => void | Promise<void>

const listeners = new Map<string, EventCallback<unknown>>()

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn((eventName: string, handler: EventCallback<unknown>) => {
    listeners.set(eventName, handler)
    return Promise.resolve(() => {
      listeners.delete(eventName)
    })
  }),
}))

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/services/connection.service', () => ({
  connectionService: {
    getOne: vi.fn(),
  },
}))

const mockSetActiveConnection = vi.fn()
const mockSetConnectedConnection = vi.fn()

vi.mock('@/store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (state: {
    setActiveConnection: typeof mockSetActiveConnection
    setConnectedConnection: typeof mockSetConnectedConnection
  }) => unknown) =>
    selector({
      setActiveConnection: mockSetActiveConnection,
      setConnectedConnection: mockSetConnectedConnection,
    }),
  ),
}))

describe('useToketeoHandoff', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    listeners.clear()
    vi.clearAllMocks()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    })
  })

  const createWrapper = () => {
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }

  it('invalidates connections query and shows toast on handoff:received', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(connectionService.getOne).mockResolvedValue({
      id: '8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11',
      name: 'demo · root@127.0.0.1:3306',
      environment: Environment.PRODUCTION,
      type: DatabaseType.MARIADB,
      host: '127.0.0.1',
      port: 3306,
      user: 'root',
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    })

    const { result } = renderHook(() => useToketeoHandoff(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(listen).toHaveBeenCalledTimes(3))

    const receivedHandler = listeners.get('handoff:received')
    expect(receivedHandler).toBeDefined()

    await act(async () => {
      await receivedHandler?.({
        payload: {
          connectionId: '8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11',
          connectionName: 'demo · root@127.0.0.1:3306',
          autoConnect: true,
        },
      })
    })

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['connections'] })
    expect(toast.success).toHaveBeenCalledWith('Conexión recibida: demo · root@127.0.0.1:3306')
    expect(result.current.banner?.status).toBe('received')
    expect(result.current.banner?.connectionId).toBe('8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11')
    expect(mockSetActiveConnection).toHaveBeenCalled()
  })

  it('marks connection as connected and updates banner on handoff:connected', async () => {
    const { result } = renderHook(() => useToketeoHandoff(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(listen).toHaveBeenCalledTimes(3))

    const connectedHandler = listeners.get('handoff:connected')
    expect(connectedHandler).toBeDefined()

    await act(async () => {
      await connectedHandler?.({
        payload: {
          connectionId: '8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11',
          connectionName: 'demo · root@127.0.0.1:3306',
        },
      })
    })

    expect(mockSetConnectedConnection).toHaveBeenCalledWith('8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11')
    expect(toast.success).toHaveBeenCalledWith('Conectado a demo · root@127.0.0.1:3306')
    expect(result.current.banner?.status).toBe('connected')
  })

  it('displays error code and Spanish message on handoff:error', async () => {
    const { result } = renderHook(() => useToketeoHandoff(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(listen).toHaveBeenCalledTimes(3))

    const errorHandler = listeners.get('handoff:error')
    expect(errorHandler).toBeDefined()

    await act(async () => {
      await errorHandler?.({
        payload: {
          code: 'LOCKED',
          message: 'Session locked',
        },
      })
    })

    expect(toast.error).toHaveBeenCalledWith(
      'LOCKED: Desbloquea Toketeo para importar la conexión',
    )
    expect(result.current.banner?.status).toBe('error')
    expect(result.current.banner?.code).toBe('LOCKED')
    expect(result.current.banner?.message).toBe('Desbloquea Toketeo para importar la conexión')
  })
})
