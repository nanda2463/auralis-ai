export interface DesktopHardwareReport {
  platform: 'desktop';
  osName: 'Windows' | 'macOS' | 'Linux' | string;
  osVersion: string;
  cpuModel: string;
  cpuCores: number;
  approxMemoryGb: number;
  storageFreeGb: number;
  gpuName: string | null;
  gpuVramGb: number | null;
  gpuComputeBackend: 'cuda' | 'metal' | 'directml' | 'vulkan' | 'cpu-only';
  gpuComputeReady: boolean;
  webglSupported: boolean;
  webgpuSupported: boolean;
}

export interface NativeHardwareBridge {
  invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T>;
}

/**
 * Probes full desktop hardware capabilities via Tauri/Electron IPC bridge
 * and normalizes the payload for POST /api/ai/device-assessment.
 */
export async function detectDesktopHardware(
  bridge: NativeHardwareBridge
): Promise<DesktopHardwareReport> {
  const raw = await bridge.invoke<Partial<DesktopHardwareReport>>('detect_hardware_specs');
  return {
    platform: 'desktop',
    osName: raw.osName || 'Unknown',
    osVersion: raw.osVersion || '',
    cpuModel: raw.cpuModel || 'Unknown CPU',
    cpuCores: Number(raw.cpuCores || 4),
    approxMemoryGb: Number(raw.approxMemoryGb || 8),
    storageFreeGb: Number(raw.storageFreeGb || 20),
    gpuName: raw.gpuName || null,
    gpuVramGb: raw.gpuVramGb ?? null,
    gpuComputeBackend: raw.gpuComputeBackend || 'cpu-only',
    gpuComputeReady: Boolean(raw.gpuComputeReady),
    webglSupported: true,
    webgpuSupported: Boolean(raw.gpuComputeReady),
  };
}
