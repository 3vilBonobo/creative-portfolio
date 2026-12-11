import * as THREE from "three";
import { createReefSchool } from "./reefSchool";

type Motion = (seconds: number) => void;

// Routes and attachment points are authored in the Blender master in tank metres.
export function animateReefAnimals(habitat: THREE.Object3D, time: { value: number }) {
  habitat.updateMatrixWorld(true);
  const school = createReefSchool(habitat);
  const motions: Motion[] = [];
  const sensitive: { mesh: THREE.Mesh; radius: number; react: (ray:THREE.Ray)=>void }[]=[];
  const point=new THREE.Vector3();
  let puffer:THREE.Mesh|undefined,puffedAt=-100;
  const pick=new THREE.Raycaster();
  const solids:THREE.Object3D[]=[];
  let lastReaction="",reactionCount=0;
  habitat.traverse(node => {
    if(node instanceof THREE.Mesh && node.userData.reefSolid)solids.push(node);
    if (!(node instanceof THREE.Mesh) || !node.userData.reefRole) return;
    const { reefRole: role, phase = 0, side = 1, route } = node.userData;
    if (route) {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < route.length; i += 3) points.push(new THREE.Vector3().fromArray(route, i));
      const curve = new THREE.CatmullRomCurve3(points, true);
      const tangent = new THREE.Vector3();
      const normal = new THREE.Vector3(), nextNormal = new THREE.Vector3();
      const across = new THREE.Vector3(), basis = new THREE.Matrix4(), crawlHeading=new THREE.Quaternion();
      const crawler = role === "snail" || role === "lobster" || role === "shrimp";
      const duration = crawler ? (role === "lobster" ? 65 : 160) : role === "tang" ? 32 : role === "chromis" ? 22 : 14 + phase * 7;
      if (!crawler) school.register(node, curve, duration);
      else {
        if(role==="snail")school.registerSnail(node);
        const arrival=Math.random();
        let u=(phase+arrival)%1,previousTime=0,alarm=0,escapeSign=-1;
        const behind=new THREE.Vector3(),ahead=new THREE.Vector3();
        if(role!=="snail") sensitive.push({mesh:node,radius:role==="lobster"?.025:.017,react(ray){
          curve.getPointAt((u+.12)%1,ahead);curve.getPointAt((u+.88)%1,behind);
          escapeSign=ray.distanceSqToPoint(ahead)>ray.distanceSqToPoint(behind)?1:-1;
          alarm=1;
        }});
        motions.push(seconds => {
          const dt=THREE.MathUtils.clamp(seconds-previousTime,0,.1);previousTime=seconds;
          if(role==="snail" && school.graze(node,dt))return;
          const cycle=(seconds+(phase+arrival)*8)%8;
          const gait=cycle<5 ? 2*Math.sin(Math.PI*cycle/5)**2 : 0;
          const cruise=role==="snail" ? 1/duration : gait/(role==="shrimp"?54:65);
          const retreat=escapeSign*Math.min(role==="shrimp"?.85:.42,(role==="shrimp"?.095:.055)/Math.max(curve.getLength(),.01))*alarm*alarm;
          u=THREE.MathUtils.euclideanModulo(u+dt*(cruise*(1-alarm)+retreat),1);
          alarm=Math.max(0,alarm-dt*(role==="shrimp"?1.5:.90));
          curve.getPointAt(u, node.position);
          curve.getTangentAt(u, tangent);
          const sample = curve.getUtoTmapping(u, 0) * points.length;
          const index = Math.floor(sample);
          const normals = node.userData.normals;
          normal.fromArray(normals, (index % points.length) * 3);
          nextNormal.fromArray(normals, ((index + 1) % points.length) * 3);
          normal.lerp(nextNormal, sample - index).normalize();
          tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
          across.crossVectors(normal, tangent);
          crawlHeading.setFromRotationMatrix(basis.makeBasis(tangent, across, normal));
          node.quaternion.slerp(crawlHeading,dt===0 ? 1 : 1-Math.exp(-dt*8));
        });
      }
    }
    if(role==="puffer"){
      puffer=node;
      const index=node.morphTargetDictionary?.Inflated;
      if(index!==undefined)motions.push(seconds=>{
        const age=seconds-puffedAt;
        const inflation=THREE.MathUtils.smoothstep(age,0,.62)*(1-THREE.MathUtils.smoothstep(age,1.9,5.4));
        node.morphTargetInfluences![index]=inflation;
      });
    }
    if(role==="lobsterLeg" || role==="lobsterClaw"){
      motions.push(seconds=>{
        const cycle=seconds%8;
        const gait=cycle<5 ? Math.sin(Math.PI*cycle/5)**2 : 0;
        const step=seconds*6.2+phase*Math.PI*2;
        node.rotation.z=side*gait*Math.sin(step)*(role==="lobsterLeg" ? .19 : .065);
        node.rotation.x=role==="lobsterLeg" ? -side*gait*.15*Math.max(0,Math.cos(step)) : .035*Math.sin(seconds*.89);
      });
    }
    if (role === "antenna" || role === "legs") {
      motions.push(seconds => {
        node.rotation.z = side * (role === "antenna"
          ? .20 * Math.sin(seconds * 1.7 + side) + .05 * Math.sin(seconds * 3.2)
          : .065 * Math.sin(seconds * 4 + side));
      });
    }
    if (!node.userData.bodyLength && role !== "tentacles") return;
    // Keep a separate material per animal because the phase and body lengths differ.
    const material = node.material.clone() as THREE.MeshStandardMaterial;
    if (node.userData.bodyLength) {
      material.alphaTest = .38;
      material.transparent = false;
      material.depthWrite = true;
    }
    node.material = material;
    const recoil={value:0};
    if(role==="tentacles"){
      let touched=-100;
      sensitive.push({mesh:node,radius:.042,react(){touched=time.value;}});
      motions.push(seconds=>{
        const age=Math.max(0,seconds-touched);
        recoil.value=(1-Math.exp(-age*24))*Math.exp(-age*1.1);
      });
    }
    const extent = node.userData.bodyLength ?? .03;
    material.customProgramCacheKey = () => "reef-" + role;
    material.onBeforeCompile = shader => {
      shader.uniforms.reefTime = time;
      shader.uniforms.recoil = recoil;
      shader.uniforms.bodyLength = { value: extent };
      shader.uniforms.phase = { value: phase * 7 };
      shader.vertexShader = "uniform float reefTime, bodyLength, phase, recoil;\n" + shader.vertexShader;
      const bend = role === "tentacles" ? `
        float tip = smoothstep(.001,.028,position.y);
        transformed.y *= 1.-.73*recoil;
        transformed.xz *= 1.-.52*recoil*tip;
        float current = sin(reefTime*1.35+position.x*50.);
        transformed.x += tip*(.0028*current+.0008*sin(reefTime*2.7+position.z*110.));
        transformed.z += tip*.0017*sin(reefTime*1.1+position.x*72.);
      ` : `
        float x = position.x/bodyLength;
        float tail = 1.-smoothstep(-.72,.31,x);
        transformed.z += bodyLength*.14*tail*tail*sin(reefTime*10.+x*6.+phase);
        float fin = smoothstep(.11,.18,abs(position.z)/bodyLength);
        transformed.z += sign(position.z)*fin*bodyLength*.036*sin(reefTime*13.+phase);
      `;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + bend);
    };
  });

  // One point-sprite draw supplies suspended particles and two rising bubble plumes.
  const particles = new THREE.BufferGeometry();
  const positions = [], seeds = [];
  for (let i = 0; i < 145; i++) {
    const bubble = i < 48;
    positions.push(bubble ? (i % 2 ? .101 : -.278) + (Math.random() - .5) * .013 : (Math.random() - .5) * .73,
      Math.random(), .034 + Math.random() * .115);
    seeds.push(Math.random(), bubble ? 1 : 0);
  }
  particles.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  particles.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 2));
  const points = new THREE.Points(particles, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { reefTime: time },
    vertexShader: `
      attribute vec2 seed; uniform float reefTime; varying float bubble, fade;
      void main() {
        bubble=seed.y;
        float t=fract(position.y+reefTime*mix(.009,.10+seed.x*.05,bubble));
        vec3 p=vec3(position.x,.055+t*.355,position.z);
        p.x+=sin(t*12.+seed.x*21.+reefTime*.32)*mix(.013,.003,bubble);
        p.z+=.004*cos(t*8.+seed.x*17.);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(mix(2.4,4.+seed.x*5.,bubble)/-mv.z,1.,9.);
        fade=smoothstep(0.,.09,t)*(1.-smoothstep(.88,1.,t));
      }
    `,
    fragmentShader: `
      varying float bubble,fade;
      void main() {
        vec2 p=gl_PointCoord-.5; float r=length(p);
        if(r>.49) discard;
        float rim=smoothstep(.22,.37,r)*(1.-smoothstep(.37,.49,r));
        float highlight=exp(-85.*dot(p+vec2(.17,.21),p+vec2(.17,.21)));
        gl_FragColor=vec4(.71,.91,1.,fade*mix(.27*(1.-smoothstep(.03,.46,r)),rim*.44+highlight*.71,bubble));
      }
    `,
  }));
  points.frustumCulled = false;
  habitat.add(points);
  function touchAnimal(ray:THREE.Ray){
    if(puffer){
      puffer.updateWorldMatrix(true,false);
      pick.ray.copy(ray);
      const hit=pick.intersectObject(puffer,false)[0];
      if(hit && !pick.intersectObjects(solids,false).some(surface=>surface.distance+.001<hit.distance)){
        if(time.value-puffedAt>=5.4)puffedAt=time.value;
        lastReaction="puffer";reactionCount++;
        return true;
      }
    }

    let nearest=Infinity, hit:typeof sensitive[number]|undefined;
    for(const animal of sensitive){
      animal.mesh.getWorldPosition(point);
      if(ray.distanceSqToPoint(point)>animal.radius**2)continue;
      const depth=ray.origin.distanceToSquared(point);
      if(depth<nearest){hit=animal;nearest=depth;}
    }
    if(hit){hit.react(ray);lastReaction=hit.mesh.userData.reefRole;reactionCount++;}
    return !!hit;
  }
  function tap(ray:THREE.Ray){ if(!touchAnimal(ray))school.tap(ray); }
  return { ...school,touchAnimal,tap,snapshot:()=>({...school.snapshot(),lastReaction,reactionCount,inflation:puffer?.morphTargetInfluences?.[0]??0}), update(seconds: number) { school.update(seconds); for (const move of motions) move(seconds); } };
}
