import assert from 'node:assert/strict';
import test from 'node:test';
import { gpuKind, gpuName } from '../../src/sim/core/gpu.ts';

test('the graphics card is recognised from what the browser reports', () => {
  const cases = [
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'strong', 'NVIDIA GeForce RTX 3050 Laptop GPU'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'builtin', 'AMD Radeon Graphics'],
    ['ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'strong', 'AMD Radeon RX 6600'],
    ['ANGLE (Intel, Intel(R) UHD Graphics (0x00009A60) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'builtin', 'Intel UHD Graphics'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A0) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'builtin', 'Intel Iris Xe Graphics'],
    ['ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'software', 'Microsoft Basic Render Driver'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'software', 'SwiftShader Device (Subzero)'],
    ['NVIDIA GeForce RTX 3050/PCIe/SSE2', 'strong', 'NVIDIA GeForce RTX 3050'],
    ['', 'unknown', 'Unknown'],
  ] as const;
  for (const [raw, kind, name] of cases) {
    assert.equal(gpuKind(raw), kind, raw);
    if (name) assert.equal(gpuName(raw), name);
  }
});
