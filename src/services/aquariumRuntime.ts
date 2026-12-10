import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assetUrl } from "./assetUrl";
import { applyAquariumWater, createTankOptics } from "./aquariumOptics";
import { createAquariumLife } from "./aquariumLife";

type Triple = [number, number, number];
type Reference = {
  cameras: Record<"Reference front", {
    position: Triple; quaternion: [number, number, number, number];
    aspect: number; fov: number; near: number; far: number;
  }>;
  exposure: number;
  lights: { position: Triple; target: Triple; intensity: number }[];
};

function disposeScene(scene: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const bitmaps = new Set<ImageBitmap>();
  scene.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) node.dispose();
    if (!(node instanceof THREE.Mesh || node instanceof THREE.LineSegments || node instanceof THREE.Points)) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (!(value instanceof THREE.Texture)) continue;
      textures.add(value);
      if (value.source.data instanceof ImageBitmap) bitmaps.add(value.source.data);
    }
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

export function mountAquarium(host: HTMLElement, onReady: () => void, onFallback: () => void,
  onFood: (count: number, canFeed: boolean) => void, onProgress: (percent: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "Freshwater aquascape");
  host.append(canvas);

  const request = new AbortController();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe4eef0);
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x87948b, 1.8));
  const bounce = new THREE.DirectionalLight(0xe4f0ef, .72);
  bounce.position.set(-.42,.61,.72);
  scene.add(bounce);
  const camera = new THREE.PerspectiveCamera();
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minAzimuthAngle = -Math.PI/12;
  controls.maxAzimuthAngle = Math.PI/12;
  controls.minPolarAngle = Math.PI*.44;
  controls.maxPolarAngle = Math.PI*.53;
  controls.minDistance = 1.22;
  controls.maxDistance = 2.2;
  const waterTime = { value: 0 };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const optics = createTankOptics(waterTime);
  scene.add(optics.group);
  const life = createAquariumLife(waterTime,(count,available)=>onFood(count,available&&!motion.matches));
  scene.add(life.group);

  let ready = false;
  let disposed = false;
  let frame = 0;
  let lastDraw = 0;
  let lastTick = 0;
  let slowFrames = 0;
  let animationStart = 0;

  let presented = false;
  function draw() {
    if (!ready || disposed || document.hidden) return;
    lastDraw = performance.now();
    renderer.render(scene, camera);
    if (!presented) { presented = true; onProgress(100); onReady(); }
  }

  function tick(now: number) {
    if (disposed || document.hidden || motion.matches) return;
    if (lastTick && now - lastTick > 95) slowFrames++;
    else slowFrames = 0;
    lastTick = now;
    if (slowFrames >= 20) {
      if (renderer.getPixelRatio() > .75) {
        renderer.setPixelRatio(renderer.getPixelRatio() > 1 ? 1 : .75);
        life.trimParticles();
        resize();
        slowFrames = 0;
      } else {
        fallback();
        return;
      }
    }
    if (!animationStart) animationStart = now - waterTime.value * 1000;
    if (now - lastDraw >= 40) {
      waterTime.value = (now - animationStart) / 1000;
      life.update(waterTime.value);
      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function updateAnimation() {
    cancelAnimationFrame(frame);
    lastTick = animationStart = slowFrames = 0;
    const {food,canFeed} = life.snapshot();
    onFood(food,canFeed&&!motion.matches);
    if (!ready || disposed || document.hidden) return;
    draw();
    if (!motion.matches) frame = requestAnimationFrame(tick);
  }

  function resize() {
    if (disposed || !host.clientWidth || !host.clientHeight) return;
    const width = Math.min(host.clientWidth, host.clientHeight * camera.aspect);
    renderer.setSize(width, width / camera.aspect, false);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${width / camera.aspect}px`;
    draw();
  }

  function cleanup() {
    if (disposed) return;
    disposed = true;
    request.abort();
    cancelAnimationFrame(frame);
    observer.disconnect();
    controls.removeEventListener("change", draw);
    controls.dispose();
    optics.dispose();
    disposeScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  function fallback() {
    if (disposed) return;
    cleanup();
    onFallback();
  }

  const options = { signal: request.signal };
  const raycaster = new THREE.Raycaster();
  let press: { id: number; x: number; y: number; time: number } | undefined;
  function cancelTap() { press = undefined; }
  canvas.addEventListener("pointerdown", event => {
    press = event.isPrimary && event.button === 0 && !event.ctrlKey && !event.shiftKey && !event.metaKey
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
      : undefined;
  }, options);
  function moved(event: PointerEvent) {
    return press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5;
  }
  canvas.addEventListener("pointermove", event => { if (moved(event)) cancelTap(); }, options);
  canvas.addEventListener("pointercancel", cancelTap, options);
  canvas.addEventListener("wheel", cancelTap, options);
  canvas.addEventListener("pointerup", event => {
    const tapped = press && press.id === event.pointerId && !moved(event) && event.timeStamp - press.time < 350;
    cancelTap();
    if (!tapped || !ready || motion.matches) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height,
    );
    raycaster.setFromCamera(pointer, camera);
    life.tap(raycaster.ray);
  }, options);
  canvas.addEventListener("webglcontextlost", fallback, options);
  motion.addEventListener("change", updateAnimation, options);
  document.addEventListener("visibilitychange", updateAnimation, options);
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  async function readModel(response: Response) {
    const length = Number(response.headers.get("content-length"));
    if (!response.body || !length || response.headers.has("content-encoding")) return response.arrayBuffer();
    let received = 0;
    const meter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        onProgress(5 + Math.min(75, Math.floor(75 * received / length)));
        controller.enqueue(chunk);
      }
    });
    return new Response(response.body.pipeThrough(meter)).arrayBuffer();
  }

  async function load() {
    const [model, metadata] = await Promise.all(["environment.glb", "reference-camera.json"].map(async (name) => {
      const response = await fetch(assetUrl(`/hero/aquarium/runtime/${name}`), options);
      if (!response.ok) throw new Error(`Aquarium asset returned ${response.status}`);
      return response;
    }));
    const [buffer, reference]: [ArrayBuffer, Reference] = await Promise.all([readModel(model), metadata.json()]);
    if (disposed) return;
    onProgress(82);
    const { scene: habitat } = await new GLTFLoader().parseAsync(buffer, "");
    if (disposed) {
      disposeScene(habitat);
      return;
    }
    onProgress(94);
    scene.add(habitat);
    habitat.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const name=node.name.toLowerCase();
      const plant = /rush|grass|fern|stem|whorled/.test(name) ? .075 : /broadleaf/.test(name) ? .14 : 0;
      for (const material of [node.material].flat()) {
        applyAquariumWater(material,waterTime,{contact:node.geometry.hasAttribute("_contact"),plant});
      }
    });
    renderer.toneMappingExposure = reference.exposure;
    for (const saved of reference.lights) {
      const lamp = new THREE.DirectionalLight(0xfffaf3, saved.intensity);
      lamp.position.fromArray(saved.position);
      lamp.target.position.fromArray(saved.target);
      scene.add(lamp, lamp.target);
    }
    const saved = reference.cameras["Reference front"];
    const [w,x,y,z] = saved.quaternion;
    camera.position.fromArray(saved.position);
    camera.quaternion.set(x,y,z,w);
    Object.assign(camera, { aspect: saved.aspect, fov: saved.fov, near: saved.near, far: saved.far });
    camera.updateProjectionMatrix();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    controls.target.copy(camera.position).addScaledVector(forward, -camera.position.z/forward.z);
    controls.update();
    camera.position.fromArray(saved.position);
    camera.quaternion.set(x,y,z,w);
    // Capture static surroundings only. Live fish continue swimming behind the panes.
    life.group.visible = false;
    optics.captureSides(renderer, scene, camera);
    life.group.visible = true;
    ready = true;
    resize();
    updateAnimation();
  }

  void load().catch(fallback);
  return {
    dispose:cleanup,
    feed:()=>{ if (ready && !disposed && !motion.matches) life.feed(); },
    inspect:()=>({ ...life.snapshot(), render:{...renderer.info.render}, memory:{...renderer.info.memory} }),
  };
}
