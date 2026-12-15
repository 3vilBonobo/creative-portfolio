import { createSwimPlanner } from "./aquariumRoaming";
import * as THREE from "three";
import { makeTetra } from "./aquariumFish";
import { currentX, currentZ } from "./aquariumCurrent";
import { applyAquariumWater, sunlightGLSL } from "./aquariumOptics";

export const WATERLINE = .414;
const STEP = 1/30;
const POPULATION = 22;
const FOOD_LIMIT = 18;

type Fish = {
  p: THREE.Vector3; previous: THREE.Vector3; v: THREE.Vector3;
  shoal:number; phase: number; cycle: number; length: number; target: number;
  q: THREE.Quaternion; escape: THREE.Vector3; alarm: number;
};
type Pellet = { p: THREE.Vector3; age: number; owner: number; grain: number; tilt: number };

export function createAquariumLife(time: {value:number}, publish: (count:number, canFeed:boolean)=>void) {
  const group = new THREE.Group();
  const {geo,material}=makeTetra();
  const wiggle = new THREE.InstancedBufferAttribute(new Float32Array(POPULATION*3),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("swim",wiggle);
  applyAquariumWater(material,time,{fish:true});
  const school=new THREE.InstancedMesh(geo,material,POPULATION);
  school.frustumCulled=false;
  school.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(school);

  const fish: Fish[]=Array.from({length:POPULATION},(_,i)=>{
    const lane=i%6;
    const p=new THREE.Vector3(-.205+lane*.066+Math.random()*.018,
      .195+Math.floor(i/6)*.035+Math.random()*.013,.136+Math.random()*.044);
    const v=new THREE.Vector3(.022+Math.random()*.013,0,0);
    const phase=Math.random()*Math.PI*2;
    return {p,shoal:i%3,previous:p.clone(),v,q:new THREE.Quaternion(),phase,cycle:phase, escape:new THREE.Vector3(), alarm:0,
      length:(.030+Math.random()*.014)/1.38,target:-1};
  });
  const food: Pellet[]=Array.from({length:FOOD_LIMIT},()=>({
    p:new THREE.Vector3(),age:-1,owner:-1,grain:1,tilt:0,
  }));
  const crumb=new THREE.IcosahedronGeometry(.0015,0);
  crumb.scale(1.13,.70,.87);
  const pellets=new THREE.InstancedMesh(crumb,
    new THREE.MeshStandardMaterial({color:0xffffff,roughness:.93}),FOOD_LIMIT);
  const crumbColor=new THREE.Color();
  pellets.count=0;
  pellets.frustumCulled=false;
  group.add(pellets);

  const motes=new THREE.BufferGeometry();
  const bubbleCount=68;
  const particleCount=88+bubbleCount;
  const drift = new Float32Array(particleCount*3);
  const bubbleSize=new Float32Array(particleCount);
  function seedBubble(i:number, stagger:boolean) {
    const stream=i%5;
    drift[i*3]=[-.31,-.18,-.045,.132,.284][stream]+.022*(Math.random()-.5);
    drift[i*3+1]=.082+(stagger ? .32 : .032)*Math.random();
    drift[i*3+2]=[.13,.061,.095,-.042,.118][stream]+.027*Math.random();
  }
  for(let i=0;i<particleCount;i++){
    if(i<bubbleCount){
      bubbleSize[i]=(i%3===0 ? 1.15 : .66)+.45*Math.random();
      seedBubble(i,true);
      continue;
    }
    drift[i*3]=(Math.random()-.5)*.81;
    drift[i*3+1]=.055+Math.random()*.34;
    drift[i*3+2]=(Math.random()-.5)*.39;
  }
  motes.setAttribute("position",new THREE.BufferAttribute(drift,3).setUsage(THREE.DynamicDrawUsage));
  motes.setAttribute("bubbleSize",new THREE.BufferAttribute(bubbleSize,1));
  const points=new THREE.Points(motes,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{ waterTime:time },
    vertexShader:`attribute float bubbleSize;
      uniform float waterTime;
      ${sunlightGLSL}
      varying float soft;
      varying float bubble;
      void main() {
        vec4 mv = modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        bubble=step(.01,bubbleSize);
        gl_PointSize=clamp(mix(2.4,8.2*bubbleSize,bubble)/-mv.z,1.,11.);
        soft=.17+1.6*sunlight(position,waterTime);
        soft=mix(soft,smoothstep(.085,.133,position.y)*(1.-smoothstep(.392,.413,position.y)),bubble);
      }`,
    fragmentShader:`varying float soft;
      varying float bubble;
      void main() {
        vec2 p=gl_PointCoord-.5;
        float radius=length(p);
        float a=1.-smoothstep(.20,.5,radius);
        float rim=smoothstep(.25,.39,radius)*(1.-smoothstep(.42,.50,radius));
        float glint=1.-smoothstep(.02,.18,length(p-vec2(-.18,-.21)));
        float bubbleAlpha=(.45*rim+.68*glint)*soft;
        vec3 bubbleTint=mix(vec3(.26,.46,.43),vec3(.88,.97,1.),clamp(glint+.65*(.5-p.y),0.,1.));
        gl_FragColor=vec4(mix(vec3(.59,.72,.69),bubbleTint,bubble),mix(a*soft*.26,bubbleAlpha,bubble));
        #include <colorspace_fragment>
      }`
  }));
  points.frustumCulled=false;
  group.add(points);

  let accumulator=0, simTime=0, lastTime=0, nextFeed=0, lastCount=-1, lastCanFeed=false;
  const force=new THREE.Vector3(), delta=new THREE.Vector3(), center=new THREE.Vector3();
  const heading=new THREE.Vector3(), up=new THREE.Vector3(0,1,0), right=new THREE.Vector3();
  const align=new THREE.Vector3(), look=new THREE.Vector3(), vertical=new THREE.Vector3();
  const matrix=new THREE.Matrix4(), orientation=new THREE.Quaternion(), bank=new THREE.Quaternion();
  const model=new THREE.Object3D();
  const forwardAxis=new THREE.Vector3(-1,0,0);
  const ahead=new THREE.Vector3();
  const obstacles = [
    new THREE.Box3(new THREE.Vector3(-.45,.04,-.23),new THREE.Vector3(-.245,.315,.094)),
    new THREE.Box3(new THREE.Vector3(.249,.037,-.23),new THREE.Vector3(.45,.325,.10)),
    new THREE.Box3(new THREE.Vector3(-.18,.065,-.145),new THREE.Vector3(.135,.373,.068)),
    new THREE.Box3(new THREE.Vector3(-.31,.025,.089),new THREE.Vector3(-.107,.145,.16)),
    new THREE.Box3(new THREE.Vector3(.19,.035,.075),new THREE.Vector3(.40,.16,.17)),
  ];
  const closest=new THREE.Vector3();

  function floor(x:number,z:number){
    return .087+.055*THREE.MathUtils.smoothstep(Math.abs(x),.15,.33)
      +.033*(1-THREE.MathUtils.smoothstep(z,.08,.17));
  }
  const shoals=fish.slice(0,3).map(f=>({destination:f.p.clone(),expires:0}));
  const roam=createSwimPlanner(new THREE.Vector3(-.34,.14,-.11),new THREE.Vector3(.34,.38,.182),
    (p,r)=>p.y<floor(p.x,p.z)+r || obstacles.some(box=>box.distanceToPoint(p)<r));
  function notify(){
    const count=food.reduce((n,p)=>n+Number(p.age>=0),0);
    const canFeed=simTime>=nextFeed&&count<=FOOD_LIMIT-8;
    if(count!==lastCount||canFeed!==lastCanFeed){
      lastCount=count; lastCanFeed=canFeed;
      publish(count,canFeed);
    }
  }
  function feed(){
    if(simTime<nextFeed || food.filter(p=>p.age<0).length<8) return;
    let remaining=8;
    const x=THREE.MathUtils.clamp(fish.reduce((n,f)=>n+f.p.x,0)/POPULATION,-.154,.154);
    for(const pellet of food){
      if(pellet.age>=0) continue;
      pellet.p.set(x+(Math.random()-.5)*.145,.393+Math.random()*.009,.132+Math.random()*.047);
      pellet.age=0; pellet.owner=-1;
      pellet.grain=.76+Math.random()*.48;
      pellet.tilt=Math.random()*Math.PI*2;
      if(--remaining===0) break;
    }
    nextFeed=simTime+2.3;
    notify();
  }
  function remove(pellet:Pellet){
    if(pellet.owner>=0) fish[pellet.owner].target=-1;
    pellet.age=-1;
    pellet.owner=-1;
  }
  function tap(ray: THREE.Ray) {
    const radius = .085;
    for (const f of fish) {
      ray.closestPointToPoint(f.p, closest);
      delta.subVectors(f.p, closest);
      const distance = delta.length();
      if (distance >= radius) continue;
      if (distance < .003) delta.set(Math.cos(f.phase), .22, -.2);
      delta.y *= .55;
      f.escape.copy(delta).normalize();
      f.alarm = Math.max(f.alarm, 1 - distance / radius);
    }
  }

  function simulate(){
    simTime+=STEP;
    for(let i=0;i<food.length;i++){
      const p=food[i];
      if(p.age<0) continue;
      p.age+=STEP;
      p.p.x+=currentX(p.p.y,p.p.z,simTime)*STEP;
      p.p.y-=.023*p.grain*STEP;
      p.p.z=THREE.MathUtils.clamp(p.p.z+currentZ(p.p.x,simTime)*STEP,.105,.185);
      if(p.age>14||p.p.y<floor(p.p.x,p.p.z)+.008){remove(p);continue;}
      if(p.owner>=0) continue;
      let distance=.29**2, owner=-1;
      for(let j=0;j<fish.length;j++) {
        const d=fish[j].p.distanceToSquared(p.p);
        if(fish[j].target<0&&d<distance){distance=d;owner=j;}
      }
      if(owner>=0){p.owner=owner;fish[owner].target=i;}
    }
    for(const f of fish) f.previous.copy(f.p);
    for(let i=0;i<shoals.length;i++){
      const shoal=shoals[i],leader=fish[i];
      if(i>0){
        shoal.destination.copy(shoals[0].destination);
        shoal.destination.x+=.048*Math.sin(simTime*.18+i*2);
        shoal.destination.z+=.028*Math.cos(simTime*.22+i*2);
        continue;
      }
      if(simTime<shoal.expires && leader.p.distanceToSquared(shoal.destination)>.035**2)continue;
      roam(leader.p,.015,shoal.destination);
      shoal.expires=simTime+7+Math.random()*8;
    }
    for(const f of fish){
      force.set(0,0,0);center.set(0,0,0);align.set(0,0,0);
      let neighbours=0;
      for(const other of fish){
        if(other===f) continue;
        delta.subVectors(other.previous,f.previous);
        const d2=delta.lengthSq();
        if(d2<.13**2){center.add(other.previous);align.add(other.v);neighbours++;}
        if(d2>1e-8&&d2<.049**2) force.addScaledVector(delta,-.68*(.049/Math.sqrt(d2)-1));
      }
      if(neighbours){
        force.addScaledVector(center.multiplyScalar(1/neighbours).sub(f.p),.93);
        force.addScaledVector(align.multiplyScalar(1/neighbours).sub(f.v),.78);
      }
      look.copy(shoals[f.shoal].destination);
      look.x+=.027*Math.sin(f.phase+simTime*.31);
      look.y+=.016*Math.sin(f.phase+simTime*.43);
      look.z+=.015*Math.cos(f.phase+simTime*.37);
      force.addScaledVector(look.sub(f.p),1.02);
      const target=f.target>=0?food[f.target]:undefined;
      if(target){
        delta.subVectors(target.p,f.p);
        if(delta.lengthSq()<.017**2) remove(target);
        else force.addScaledVector(delta.clampLength(0,.11),1.85);
      }
      force.x+=currentX(f.p.y,f.p.z,simTime)*.44;
      force.z+=currentZ(f.p.x,simTime)*.60;
      force.addScaledVector(f.escape, .75 * f.alarm);
      const minY=floor(f.p.x,f.p.z)+.018;
      force.y+=Math.max(0,minY+.032-f.p.y)*5-Math.max(0,f.p.y-.374)*7;
      force.z+=Math.max(0,-.105-f.p.z)*5-Math.max(0,f.p.z-.178)*5;
      force.x-=Math.sign(f.p.x)*Math.max(0,Math.abs(f.p.x)-.27)*6;
      ahead.copy(f.p).addScaledVector(f.v,.34);
      for(const box of obstacles){
        box.clampPoint(ahead,closest);
        delta.subVectors(ahead,closest);
        const d=delta.length();
        if(d<.039){
          if(d<.0001) delta.set(0,.3,1);
          force.addScaledVector(delta.normalize(),(.039-d)*7.5);
        }
      }
      f.v.addScaledVector(force.clampLength(0,.23 + .5*f.alarm),STEP).multiplyScalar(.980);
      const speed=f.v.length();
      const speedLimit=(target ? .077 : .056) + .09*f.alarm;
      if(speed>speedLimit) f.v.multiplyScalar(speedLimit/speed);
      if(speed>.0001&&speed<.016) f.v.multiplyScalar(.016/speed);
      f.p.addScaledVector(f.v,STEP);
      f.p.x=THREE.MathUtils.clamp(f.p.x,-.375,.375);
      f.p.y=THREE.MathUtils.clamp(f.p.y,minY,.393);
      f.p.z=THREE.MathUtils.clamp(f.p.z,-.12,.192);
      for(const box of obstacles){
        if(box.containsPoint(f.p)){
          f.p.copy(f.previous);
          f.v.y+=.008;
          f.v.z+=.008;
        }
      }
      f.cycle=(f.cycle+STEP*(12.5+96*f.v.length()+10*f.alarm))%(Math.PI*2);
      heading.copy(f.v).normalize().negate();
      const horizontal=Math.hypot(heading.x,heading.z);
      heading.y=THREE.MathUtils.clamp(heading.y,-horizontal*.54,horizontal*.54);
      if(horizontal<1e-5) heading.set(-1,0,0);
      else heading.normalize();
      right.crossVectors(heading,up).normalize();
      vertical.crossVectors(right,heading);
      orientation.setFromRotationMatrix(matrix.makeBasis(heading,vertical,right));
      bank.setFromAxisAngle(forwardAxis,THREE.MathUtils.clamp(force.z*1.35,-.24,.24));
      f.q.slerp(orientation.multiply(bank),.145+.22*f.alarm);
      f.alarm = Math.max(0, f.alarm - STEP*.80);
    }
    for(let i=0;i<drift.length;i+=3){
      const x=drift[i],y=drift[i+1],z=drift[i+2];
      if(i/3<bubbleCount){
        drift[i]=x+(currentX(y,z,simTime)+.005*Math.sin(simTime*1.9+i))*STEP;
        drift[i+1]=y+(.021+.018*bubbleSize[i/3])*STEP;
        drift[i+2]=z+currentZ(x,simTime)*STEP;
        if(drift[i+1]>=WATERLINE||Math.abs(drift[i])>.415||Math.abs(drift[i+2])>.208) seedBubble(i/3,false);
        continue;
      }
      drift[i]=THREE.MathUtils.euclideanModulo(x+.405+currentX(y,z,simTime)*STEP,.81)-.405;
      drift[i+1]=.055+THREE.MathUtils.euclideanModulo(y-.055+Math.sin(z*12+simTime*.44)*STEP*.0015,.34);
      drift[i+2]=THREE.MathUtils.euclideanModulo(z+.195+currentZ(x,simTime)*STEP,.39)-.195;
    }
    notify();
  }

  function update(now:number, staticPose=false){
    if(!staticPose) {
      accumulator+=Math.min(.10,Math.max(0,now-lastTime));
      while(accumulator>=STEP){simulate();accumulator-=STEP;}
    }
    lastTime=now;
    const blend=accumulator/STEP;
    for(let i=0;i<fish.length;i++){
      const f=fish[i];
      model.position.copy(f.previous).lerp(f.p,blend);
      model.quaternion.copy(f.q);
      model.scale.setScalar(f.length);
      model.updateMatrix();
      school.setMatrixAt(i,model.matrix);
      wiggle.setXYZ(i,f.cycle,.110+f.v.length()*1.08,f.phase);
    }
    school.instanceMatrix.needsUpdate=true;
    wiggle.needsUpdate=true;
    let n=0;
    for(const p of food){
      if(p.age<0) continue;
      model.position.copy(p.p);
      model.rotation.set(p.tilt+p.age*1.35,p.tilt*.73,p.age*.82);
      model.scale.setScalar(p.grain);
      model.updateMatrix();
      pellets.setColorAt(n,crumbColor.setRGB(.22*p.grain,.101*p.grain,.045*p.grain));
      pellets.setMatrixAt(n++,model.matrix);
    }
    pellets.count=n;
    if (n) {
      pellets.instanceMatrix.needsUpdate=true;
      if(pellets.instanceColor) pellets.instanceColor.needsUpdate=true;
    }
    motes.attributes.position.needsUpdate=true;
    notify();
  }
  update(0,true);
  return {group,update,feed,tap,trimParticles:()=>motes.setDrawRange(0,bubbleCount+24),
    foodState:()=>({food:lastCount,canFeed:lastCanFeed}),
    snapshot:()=>({fish:fish.map(f=>[...f.p.toArray(),f.target]),food:lastCount,canFeed:lastCanFeed,simTime})};
}
