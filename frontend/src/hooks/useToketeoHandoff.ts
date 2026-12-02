import { useEffect, useState, useCallback } from 'react'
import { listen } from '@tauri-apps/api/event'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { useAppStore } from '@/store/useAppStore'
import { connectionService } from '@/services/connection.service'

export interface HandoffReceivedEvent {
  connectionId: string
  connectionName: string
  autoConnect: boolean
}

export interface HandoffConnectedEvent {
  connectionId: string
  connectionName: string
}

export interface HandoffErrorEvent {
  code: string
  message: string
  connectionId?: string | null
  connectionName?: string | null
}

export interface HandoffBannerState {
  status: 'received' | 'connected' | 'error'
  connectionId?: string
  connectionName?: string
  code?: string
  message: string
}

export function translateHandoffError(code: string, fallbackMessage: string): string {
  switch (code) {
    case 'VERSION_UNSUPPORTED':
      return 'Versión del protocolo de handoff no soportada'
    case 'URL_INVALID':
      return 'Enlace de handoff inválido'
    case 'HANDOFF_BUSY':
      return 'Ya existe un handoff activo en 2Shell'
    case 'TOKEN_INVALID':
      return 'Token de handoff inválido'
    case 'TOKEN_EXPIRED':
      return 'El token de handoff ha expirado'
    case 'ALREADY_DELIVERED':
      return 'El handoff ya fue procesado anteriormente'
    case 'PAYLOAD_TOO_LARGE':
      return 'El payload excede el tamaño máximo permitido (1 MiB)'
    case 'PEER_REJECTED':
      return 'Credenciales del proceso local rechazadas'
    case 'UNDELIVERABLE':
      return '2Shell ya no está esperando la conexión'
    case 'CANCELLED':
      return 'Handoff cancelado en 2Shell'
    case 'LOCKED':
      return 'Desbloquea Toketeo para importar la conexión'
    case 'IMPORT_FAILED':
      return 'Error al guardar la conexión recibida desde 2Shell'
    case 'CONNECT_FAILED':
      return 'La conexión se guardó pero no se pudo establecer la sesión'
    default:
      return fallbackMessage || 'Error al procesar el handoff de 2Shell'
  }
}

export function useToketeoHandoff() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const setActiveConnection = useAppStore((s) => s.setActiveConnection)
  const setConnectedConnection = useAppStore((s) => s.setConnectedConnection)
  const [banner, setBanner] = useState<HandoffBannerState | null>(null)

  const dismissBanner = useCallback(() => {
    setBanner(null)
  }, [])

  const openImportedConnection = useCallback(
    async (connectionId?: string) => {
      if (connectionId) {
        try {
          const conn = await connectionService.getOne(connectionId)
          setActiveConnection({
            ...conn,
            database: conn.defaultDatabase || conn.database,
          })
        } catch (err) {
          console.error('Failed to load imported connection:', err)
        }
      }
      navigate('/connections')
      setBanner(null)
    },
    [navigate, setActiveConnection],
  )

  useEffect(() => {
    let disposed = false
    const unlisteners: Array<() => void> = []

    const setup = async () => {
      const unlistenReceived = await listen<HandoffReceivedEvent>('handoff:received', async (event) => {
        if (disposed) return
        const { connectionId, connectionName, autoConnect } = event.payload
        await queryClient.invalidateQueries({ queryKey: ['connections'] })

        const msg = autoConnect
          ? `Conexión importada desde 2Shell: ${connectionName}. Conectando…`
          : `Conexión importada desde 2Shell: ${connectionName}`

        setBanner({
          status: 'received',
          connectionId,
          connectionName,
          message: msg,
        })
        toast.success(`Conexión recibida: ${connectionName}`)
        navigate('/connections')

        try {
          const conn = await connectionService.getOne(connectionId)
          setActiveConnection({
            ...conn,
            database: conn.defaultDatabase || conn.database,
          })
        } catch (err) {
          console.error('Failed to select received connection:', err)
        }
      })
      unlisteners.push(unlistenReceived)

      const unlistenConnected = await listen<HandoffConnectedEvent>('handoff:connected', async (event) => {
        if (disposed) return
        const { connectionId, connectionName } = event.payload
        setConnectedConnection(connectionId)
        await queryClient.invalidateQueries({ queryKey: ['connections'] })

        setBanner({
          status: 'connected',
          connectionId,
          connectionName,
          message: `Conectado a ${connectionName}`,
        })
        toast.success(`Conectado a ${connectionName}`)
      })
      unlisteners.push(unlistenConnected)

      const unlistenError = await listen<HandoffErrorEvent>('handoff:error', (event) => {
        if (disposed) return
        const { code, message, connectionId, connectionName } = event.payload
        const localized = translateHandoffError(code, message)
        setBanner({
          status: 'error',
          connectionId: connectionId ?? undefined,
          connectionName: connectionName ?? undefined,
          code,
          message: localized,
        })
        toast.error(`${code}: ${localized}`)
      })
      unlisteners.push(unlistenError)
    }

    void setup()

    return () => {
      disposed = true
      for (const unlisten of unlisteners) {
        unlisten()
      }
    }
  }, [navigate, queryClient, setActiveConnection, setConnectedConnection])

  return {
    banner,
    dismissBanner,
    openImportedConnection,
  }
}
