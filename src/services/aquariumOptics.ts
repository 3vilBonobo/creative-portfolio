import * as THREE from "three";
import { currentGLSL } from "./aquariumCurrent";

const ripplesGLSL = `
  vec2 surfaceSlope(vec2 p,float t) {
    return vec2(cos(dot(p,vec2(104.,58.))+1.8*sin(19.*p.y)+t*1.22),
                sin(dot(p,vec2(-48.,131.))+1.2*sin(22.*p.x)-t*.94));
  }`;

// Project the same drifting surface light onto the back glass, habitat and particles.
export const sunlightGLSL = `
  float sunlight(vec3 p, float t) {
    float x = p.x + .32*(.414-p.y) + .16*p.z;
    float bend = .012*sin(24.*x + t*.46) + .007*cos(41.*p.z - t*.31);
    float gap = x + bend - .17;
    float shafts = .5 + .32*sin(56.*x + 80.*bend) + .18*cos(127.*x - t*.52);
    return (.28 + .72*shafts)*(.34 + .66*exp(-23.*gap*gap));
  }`;

// Ported from the validated aquarium-production runtime viewer.
export function createTankOptics(waterTime: { value: number }) {
  const tankOptics = new THREE.Group();
  const shell = new THREE.BoxGeometry(.9,.45,.45);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shell),
    new THREE.LineBasicMaterial({color:0xb1c8c0,transparent:true,opacity:.32}));
  shell.dispose();
  edges.position.y = .225;
  const waterMaterial = new THREE.ShaderMaterial({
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
      ${ripplesGLSL}
      float crown(vec2 p, vec2 center, vec2 radii) {
        vec2 d = (p-center)/radii;
        return 1.0-smoothstep(.72,1.19,dot(d,d));
      }
      void main() {
        vec2 p = surfacePoint.xz;
        vec2 slope = surfaceSlope(p,waterTime);
        vec3 n = normalize(vec3(.096*slope.x,1.,.10*slope.y));
        vec3 view = normalize(cameraPosition-surfacePoint);
        float grazing = 1.0-clamp(abs(dot(n,view)),0.,1.);
        float fresnel = .0204+.9796*pow(grazing,5.);
        vec3 reflected = reflect(-view,n);
        vec2 footprint = p+reflected.xz*(-.073/min(-.045,reflected.y));
        float canopy = max(crown(footprint,vec2(-.086,-.035),vec2(.109,.112)),
                           crown(footprint,vec2(.093,-.035),vec2(.118,.1)));
        float detail = .72+.28*sin(67.*footprint.x+28.*footprint.y);
        float ripple = .5+.5*cos(dot(p,vec2(125.,207.))+2.*sin(p.x*17.)+waterTime*.9);
        float rim = 1.-smoothstep(.0,.0045,.222-abs(p.y));
        vec3 tint = mix(vec3(.78,1.,.92)*(.73+.67*ripple),vec3(.043,.16,.069)*detail,canopy);
        tint += vec3(.96,.81,.48)*pow(max(dot(reflected,normalize(vec3(.12,-.22,-1.))),0.),85.);
        gl_FragColor = vec4(tint, max(rim*.72,mix(.38+.24*ripple+.28*fresnel,.87,canopy)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(.894,.444),waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = .414;
  const sideMaterial = new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{
      reflectedTank:{value:null},
      reflectedProjection:{value:new THREE.Matrix4()},
      reflectionReady:{value:0},
    },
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
      uniform sampler2D reflectedTank;
      uniform mat4 reflectedProjection;
      uniform float reflectionReady;
      void main() {
        vec3 view = normalize(cameraPosition-point);
        float grazing = pow(1.-abs(view.x),.65);
        float seam = pow(abs(paneUv.x*2.-1.),9.);
        float upper = smoothstep(.77,1.,paneUv.y);
        vec4 reflected = reflectedProjection*vec4(point,1.);
        vec2 coords = reflected.xy/max(reflected.w,.001)*.5+.5;
        vec2 edge = min(coords,1.-coords);
        float reflectedMask = reflectionReady*smoothstep(0.,.04,min(edge.x,edge.y))*step(.0,reflected.w);
        vec3 reflection = texture2D(reflectedTank,clamp(coords,0.,1.)).rgb;
        float wet = 1.-smoothstep(.413,.421,point.y);
        vec3 tint = mix(vec3(.53,.69,.66), reflection*vec3(.99,1.,.99),reflectedMask);
        float mirror = reflectedMask*mix(.69,.995,grazing)*wet;
        gl_FragColor = vec4(tint,clamp(mirror+grazing*(.025+.055*seam+.033*upper),0.,.995));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const pane = new THREE.PlaneGeometry(.45,.45);
  const left = new THREE.Mesh(pane,sideMaterial);
  left.rotation.y = Math.PI/2;
  left.position.set(-.45,.225,0);
  const right = left.clone();
  right.material = sideMaterial.clone();
  right.position.x = .45;
  const backing = new THREE.Mesh(new THREE.PlaneGeometry(.90,.45),new THREE.ShaderMaterial({
    uniforms:{ waterTime },
    vertexShader:`
      varying vec2 panelUV;
      void main() {
        panelUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 panelUV;
      uniform float waterTime;
      ${sunlightGLSL}
      void main() {
        vec2 uv = panelUV;
        vec3 point = vec3((uv.x-.5)*.9,uv.y*.45,-.227);
        float beam = sunlight(point,waterTime);
        float glow = smoothstep(.08,1.,uv.y);
        vec3 panel = mix(vec3(.012,.065,.060),vec3(.16,.44,.38),glow);
        panel += vec3(.65,.72,.42)*glow*beam;
        panel *= .62 + .38*sin(3.14159*uv.x);
        gl_FragColor = vec4(panel,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  backing.position.set(0,.225,-.227);
  tankOptics.add(edges, water, left, right);
  const reflectionMaps: THREE.WebGLRenderTarget[] = [];

  function captureSides(renderer: THREE.WebGLRenderer, scene: THREE.Scene, reference: THREE.PerspectiveCamera) {
    const previous = renderer.getRenderTarget();
    const camera = reference.clone();
    camera.aspect = 2;
    camera.fov = 36;
    camera.updateProjectionMatrix();
    const aim = new THREE.Vector3();
    tankOptics.visible = false;
    try {
      for (const pane of [left,right]) {
        const target = new THREE.WebGLRenderTarget(768,384);
        reflectionMaps.push(target);
        camera.position.copy(reference.position);
        camera.position.x = 2*pane.position.x-reference.position.x;
        aim.set(pane.position.x*.66,.235,0);
        camera.lookAt(aim);
        camera.updateMatrixWorld(true);
        renderer.setRenderTarget(target);
        renderer.render(scene,camera);
        const uniforms=pane.material.uniforms;
        uniforms.reflectedTank.value=target.texture;
        uniforms.reflectedProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        uniforms.reflectionReady.value=1;
      }
    } finally {
      renderer.setRenderTarget(previous);
      tankOptics.visible=true;
    }
  }
  const tank = new THREE.Group();
  // The illuminated lid is visible through the ripples when viewed from below.
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(.894,.444),
    new THREE.MeshBasicMaterial({color:0xc2e4da, toneMapped:false}));
  lid.rotation.x=Math.PI/2;
  lid.position.y=.449;
  tank.add(tankOptics,backing,lid);
  return { group:tank,captureSides,dispose:()=>reflectionMaps.forEach(target=>target.dispose()) };
}

type WaterOptions = { contact?: boolean; plant?: number; fish?: boolean; floor?:THREE.Texture; wood?:boolean };

export function applyAquariumWater(material: THREE.Material, waterTime: {value:number}, options: WaterOptions = {}) {
  const {contact = false, plant = 0, fish = false, floor, wood=false}=options;
  const tuft = material.name === "Generated grass";
  material.customProgramCacheKey = () => `aquarium-water-${contact}-${plant}-${fish}-${!!floor}-${wood}-${tuft}`;
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime=waterTime;
    if (floor) shader.uniforms.bankMap={value:floor};
    // Both sides of a grass card represent the same upward-facing tuft.
    if (tuft) shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `);
    const fishWave = fish ? `
      attribute vec3 swim;
      float tailWave(float x) {
        float envelope = pow(clamp((x+.34)/1.22,0.,1.),1.34);
        return envelope*swim.y*sin(x*6.8-swim.x);
      }` : '';
    shader.vertexShader = `varying vec3 wetPoint;
      varying float wetOcclusion;
      uniform float waterTime;
      ${contact ? 'attribute float _contact;' : ''}
      ${plant ? currentGLSL : ''}
      ${fishWave}
      `+shader.vertexShader;
    if(fish){
      shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         objectNormal.x -= objectNormal.z*(tailWave(position.x+.005)-tailWave(position.x-.005))*100.;`);
    }
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      ${fish ? 'transformed.z += tailWave(position.x);' : ''}
      wetOcclusion = ${contact ? '_contact' : '1.'};
      vec4 wet = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wet = instanceMatrix * wet;
      #endif
      wetPoint = (modelMatrix * wet).xyz;
      ${plant ? `
        float height = clamp(position.y/${plant.toFixed(6)},0.,1.);
        vec2 flow = aquariumCurrent(wetPoint,waterTime);
        float phase = dot(wetPoint.xz,vec2(34.,-21.)) - waterTime*1.22 + height*.62;
        float flutter = sin(phase*2.1 + wetPoint.z*83. + waterTime*.53);
        flow += vec2(.0036*sin(phase)+.0012*flutter,.0018*cos(phase));
        float flex = height*height*${(plant * 12).toFixed(5)};
        vec3 offset = vec3(flow.x,-.075*length(flow),flow.y)*flex;
        offset *= smoothstep(0.,1.2,waterTime);
        wetPoint += offset;
        #ifdef USE_INSTANCING
          mat3 localToTank = mat3(modelMatrix * instanceMatrix);
          transformed += inverse(localToTank)*offset;
        #else
          transformed += inverse(mat3(modelMatrix))*offset;
        #endif
      ` : ''}
    `);
    shader.fragmentShader=`varying vec3 wetPoint;
      ${sunlightGLSL}
      ${ripplesGLSL}
      ${floor ? 'uniform sampler2D bankMap;' : ''}
      varying float wetOcclusion;
      uniform float waterTime;
      `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      ${floor ? `
        vec4 sediment = texture2D(bankMap,wetPoint.xz/vec2(.9,.45)+.5);
        diffuseColor.rgb = mix(diffuseColor.rgb,sediment.rgb,sediment.a);
      ` : ''}
      ${wood ? `
        // The GLB's V coordinate follows the branch, U runs across the grain.
        vec2 bark = vMapUv;
        float fibre = bark.x + .017*sin(11.*bark.y+5.*bark.x) + .008*sin(29.*bark.y+13.*bark.x);
        float split = abs(sin(53.*fibre+1.6*sin(17.*fibre)+.45*sin(15.*bark.y)));
        float groove = (1.-smoothstep(.0,.24,split))*(1.-smoothstep(.015,.055,fwidth(fibre)));
        float stain = .5+.5*sin(fibre*22.+sin(8.*bark.y));
        diffuseColor.rgb *= vec3(1.10,.88,.69)*(.71+.52*stain)*(1.-.62*groove);
        diffuseColor.rgb *= mix(.54,1.,wetOcclusion);
      ` : ''}
    `).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse *= wetOcclusion;
      float beam = sunlight(wetPoint,waterTime);
      vec2 surfaceUV = wetPoint.xz + vec2(.32,.11)*(.414-wetPoint.y);
      vec2 flow = surfaceUV*76. + .87*surfaceSlope(surfaceUV,waterTime);
      flow += .85*sin(surfaceUV.yx*55. + vec2(.65,-.48)*waterTime);
      float crest = sin(flow.x+waterTime*.67)+cos(flow.y-waterTime*.54)+.55*sin(flow.x+flow.y);
      float glint = 1.-smoothstep(.02,.48,abs(crest));
      reflectedLight.directDiffuse *= mix(1.,wetOcclusion,.52)*(.69+.63*beam+glint*(.18+beam*1.12));
      ${fish ? '' : `
        float mottling = sin(wetPoint.x*93.+sin(wetPoint.z*156.))*cos(wetPoint.y*120.+wetPoint.z*82.);
        reflectedLight.indirectDiffuse *= 1.+mottling*.16;
        reflectedLight.directDiffuse *= 1.+mottling*vec3(.14,.08,.04);
      `}
    `).replace('#include <opaque_fragment>',`
      vec3 towardCamera = normalize(cameraPosition - wetPoint);
      vec3 wall = mix(vec3(-.447,.003,-.222),vec3(.447,.414,.222),step(vec3(0.),towardCamera));
      vec3 exits = abs(wall-wetPoint)/max(abs(towardCamera),vec3(.0001));
      float waterPath = min(min(exits.x,exits.y),exits.z);
      float submerged = 1.-smoothstep(.411,.417,wetPoint.y);
      vec3 transmission = exp(-vec3(1.42,.61,.49)*waterPath*submerged);
      vec3 haze = vec3(.045,.21,.19)+vec3(.16,.21,.12)*beam;
      outgoingLight = outgoingLight*transmission + haze*(1.-transmission);
      ${fish ? `float flash = pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        float blue = smoothstep(.09,.31,diffuseColor.b-diffuseColor.r);
        outgoingLight += vec3(.008,.20,.27)*blue*(.42+.58*flash);` : ''}
      #include <opaque_fragment>
    `);
  };
}
