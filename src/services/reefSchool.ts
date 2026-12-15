import { createSwimPlanner } from "./aquariumRoaming";
import * as THREE from "three";

// Broad-phase tank-space cells contain independent solid depth intervals. Openings
// remain empty, including those underneath the footbridge and inside the arch.
export function reefCollision(habitat: THREE.Object3D) {
  const size = .009;
  const frontEdge = new Map<number, number>();
  const cells = new Map<number, [number, number][]>();
  const key = (x: number, y: number) => x + y * 512;
  habitat.traverse(node => {
    if (!(node instanceof THREE.Mesh) || !node.userData.reefSolid) return;
    const pos = node.geometry.attributes.position, indices = node.geometry.index;
    const layer = new Map<number, [number, number]>();
    const point = new THREE.Vector3();
    const box = new THREE.Box3();
    const count = indices ? indices.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      box.makeEmpty();
      for (let k = 0; k < 3; k++) {
        point.fromBufferAttribute(pos, indices ? indices.getX(i + k) : i + k);
        box.expandByPoint(point.applyMatrix4(node.matrixWorld));
      }
      for (let x = Math.floor(box.min.x / size); x <= Math.floor(box.max.x / size); x++) {
        if (node.userData.reefLayer !== "sand") {
          frontEdge.set(x, Math.max(frontEdge.get(x) ?? -Infinity, box.max.z));
        }
        for (let y = Math.floor(box.min.y / size); y <= Math.floor(box.max.y / size); y++) {
          const id = key(x,y), low = box.min.z - node.userData.reefSolid;
          const range = layer.get(id);
          if (range) { range[0] = Math.min(range[0], low); range[1] = Math.max(range[1], box.max.z); }
          else layer.set(id, [low, box.max.z]);
        }
      }
    }
    for (const [id, interval] of layer) {
      const bucket = cells.get(id);
      if (bucket) bucket.push(interval); else cells.set(id,[interval]);
    }
  });
  function blocked(p: THREE.Vector3, radius: number) {
    for (let x=Math.floor((p.x-radius)/size); x<=Math.floor((p.x+radius)/size); x++) {
      for (let y=Math.floor((p.y-radius)/size); y<=Math.floor((p.y+radius)/size); y++) {
        const bucket = cells.get(key(x,y));
        if (!bucket) continue;
        for (const interval of bucket) {
          if (p.z+radius>interval[0] && p.z-radius<interval[1]) return true;
        }
      }
    }
    return false;
  }
  // Leave space for a swimmer to follow the serving past the nearest ledge.
  function pelletDepth(x: number, z: number) {
    const clearance = .032;
    let depth = z;
    for (let cell=Math.floor((x-clearance)/size); cell<=Math.floor((x+clearance)/size); cell++) {
      depth = Math.max(depth, (frontEdge.get(cell) ?? -Infinity) + clearance);
    }
    return depth;
  }
  return Object.assign(blocked, { pelletDepth });
}

export type ReefFood = "pellets" | "flakes" | "tablets";

export function createReefSchool(habitat: THREE.Object3D) {
  const blocked = reefCollision(habitat);
  const fish: { mesh: THREE.Mesh; destination: THREE.Vector3; rethink: number; departAfter:number; cruise:number; phase: number;
    schoolOffset:THREE.Vector3; radius: number; velocity: THREE.Vector3; intent: THREE.Vector3; escape: THREE.Vector3; alarm: number; target?: FoodPiece; restUntil: number; pursuitStarted:number }[] = [];
  class FoodPiece extends THREE.Vector3 {
    kind: ReefFood = "pellets";
    phase = Math.random()*Math.PI*2;
    sinkRate=.8+.4*Math.random();
    landing = 0;
    settledAt?: number;
    grazer?: THREE.Mesh;
    remaining=1;
  }
  const crumbs: FoodPiece[] = [];
  function foodBatch(geometry: THREE.BufferGeometry,color:number) {
    const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.86,emissive:color,emissiveIntensity:.13}),12);
    mesh.count=0;mesh.frustumCulled=false;habitat.add(mesh);return mesh;
  }
  const batches={
    pellets:foodBatch(new THREE.IcosahedronGeometry(.0026,1),0xdd9759),
    flakes:foodBatch(new THREE.IcosahedronGeometry(.0048,0).scale(1,.19,.72),0xffb56e),
    tablets:foodBatch(new THREE.CylinderGeometry(.0056,.006,.0030,12),0xc7ab69)
  };
  const landingRay=new THREE.Raycaster();
  landingRay.ray.direction.set(0,-1,0);
  const ledges: THREE.Mesh[]=[];
  habitat.traverse(node=>{if(node instanceof THREE.Mesh && node.userData.reefSolid)ledges.push(node);});
  type Contact={p:THREE.Vector3; n:THREE.Vector3};
  type GrazingTrip={piece:FoodPiece; path:Contact[]; index:number; returning:boolean};
  const snails=new Set<THREE.Mesh>(), trips=new Map<THREE.Mesh,GrazingTrip>();
  const surfaceRay=new THREE.Raycaster(), foot=new THREE.Vector3(), crawlDir=new THREE.Vector3();
  const crawlSide=new THREE.Vector3(), crawlBasis=new THREE.Matrix4(), crawlRotation=new THREE.Quaternion();
  let snailBites=0;

  function offerTablet(piece:FoodPiece, support:THREE.Object3D){
    const landing=new THREE.Vector3(piece.x,piece.landing-.0016,piece.z);
    const candidates=[...snails].filter(s=>!trips.has(s) && s.position.distanceToSquared(landing)<.24**2)
      .sort((a,b)=>a.position.distanceToSquared(landing)-b.position.distanceToSquared(landing));
    for(const snail of candidates){
      const start=snail.position, normal=new THREE.Vector3(0,0,1).applyQuaternion(snail.quaternion);
      const path:Contact[]=[{p:start.clone(),n:normal.clone()}];
      const steps=Math.max(2,Math.ceil(start.distanceTo(landing)/.010));
      for(let j=0;j<=steps;j++){
        foot.lerpVectors(start,landing,j/steps);
        surfaceRay.ray.origin.copy(foot).addScaledVector(normal,.025);
        surfaceRay.ray.direction.copy(normal).negate();surfaceRay.far=.050;
        const hit=surfaceRay.intersectObject(support,false)[0];
        if(!hit?.face || hit.point.distanceTo(path[path.length-1].p)>.016)break;
        const n=hit.face.normal.clone().transformDirection(support.matrixWorld);
        if(n.dot(normal)<0)n.negate();
        if(n.dot(normal)<.45)break;
        if(j>0)path.push({p:hit.point.addScaledVector(n,.0003),n});
      }
      if(path.length!==steps+1)continue;
      piece.grazer=snail;trips.set(snail,{piece,path,index:1,returning:false});
      return true;
    }
    return false;
  }

  function graze(snail:THREE.Mesh,dt:number){
    const trip=trips.get(snail);
    if(!trip)return false;
    const {piece,path}=trip,waypoint=path[trip.index];
    crawlDir.subVectors(waypoint.p,snail.position);
    const distance=crawlDir.length(), stride=dt*.008;
    if(distance>.00001){
      crawlDir.multiplyScalar(1/distance);
      snail.position.addScaledVector(crawlDir,Math.min(stride,distance));
      crawlDir.addScaledVector(waypoint.n,-crawlDir.dot(waypoint.n)).normalize();
      crawlSide.crossVectors(waypoint.n,crawlDir);
      crawlRotation.setFromRotationMatrix(crawlBasis.makeBasis(crawlDir,crawlSide,waypoint.n));
      snail.quaternion.slerp(crawlRotation,1-Math.exp(-dt*7));
    }
    if(distance>stride)return true;
    if(trip.returning){
      if(trip.index===0)trips.delete(snail);else trip.index--;
    }else if(trip.index<path.length-1)trip.index++;
    else if(piece.settledAt!==undefined){
      piece.remaining=Math.max(0,piece.remaining-dt/2.5);
      if(piece.remaining===0){
        crumbs.splice(crumbs.indexOf(piece),1);snailBites++;
        trip.returning=true;trip.index--;
      }
    }
    return true;
  }
  const goal=new THREE.Vector3(), candidate=new THREE.Vector3(), delta=new THREE.Vector3();
  const orient=new THREE.Quaternion(), euler=new THREE.Euler(), matrix=new THREE.Matrix4();
  const lower=new THREE.Vector3(-.34,.028,-.096), upper=new THREE.Vector3(.34,.394,.18);
  const roam=createSwimPlanner(lower,upper,blocked);
  const shoalWater=createSwimPlanner(new THREE.Vector3(-.32,.24,.048),new THREE.Vector3(.32,.38,.175),blocked);
  const sector=(x:number)=>x<-.113 ? 0 : x>.113 ? 2 : 1;
  const sectors=[[-.34,-.16],[-.10,.10],[.16,.34]].map(([lo,hi])=>
    createSwimPlanner(new THREE.Vector3(lo,lower.y,lower.z),new THREE.Vector3(hi,upper.y,upper.z),blocked));
  const anemone=habitat.getObjectByName("Anemone_oral_disc_and_tentacles")
    ?? habitat.getObjectByName("Anemone oral disc and tentacles");
  const host=anemone?.getWorldPosition(new THREE.Vector3());
  function habitatPlanner(near:THREE.Vector3, far:THREE.Vector3){
    return host ? createSwimPlanner(near.add(host).max(lower),far.add(host).min(upper),blocked) : roam;
  }
  const hostPatrol=habitatPlanner(new THREE.Vector3(-.052,.008,.024),new THREE.Vector3(.053,.056,.076));
  const hostExcursion=habitatPlanner(new THREE.Vector3(-.07,.028,.034),new THREE.Vector3(.145,.105,.093));
  let last=0, nextApproach=0, eaten=0;
  const facing=new THREE.Vector3(), mouth=new THREE.Vector3(), approach=new THREE.Vector3();
  const relative = new THREE.Vector3(), ahead = new THREE.Vector3(), previous = new THREE.Vector3();
  type Swimmer = (typeof fish)[number];

  let shoalLeader:Swimmer|undefined;
  const formation=new THREE.Vector3(),probe=new THREE.Vector3();
  function visitQuietWater(f:Swimmer){
    const occupancy=[0,0,0];
    for(const other of fish){
      if(other===f)continue;
      occupancy[sector(other.mesh.position.x)]+=.6;
      occupancy[sector(other.destination.x)]+=.4;
    }
    // Most crossings already pass through the middle. Favour staying on a
    // sparsely occupied flank instead of sending everyone across at once.
    occupancy[1]*=1.65;
    occupancy[sector(f.mesh.position.x)]-=1.5;
    for(let i=0;i<3;i++)occupancy[i]+=Math.random()*4;
    sectors[occupancy.indexOf(Math.min(...occupancy))](f.mesh.position,f.radius,f.destination);
    if(f.mesh.position.distanceToSquared(f.destination)<.018**2)roam(f.mesh.position,f.radius,f.destination);
  }

  // A sphere covering both flanks and the tail also holds during a turn.
  function free(p: THREE.Vector3, radius: number, self?: Swimmer) {
    return !blocked(p,radius) && fish.every(other => other === self ||
      p.distanceToSquared(other.mesh.position) >= (radius + other.radius) ** 2);
  }

  function register(mesh: THREE.Mesh, curve: THREE.CatmullRomCurve3, period: number) {
    let phase=Number(mesh.userData.phase ?? 0);
    const radius=mesh.userData.bodyLength*.66;
    let placed=false;
    for(let i=0;i<96 && !placed;i++){
      const u=(phase+i/96)%1;
      curve.getPointAt(u,goal);
      for(let z=goal.z;z<=upper.z;z+=.008){
        candidate.copy(goal);candidate.z=z;
        if(!free(candidate,radius))continue;
        mesh.position.copy(candidate);phase=u;placed=true;break;
      }
    }
    if(!placed) throw new Error("No clear swim lane for "+mesh.name);
    // The authored lane supplies a safe fallback. Vary the starting habitat
    // on each visit; chromis enter close enough to find a loose shoal.
    const shoalmate=mesh.userData.reefRole==="chromis" && fish.find(f=>f.mesh.userData.reefRole==="chromis");
    for(let i=0;mesh.userData.reefRole!=="clown" && i<20;i++){
      candidate.set((Math.random()-.5)*.62,.085+Math.random()*.27,-.086+Math.random()*.25);
      if(mesh.userData.reefRole==="chromis"){candidate.y=.29+Math.random()*.065;candidate.z=.115+Math.random()*.043;}
      if(shoalmate)candidate.lerp(shoalmate.mesh.position,.83);
      if(mesh.userData.reefRole==="puffer")candidate.z=.145;
      if(free(candidate,radius)){mesh.position.copy(candidate);break;}
    }
    const velocity=curve.getTangentAt(phase).multiplyScalar(.025);
    mesh.quaternion.setFromEuler(euler.set(0,Math.atan2(-velocity.z,velocity.x),
      Math.asin(THREE.MathUtils.clamp(velocity.y/velocity.length(),-.58,.58)),"YZX"));
    const count=fish.filter(member=>member.mesh.userData.reefRole==="chromis").length;
    const spread=.026*Math.sqrt(count);
    const schoolOffset=new THREE.Vector3(spread*Math.cos(count*2.4),.026*Math.sin(count*1.7),spread*Math.sin(count*2.4)*.60);
    fish.push({mesh,schoolOffset,destination:mesh.position.clone(),rethink:0,departAfter:0,cruise:Math.min(.051,.75/period)*(.83+Math.random()*.30),phase,radius,velocity,intent:new THREE.Vector3(),escape:new THREE.Vector3(),alarm:0,restUntil:0,pursuitStarted:0});
    if(mesh.userData.reefRole==="chromis" && !shoalLeader)shoalLeader=fish[fish.length-1];
  }

  function assignPellet(seconds: number) {
    if(!crumbs.length || seconds<nextApproach || fish.filter(f=>f.target).length>=2)return;
    let closest=.46**2, responder: Swimmer | undefined, target: FoodPiece | undefined;
    for(const pellet of crumbs){
      if(pellet.grazer || (pellet.kind==="tablets" && pellet.y>Math.max(.18,pellet.landing+.10)) || fish.some(f=>f.target===pellet))continue;
      for(const f of fish){
        if(f.target || seconds<f.restUntil || f.alarm>.02 || f===shoalLeader)continue;
        const d=f.mesh.position.distanceToSquared(pellet);
        if(d<closest){closest=d;responder=f;target=pellet;}
      }
    }
    if(responder){responder.target=target;responder.pursuitStarted=seconds;}
    nextApproach=seconds+(responder ? .85 : .25);
  }

  function update(seconds: number) {
    const dt=Math.min(.09,Math.max(0,seconds-last));last=seconds;
    for(let i=crumbs.length-1;i>=0;i--){
      const p=crumbs[i];
      if(p.settledAt!==undefined){
        if(!p.grazer && seconds-p.settledAt>40)crumbs.splice(i,1);
        continue;
      }
      if(p.kind==="tablets"){
        p.y=Math.max(p.landing,p.y-dt*.070*p.sinkRate);
        if(p.y===p.landing)p.settledAt??=seconds;

      }else{
        const flake=p.kind==="flakes";
        previous.copy(p);
        p.y-=dt*p.sinkRate*(flake ? .007 : .018);
        p.x+=dt*(flake ? .012 : .003)*Math.sin(seconds+p.phase+p.y*28);
        p.z+=dt*(flake ? .004 : .001)*Math.cos(.73*seconds+p.phase);
        if(blocked(p,.002) || p.y<-.01){p.copy(previous);p.settledAt=seconds;}
      }
    }
    for(const f of fish)if(f.target && !crumbs.some(piece=>piece===f.target))f.target=undefined;
    assignPellet(seconds);
    // Predict all courses from the same frame before moving any animal.
    for(const f of fish){
      const p=f.mesh.position;
      const follows=shoalLeader && f!==shoalLeader && f.mesh.userData.reefRole==="chromis" && !f.target && f.alarm<.12;
      if(follows && shoalLeader){
        formation.copy(shoalLeader.mesh.position).add(f.schoolOffset).clamp(lower,upper);
        const length=p.distanceTo(formation);
        const steps=Math.max(1,Math.ceil(length/.018));
        let clear=true;
        for(let i=1;i<=steps;i++){
          if(blocked(probe.lerpVectors(p,formation,i/steps),f.radius)){clear=false;break;}
        }
        if(clear){
          f.destination.copy(formation);
          f.rethink=seconds+.45;f.departAfter=seconds+.4;
        }
      }
      if(!f.target && seconds>=f.departAfter && (seconds>=f.rethink || p.distanceToSquared(f.destination)<.022**2)){
        if(f.mesh.userData.reefRole==="clown" && host){
          const nearHost=p.distanceToSquared(host)<.11**2;
          const choose=nearHost && Math.random()<.14 ? hostExcursion : hostPatrol;
          choose(p,f.radius,f.destination);
        }else if(f===shoalLeader)shoalWater(p,f.radius,f.destination);
        else if(follows && shoalLeader){
          // Rejoin around an obstruction using a reachable intermediate perch.
          f.destination.copy(p);
          let cost=p.distanceToSquared(formation)+.018;
          for(let choice=0;choice<4;choice++){
            shoalWater(p,f.radius,probe);
            const d=probe.distanceToSquared(formation);
            if(d<cost){cost=d;f.destination.copy(probe);}
          }
        }else visitQuietWater(f);
        f.departAfter=seconds+.9;
        f.rethink=seconds+(p.distanceToSquared(f.destination)<.001 ? .8 : 5+Math.random()*9);
      }
      goal.copy(f.destination);
      if(follows && shoalLeader)goal.addScaledVector(shoalLeader.velocity,.40);
      goal.y+=.004*Math.sin(seconds*.79+f.phase*9);
      if(f.target){
        const food=f.target, distance=p.distanceTo(food);
        facing.set(1,0,0).applyQuaternion(f.mesh.quaternion);
        const snout=f.mesh.userData.bodyLength*.44;
        mouth.copy(p).addScaledVector(facing,snout);
        const grazing=food.settledAt!==undefined;
        const biteReach=.004+snout*(grazing ? .88 : .40);
        if(mouth.distanceToSquared(food)<biteReach**2){
          crumbs.splice(crumbs.findIndex(piece=>piece===food),1);
          f.target=undefined;f.restUntil=seconds+1.5+f.phase*2;eaten++;
        }else if(seconds-f.pursuitStarted>11){
          f.target=undefined;f.restUntil=seconds+3;
        }else{
          // Lead a descending morsel, then straighten the approach for a bite.
          approach.subVectors(food,p).normalize();
          goal.copy(food).addScaledVector(approach,-snout*.78);
          const arc=Math.min(.025,distance*.25)*THREE.MathUtils.smoothstep(distance,.018,.10);
          const side=f.phase<.5 ? -1 : 1;
          goal.x+=approach.z*side*arc;
          goal.z-=approach.x*side*arc;
          const piece=food;
          const lead=piece.kind==="flakes"?.004:piece.kind==="tablets"?.018:.012;
          if(grazing)goal.y=Math.max(goal.y,food.y+f.radius);
          else goal.y-=Math.min(lead,distance*.14)*THREE.MathUtils.smoothstep(distance,.015,.07);
        }
      }
      delta.subVectors(goal,p).multiplyScalar(f.target ? 4.4 : 2.2).clampLength(0,f.target ? .068 : follows ? .063 : f.cruise);
      for(const other of fish){
        if(other===f)continue;
        relative.subVectors(p,other.mesh.position);
        ahead.subVectors(f.velocity,other.velocity);
        const t=THREE.MathUtils.clamp(-relative.dot(ahead)/Math.max(.000001,ahead.lengthSq()),0,.72);
        ahead.multiplyScalar(t).add(relative);
        const clearance=(f.radius+other.radius)*1.75+.009;
        const d=ahead.length();
        if(f.mesh.userData.reefRole==="chromis" && other.mesh.userData.reefRole==="chromis" && relative.lengthSq()<.085**2 && !f.target){
          delta.addScaledVector(other.velocity,.07);
          delta.addScaledVector(relative,-.035);
        }
        if(d>=clearance)continue;
        if(d<.003)ahead.copy(relative);
        // Give approaching neighbours opposite passing lanes before their paths cross.
        delta.z+=.038*(1-d/clearance)*(relative.z>=0 ? 1 : -1);
        delta.addScaledVector(ahead.normalize(),.095*(1-d/clearance));
      }
      delta.addScaledVector(f.escape,.15*f.alarm);
      const puff=f.mesh.userData.reefRole==="puffer" ? (f.mesh.morphTargetInfluences?.[0] ?? 0) : 0;
      delta.multiplyScalar(1-.84*puff);
      f.intent.copy(f.velocity).lerp(delta,1-Math.exp(-dt*4.5)).clampLength(0,.072+.085*f.alarm);
    }
    for(const f of fish){
      const p=f.mesh.position;
      previous.copy(p);
      const grazingFloor=f.target?.settledAt!==undefined ? f.target.y+f.radius : p.y;
      const minY=Math.min(lower.y,grazingFloor);
      candidate.copy(p).addScaledVector(f.intent,dt).clamp(lower,upper);
      candidate.y=THREE.MathUtils.clamp(p.y+f.intent.y*dt,minY,upper.y);
      if(free(candidate,f.radius,f))p.copy(candidate);
      else {
        // Keep the tangential components that remain clear along a wall or neighbour.
        for(const axis of ['z','y','x'] as const){
          candidate.copy(p);candidate[axis]=THREE.MathUtils.clamp(p[axis]+dt*f.intent[axis],axis==="y" ? minY : lower[axis],upper[axis]);
          if(free(candidate,f.radius,f))p.copy(candidate);
        }
      }
      if(dt>0)f.velocity.subVectors(p,previous).multiplyScalar(1/dt);
      const nibbling=f.target && p.distanceToSquared(f.target)<(f.radius*2.7+.012)**2;
      if(f.velocity.lengthSq()>.000016 || nibbling){
        const v=nibbling && f.target ? facing.subVectors(f.target,p) : f.velocity;
        euler.set(.045*Math.sin(seconds*.58+f.phase),Math.atan2(-v.z,v.x),
          Math.asin(THREE.MathUtils.clamp(v.y/Math.max(1e-8,v.length()),nibbling ? -.94 : -.58,nibbling ? .94 : .58)),"YZX");
        f.mesh.quaternion.rotateTowards(orient.setFromEuler(euler),dt*(2.5+f.alarm));
      }
      f.alarm=Math.max(0,f.alarm-dt*.72);
    }
    if (!crumbs.length) {
      batches.flakes.count = batches.tablets.count = batches.pellets.count = 0;
      return;
    }
    const counts={flakes:0,tablets:0,pellets:0};
    for(const piece of crumbs)counts[piece.kind]++;
    for(const kind of Object.keys(batches) as ReefFood[]){
      const old=batches[kind];
      if(counts[kind]>old.instanceMatrix.count){
        const capacity=THREE.MathUtils.ceilPowerOfTwo(counts[kind]);
        const grown=new THREE.InstancedMesh(old.geometry,old.material,capacity);
        grown.frustumCulled=false;
        habitat.remove(old);old.dispose();habitat.add(grown);batches[kind]=grown;
      }
      batches[kind].count=0;
    }
    for(const piece of crumbs){
      const batch=batches[piece.kind];
      matrix.makeRotationZ(piece.kind==="flakes" ? .75*Math.sin(seconds*2+piece.phase) : 0);
      if(piece.remaining<1){
        const scale=Math.cbrt(piece.remaining);
        matrix.makeScale(scale,scale,scale);
      }
      batch.setMatrixAt(batch.count++,matrix.setPosition(piece));
    }
    for(const batch of Object.values(batches))if(batch.count)batch.instanceMatrix.needsUpdate=true;
  }
  function tap(ray: THREE.Ray){
    for(const f of fish){
      ray.closestPointToPoint(f.mesh.position,candidate);
      delta.subVectors(f.mesh.position,candidate);
      const strength=1-delta.length()/.095;
      if(strength<=0)continue;
      if(delta.lengthSq()<1e-6)delta.set(.55,.21,.6);
      f.target=undefined; f.restUntil=Math.max(f.restUntil,last+3);
      f.escape.copy(delta.normalize());f.alarm=Math.max(f.alarm,strength);
    }
  }
  let feedingLane=Math.random();
  const lastDrop={x:0,z:0};
  function feed(x?:number,z?:number,kind:ReefFood="pellets"){
    if(x===undefined){
      // A rotating offset spreads successive servings across the usable width.
      feedingLane=(feedingLane+.43+Math.random()*.12)%1;
      x=(feedingLane-.5)*.57;
      z=.035+Math.random()*.12;
    }else{
      feedingLane=THREE.MathUtils.clamp(x/.57+.5,0,1);
    }
    z??=.11;
    lastDrop.x=x;lastDrop.z=z;
    let snailPortion=false;
    const wasEmpty=crumbs.length===0;
    for(let i=0;i<(kind==="tablets" ? 2 : 6);i++){
      const piece=new FoodPiece();
      piece.kind=kind;
      piece.set(THREE.MathUtils.clamp(x,-.34,.34)+(Math.random()-.5)*.018,.403-Math.random()*.005,z+(Math.random()-.5)*.018);
      if(kind==="pellets") piece.z=blocked.pelletDepth(piece.x,piece.z);
      if(kind==="tablets"){
        landingRay.ray.origin.copy(piece);
        const hit=landingRay.intersectObjects(ledges,false)[0];
        piece.landing=(hit?.point.y ?? 0)+.0016;
        if(hit && !snailPortion)snailPortion=offerTablet(piece,hit.object);
      }
      crumbs.push(piece);
    }
    if(wasEmpty)nextApproach=Math.max(nextApproach,last+.6);
  }
  const foodState=()=>({food:crumbs.length,canFeed:true});
  return {register,registerSnail:(snail:THREE.Mesh)=>snails.add(snail),graze,update,tap,feed,foodState,foodCount:()=>crumbs.length,snapshot:()=>({...foodState(),eaten,snailBites,lastDrop:{...lastDrop},
    approachingFood:fish.filter(f=>f.target).length, population:fish.length, startled:fish.filter(f=>f.alarm>.01).length, intersections:fish.filter(f=>blocked(f.mesh.position,f.radius)).length})};
}
