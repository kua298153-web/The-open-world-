import type { RuntimeCapabilities } from '../core/types';

/**
 * Probes actual browser hardware & API capabilities before selecting
 * WebGPU compute, WebGL2 PBR, Software-GL pacing, and Android touch presets.
 */
export async function probeRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);

  let webgl2Available = false;
  let gpuRenderer = 'Unavailable';
  let isSoftwareGl = true;

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (gl) {
        webgl2Available = true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        gpuRenderer = String(gl.getParameter(param) ?? 'WebGL2 Device');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      webgl2Available = false;
    }
  }

  let webgpuAvailable = false;
  let webgpuAdapterName: string | null = null;

  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter?: () => Promise<{ info?: { architecture?: string; description?: string; vendor?: string } } | null> } }).gpu;
      if (gpu?.requestAdapter) {
        const adapter = await gpu.requestAdapter();
        if (adapter) {
          webgpuAvailable = true;
          const info = adapter.info;
          webgpuAdapterName =
            info?.description || info?.architecture || info?.vendor || 'WebGPU Adapter';
        }
      }
    } catch {
      webgpuAvailable = false;
    }
  }

  return {
    webgpuAvailable,
    webgpuAdapterName,
    webgl2Available,
    gpuRenderer,
    isSoftwareGl,
    workerSupported: typeof Worker !== 'undefined',
    isTouchDevice,
    isAndroid,
    hardwareConcurrency:
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
  };
}
