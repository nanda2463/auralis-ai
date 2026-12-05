export type LocalRuntimeType = 'ollama' | 'lmstudio' | 'auralis-runtime';

export interface RuntimeStatus {
  runtimeType: LocalRuntimeType;
  endpointUrl: string;
  running: boolean;
  version: string | null;
  installedModels: string[];
}

export interface RuntimeBridge {
  invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T>;
}

const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function assertLoopbackEndpoint(url: string): string {
  const parsed = new URL(url);
  if (!ALLOWED_LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`Refusing non-loopback local runtime endpoint: ${parsed.hostname}`);
  }
  return parsed.origin;
}

/**
 * Manages local AI runtimes strictly over loopback IPC without exposing ports externally.
 */
export class LocalRuntimeManager {
  constructor(private readonly bridge: RuntimeBridge) {}

  async getStatus(runtimeType: LocalRuntimeType = 'ollama'): Promise<RuntimeStatus> {
    const status = await this.bridge.invoke<RuntimeStatus>('local_runtime_status', { runtimeType });
    assertLoopbackEndpoint(status.endpointUrl);
    return status;
  }

  async startRuntime(runtimeType: LocalRuntimeType = 'ollama'): Promise<RuntimeStatus> {
    const status = await this.bridge.invoke<RuntimeStatus>('local_runtime_start', { runtimeType });
    assertLoopbackEndpoint(status.endpointUrl);
    return status;
  }

  async deleteModel(runtimeType: LocalRuntimeType, modelId: string): Promise<{ removed: boolean }> {
    return this.bridge.invoke<{ removed: boolean }>('local_runtime_delete_model', {
      runtimeType,
      modelId,
    });
  }
}
