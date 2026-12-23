/** What sort of graphics card a browser says it is using. */
export type GpuKind = 'strong' | 'builtin' | 'software' | 'unknown';

/** Turns "ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 vs_5_0 ps_5_0, D3D11)" into a name people know. */
export function gpuName(raw: string): string {
  const inner = /^ANGLE \((.*)\)$/.exec(raw.trim())?.[1] ?? raw;
  const parts = inner.split(', ');
  return (parts.length > 1 ? parts[1]! : inner)
    .replace(/^Vulkan [\d.]+ \((.*)\)$/i, '$1').replace(/\(0x[0-9a-f]+\)/gi, '').replace(/ANGLE Metal Renderer: /, '').replace(/\((R|TM)\)/gi, '').replace(/ (Direct3D|D3D|OpenGL)\S*.*$/i, '').replace(/\/PCIe.*$/i, '').replace(/\s+/g, ' ').trim() || 'Unknown';
}

export function gpuKind(raw: string): GpuKind {
  const s = raw.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(s)) return 'software';
  if (/nvidia|geforce|quadro|\brtx\b|\bgtx\b/.test(s)) return 'strong';
  if (/intel/.test(s)) return /\barc\b.*\b[ab]\d{3}/.test(s) ? 'strong' : 'builtin';
  // AMD's own cards have a model number after "RX" or "Pro"; the ones inside a processor are just "Radeon Graphics" or "Vega 8".
  if (/amd|radeon|ati /.test(s)) return /\brx\b|radeon pro|radeon vii/.test(s) ? 'strong' : 'builtin';
  if (/apple m\d/.test(s)) return 'strong';
  return 'unknown';
}
