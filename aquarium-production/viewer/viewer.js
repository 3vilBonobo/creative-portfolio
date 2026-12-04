import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = (id) => document.getElementById(id);
const status = byId('status');
const controlsUI = [byId('specimen'), byId('front'), byId('oblique')];
const stage = byId('stage');
const canvas = stage.querySelector('canvas');
const events = new AbortController();
const options = { signal: events.signal };
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
} catch (error) {
  status.textContent = 'WebGL 2 unavailable';
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfdbd3);
scene.add(new THREE.HemisphereLight(0xfffaf0, 0x87948b, 1.65));
const key = new THREE.DirectionalLight(0xfff6df, 2.4);
key.position.set(-1.1, 2.3, 1.6);
scene.add(key);
const camera = new THREE.PerspectiveCamera(33, 1, .001, 10);
camera.position.set(0, .1, .34);
const orbit = new OrbitControls(camera, canvas);
const fullTank = new URLSearchParams(location.search).has('environment');
let tankOptics;
let reference;
let waterMaterial;
const waterTime = {value:0};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let animationFrame = 0;
let lastDraw = 0;
let drawCount = 0;
if (fullTank) {
  scene.background.set(0xe4eef0);
  renderer.toneMapping = THREE.AgXToneMapping;
  scene.children.find(child => child.isHemisphereLight).intensity = 1.8;
  scene.remove(key);
  const bounce = new THREE.DirectionalLight(0xe4f0ef, .72);
  bounce.position.set(-.42,.61,.72);
  scene.add(bounce);
  stage.classList.add('matched-frame');
  orbit.minAzimuthAngle = -Math.PI / 12;
  orbit.maxAzimuthAngle = Math.PI / 12;
  orbit.minPolarAngle = Math.PI * .44;
  orbit.maxPolarAngle = Math.PI * .53;
  orbit.enablePan = false;
  tankOptics = new THREE.Group();
  const shell = new THREE.BoxGeometry(.9,.45,.45);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shell),
    new THREE.LineBasicMaterial({color:0xb1c8c0,transparent:true,opacity:.32}));
  shell.dispose();
  edges.position.y = .225;
  waterMaterial = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{ waterTime },
    vertexShader:`
      varying vec3 surfacePoint;
      void main() {
        surfacePoint = (modelMatrix * vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(surfacePoint,1.0);
      }`,
    fragmentShader:`
      varying vec3 surfacePoint;
      uniform float waterTime;
      float crown(vec2 p, vec2 center, vec2 radii) {
        vec2 d = (p-center)/radii;
        return 1.0-smoothstep(.72,1.19,dot(d,d));
      }
      void main() {
        vec2 p = surfacePoint.xz;
        vec3 n = normalize(vec3(
          .096*cos(dot(p,vec2(104.,58.))+1.8*sin(19.*p.y)+waterTime*.9),
          1.0,
          .10*sin(dot(p,vec2(-48.,131.))+1.2*sin(22.*p.x)-waterTime*.72)));
        vec3 view = normalize(cameraPosition-surfacePoint);
        float grazing = 1.0-clamp(abs(dot(n,view)),0.,1.);
        float fresnel = .0204+.9796*pow(grazing,5.);
        vec3 reflected = reflect(-view,n);
        vec2 footprint = p+reflected.xz*(-.073/min(-.045,reflected.y));
        float canopy = max(crown(footprint,vec2(-.086,-.035),vec2(.109,.112)),
                           crown(footprint,vec2(.093,-.035),vec2(.118,.1)));
        float detail = .72+.28*sin(67.*footprint.x+28.*footprint.y);
        vec3 tint = mix(vec3(.58,.73,.77),vec3(.017,.116,.025)*detail,canopy);
        gl_FragColor = vec4(tint, fresnel * mix(.14,.94,canopy));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(.894,.444),waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = .414;
  const sideMaterial = new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 point;
      varying vec2 paneUv;
      void main() {
        point = (modelMatrix*vec4(position,1.)).xyz;
        paneUv = uv;
        gl_Position = projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec3 point;
      varying vec2 paneUv;
      void main() {
        vec3 view = normalize(cameraPosition-point);
        float grazing = pow(1.-abs(view.x),4.);
        float seam = pow(abs(paneUv.x*2.-1.),9.);
        float upper = smoothstep(.77,1.,paneUv.y);
        gl_FragColor = vec4(.53,.69,.66,grazing*(.021+.075*seam+.04*upper));
        #include <colorspace_fragment>
      }`
  });
  const pane = new THREE.PlaneGeometry(.45,.45);
  const left = new THREE.Mesh(pane,sideMaterial);
  left.rotation.y = Math.PI/2;
  left.position.set(-.45,.225,0);
  const right = left.clone();
  right.position.x = .45;
  tankOptics.add(edges,water,left,right);
}
orbit.enableDamping = false;
let asset;
let loading;
let meshes = [];
let groups = new Map();
let inventory;
let chosen = '';
let direction = fullTank ? 'front' : 'oblique';
let disposed = false;
let released;
let emptyMemory;
const gl = renderer.getContext();
const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpu = gpuInfo ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

function draw() {
  if (disposed) return;
  lastDraw = performance.now();
  drawCount++;
  renderer.render(scene, camera);
  const info = renderer.info;
  byId('metrics').textContent = `${info.render.calls} draw calls · ${info.render.triangles.toLocaleString()} submitted triangles · ${info.memory.geometries} geometries · ${info.memory.textures} textures`;
}
function animateWater(now) {
  animationFrame = requestAnimationFrame(animateWater);
  if (!asset || document.hidden || reducedMotion.matches || now-lastDraw<40) return;
  waterTime.value = now*.001;
  draw();
}
function boundsFor(nodes) {
  const box = new THREE.Box3();
  for (const node of nodes) {
    if (node.isInstancedMesh) {
      node.computeBoundingBox();
      box.union(node.boundingBox.clone().applyMatrix4(node.matrixWorld));
    } else {
      node.geometry.computeBoundingBox();
      box.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));
    }
  }
  return box;
}
function frame() {
  if (!asset) return;
  const nodes = chosen ? groups.get(chosen) : meshes;
  if (!nodes?.length) return;
  for (const node of meshes) node.visible = !chosen || nodes.includes(node);
  if (fullTank && !chosen) {
    const saved = reference.cameras[direction === 'front' ? 'Reference front' : 'Orbit +15'];
    const [w,x,y,z] = saved.quaternion;
    camera.position.fromArray(saved.position);
    camera.quaternion.set(x,y,z,w);
    camera.aspect = saved.aspect;
    camera.fov = saved.fov;
    camera.near = saved.near;
    camera.far = saved.far;
    camera.updateProjectionMatrix();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    orbit.target.copy(camera.position).addScaledVector(forward,-camera.position.z/forward.z);
    orbit.minDistance = 1.22;
    orbit.maxDistance = 2.2;
    orbit.update();
    camera.position.fromArray(saved.position);
    camera.quaternion.set(x,y,z,w);
    draw();
    return;
  }
  camera.aspect = canvas.width/canvas.height;
  camera.fov = 33;
  const sphere = boundsFor(nodes).getBoundingSphere(new THREE.Sphere());
  const halfY = THREE.MathUtils.degToRad(camera.fov) / 2;
  const halfX = Math.atan(Math.tan(halfY) * camera.aspect);
  const size = boundsFor(nodes).getSize(new THREE.Vector3());
  const distance = fullTank && !chosen
    ? 1.09 * Math.max(size.x / (2 * Math.tan(halfX)),size.y / (2 * Math.tan(halfY))) + size.z * .55
    : Math.max(sphere.radius, .001) * 1.09 / Math.sin(Math.min(halfX, halfY));
  const eye = direction === 'front' ? new THREE.Vector3(0, .10, 1) : new THREE.Vector3(.26, fullTank ? .12 : .38, 1);
  orbit.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(eye.normalize(), distance);
  camera.near = distance / 1000;
  camera.far = distance * 100;
  camera.updateProjectionMatrix();
  orbit.minDistance = distance / 12;
  orbit.maxDistance = distance * 8;
  orbit.update();
  draw();
}
function resize() {
  const {width, height} = stage.getBoundingClientRect();
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  if (asset) frame(); else draw();
}
const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(stage);
orbit.addEventListener('change', draw);

function resources(model) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), instances = new Set();
  model.traverse(node => {
    if (!node.isMesh) return;
    if (node.isInstancedMesh) instances.add(node);
    geometries.add(node.geometry);
    for (const material of [].concat(node.material)) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  return { geometries, materials, textures, instances };
}
function release(model) {
  const { geometries, materials, textures, instances } = resources(model);
  const bitmaps = new Set();
  for (const texture of textures) {
    if (typeof texture.source?.data?.close === 'function') bitmaps.add(texture.source.data);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const instance of instances) instance.dispose();
  for (const mesh of geometries) mesh.dispose();
  for (const material of materials) material.dispose();
  return { geometries: geometries.size, materials: materials.size, textures: textures.size, instanceBuffers: instances.size, closedImageBitmaps: bitmaps.size };
}
function unload() {
  loading?.abort();
  loading = undefined;
  if (asset) {
    scene.remove(asset);
    released = release(asset);
  }
  asset = undefined;
  if (tankOptics) scene.remove(tankOptics);
  meshes = [];
  groups.clear();
  inventory = undefined;
  chosen = '';
  byId('specimen').replaceChildren(new Option('All assets', ''));
  for (const control of controlsUI) control.disabled = true;
  byId('toggle').disabled = false;
  byId('toggle').textContent = 'Load GLB';
  status.textContent = 'Unloaded';
  renderer.renderLists.dispose();
  draw();
}

function checkGeometry(geometry) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  let invalidPositions = 0, invalidNormals = 0, invalidUVs = 0;
  for (let i = 0; i < position.count; i++) {
    if (!Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))) invalidPositions++;
    if (normal) {
      const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (!Number.isFinite(n) || Math.abs(n - 1) > .015) invalidNormals++;
    }
    if (uv && !Number.isFinite(uv.getX(i) + uv.getY(i))) invalidUVs++;
  }
  return { vertices: position.count, triangles: (geometry.index?.count ?? position.count) / 3,
    normals: normal?.count ?? 0, uvs: uv?.count ?? 0, invalidPositions, invalidNormals, invalidUVs };
}
function alphaCoverage(texture, cutoff) {
  const bitmap = texture?.source?.data;
  if (!bitmap?.width || !cutoff) return undefined;
  const probe = document.createElement('canvas');
  probe.width = Math.min(256, bitmap.width);
  probe.height = Math.min(256, bitmap.height);
  const ctx = probe.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(bitmap, 0, 0, probe.width, probe.height);
  const {data} = ctx.getImageData(0, 0, probe.width, probe.height);
  let discarded = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] / 255 < cutoff) discarded++;
  return { samplePixels: data.length / 4, belowCutoff: discarded };
}
function inspect(gltf) {
  const sets = resources(asset);
  const sizes = boundsFor(meshes);
  const matrix = new THREE.Matrix4();
  const meshInfo = meshes.map(node => {
    let badTransforms = 0;
    for (let i = 0; i < (node.isInstancedMesh ? node.count : 1); i++) {
      if (node.isInstancedMesh) node.getMatrixAt(i, matrix); else matrix.identity();
      matrix.premultiply(node.matrixWorld);
      if (!matrix.elements.every(Number.isFinite) || !(matrix.determinant() > 0)) badTransforms++;
    }
    return { name: node.name, instanced: !!node.isInstancedMesh, copies: node.isInstancedMesh ? node.count : 1, badTransforms,
      ...checkGeometry(node.geometry) };
  });
  return {
    revision: THREE.REVISION, gpu, extensionsUsed: gltf.parser.json.extensionsUsed ?? [],
    boundsMeters: { min: sizes.min.toArray(), max: sizes.max.toArray(), size: sizes.getSize(new THREE.Vector3()).toArray() },
    meshInfo,
    materials: [...sets.materials].map(m => ({ name: m.name, type: m.type, alphaTest: m.alphaTest,
      doubleSided: m.side === THREE.DoubleSide, normalMap: !!m.normalMap, roughnessMap: !!m.roughnessMap,
      roughness: m.roughness, colorMap: !!m.map, colorSpace: m.map?.colorSpace, vertexColors: m.vertexColors,
      alphaCoverage: alphaCoverage(m.map, m.alphaTest) })),
    textures: [...sets.textures].map(t => ({ name: t.name, width: t.image?.width, height: t.image?.height })),
  };
}
async function load() {
  if (loading || asset || disposed) return;
  const request = new AbortController();
  loading = request;
  byId('toggle').disabled = true;
  status.textContent = 'Loading GLB…';
  try {
    const response = await fetch(fullTank ? '/environment.glb' : '/asset.glb', { signal: request.signal });
    if (!response.ok) throw new Error(`GLB request returned ${response.status}`);
    if (fullTank && !reference) {
      const metadata = await fetch('/reference-camera.json',{signal:request.signal});
      if (!metadata.ok) throw new Error('Reference camera metadata unavailable');
      reference = await metadata.json();
      renderer.toneMappingExposure = reference.exposure;
      for (const saved of reference.lights) {
        const lamp = new THREE.DirectionalLight(0xfffaf3,saved.intensity);
        lamp.position.fromArray(saved.position);
        lamp.target.position.fromArray(saved.target);
        scene.add(lamp,lamp.target);
      }
    }
    const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '/');
    if (disposed || request.signal.aborted) { release(gltf.scene); return; }
    asset = gltf.scene;
    scene.add(asset);
    if (tankOptics) scene.add(tankOptics);
    asset.updateMatrixWorld(true);
    asset.traverse(node => {
      if (!node.isMesh) return;
      if (node.geometry.hasAttribute('_contact')) {
        for (const material of [].concat(node.material)) {
          material.customProgramCacheKey = () => 'aquarium-contact-water-v2';
          material.onBeforeCompile = shader => {
            shader.uniforms.waterTime = waterTime;
            shader.vertexShader = 'attribute float _contact; varying float contact; varying vec3 wetPoint;\n' +
              shader.vertexShader.replace('#include <begin_vertex>',
                `#include <begin_vertex>
                contact = _contact;
                vec4 wet = vec4(transformed,1.);
                #ifdef USE_INSTANCING
                  wet = instanceMatrix * wet;
                #endif
                wetPoint = (modelMatrix * wet).xyz;`);
            shader.fragmentShader = 'varying float contact; varying vec3 wetPoint; uniform float waterTime;\n' +
              shader.fragmentShader.replace('#include <aomap_fragment>',
                `#include <aomap_fragment>
                reflectedLight.indirectDiffuse *= contact;
                vec2 flow = wetPoint.xz*135.;
                float crest = abs(sin(flow.x+.8*sin(flow.y*.71+waterTime*.52)+waterTime*.71)
                                + sin(flow.y*.83+.6*sin(flow.x*.61-waterTime*.45)));
                float glint = smoothstep(1.56,1.96,crest);
                float depth = smoothstep(.045,.40,wetPoint.y);
                reflectedLight.directDiffuse *= mix(1.,contact,.37)*(1.+glint*.11*depth*contact);`);
          };
        }
      }
      meshes.push(node);
      let name = node.name;
      for (let ancestor = node; ancestor && ancestor !== asset; ancestor = ancestor.parent) {
        const assoc = gltf.parser.associations.get(ancestor);
        const meshIndex = assoc?.meshes ?? gltf.parser.json.nodes?.[assoc?.nodes]?.mesh;
        if (meshIndex !== undefined) { name = gltf.parser.json.meshes[meshIndex].name || `Mesh ${meshIndex}`; break; }
      }
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(node);
    });
    inventory = inspect(gltf);
    byId('specimen').replaceChildren(new Option('All assets', ''));
    for (const name of groups.keys()) byId('specimen').add(new Option(name, name));
    for (const control of controlsUI) control.disabled = false;
    byId('toggle').textContent = 'Unload GLB';
    status.textContent = 'Loaded';
    frame();
  } catch (error) {
    if (!request.signal.aborted && !disposed) {
      unload();
      status.textContent = `Load failed · ${error.message}`;
      console.error(error);
    }
  } finally {
    if (loading === request) loading = undefined;
    if (!disposed) byId('toggle').disabled = false;
  }
}
byId('toggle').addEventListener('click', () => asset ? unload() : load(), options);
byId('front').addEventListener('click', () => { direction = 'front'; frame(); }, options);
byId('oblique').addEventListener('click', () => { direction = 'oblique'; frame(); }, options);
byId('specimen').addEventListener('change', event => { chosen = event.target.value; frame(); }, options);

// Development-only test surface. Return serializable snapshots, never GPU objects.
window.aquariumReview = () => ({
  status: status.textContent, inventory, released, calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles, memory: { ...renderer.info.memory }, emptyMemory,
  eye: camera.position.toArray(), fov: camera.fov, aspect: camera.aspect,
  quaternion: camera.quaternion.toArray(), selected: chosen,
  waterTime: waterTime.value, drawCount,
  viewport: [innerWidth, innerHeight], canvas: [canvas.width, canvas.height], dpr: renderer.getPixelRatio(),
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  disposed = true;
  cancelAnimationFrame(animationFrame);
  unload();
  events.abort();
  resizeObserver.disconnect();
  orbit.removeEventListener('change', draw);
  orbit.dispose();
  if (tankOptics) {
    const geometries = new Set(), materials = new Set();
    tankOptics.traverse(node => {
      if (node.geometry) geometries.add(node.geometry);
      if (node.material) materials.add(node.material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
}, options);
resize();
emptyMemory = { ...renderer.info.memory };
load();
if (fullTank) animationFrame = requestAnimationFrame(animateWater);
