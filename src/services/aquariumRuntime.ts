import type { ReefFood } from "./reefSchool";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assetUrl } from "./assetUrl";
import { applyAquariumWater, createTankOptics } from "./aquariumOptics";
import { replaceMossTuft } from "./aquariumMoss";
import { dressAquariumFloor, orderFreshwaterMesh } from "./aquariumFloor";
import { createReefSurface, lightReefFloor, reefWaves } from "./reefSurface";
import { animateReefAnimals } from "./reefLife";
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
      if (typeof ImageBitmap !== "undefined" && value.source.data instanceof ImageBitmap) bitmaps.add(value.source.data);
    }
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

// The Blender projection already contains the tank lighting. Animate the photographed
// surface and its highlights in texture space without adding a second light pass.
function animateReefWater(material: THREE.MeshStandardMaterial, time: { value: number }, layer: string) {
  material.toneMapped = false;
  material.color.set(0);
  material.roughness = 1;
  material.metalness = 0;
  const bank = layer === "west" || layer === "east";
  if (bank) { material.alphaTest = .33; material.transparent = false; material.depthWrite = true; }
  material.customProgramCacheKey = () => "reef-water-" + layer;
  material.onBeforeCompile = shader => {
    shader.uniforms.reefTime = time;
    if (bank) {
      // Deform the actual silhouette. This moves the pigment and alpha edge together.
      shader.vertexShader = "uniform float reefTime;\n" + shader.vertexShader;
      const weight = layer === "west"
        ? "smoothstep(.48,.56,uv.x)*(1.-smoothstep(.64,.71,uv.x))*(1.-smoothstep(.04,.31,uv.y))"
        : "smoothstep(.50,.73,uv.x)*(1.-smoothstep(.08,.51,uv.y)) + .7*(1.-smoothstep(.04,.18,abs(uv.x-.52)))*(1.-smoothstep(.44,.80,uv.y))*smoothstep(.33,.48,uv.y)";
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        float flexibility=${weight};
        transformed.x += flexibility*.0038*sin(reefTime*1.35+uv.y*8.);
        transformed.z += flexibility*.0021*cos(reefTime*1.07+uv.x*6.);
      `);
    }
    shader.fragmentShader = `
      uniform float reefTime;
      ${reefWaves}
      // Plate coordinates are normalized, with the origin at the top left.
      float reefMask(vec2 uv, vec2 center, vec2 radii) {
        return 1.-smoothstep(.68,1.,length((uv-center)/radii));
      }
      vec3 monitor(vec3 color, vec2 uv, vec2 origin, vec2 horizontal, vec2 vertical, vec3 phosphor, int mode) {
        vec2 p=inverse(mat2(horizontal,vertical))*(uv-origin);
        vec2 border=min(p,1.-p);
        float inside=smoothstep(0.,.07,min(border.x,border.y));
        float light=0.;
        if (mode==0) {
          vec2 pos=(p-.5)*vec2(1.14,1.);
          float radius=length(pos);
          float angle=mod(reefTime*1.35-atan(pos.y,pos.x)+6.2832,6.2832);
          float rings=pow(.5+.5*cos(radius*64.),18.);
          float blip=exp(-430.*dot(pos-vec2(.13,-.11),pos-vec2(.13,-.11)));
          light=(.11*rings+.90*exp(-4.*angle)+blip*(.55+.45*cos(reefTime*1.35)))*(1.-smoothstep(.41,.46,radius));
        } else if (mode==1) {
          float wave=.5+.24*sin(p.x*11.+reefTime*2.15)*cos(p.x*4.-reefTime*.55);
          light=exp(-52.*abs(p.y-wave))+.24*exp(-48.*abs(p.y-(1.-wave)));
        } else if (mode==2) {
          vec2 grid=p*vec2(25.,8.);
          float row=floor(grid.y)+floor(reefTime*.85);
          float lengthCells=6.+15.*fract(sin(row*45.82)*813.4);
          float bits=step(.24,fract(sin(floor(grid.x)*17.31+row*23.76)*437.1));
          light=.72*bits*step(grid.x,lengthCells)*step(.22,fract(grid.y))*step(fract(grid.y),.65)*step(.13,fract(grid.x));
          light+=step(abs(grid.x-lengthCells-.7),.48)*step(.3,fract(grid.y))*step(fract(grid.y),.70)*step(.5,fract(reefTime*1.6));
        }
        if (mode==3) {
          float halo=fract(length((p-.5)*vec2(.65,1.3))*3.-reefTime*.55);
          light=.14+.9*pow(1.-halo,7.)+.18*step(.86,fract(p.y*8.-reefTime*.9));
        }
        float scan=.92+.08*sin(p.y*134.-reefTime*5.);
        return mix(color,phosphor*(.028+scan*light),inside);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      vec2 uv = vEmissiveMapUv;
      float surface = ${bank ? "0." : "1.0-smoothstep(.04,.11,uv.y)"};
      uv.x+=surface*.0025*sin(uv.y*315.+reefTime*1.25+sin(uv.x*33.));
      uv.y+=surface*.0018*cos(uv.x*57.-reefTime*.93);
      vec3 reefColor=texture2D(emissiveMap,uv).rgb;
      ${layer === "west" ? `
        reefColor=monitor(reefColor,uv,vec2(.250,.385),vec2(.094,.004),vec2(.001,.074),vec3(.09,1.,.40),0);
      ` : layer === "station" ? `
        vec2 panelUV=uv;
        reefColor=monitor(reefColor,panelUV,vec2(.464,.335),vec2(.066,.025),vec2(-.001,.076),vec3(1.,.09,.61),1);
        reefColor=monitor(reefColor,panelUV,vec2(.775,.269),vec2(.057,.007),vec2(0.,.064),vec3(.65,.12,.95),2);
      ` : layer === "city" ? `
        vec2 panelUV=vec2(uv.x*1.4-.2,uv.y);
                // Restrict scattering to blue open water behind the skyline.
        float waterMask=smoothstep(.07,.13,panelUV.y)*(1.-smoothstep(.20,.43,panelUV.y))
          *smoothstep(.018,.070,reefColor.b-reefColor.r)*(1.-smoothstep(.11,.34,reefColor.r));
        vec3 ambient=(texture2D(emissiveMap,uv+vec2(.019,0.)).rgb+texture2D(emissiveMap,uv-vec2(.019,0.)).rgb)*.5;
        reefColor=mix(reefColor,ambient,waterMask*.55);
        vec2 phases=reefPhase(vec2(panelUV.x-panelUV.y*.23,panelUV.y*.26),reefTime*.62);
        float shafts=pow(.5+.5*cos(phases.x+.8*sin(phases.y)),3.);
        reefColor+=vec3(.014,.089,.14)*waterMask*shafts;
        reefColor=monitor(reefColor,panelUV,vec2(.576,.258),vec2(.018,-.012),vec2(.001,.064),vec3(1.,.026,.012),3);
      ` : ""}
      reefColor+=vec3(.016,.039,.052)*surface*pow(.5+.5*sin(uv.x*92.+uv.y*182.+reefTime*1.7),6.);
      float crest = sin(uv.x*88.+uv.y*51.+sin(uv.y*70.-reefTime*.55)+reefTime*.78);
      totalEmissiveRadiance *= reefColor*(1.+.055*crest*(.35+surface));
    `).replace("#include <opaque_fragment>", "outgoingLight = totalEmissiveRadiance;\n#include <opaque_fragment>");
  };
}

export function mountAquarium(host: HTMLElement, onReady: () => void, onFallback: () => void,
  onFood: (count: number, canFeed: boolean) => void, onProgress: (percent: number) => void, tank: "freshwater" | "reef" = "freshwater", consumeDrop?: () => ReefFood | false) {
  const reef = tank === "reef";
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", reef ? "Cyber reef" : "Freshwater aquascape");
  host.append(canvas);

  const request = new AbortController();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(reef ? 0x073149 : 0x071210);
  scene.add(new THREE.HemisphereLight(reef ? 0xfffaf0 : 0xe7fff6, reef ? 0x87948b : 0x607a69, reef ? 1.8 : 1.32));
  const bounce = new THREE.DirectionalLight(0xe4f0ef, .72);
  bounce.position.set(-.42,.61,.72);
  scene.add(bounce);
  const camera = new THREE.PerspectiveCamera();
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minAzimuthAngle = -THREE.MathUtils.degToRad(reef ? 25 : 15);
  controls.maxAzimuthAngle = THREE.MathUtils.degToRad(reef ? 25 : 15);
  // Keep the reef's front-glass view above the continuous substrate.
  controls.minPolarAngle = Math.PI * (reef ? .47 : .44);
  controls.maxPolarAngle = Math.PI * (reef ? .495 : .53);
  controls.minDistance = 1.22;
  controls.maxDistance = reef ? 1.60 : 2.2;
  const waterTime = { value: 0 };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const optics = reef ? undefined : createTankOptics(waterTime);
  if (optics) scene.add(optics.group);
  const life = reef ? undefined : createAquariumLife(waterTime,(count,available)=>onFood(count,available&&!motion.matches));
  if (life) scene.add(life.group);

  let ready = false;
  let disposed = false;
  let frame = 0;
  const frameInterval = 1000 / 30;
  let nextSimulation = 0;
  let viewChanged = false;
  let lastReefFood = 0;
  let lastTick = 0;
  let slowFrames = 0;
  let animationStart = 0;

  let reefLife: ReturnType<typeof animateReefAnimals> | undefined;
  let reefSurface: ReturnType<typeof createReefSurface> | undefined;
  let presented = false;
  function draw() {
    if (!ready || disposed || document.hidden) return;
    viewChanged = false;
    reefSurface?.capture(renderer,camera);
    renderer.render(scene, camera);
    if (!presented) { presented = true; onProgress(100); onReady(); }
  }

  function invalidateView() {
    if (!ready || disposed || document.hidden || viewChanged) return;
    viewChanged = true;
    // Reduced motion has no continuous loop to pick up camera changes.
    if (motion.matches) frame = requestAnimationFrame(draw);
  }

  function tick(now: number) {
    if (disposed || document.hidden || motion.matches) return;
    if (lastTick && now - lastTick > 95) slowFrames++;
    else slowFrames = 0;
    lastTick = now;
    if (slowFrames >= 20) {
      if (renderer.getPixelRatio() > .75) {
        renderer.setPixelRatio(renderer.getPixelRatio() > 1 ? 1 : .75);
        life?.trimParticles();
        viewChanged = true;
        slowFrames = 0;
      } else {
        fallback();
        return;
      }
    }
    if (!animationStart) animationStart = now - waterTime.value * 1000;
    // Allow for fractional refresh timestamps and keep the cadence on high-refresh
    // screens. Skip missed updates after a stall instead of replaying them.
    if (now + 1 >= nextSimulation) {
      nextSimulation += frameInterval;
      if (nextSimulation <= now + 1) nextSimulation = now + frameInterval;
      waterTime.value = (now - animationStart) / 1000;
      life?.update(waterTime.value);
      if (reefLife) {
        reefLife.update(waterTime.value);
        const food = reefLife.foodCount();
        if (food !== lastReefFood) {
          lastReefFood = food;
          onFood(food, true);
        }
      }
      viewChanged = true;
    }
    if (viewChanged) draw();
    frame = requestAnimationFrame(tick);
  }

  function updateAnimation() {
    cancelAnimationFrame(frame);
    lastTick = animationStart = slowFrames = 0;
    const {food,canFeed} = life?.foodState() ?? reefLife?.foodState() ?? { food: 0, canFeed: false };
    lastReefFood = food;
    onFood(food,canFeed&&!motion.matches);
    if (!ready || disposed || document.hidden) return;
    nextSimulation = performance.now() + frameInterval;
    draw();
    if (!motion.matches) frame = requestAnimationFrame(tick);
  }

  let canvasWidth = 0;
  function resize() {
    if (disposed || !ready) return;
    const width = Math.min(host.clientWidth, host.clientHeight * camera.aspect);
    if (!width || width === canvasWidth) return;
    canvasWidth = width;
    renderer.setSize(width, width / camera.aspect, false);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${width / camera.aspect}px`;
    if (presented) invalidateView();
  }

  function cleanup() {
    if (disposed) return;
    disposed = true;
    request.abort();
    cancelAnimationFrame(frame);
    observer.disconnect();
    controls.removeEventListener("change", invalidateView);
    controls.dispose();
    optics?.dispose();
    reefSurface?.dispose();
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
    const foodKind=consumeDrop?.();
    if (reefLife && foodKind) {
      if(reefLife.touchAnimal(raycaster.ray))return;
      // Project onto the feeding lane from the current orbit, then release at its surface.
      const depth=THREE.MathUtils.lerp(.155,.025,THREE.MathUtils.clamp((pointer.y+1)/2,0,1));
      const drop=raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-depth),new THREE.Vector3());
      if(drop)reefLife.feed(drop.x,drop.z,foodKind);
    } else (life ?? reefLife)?.tap(raycaster.ray);
  }, options);
  canvas.addEventListener("webglcontextlost", fallback, options);
  motion.addEventListener("change", updateAnimation, options);
  document.addEventListener("visibilitychange", updateAnimation, options);
  controls.addEventListener("change", invalidateView);
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  async function readModel(response: Response) {
    const length = Number(response.headers.get("content-length"));
    if (!response.body || !length || response.headers.has("content-encoding")) return response.arrayBuffer();
    let received = 0;
    let progress = 5;
    const meter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        const percent = 5 + Math.min(75, Math.floor(75 * received / length));
        if (percent !== progress) {
          progress = percent;
          onProgress(percent);
        }
        controller.enqueue(chunk);
      }
    });
    return new Response(response.body.pipeThrough(meter)).arrayBuffer();
  }

  async function load() {
    const [model, metadata] = await Promise.all([reef ? "reef/environment.glb" : "runtime/environment.glb", "runtime/reference-camera.json"].map(async (name) => {
      const response = await fetch(assetUrl(`/hero/aquarium/${name}`), options);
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
    const floor = reef ? undefined : dressAquariumFloor(habitat);
    let mossSeed = 0;
    habitat.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const name=node.name.toLowerCase();
      if (!reef && node instanceof THREE.InstancedMesh && name.includes("moss")) {
        replaceMossTuft(node, ++mossSeed);
      }
      // Only rooted patches have a local ground plane. The carpet underlayer is terrain.
      const plant = /rush|grass|fern|stem|whorled|broadleaf|moss|carpet/.test(name) && !name.includes("underlayer")
        ? node.geometry.boundingBox?.max.y ?? 0 : 0;
      if (!reef) orderFreshwaterMesh(node, name, plant > 0);
      for (const material of [node.material].flat()) {
        if (reef) {
          if (node.userData.reefLayer === "sky") {
            material.toneMapped = false;
            material.color.set(0);
          } else if (["sand", "gravel"].includes(node.userData.reefLayer)) {
            if (material.map) material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            lightReefFloor(material, waterTime);
          } else if (node.userData.reefLayer) {
            animateReefWater(material, waterTime, node.userData.reefLayer);
          }
          continue;
        }
        if (material.map) material.map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        // Only this scan is closed. The coastal rock mesh has open edges.
        if (name.includes("boulder_01")) material.side = THREE.FrontSide;
        const wood = name.includes("driftwood");
        if (wood) material.normalScale?.multiplyScalar(1.55);
        applyAquariumWater(material,waterTime,{
          contact:node.geometry.hasAttribute("_contact"),plant,wood,
          floor:/substrate|underlayer/.test(name) ? floor : undefined,
        });
      }
    });
    if (reef) {
      reefLife = animateReefAnimals(habitat, waterTime);
      reefLife.update(0);
      reefSurface = createReefSurface(scene, waterTime);
    }
    renderer.toneMappingExposure = reference.exposure;
    for (const saved of reference.lights) {
      const lamp = new THREE.DirectionalLight(reef ? 0xfffaf3 : 0xffefd2, saved.intensity);
      lamp.position.fromArray(saved.position);
      lamp.target.position.fromArray(saved.target);
      scene.add(lamp, lamp.target);
    }
    const saved = reference.cameras["Reference front"];
    const eye = new THREE.Vector3().fromArray(saved.position);
    if (reef) eye.y -= .022;
    const [w,x,y,z] = saved.quaternion;
    camera.position.copy(eye);
    camera.quaternion.set(x,y,z,w);
    Object.assign(camera, { aspect: reef ? 1.60 : saved.aspect, fov: reef ? saved.fov * 1.055 : saved.fov, near: saved.near, far: saved.far });
    camera.updateProjectionMatrix();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    controls.target.copy(camera.position).addScaledVector(forward, -camera.position.z/forward.z);
    controls.update();
    camera.position.copy(eye);
    camera.quaternion.set(x,y,z,w);
    // Capture static surroundings only. Live fish continue swimming behind the panes.
    if (life) life.group.visible = false;
    optics?.captureSides(renderer, scene, camera);
    if (life) life.group.visible = true;
    ready = true;
    resize();
    updateAnimation();
  }

  void load().catch(fallback);
  return {
    dispose:cleanup,
    feed:(kind?: ReefFood)=>{ if (ready && !disposed && !motion.matches) { if(reefLife)reefLife.feed(undefined,undefined,kind); else life?.feed(); } },
    inspect:()=>({ ...(life ?? reefLife)?.snapshot(),
      pufferNdc:import.meta.env.DEV && reef ? scene.getObjectByProperty("name","White-spotted_reef_puffer")?.getWorldPosition(new THREE.Vector3()).project(camera).toArray() : undefined, render:{...renderer.info.render}, memory:{...renderer.info.memory} }),
  };
}
