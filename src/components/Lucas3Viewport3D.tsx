import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CameraPreset, LucasLang, PistonAnimState } from '../types/lucas';

interface Lucas3Viewport3DProps {
  pistonState: PistonAnimState;
  lang: LucasLang;
  isPowerOn: boolean;
  cycleStroke: number;
  is30to2: boolean;
  onCompressionStroke: () => void;
}

const REST_Y = 0.0561;    // Exact bind-pose Y of cpr_arm in prop_pacer.yft
const LOWERED_Y = 0.0;    // Exact lowered Y in anim@prop_pacer.ycd (prop_pacer_lowered)
const STROKE_DUR = 60 / 102; // 0.588235s exact 102.0 BPM from anim@prop_pacer.ycd

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [0.58, 0.30, 0.72], target: [0, -0.03, 0] },
  front: { pos: [0.02, 0.06, 0.90], target: [0, -0.03, 0] },
  side: { pos: [0.86, 0.10, 0.05], target: [0, -0.03, 0] },
  top: { pos: [0.02, 0.88, 0.16], target: [0, 0.04, 0] },
};

export const Lucas3Viewport3D: React.FC<Lucas3Viewport3DProps> = ({
  pistonState,
  lang,
  isPowerOn,
  cycleStroke,
  is30to2,
  onCompressionStroke,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pistonStateRef = useRef<PistonAnimState>(pistonState);
  pistonStateRef.current = pistonState;

  const onStrokeRef = useRef(onCompressionStroke);
  onStrokeRef.current = onCompressionStroke;

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveDepthMm, setLiveDepthMm] = useState(0);

  const applyCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const cfg = CAMERA_PRESETS[preset];
    cam.position.set(...cfg.pos);
    ctrl.target.set(...cfg.target);
    ctrl.update();
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1017');

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.01,
      20
    );
    camera.position.set(...CAMERA_PRESETS.iso.pos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.36;
    controls.maxDistance = 2.0;
    controls.target.set(...CAMERA_PRESETS.iso.target);
    controls.update();
    controlsRef.current = controls;

    // Clean medical studio 3-point lighting
    const hemi = new THREE.HemisphereLight('#eef5ff', '#1e2533', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.05);
    keyLight.position.set(1.4, 2.2, 1.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.2;
    keyLight.shadow.camera.far = 6;
    keyLight.shadow.camera.left = -0.8;
    keyLight.shadow.camera.right = 0.8;
    keyLight.shadow.camera.top = 0.8;
    keyLight.shadow.camera.bottom = -0.8;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.9);
    rimLight.position.set(-1.6, 1.2, -1.2);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#fde68a', 0.45);
    fillLight.position.set(0.6, -0.5, -1.4);
    scene.add(fillLight);

    // Subtle matte studio stage floor + minimal clinical grid
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.4, 64),
      new THREE.MeshStandardMaterial({
        color: '#121822',
        roughness: 0.86,
        metalness: 0.08,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.302;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(1.6, 16, '#263246', '#18202e');
    grid.position.y = -0.301;
    scene.add(grid);

    // Elastic sternum target pad resting on the yellow backplate (-0.295m) with top at -0.073m (flush with lowered cup @ -0.074m!)
    const PAD_BASE_Y = -0.295;
    const PAD_REST_H = 0.222;
    const chestPadGroup = new THREE.Group();
    const chestPadMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.68,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    });
    const chestPad = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.128, PAD_REST_H, 36), chestPadMat);
    chestPad.position.set(0.002, PAD_BASE_Y + PAD_REST_H / 2, 0.0);
    chestPad.castShadow = true;
    chestPad.receiveShadow = true;
    chestPadGroup.add(chestPad);

    // Subtle sternum target ring on top of pad
    const ringMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.048, 0.056, 36), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0.002, PAD_BASE_Y + PAD_REST_H + 0.001, 0.0);
    chestPadGroup.add(ring);
    scene.add(chestPadGroup);

    // Load the user's EXACT GTA V prop_pacer.glb (extracted from prop_pacer.yft + anim@prop_pacer.ycd)
    let mixer: THREE.AnimationMixer | null = null;
    let strokeAction: THREE.AnimationAction | null = null;
    let cprArmBone: THREE.Object3D | null = null;
    let prevPistonState: PistonAnimState = pistonStateRef.current;
    let prevStrokePhase = 0;
    let smoothY = REST_Y;

    const loader = new GLTFLoader();
    loader.load(
      './models/prop_pacer.glb',
      (gltf) => {
        const model = gltf.scene;
        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
          if (obj.name === 'cpr_arm') {
            cprArmBone = obj;
          }
        });
        scene.add(model);

        mixer = new THREE.AnimationMixer(model);
        const strokeClip = gltf.animations.find((a) => a.name === 'prop_pacer');
        if (strokeClip) {
          strokeAction = mixer.clipAction(strokeClip);
          strokeAction.setLoop(THREE.LoopRepeat, Infinity);
        }

        setLoading(false);
      },
      undefined,
      (err) => {
        setError(err instanceof Error ? err.message : 'Failed to load prop_pacer.glb');
        setLoading(false);
      }
    );

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let uiDepthTimer = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;

      const mode = pistonStateRef.current;

      if (cprArmBone && mixer && strokeAction) {
        if (mode === 'compressing') {
          if (prevPistonState !== 'compressing') {
            // Start exact anim@prop_pacer.ycd stroke clip cleanly from lowered chest contact point
            strokeAction.reset();
            strokeAction.time = STROKE_DUR * 0.22; // start cleanly heading into downward compression
            strokeAction.play();
            prevStrokePhase = strokeAction.time / STROKE_DUR;
          }
          mixer.update(dt);

          // Detect exact bottom peak of each compression stroke (phase crossing 0.50) to fire 1:1 stroke callback!
          const phase = (strokeAction.time % STROKE_DUR) / STROKE_DUR;
          if (prevStrokePhase < 0.5 && phase >= 0.5) {
            onStrokeRef.current();
          }
          prevStrokePhase = phase;
          smoothY = cprArmBone.position.y;
        } else {
          if (prevPistonState === 'compressing') {
            strokeAction.stop();
          }
          const targetY = mode === 'lowered' ? LOWERED_Y : REST_Y;
          smoothY += (targetY - smoothY) * Math.min(1, dt * 11);
          cprArmBone.position.y = smoothY;
        }
        prevPistonState = mode;

        // Compress the elastic chest target pad synchronously whenever piston presses below lowered level (0.0m -> -0.053m)
        const depthM = Math.max(0, LOWERED_Y - cprArmBone.position.y);
        const currPadH = Math.max(0.14, PAD_REST_H - depthM);
        chestPad.scale.y = currPadH / PAD_REST_H;
        chestPad.position.y = PAD_BASE_Y + currPadH / 2;
        ring.position.y = PAD_BASE_Y + currPadH + 0.001;

        uiDepthTimer += dt;
        if (uiDepthTimer >= 0.04) {
          uiDepthTimer = 0;
          setLiveDepthMm(Math.round(depthM * 1000));
        }
      }

      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const animLabel =
    pistonState === 'compressing'
      ? 'anim@prop_pacer :: prop_pacer (102 BPM)'
      : pistonState === 'lowered'
        ? 'anim@prop_pacer :: prop_pacer_lowered'
        : lang === 'zh'
          ? 'prop_pacer.yft :: 吸盘收起待机'
          : 'prop_pacer.yft :: Retracted Standby';

  return (
    <div className="viewport-pane">
      <div ref={containerRef} className="three-canvas-host" />

      {/* Top minimal 3D prop & animation telemetry tag */}
      <div className="vp-top-bar">
        <div className={`vp-chip ${pistonState === 'compressing' ? 'active' : ''}`}>
          <span className={`vp-dot ${pistonState === 'compressing' ? 'run' : isPowerOn ? 'ready' : ''}`} />
          <span>{animLabel}</span>
        </div>

        <div className="vp-metrics">
          <span>
            {lang === 'zh' ? '实时下压深度' : 'Depth'}:{' '}
            <strong>{pistonState === 'compressing' ? `${liveDepthMm} mm` : pistonState === 'lowered' ? '0 mm (贴胸)' : '--'}</strong>
          </span>
          {pistonState === 'compressing' && is30to2 && (
            <span>
              30:2: <strong>{cycleStroke}/30</strong>
            </span>
          )}
        </div>
      </div>

      {/* Bottom camera angle presets */}
      <div className="vp-cam-bar">
        {(
          [
            { id: 'iso', zh: '斜侧全景', en: '3/4 View' },
            { id: 'side', zh: '侧面看活塞', en: 'Side Piston' },
            { id: 'front', zh: '正面', en: 'Front' },
            { id: 'top', zh: '俯视面板', en: 'Top Panel' },
          ] as Array<{ id: CameraPreset; zh: string; en: string }>
        ).map((btn) => (
          <button
            key={btn.id}
            type="button"
            className={`cam-btn ${activePreset === btn.id ? 'active' : ''}`}
            onClick={() => applyCameraPreset(btn.id)}
          >
            {lang === 'zh' ? btn.zh : btn.en}
          </button>
        ))}
      </div>

      <div className="vp-hint">
        {lang === 'zh' ? '左键拖拽 360° 旋转 · 滚轮缩放' : 'Drag to orbit 360° · Scroll to zoom'}
      </div>

      {loading && (
        <div className="vp-overlay">
          <div className="vp-spinner" />
          <span>{lang === 'zh' ? '加载 prop_pacer.yft 3D 模型与动作中...' : 'Loading prop_pacer.yft 3D model...'}</span>
        </div>
      )}

      {error && (
        <div className="vp-overlay error">
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
