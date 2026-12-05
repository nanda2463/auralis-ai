/**
 * Browser Device Compatibility Assessment (Permitted Web APIs Only).
 * Never claims browser APIs provide exact GPU VRAM or complete hardware specs.
 */
export async function collectBrowserDeviceHints() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};

  let osName = 'Unknown';
  const uaPlatform = nav.userAgentData?.platform || nav.platform || '';
  const ua = nav.userAgent || '';
  if (/win/i.test(uaPlatform) || /windows/i.test(ua)) osName = 'Windows';
  else if (/mac/i.test(uaPlatform) || /macintosh/i.test(ua)) osName = 'macOS';
  else if (/linux/i.test(uaPlatform) || /linux/i.test(ua)) osName = 'Linux';
  else if (/android/i.test(ua)) osName = 'Android';
  else if (/iphone|ipad/i.test(ua)) osName = 'iOS';

  const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const approxMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;

  let webglSupported = false;
  let gpuName = null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      webglSupported = true;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        gpuName = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || null;
      }
    }
  } catch {
    webglSupported = false;
  }

  let webgpuSupported = false;
  try {
    if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await nav.gpu.requestAdapter();
      webgpuSupported = Boolean(adapter);
    }
  } catch {
    webgpuSupported = false;
  }

  let storageFreeGb = null;
  try {
    if (nav.storage && typeof nav.storage.estimate === 'function') {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && typeof est.usage === 'number') {
        storageFreeGb = Number(((est.quota - est.usage) / (1024 ** 3)).toFixed(2));
      }
    }
  } catch {
    storageFreeGb = null;
  }

  return {
    platform: 'web',
    osName,
    cpuCores,
    approxMemoryGb,
    storageFreeGb,
    webglSupported,
    webgpuSupported,
    gpuName,
    gpuVramGb: null, // Browsers do not expose exact GPU VRAM
    gpuComputeReady: webgpuSupported,
  };
}
