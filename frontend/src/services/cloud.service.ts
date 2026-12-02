import { tauriApi } from '@/lib/api'
import type {
  CloudConfigUpdate,
  CloudConfigView,
  CloudPullView,
  CloudPushView,
  CloudStatusView,
  CloudTestView,
} from '@/types/cloud'

export const cloudService = {
  getConfig: () => tauriApi.invoke<CloudConfigView>('cloud_get_config'),

  setConfig: (config: CloudConfigUpdate, token: string | null, clearToken = false) =>
    tauriApi.invoke<CloudConfigView>('cloud_set_config', { config, token, clearToken }),

  status: () => tauriApi.invoke<CloudStatusView>('cloud_status'),

  test: () => tauriApi.invoke<CloudTestView>('cloud_test'),

  push: (force = false) => tauriApi.invoke<CloudPushView>('cloud_push', { force }),

  pull: (force = false) => tauriApi.invoke<CloudPullView>('cloud_pull', { force }),
}
