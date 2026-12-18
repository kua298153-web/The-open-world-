import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SimulationCoordinator } from '../core/SimulationCoordinator';
import type { ExperimentId, QualityTier, RigidBodySnapshot, RuntimeCapabilities } from '../core/types';
import { createMaterialLibrary, createOpticalBenchTexture } from './materials';

export type CameraPreset = 'perspective' | 'top' | 'front';

interface RealityViewportProps {
  coordinator: SimulationCoordinator;
  experimentId: ExperimentId;
  quality: QualityTier;
  showFieldOverlay: boolean;
  capabilities: RuntimeCapabilities | null;
  selectedBodyId: string | null;
  cameraPresetRequest: { preset: CameraPreset; seq: number } | null;
  onSelectBody: (id: string | null) => void;
}

// Module-scope reusable math temporaries (zero per-frame GC)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const _mouseNdc = new THREE.Vector2();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

const MAX_INSTANCED_PARTICLES = 1800;

function buildApparatusGroup(
  experimentId: ExperimentId,
  fluidTexture: THREE.DataTexture,
): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.86,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0891b2,
    metalness: 0.5,
    roughness: 0.35,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.9,
    roughness: 0.22,
  });

  if (experimentId === 'rigid-mechanics') {
    // Composite Inclined Chute & Support Gantry (6 distinct parts)
    const angle = -0.31;
    const chuteGroup = new THREE.Group();
    chuteGroup.position.set(-3.4, 2.35, 0);
    chuteGroup.rotation.z = angle;

    const bed = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 2.7), frameMat);
    bed.castShadow = true;
    bed.receiveShadow = true;
    chuteGroup.add(bed);

    const railGeo = new THREE.BoxGeometry(6.8, 0.18, 0.1);
    const railL = new THREE.Mesh(railGeo, accentMat);
    railL.position.set(0, 0.18, -1.3);
    const railR = new THREE.Mesh(railGeo, accentMat);
    railR.position.set(0, 0.18, 1.3);
    chuteGroup.add(railL, railR);
    group.add(chuteGroup);

    // Gantry support stanchions grounded to y=0
    const legA = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.25, 16), frameMat);
    legA.position.set(-6.0, 1.625, 0);
    legA.castShadow = true;
    const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.45, 16), frameMat);
    legB.position.set(-0.8, 0.725, 0);
    legB.castShadow = true;
    const footPadGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.08, 16);
    const padA = new THREE.Mesh(footPadGeo, copperMat);
    padA.position.set(-6.0, 0.04, 0);
    const padB = new THREE.Mesh(footPadGeo, copperMat);
    padB.position.set(-0.8, 0.04, 0);
    group.add(legA, legB, padA, padB);
  }

  if (experimentId === 'rigid-mechanics' || experimentId === 'coupled-thermofluid') {
    // Low optical-bench boundary rails (y = 0..0.45 so center remains unobstructed)
    const half = experimentId === 'rigid-mechanics' ? 10.25 : 9.75;
    const len = half * 2;
    const railGeomX = new THREE.BoxGeometry(len, 0.35, 0.22);
    const railGeomZ = new THREE.BoxGeometry(0.22, 0.35, len);
    const nRail = new THREE.Mesh(railGeomX, frameMat);
    nRail.position.set(0, 0.175, -half);
    const sRail = new THREE.Mesh(railGeomX, frameMat);
    sRail.position.set(0, 0.175, half);
    const wRail = new THREE.Mesh(railGeomZ, frameMat);
    wRail.position.set(-half, 0.175, 0);
    const eRail = new THREE.Mesh(railGeomZ, frameMat);
    eRail.position.set(half, 0.175, 0);
    group.add(nRail, sRail, wRail, eRail);
  }

  if (experimentId === 'coupled-thermofluid') {
    // Elevated calibrated thermo-fluid visualization sheet (avoids Z-fighting at y=0.03)
    const fluidPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({
        map: fluidTexture,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    fluidPlane.rotation.x = -Math.PI / 2;
    fluidPlane.position.y = 0.03;
    fluidPlane.name = 'fluid-overlay';
    group.add(fluidPlane);
  }

  if (experimentId === 'molecular-gas') {
    // Calibrated cubic thermal containment frame centered at (0, 3.0, 0)
    const L = 2.8;
    const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(L * 2, L * 2, L * 2));
    const wire = new THREE.LineSegments(
      boxEdges,
      new THREE.LineBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.75 }),
    );
    wire.position.set(0, 3.0, 0);
    group.add(wire);

    const glassWall = new THREE.Mesh(
      new THREE.BoxGeometry(L * 2, L * 2, L * 2),
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.06,
        roughness: 0.1,
        metalness: 0.1,
        depthWrite: false,
      }),
    );
    glassWall.position.set(0, 3.0, 0);
    group.add(glassWall);
  }

  if (experimentId === 'lorentz-plasma') {
    // Upper and lower Helmholtz magnetic coils (composite torus + support struts)
    const coilGeo = new THREE.TorusGeometry(3.8, 0.12, 16, 64);
    const upperCoil = new THREE.Mesh(coilGeo, copperMat);
    upperCoil.rotation.x = Math.PI / 2;
    upperCoil.position.set(0, 4.7, 0);
    const lowerCoil = new THREE.Mesh(coilGeo, copperMat);
    lowerCoil.rotation.x = Math.PI / 2;
    lowerCoil.position.set(0, 1.3, 0);
    group.add(upperCoil, lowerCoil);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.7, 12), frameMat);
      post.position.set(Math.cos(a) * 3.8, 2.35, Math.sin(a) * 3.8);
      group.add(post);
    }
  }

  if (experimentId === 'nbody-orbital') {
    // Orbital reference rings in the ecliptic plane y = 2.6
    for (const r of [3.65, 6.55, 9.45]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.02, r + 0.02, 96),
        new THREE.MeshBasicMaterial({
          color: 0x334155,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 2.6;
      group.add(ring);
    }
  }

  return group;
}

export function RealityViewport({
  coordinator,
  experimentId,
  quality,
  showFieldOverlay,
  capabilities,
  selectedBodyId,
  cameraPresetRequest,
  onSelectBody,
}: RealityViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Refs synced cleanly without tearing down WebGL scene
  const coordinatorRef = useRef(coordinator);
  coordinatorRef.current = coordinator;

  const experimentRef = useRef(experimentId);
  experimentRef.current = experimentId;

  const selectedIdRef = useRef(selectedBodyId);
  selectedIdRef.current = selectedBodyId;

  const onSelectRef = useRef(onSelectBody);
  onSelectRef.current = onSelectBody;

  const showOverlayRef = useRef(showFieldOverlay);
  showOverlayRef.current = showFieldOverlay;

  const apparatusGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const fluidTexRef = useRef<THREE.DataTexture | null>(null);
  const cameraTransitionRef = useRef<{ active: boolean }>({ active: false });

  // Rebuild apparatus geometry when experiment changes
  useEffect(() => {
    const scene = sceneRef.current;
    const fluidTex = fluidTexRef.current;
    if (!scene || !fluidTex) return;

    if (apparatusGroupRef.current) {
      scene.remove(apparatusGroupRef.current);
      apparatusGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
        }
      });
    }

    const nextGroup = buildApparatusGroup(experimentId, fluidTex);
    apparatusGroupRef.current = nextGroup;
    scene.add(nextGroup);
  }, [experimentId]);

  // Trigger smooth damped camera transition on preset button click
  useEffect(() => {
    if (!cameraPresetRequest) return;
    if (cameraPresetRequest.preset === 'perspective') {
      _camTargetPos.set(11.5, 8.2, 12.5);
      _camTargetLook.set(0, 2.0, 0);
    } else if (cameraPresetRequest.preset === 'top') {
      _camTargetPos.set(0, 19.0, 0.01);
      _camTargetLook.set(0, 2.0, 0);
    } else {
      _camTargetPos.set(0, 3.8, 15.5);
      _camTargetLook.set(0, 2.4, 0);
    }
    cameraTransitionRef.current.active = true;
  }, [cameraPresetRequest]);

  // Main WebGL mount lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = capabilities?.isSoftwareGl ?? false;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07090e);
    scene.fog = new THREE.FogExp2(0x07090e, 0.014);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 180);
    camera.position.set(11.5, 8.2, 12.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && quality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, quality === 'high' ? 2 : 1.5),
    );
    renderer.shadowMap.enabled = !isSoftwareGl && quality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Studio IBL environment map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Three-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(10, 16, 10);
    keyLight.castShadow = renderer.shadowMap.enabled;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

    // Ground plane with procedural calibrated SI grid
    const gridTex = createOpticalBenchTexture(renderer.capabilities.getMaxAnisotropy());
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({
        map: gridTex,
        roughness: 0.78,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Coordinate origin triad (+X red, +Y green, +Z blue)
    const axes = new THREE.AxesHelper(1.5);
    axes.position.set(-9.5, 0.02, -9.5);
    scene.add(axes);

    // Fluid field DataTexture
    const fluidSize = coordinatorRef.current.fluid.size;
    const fluidTex = new THREE.DataTexture(
      coordinatorRef.current.fluid.rgbaBuffer,
      fluidSize,
      fluidSize,
      THREE.RGBAFormat,
    );
    fluidTex.colorSpace = THREE.SRGBColorSpace;
    fluidTex.magFilter = THREE.LinearFilter;
    fluidTex.minFilter = THREE.LinearFilter;
    fluidTex.needsUpdate = true;
    fluidTexRef.current = fluidTex;

    // Initial apparatus group
    const initApparatus = buildApparatusGroup(experimentRef.current, fluidTex);
    apparatusGroupRef.current = initApparatus;
    scene.add(initApparatus);

    // Material library & rigid mesh cache
    const matLib = createMaterialLibrary();
    const rigidMeshes = new Map<string, THREE.Mesh>();
    const sphereGeo = new THREE.SphereGeometry(1, 24, 20);
    const boxGeo = new THREE.BoxGeometry(2, 2, 2);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 2, 24);

    // Selection reticle ring around selected rigid body
    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.74, 36),
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.visible = false;
    scene.add(selectionRing);

    // InstancedMesh for N-body, gas, and plasma particles
    const particleGeo = new THREE.IcosahedronGeometry(1, 1);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.25,
    });
    const instancedParticles = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      MAX_INSTANCED_PARTICLES,
    );
    instancedParticles.frustumCulled = false;
    instancedParticles.count = 0;
    scene.add(instancedParticles);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.5;
    controls.maxDistance = 42;
    controls.target.set(0, 2.0, 0);

    controls.addEventListener('start', () => {
      cameraTransitionRef.current.active = false;
    });

    // Raycast picking for rigid bodies
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore orbit drags

      const rect = renderer.domElement.getBoundingClientRect();
      _mouseNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _mouseNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouseNdc, camera);

      const targets = Array.from(rigidMeshes.values());
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.rigidId as string | undefined;
        onSelectRef.current(hitId ?? null);
      } else {
        onSelectRef.current(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const syncRigidMeshes = (snapshots: RigidBodySnapshot[]) => {
      const activeIds = new Set<string>();
      for (const snap of snapshots) {
        activeIds.add(snap.id);
        let mesh = rigidMeshes.get(snap.id);
        if (!mesh) {
          const geom =
            snap.shape === 'sphere' ? sphereGeo : snap.shape === 'box' ? boxGeo : cylGeo;
          mesh = new THREE.Mesh(geom, matLib[snap.material]);
          mesh.castShadow = renderer.shadowMap.enabled;
          mesh.receiveShadow = true;
          mesh.scale.set(snap.dimensions[0], snap.dimensions[1], snap.dimensions[2]);
          mesh.userData.rigidId = snap.id;
          rigidMeshes.set(snap.id, mesh);
          scene.add(mesh);
        }
        mesh.position.set(snap.position[0], snap.position[1], snap.position[2]);
        mesh.quaternion.set(
          snap.quaternion[0],
          snap.quaternion[1],
          snap.quaternion[2],
          snap.quaternion[3],
        );

        if (selectedIdRef.current === snap.id) {
          selectionRing.visible = true;
          selectionRing.position.set(snap.position[0], Math.max(0.03, snap.position[1] - snap.dimensions[1]), snap.position[2]);
        }
      }

      if (!selectedIdRef.current || !activeIds.has(selectedIdRef.current)) {
        selectionRing.visible = false;
      }

      for (const [id, mesh] of rigidMeshes.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(mesh);
          rigidMeshes.delete(id);
        }
      }
    };

    const syncParticles = () => {
      const buffers = coordinatorRef.current.getParticleBuffers();
      const count = Math.min(buffers.count, MAX_INSTANCED_PARTICLES);
      instancedParticles.count = count;
      if (count === 0) return;

      const exp = experimentRef.current;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        _pos.set(buffers.positions[i3], buffers.positions[i3 + 1], buffers.positions[i3 + 2]);
        const r = buffers.radii[i];
        _scale.set(r, r, r);
        _mat4.compose(_pos, _quat.identity(), _scale);
        instancedParticles.setMatrixAt(i, _mat4);

        if (exp === 'nbody-orbital') {
          if (i === 0) {
            _color.setHex(0xfbbf24); // Central star
          } else if (i <= 5) {
            _color.setHex(0x38bdf8); // Major planets
          } else {
            _color.setHex(0x94a3b8); // Planetesimal belt
          }
        } else if (exp === 'lorentz-plasma') {
          _color.setHex(buffers.charges[i] >= 0 ? 0xf59e0b : 0x06b6d4);
        } else {
          // Molecular gas thermal speed color ramp (cyan -> amber -> rose)
          const tNorm = Math.min(1, buffers.speeds[i] / 6.5);
          _color.setHSL(0.55 - tNorm * 0.48, 0.85, 0.55);
        }
        instancedParticles.setColorAt(i, _color);
      }

      instancedParticles.instanceMatrix.needsUpdate = true;
      if (instancedParticles.instanceColor) {
        instancedParticles.instanceColor.needsUpdate = true;
      }
    };

    let lastTime = performance.now();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      coordinatorRef.current.tick(delta);
      syncRigidMeshes(coordinatorRef.current.getRigidSnapshots());
      syncParticles();

      if (experimentRef.current === 'coupled-thermofluid') {
        fluidTex.needsUpdate = true;
        const overlay = apparatusGroupRef.current?.getObjectByName('fluid-overlay');
        if (overlay) overlay.visible = showOverlayRef.current;
      }

      if (cameraTransitionRef.current.active) {
        const alpha = 1 - Math.exp(-7 * Math.max(delta, 0.016));
        camera.position.lerp(_camTargetPos, alpha);
        controls.target.lerp(_camTargetLook, alpha);
        if (camera.position.distanceTo(_camTargetPos) < 0.05) {
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      sphereGeo.dispose();
      boxGeo.dispose();
      cylGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      gridTex.dispose();
      fluidTex.dispose();
      envTex.dispose();
      Object.values(matLib).forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [capabilities, quality]);

  return (
    <div className="relative w-full h-full bg-[#07090E] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07090E]/90 text-slate-200 text-sm font-mono">
          WebGL context lost — awaiting GPU restoration...
        </div>
      )}
    </div>
  );
}
