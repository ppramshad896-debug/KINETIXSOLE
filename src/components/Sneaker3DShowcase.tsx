import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Layers, RotateCcw } from 'lucide-react';
import { ACCENT_TOKENS, GARMENT_HUES } from '../config/themeConfig';
import type { AccentColorKey } from '../types';

export interface ShowcaseControlState {
  angleDeg: number;
  elevationDeg: number;
  exploded: boolean;
  speed: number;
  hueHex: string;
}

interface Sneaker3DShowcaseProps {
  accentColor: AccentColorKey;
  externalState?: Partial<ShowcaseControlState>;
  onStateChange?: (state: ShowcaseControlState) => void;
}

function createKnitWeaveTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 5, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoleTreadBump(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#404040';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#d4d4d4';
    for (let y = 12; y < 256; y += 24) {
      ctx.fillRect(10, y, 236, 10);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export const Sneaker3DShowcase: React.FC<Sneaker3DShowcaseProps> = ({
  accentColor,
  externalState,
  onStateChange,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const dialSvgRef = useRef<SVGSVGElement>(null);

  const [angleDeg, setAngleDeg] = useState(externalState?.angleDeg ?? 32);
  const [elevationDeg, setElevationDeg] = useState(externalState?.elevationDeg ?? 18);
  const [exploded, setExploded] = useState(externalState?.exploded ?? false);
  const [speed, setSpeed] = useState(externalState?.speed ?? 0.5);
  const [hueHex, setHueHex] = useState<string>(externalState?.hueHex ?? GARMENT_HUES[0].hex);
  const [webglError, setWebglError] = useState(false);

  const targetRef = useRef<ShowcaseControlState>({
    angleDeg: 32,
    elevationDeg: 18,
    exploded: false,
    speed: 0.5,
    hueHex: GARMENT_HUES[0].hex,
  });

  useEffect(() => {
    if (!externalState) return;
    if (externalState.angleDeg !== undefined) setAngleDeg(externalState.angleDeg);
    if (externalState.elevationDeg !== undefined) setElevationDeg(externalState.elevationDeg);
    if (externalState.exploded !== undefined) setExploded(externalState.exploded);
    if (externalState.speed !== undefined) setSpeed(externalState.speed);
    if (externalState.hueHex !== undefined) setHueHex(externalState.hueHex);
  }, [
    externalState?.angleDeg,
    externalState?.elevationDeg,
    externalState?.exploded,
    externalState?.speed,
    externalState?.hueHex,
  ]);

  useEffect(() => {
    targetRef.current = { angleDeg, elevationDeg, exploded, speed, hueHex };
    onStateChange?.(targetRef.current);
  }, [angleDeg, elevationDeg, exploded, speed, hueHex, onStateChange]);

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  // Initialize Three.js WebGL scene once
  const materialRefs = useRef<{
    upperMat?: THREE.MeshPhysicalMaterial;
    accentMat?: THREE.MeshPhysicalMaterial;
  }>({});

  useEffect(() => {
    if (materialRefs.current.upperMat) {
      const tex = createKnitWeaveTexture(hueHex);
      materialRefs.current.upperMat.map?.dispose();
      materialRefs.current.upperMat.map = tex;
      materialRefs.current.upperMat.color.set(hueHex);
      materialRefs.current.upperMat.needsUpdate = true;
    }
  }, [hueHex]);

  useEffect(() => {
    if (materialRefs.current.accentMat) {
      materialRefs.current.accentMat.color.set(accent.hex);
      materialRefs.current.accentMat.needsUpdate = true;
    }
  }, [accent.hex]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 460);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07070A');
    scene.fog = new THREE.FogExp2('#07070A', 0.055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      34,
      (container.clientWidth || 640) / (container.clientHeight || 460),
      0.1,
      50,
    );
    camera.position.set(3.8, 1.85, 4.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.1;
    controls.maxDistance = 7.4;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.target.set(0, 0.55, 0);

    // 3-Point Studio Lighting Rig
    const hemi = new THREE.HemisphereLight('#badce4', '#16171d', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff6ec', 2.4);
    keyLight.position.set(4.5, 6.5, 4.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3;
    keyLight.shadow.camera.right = 3;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -3;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#badce4', 1.45);
    rimLight.position.set(-4.2, 3.2, -3.6);
    scene.add(rimLight);

    // Plinth & Grounding Contact Shadow
    const plinthGeo = new THREE.CylinderGeometry(2.4, 2.55, 0.14, 64);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#111217',
      roughness: 0.72,
      metalness: 0.22,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ringGeo = new THREE.RingGeometry(2.0, 2.025, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#F8F6F3',
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    scene.add(ring);

    // Composite 9-Part Procedural Engineered Footwear Assembly
    const shoeRoot = new THREE.Group();
    scene.add(shoeRoot);

    const disposables: Array<{ dispose: () => void }> = [plinthGeo, plinthMat, ringGeo, ringMat];
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const treadBump = createSoleTreadBump();
    treadBump.anisotropy = maxAniso;
    const knitTex = createKnitWeaveTexture(targetRef.current.hueHex);
    knitTex.anisotropy = maxAniso;
    disposables.push(treadBump, knitTex);

    // Part 1: Outsole Tread Layer (ExtrudeGeometry)
    const outsoleShape = new THREE.Shape();
    outsoleShape.moveTo(-1.45, 0);
    outsoleShape.lineTo(1.38, 0);
    outsoleShape.quadraticCurveTo(1.58, 0.02, 1.56, 0.11);
    outsoleShape.lineTo(0.4, 0.12);
    outsoleShape.quadraticCurveTo(-0.35, 0.08, -1.42, 0.14);
    outsoleShape.closePath();

    const outsoleGeo = new THREE.ExtrudeGeometry(outsoleShape, {
      depth: 0.76,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 4,
    });
    outsoleGeo.center();
    const outsoleMat = new THREE.MeshStandardMaterial({
      color: '#191b22',
      roughness: 0.85,
      metalness: 0.08,
      bumpMap: treadBump,
      bumpScale: 0.02,
    });
    const outsoleGroup = new THREE.Group();
    const outsoleMesh = new THREE.Mesh(outsoleGeo, outsoleMat);
    outsoleMesh.position.set(0, 0.08, 0);
    outsoleMesh.castShadow = true;
    outsoleGroup.add(outsoleMesh);
    shoeRoot.add(outsoleGroup);
    disposables.push(outsoleGeo, outsoleMat);

    // Part 2: Midsole Chassis (ExtrudeGeometry with kinetic arch profile)
    const midsoleShape = new THREE.Shape();
    midsoleShape.moveTo(-1.38, 0);
    midsoleShape.lineTo(1.35, 0.02);
    midsoleShape.quadraticCurveTo(1.5, 0.12, 1.32, 0.24);
    midsoleShape.lineTo(0.28, 0.26);
    midsoleShape.quadraticCurveTo(-0.52, 0.34, -1.36, 0.42);
    midsoleShape.quadraticCurveTo(-1.52, 0.22, -1.38, 0);

    const midsoleGeo = new THREE.ExtrudeGeometry(midsoleShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 5,
    });
    midsoleGeo.center();
    const midsoleMat = new THREE.MeshPhysicalMaterial({
      color: accent.hex,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
    });
    materialRefs.current.accentMat = midsoleMat;
    const midsoleGroup = new THREE.Group();
    const midsoleMesh = new THREE.Mesh(midsoleGeo, midsoleMat);
    midsoleMesh.position.set(0, 0.28, 0);
    midsoleMesh.castShadow = true;
    midsoleGroup.add(midsoleMesh);
    shoeRoot.add(midsoleGroup);
    disposables.push(midsoleGeo, midsoleMat);

    // Part 3: Brushed Titanium Torsion Shank Plate
    const shankGeo = new THREE.BoxGeometry(1.15, 0.055, 0.58);
    const shankMat = new THREE.MeshPhysicalMaterial({
      color: '#c9cfd8',
      metalness: 0.94,
      roughness: 0.18,
      anisotropy: 0.82,
    });
    const shankGroup = new THREE.Group();
    const shankMesh = new THREE.Mesh(shankGeo, shankMat);
    shankMesh.position.set(-0.08, 0.44, 0);
    shankMesh.rotation.z = -0.05;
    shankMesh.castShadow = true;
    shankGroup.add(shankMesh);
    shoeRoot.add(shankGroup);
    disposables.push(shankGeo, shankMat);

    // Part 4: Sculpted Knit Upper Chassis
    const upperShape = new THREE.Shape();
    upperShape.moveTo(-1.25, 0);
    upperShape.lineTo(1.25, 0);
    upperShape.quadraticCurveTo(1.36, 0.28, 0.68, 0.44);
    upperShape.lineTo(0.05, 0.68);
    upperShape.quadraticCurveTo(-0.32, 0.88, -0.68, 0.86);
    upperShape.lineTo(-1.12, 0.78);
    upperShape.quadraticCurveTo(-1.32, 0.44, -1.25, 0);

    const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
      depth: 0.64,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 6,
    });
    upperGeo.center();
    const upperMat = new THREE.MeshPhysicalMaterial({
      color: targetRef.current.hueHex,
      map: knitTex,
      roughness: 0.74,
      metalness: 0.04,
      sheen: 0.65,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#e5e7eb'),
    });
    materialRefs.current.upperMat = upperMat;
    const upperGroup = new THREE.Group();
    const upperMesh = new THREE.Mesh(upperGeo, upperMat);
    upperMesh.position.set(-0.04, 0.74, 0);
    upperMesh.castShadow = true;
    upperGroup.add(upperMesh);

    // Part 5: Heel Counter Cradle
    const heelGeo = new THREE.CylinderGeometry(0.41, 0.44, 0.52, 24, 1, true, Math.PI * 0.55, Math.PI * 0.9);
    const heelMat = new THREE.MeshStandardMaterial({
      color: '#171920',
      roughness: 0.35,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const heelMesh = new THREE.Mesh(heelGeo, heelMat);
    heelMesh.position.set(-0.98, 0.68, 0);
    heelMesh.rotation.y = Math.PI / 2;
    upperGroup.add(heelMesh);

    // Part 6: Padded Ankle Collar Ring
    const collarGeo = new THREE.TorusGeometry(0.32, 0.09, 16, 36);
    const collarMat = new THREE.MeshStandardMaterial({
      color: '#20222a',
      roughness: 0.78,
      metalness: 0.05,
    });
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.position.set(-0.74, 1.12, 0);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.rotation.y = -0.18;
    upperGroup.add(collarMesh);

    // Part 7: Tongue Blade
    const tongueGeo = new THREE.BoxGeometry(0.46, 0.38, 0.44);
    const tongueMesh = new THREE.Mesh(tongueGeo, collarMat);
    tongueMesh.position.set(-0.22, 1.04, 0);
    tongueMesh.rotation.z = -0.58;
    upperGroup.add(tongueMesh);

    // Part 8: Toe-cap Mudguard
    const toeGeo = new THREE.SphereGeometry(0.38, 24, 16, 0, Math.PI, 0, Math.PI * 0.55);
    const toeMesh = new THREE.Mesh(toeGeo, heelMat);
    toeMesh.position.set(1.06, 0.46, 0);
    toeMesh.rotation.z = -Math.PI / 2;
    toeMesh.scale.set(0.65, 1, 0.96);
    upperGroup.add(toeMesh);

    shoeRoot.add(upperGroup);
    disposables.push(heelGeo, heelMat, collarGeo, collarMat, tongueGeo, toeGeo, upperGeo, upperMat);

    // Part 9: Precision Lace Cage (TubeGeometry)
    const laceGroup = new THREE.Group();
    const laceMat = new THREE.MeshStandardMaterial({
      color: '#F8F6F3',
      roughness: 0.45,
      metalness: 0.1,
    });
    disposables.push(laceMat);

    for (let i = 0; i < 4; i++) {
      const xPos = 0.04 + i * 0.21;
      const yPos = 0.98 - i * 0.095;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xPos - 0.05, yPos - 0.03, -0.34),
        new THREE.Vector3(xPos, yPos + 0.05, 0),
        new THREE.Vector3(xPos - 0.05, yPos - 0.03, 0.34),
      ]);
      const laceGeo = new THREE.TubeGeometry(curve, 16, 0.022, 8, false);
      disposables.push(laceGeo);
      const laceMesh = new THREE.Mesh(laceGeo, laceMat);
      laceMesh.castShadow = true;
      laceGroup.add(laceMesh);
    }
    shoeRoot.add(laceGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let currentRotY = THREE.MathUtils.degToRad(targetRef.current.angleDeg);
    let currentRotX = THREE.MathUtils.degToRad(targetRef.current.elevationDeg - 18) * 0.4;
    let currentExplode = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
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
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const t = targetRef.current;
      if (t.speed > 0) {
        t.angleDeg = (t.angleDeg + dt * 28 * t.speed) % 360;
      }

      const targetY = THREE.MathUtils.degToRad(t.angleDeg);
      const targetX = THREE.MathUtils.degToRad(t.elevationDeg - 18) * 0.45;
      const targetExp = t.exploded ? 1 : 0;

      currentRotY = THREE.MathUtils.damp(currentRotY, targetY, 6, dt);
      currentRotX = THREE.MathUtils.damp(currentRotX, targetX, 6, dt);
      currentExplode = THREE.MathUtils.damp(currentExplode, targetExp, 5.5, dt);

      shoeRoot.rotation.y = currentRotY;
      shoeRoot.rotation.x = currentRotX;

      outsoleGroup.position.y = -0.02 * currentExplode;
      midsoleGroup.position.y = 0.22 * currentExplode;
      shankGroup.position.y = 0.46 * currentExplode;
      upperGroup.position.y = 0.72 * currentExplode;
      laceGroup.position.y = 1.02 * currentExplode;

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  // Rotary Dial Pointer Interaction
  const handleDialPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = dialSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rad = Math.atan2(e.clientY - cy, e.clientX - cx);
    let deg = Math.round((rad * 180) / Math.PI + 90);
    if (deg < 0) deg += 360;
    setSpeed(0);
    setAngleDeg(deg);
  };

  const dialTicks = Array.from({ length: 36 }, (_, i) => i * 10);

  return (
    <section
      id="motion-3d"
      className="relative bg-[#07070A] border-b ks-hairline py-20 md:py-28"
    >
      <div className="max-w-[1440px] mx-auto px-6 md:px-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b ks-hairline mb-10">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-2">
              Chassis &amp; Motion Study
            </p>
            <h2 className="font-editorial text-4xl md:text-6xl text-[#F8F6F3]">
              Sculpted Sole Architecture
            </h2>
          </div>
          <p className="text-sm text-[#9CA3AF] max-w-md leading-relaxed">
            Inspect the multi-layer outsole tread, carbon-titanium torsion shank, and knit upper
            chassis. Drag the 3D stage or tune the rotary instrument dial below.
          </p>
        </div>

        {/* Unobstructed 3D Viewport + Dedicated Instrument Dock */}
        <div className="border ks-hairline bg-[#05070F]">
          <div className="relative h-[420px] md:h-[520px] w-full overflow-hidden">
            {webglError ? (
              <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center">
                <img
                  src="/src/assets/images/sole_geometry_study_1796305158439.jpg"
                  alt="KINETIC SOLE geometry fallback"
                  referrerPolicy="no-referrer"
                  className="max-h-72 object-cover border ks-hairline mb-4"
                />
                <p className="text-xs uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Hardware WebGL unavailable — displaying precision chassis archive
                </p>
              </div>
            ) : (
              <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
            )}

            {/* Top-left subtle spec readout */}
            <div className="pointer-events-none absolute top-4 left-5 flex items-center gap-4 text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
              <span>9-Part Chassis</span>
              <span aria-hidden="true">·</span>
              <span className="font-metric text-[#F8F6F3]">
                {exploded ? 'EXPLODED VIEW' : 'ASSEMBLED'}
              </span>
            </div>
          </div>

          {/* Instrument / Rotary Dial Control Bar below the viewport (zero viewport occlusion) */}
          <div className="border-t ks-hairline bg-[#07070A] px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Rotary Turntable Dial */}
            <div className="lg:col-span-4 flex items-center gap-5">
              <svg
                ref={dialSvgRef}
                viewBox="0 0 120 120"
                className="w-24 h-24 shrink-0 cursor-pointer touch-none select-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleDialPointer(e);
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1) handleDialPointer(e);
                }}
              >
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="#0D1330"
                  fillOpacity="0.35"
                  stroke="rgba(248,246,243,0.18)"
                  strokeWidth="1"
                />
                {dialTicks.map((deg) => {
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const major = deg % 90 === 0;
                  const r1 = major ? 42 : 46;
                  const r2 = 51;
                  return (
                    <line
                      key={deg}
                      x1={60 + Math.cos(rad) * r1}
                      y1={60 + Math.sin(rad) * r1}
                      x2={60 + Math.cos(rad) * r2}
                      y2={60 + Math.sin(rad) * r2}
                      stroke={major ? accent.hex : 'rgba(248,246,243,0.28)'}
                      strokeWidth={major ? '1.5' : '1'}
                    />
                  );
                })}
                {/* Indicator needle */}
                {(() => {
                  const rad = ((angleDeg - 90) * Math.PI) / 180;
                  return (
                    <>
                      <line
                        x1="60"
                        y1="60"
                        x2={60 + Math.cos(rad) * 38}
                        y2={60 + Math.sin(rad) * 38}
                        stroke={accent.hex}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <circle cx="60" cy="60" r="4" fill="#F8F6F3" />
                    </>
                  );
                })()}
              </svg>

              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#9CA3AF]">
                  Turntable Azimuth
                </p>
                <p className="font-metric text-2xl text-[#F8F6F3] mt-1">
                  {Math.round(angleDeg)}°
                </p>
                <div className="flex items-center gap-2 mt-2">
                  {[0, 0.5, 1, 2].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSpeed(s)}
                      className="px-2 py-1 text-[10px] font-metric border ks-hairline transition-colors cursor-pointer whitespace-nowrap"
                      style={
                        speed === s
                          ? { backgroundColor: accent.hex, color: accent.textOnAccent, borderColor: accent.hex }
                          : { color: '#9CA3AF' }
                      }
                    >
                      {s === 0 ? 'HOLD' : `${s}X`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Pitch Elevation + Exploded Stack */}
            <div className="lg:col-span-4 flex flex-col gap-3 border-t lg:border-t-0 lg:border-l ks-hairline pt-4 lg:pt-0 lg:pl-6">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.18em]">
                <span className="text-[#9CA3AF]">Pitch Elevation</span>
                <span className="font-metric text-[#F8F6F3]">{elevationDeg}°</span>
              </div>
              <input
                type="range"
                min={-15}
                max={45}
                value={elevationDeg}
                onChange={(e) => setElevationDeg(Number(e.target.value))}
                className="w-full accent-[#BADCE4] cursor-pointer"
                aria-label="3D Pitch Elevation"
              />
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setExploded((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-[11px] uppercase tracking-[0.16em] border ks-hairline transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    exploded
                      ? { backgroundColor: accent.hex, color: accent.textOnAccent, borderColor: accent.hex }
                      : { color: '#F8F6F3' }
                  }
                >
                  <Layers className="w-3.5 h-3.5" />
                  {exploded ? 'Collapse Layers' : 'Explode Chassis'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAngleDeg(32);
                    setElevationDeg(18);
                    setExploded(false);
                    setSpeed(0.5);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-[11px] uppercase tracking-[0.16em] border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {/* Garment Upper Hues */}
            <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l ks-hairline pt-4 lg:pt-0 lg:pl-6">
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-3">
                Upper Knit Finish
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                {GARMENT_HUES.map((hue) => {
                  const active = hueHex.toLowerCase() === hue.hex.toLowerCase();
                  return (
                    <button
                      key={hue.hex}
                      type="button"
                      title={hue.name}
                      onClick={() => setHueHex(hue.hex)}
                      className="flex items-center gap-2 px-2.5 py-1.5 border transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        borderColor: active ? accent.hex : 'rgba(248,246,243,0.14)',
                        backgroundColor: active ? 'rgba(248,246,243,0.06)' : 'transparent',
                      }}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                        style={{ backgroundColor: hue.hex }}
                      />
                      <span className="text-[11px] text-[#E5E7EB]">{hue.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
