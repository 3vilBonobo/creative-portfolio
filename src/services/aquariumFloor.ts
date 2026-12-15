import * as THREE from "three";
import { createGrassTuft } from "./aquariumMoss";

// The camera stays in front of the tank. Draw near instances first so depth
// testing can reject hidden fragments before running the underwater shader.
// Run once, after planting, since the floor layout uses the original indices.
export function orderFreshwaterMesh(mesh: THREE.Mesh, name: string, plant: boolean) {
  const solid = /mineral|driftwood/.test(name);
  if (!solid && !plant) return;
  mesh.renderOrder = solid ? -2 : -1;
  if (!(mesh instanceof THREE.InstancedMesh) || mesh.instanceColor || mesh.count < 2) return;

  const transforms = mesh.instanceMatrix;
  const source = transforms.array.slice(0, mesh.count * 16);
  const order = Array.from({length: mesh.count}, (_, i) => i * 16);
  // Column-major transform matrices store the Z translation at index 14.
  order.sort((a,b) => source[b + 14] - source[a + 14]);
  order.forEach((start, i) => transforms.array.set(source.subarray(start, start + 16), i * 16));
  transforms.needsUpdate = true;
}

// Signed distance from the edge of the sand in tank coordinates.
function bank(x:number,z:number) {
  const centre = .046 + .057*Math.sin(z*19-.35) + .014*Math.cos(z*42);
  return Math.abs(x-centre) - (.045 + .135*z + .005*Math.sin(z*91));
}

export function dressAquariumFloor(habitat:THREE.Group) {
  const roots:THREE.Vector3[] = [];
  const matrix = new THREE.Matrix4();
  habitat.traverse(node => {
    if (!(node instanceof THREE.InstancedMesh) || !/carpet/i.test(node.name)) return;
    const buried = new Set<number>(node.userData.buried);
    let kept = 0;
    for (let i=0;i<node.count;i++) {
      node.getMatrixAt(i,matrix);
      const p = new THREE.Vector3().setFromMatrixPosition(matrix);
      roots.push(p);
      if (buried.has(i) || bank(p.x,p.z)<-.004) continue;
      // Bring the existing small leaves up in clusters along the banks.
      if (Math.sin(p.x*53)+Math.cos(p.z*76)>.75) matrix.scale(new THREE.Vector3(1.45,2,1.45));
      node.setMatrixAt(kept++,matrix);
    }
    node.count = kept;
    node.instanceMatrix.needsUpdate = true;
  });

  const canvas = document.createElement("canvas");
  canvas.width=1024;
  canvas.height=512;
  const ctx=canvas.getContext("2d");
  if (!ctx || !roots.length) return;
  let seed=381;
  const random = () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  // Bake grain, soil and contact shadows once. The existing normal maps stay in place.
  const pixels=ctx.createImageData(1024,512);
  for (let row=0;row<512;row++) {
    const z=(row/512-.5)*.45;
    for (let col=0;col<1024;col++) {
      const x=(col/1024-.5)*.9;
      const d=bank(x,z)+.012*Math.sin(140*x+Math.sin(z*96))+.012*(random()-.5);
      const sand=1-THREE.MathUtils.smoothstep(d,-.014,.009);
      const grain=.63+.42*random()+.055*Math.cos(x*280+z*131);
      const i=(row*1024+col)*4;
      pixels.data[i]=(72+142*sand)*grain;
      pixels.data[i+1]=(49+137*sand)*grain;
      pixels.data[i+2]=(30+107*sand)*grain;
      pixels.data[i+3]=255*(1-THREE.MathUtils.smoothstep(d,.009,.038));
    }
  }
  ctx.putImageData(pixels,0,0);
  const tuft=createGrassTuft(42);
  if (!tuft) return;
  const grass=new THREE.InstancedMesh(tuft.geometry,tuft.material,roots.length);
  grass.name="Bank grass";
  const stones=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
    new THREE.MeshStandardMaterial({roughness:.94}),roots.length);
  grass.count=stones.count=0;
  const pose=new THREE.Object3D();
  const colors=[0x685749,0x94846c,0x494740,0xb6a58c];
  for (const p of roots) {
    const d=bank(p.x,p.z);
    if (p.z<-.105 || Math.abs(p.x)>.428 || p.z>.209) continue;
    pose.position.copy(p);
    pose.rotation.y=random()*Math.PI*2;
    const patch=Math.sin(p.x*64+p.z*31)+Math.cos(p.z*105);
    let radius:number;
    if (d>.003 && patch+random()>.08) {
      const size=.49+.46*random();
      radius=size*21;
      pose.scale.set(size,size*(1.1+.36*patch),size);
      pose.updateMatrix();
      grass.setMatrixAt(grass.count++,pose.matrix);
    } else if (random()<(Math.abs(d)<.029 ? .85 : .32)) {
      const r=.002+random()**2*.007;
      radius=r*2100;
      pose.scale.set(r*1.35,r*.61,r);
      pose.position.y+=r*.19;
      pose.updateMatrix();
      stones.setColorAt(stones.count,new THREE.Color(colors[Math.floor(random()*colors.length)]));
      stones.setMatrixAt(stones.count++,pose.matrix);
    } else continue;
    const x=(p.x/.9+.5)*1024, y=(p.z/.45+.5)*512;
    const shadow=ctx.createRadialGradient(x,y,0,x,y,radius);
    shadow.addColorStop(0,"rgba(15,18,8,.78)");
    shadow.addColorStop(1,"rgba(15,18,8,0)");
    ctx.fillStyle=shadow;
    ctx.fillRect(x-22,y-22,44,44);
  }
  habitat.add(grass,stones);
  const overlay=new THREE.CanvasTexture(canvas);
  overlay.colorSpace=THREE.SRGBColorSpace;
  overlay.flipY=false;
  grass.material.addEventListener("dispose",()=>overlay.dispose());
  return overlay;
}
