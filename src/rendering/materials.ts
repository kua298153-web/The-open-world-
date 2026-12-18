import * as THREE from 'three';
import { MATERIAL_CATALOG, type MaterialId } from '../core/units';

/**
 * Generates a razor-sharp procedural SI meter-grid CanvasTexture
 * with SRGBColorSpace and maximum anisotropic filtering.
 */
export function createOpticalBenchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian laboratory floor
  ctx.fillStyle = '#0B101B';
  ctx.fillRect(0, 0, size, size);

  // Minor 20cm subdivisions
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  const minor = size / 5;
  for (let i = 0; i <= 5; i++) {
    const p = Math.round(i * minor) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major 1-meter calibration border
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Corner reticle crosshairs
  ctx.fillStyle = 'rgba(6, 182, 212, 0.65)';
  ctx.fillRect(0, 0, 8, 2);
  ctx.fillRect(0, 0, 2, 8);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(20, 20);
  texture.anisotropy = Math.max(1, maxAnisotropy);
  return texture;
}

export function createMaterialLibrary(): Record<MaterialId, THREE.MeshPhysicalMaterial> {
  const lib = {} as Record<MaterialId, THREE.MeshPhysicalMaterial>;
  (Object.keys(MATERIAL_CATALOG) as MaterialId[]).forEach((id) => {
    const spec = MATERIAL_CATALOG[id];
    lib[id] = new THREE.MeshPhysicalMaterial({
      color: spec.colorHex,
      metalness: spec.metalness,
      roughness: spec.roughness,
      clearcoat: id === 'ice' ? 0.9 : id === 'gold' ? 0.35 : 0.15,
      clearcoatRoughness: id === 'ice' ? 0.08 : 0.25,
    });
  });
  return lib;
}
