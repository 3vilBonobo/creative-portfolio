// Run from the portfolio root with the original Blender export as the first argument.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";

assert(process.argv[2], "Pass the original Blender environment.glb export as the first argument");
const source = readFileSync(process.argv[2]);
// The texture indices, closed boulder topology and unparented instance transforms
// below are specific to this export. Recheck them when the model changes.
assert.equal(createHash("sha256").update(source).digest("hex"),
  "25c004410a239cac1baee836711443ec032811b998582d6d55f34be024f3da8c");
const end = 20 + source.readUInt32LE(12);
const gltf = JSON.parse(source.toString("utf8", 20, end));
const bin = source.subarray(end + 8);

function attribute(index) {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const ArrayType = {5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}[a.componentType];
  const size = {SCALAR: 1, VEC3: 3, VEC4: 4}[a.type];
  return new THREE.BufferAttribute(new ArrayType(bin.buffer,
    bin.byteOffset + view.byteOffset + (a.byteOffset ?? 0), a.count * size), size);
}

function instances(node) {
  const primitive = gltf.meshes[node.mesh].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", attribute(primitive.attributes.POSITION));
  geometry.setIndex(attribute(primitive.indices));
  const {TRANSLATION, ROTATION, SCALE} = node.extensions.EXT_mesh_gpu_instancing.attributes;
  const position = attribute(TRANSLATION), rotation = attribute(ROTATION), scale = attribute(SCALE);
  const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
  return Array.from({length: position.count}, (_, i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.fromBufferAttribute(position, i);
    mesh.quaternion.fromBufferAttribute(rotation, i);
    mesh.scale.fromBufferAttribute(scale, i);
    mesh.updateMatrixWorld();
    return mesh;
  });
}

const boulders = instances(gltf.nodes.find(node => node.mesh === 14));
const triangle = new THREE.Triangle();
const ray = new THREE.Raycaster();
const directions = [new THREE.Vector3(.213,.775,.25), new THREE.Vector3(-.91,.22,-.48)]
  .map(direction => direction.normalize());

function encloses(rock, box) {
  // Odd crossing parity places the centre inside the sealed boulder. Reject the
  // whole candidate if even one surface triangle intersects its expanded bounds.
  const centre = box.getCenter(new THREE.Vector3());
  for (const direction of directions) {
    ray.set(centre, direction);
    if (ray.intersectObject(rock, false).length % 2 !== 1) return false;
  }
  const indices = rock.geometry.index.array;
  for (let i=0; i<indices.length; i+=3) {
    triangle.setFromAttributeAndIndices(rock.geometry.attributes.position,
      indices[i], indices[i+1], indices[i+2]);
    triangle.a.applyMatrix4(rock.matrixWorld);
    triangle.b.applyMatrix4(rock.matrixWorld);
    triangle.c.applyMatrix4(rock.matrixWorld);
    if (triangle.intersectsBox(box)) return false;
  }
  return true;
}

for (const node of gltf.nodes.filter(node => node.mesh === 5 || node.mesh === 6)) {
  const buried = [];
  instances(node).forEach((plant, index) => {
    // Cover both sizes used by dressAquariumFloor, plus 1.5 mm for the current.
    const box = new THREE.Box3().setFromObject(plant, true);
    plant.scale.multiply(new THREE.Vector3(1.45, 2, 1.45));
    plant.updateMatrixWorld();
    box.expandByObject(plant, true).expandByScalar(.0015);
    if (boulders.some(rock => encloses(rock, box))) buried.push(index);
  });
  // Preserve all anchors and their order for procedural grass, stones and shadows.
  node.extras = {buried};
  console.log(node.name, buried.length);
}

// The soil and carpet also use image 0. Only the moss colour image is exclusive.
const moss = gltf.materials[0];
delete moss.normalTexture;
delete moss.pbrMetallicRoughness.baseColorTexture;
moss.pbrMetallicRoughness.baseColorFactor = [.012,.11,.038,1];
const removed = gltf.images.splice(1,1)[0].bufferView;
gltf.textures.splice(0,2);
for (const texture of gltf.textures) {
  assert.notEqual(texture.source, 1);
  if (texture.source > 1) texture.source--;
}
for (const material of gltf.materials) {
  const pbr = material.pbrMetallicRoughness;
  for (const texture of [material.normalTexture, material.occlusionTexture,
    material.emissiveTexture, pbr.baseColorTexture, pbr.metallicRoughnessTexture]) {
    if (texture) {
      assert(texture.index >= 2);
      texture.index -= 2;
    }
  }
}

const chunks = [], remap = new Map();
let offset = 0;
gltf.bufferViews = gltf.bufferViews.filter((view, index) => {
  if (removed === index) return false;
  const data = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  const padding = (4 - data.length % 4) % 4;
  chunks.push(data, Buffer.alloc(padding));
  view.byteOffset = offset;
  offset += data.length + padding;
  remap.set(index, remap.size);
  return true;
});
for (const item of [...gltf.images, ...gltf.accessors]) {
  assert(remap.has(item.bufferView));
  item.bufferView = remap.get(item.bufferView);
}
gltf.buffers[0].byteLength = offset;
const json = Buffer.from(JSON.stringify(gltf));
const padded = Buffer.alloc(Math.ceil(json.length/4)*4, 32);
json.copy(padded);
const header = Buffer.from(source.subarray(0,20));
header.writeUInt32LE(28 + padded.length + offset, 8);
header.writeUInt32LE(padded.length, 12);
const binaryHeader = Buffer.from(source.subarray(end,end+8));
binaryHeader.writeUInt32LE(offset, 0);
const output = Buffer.concat([header, padded, binaryHeader, ...chunks]);
console.log("Bytes saved", source.length - output.length);
writeFileSync("public/hero/aquarium/runtime/environment.glb", output);
