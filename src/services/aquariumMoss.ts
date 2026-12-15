import * as THREE from "three";

// Keep the GLB's instance transforms and give each patch a repeatable silhouette.
export function replaceMossTuft(mesh: THREE.InstancedMesh, seed: number) {
  const tuft = createGrassTuft(seed, true);
  if (!tuft) return;
  mesh.geometry.dispose();
  mesh.geometry = tuft.geometry;
  mesh.material = tuft.material;
}

export function createGrassTuft(seed: number, canopy = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 80; i++) {
    const root = 38 + random()*180;
    const spread = (root-128)/90;
    const tip = root + 22*spread + (random()-.5)*28;
    const top = 6 + 46*Math.abs(spread) + random()*57;
    const bend = root + (random()-.5)*24;
    const width = 2 + random()*5;
    const tint = ctx.createLinearGradient(0,128,0,top);
    tint.addColorStop(0, canopy ? "#052619" : "#172e16");
    tint.addColorStop(.58,canopy ? (random()>.5 ? "#126033" : "#084926") : "#396128");
    tint.addColorStop(1,canopy ? (random()>.6 ? "#50ad62" : "#28854b") : "#91bb52");
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(root-width,128);
    ctx.quadraticCurveTo(bend-width,top+24,tip,top);
    ctx.quadraticCurveTo(bend+width,top+24,root+width,128);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute([
    -.016,-.003,0, .016,-.003,0, .016,.014,0, -.016,.014,0,
    0,-.003,.016, 0,-.003,-.016, 0,.014,-.016, 0,.014,.016,
  ],3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute([
    0,0, 1,0, 1,1, 0,1, 1,0, 0,0, 0,1, 1,1,
  ],2));
  geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
  // Upward normals keep the two planes lit as one clump.
  geometry.setAttribute("normal",new THREE.Float32BufferAttribute(
    Array.from({length:8},()=>[0,1,0]).flat(),3));
  geometry.computeBoundingBox();
  const material = new THREE.MeshStandardMaterial({
    name:"Generated grass", map, alphaTest:.32, roughness:1, side:THREE.DoubleSide,
  });
  return {geometry, material};
}
