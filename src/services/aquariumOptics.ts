import * as THREE from "three";
import { currentGLSL } from "./aquariumCurrent";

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
        float ripple = .5+.5*cos(dot(p,vec2(125.,207.))+2.*sin(p.x*17.)+waterTime*.9);
        float rim = 1.-smoothstep(.0,.0045,.222-abs(p.y));
        vec3 tint = mix(vec3(.51,.68,.70),vec3(.021,.116,.042)*detail,canopy);
        gl_FragColor = vec4(tint, max(rim*.32,fresnel * mix(.20+.19*ripple,.91,canopy)));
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
    vertexShader:`
      varying vec2 panelUV;
      void main() {
        panelUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 panelUV;
      void main() {
        vec2 uv = panelUV;
        float horizon = .46+.035*sin(uv.x*5.+.3)+.014*cos(uv.x*10.);
        float altitude = uv.y-horizon;
        float glow = exp(-24.*altitude*altitude);
        float side = .74+.26*exp(-7.*pow(uv.x-.57,2.));
        float cloud = .5+.5*sin(uv.x*13.+uv.y*7.+.7*cos(uv.x*7.-uv.y*11.));
        vec3 lower = mix(vec3(.19,.32,.28),vec3(.52,.67,.59),smoothstep(.0,.48,uv.y));
        vec3 upper = mix(vec3(.44,.67,.76),vec3(.23,.44,.60),smoothstep(.45,1.,uv.y));
        vec3 panel = mix(lower,upper,smoothstep(-.075,.18,altitude));
        panel = mix(panel,vec3(1.13,1.14,.91),glow*side*(.66+.11*cloud));
        panel += vec3(.026,.029,.035)*cloud;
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
  tank.add(tankOptics,backing);
  return { group:tank,captureSides,dispose:()=>reflectionMaps.forEach(target=>target.dispose()) };
}

type WaterOptions = { contact?: boolean; plant?: number; fish?: boolean };

export function applyAquariumWater(material: THREE.Material, waterTime: {value:number}, options: WaterOptions = {}) {
  const {contact = false, plant = 0, fish = false}=options;
  material.customProgramCacheKey = () => `aquarium-water-${contact}-${plant}-${fish}`;
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime=waterTime;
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
        float height = clamp(position.y/${plant.toFixed(3)},0.,1.4);
        vec2 flow = aquariumCurrent(wetPoint,waterTime);
        vec3 offset = vec3(flow.x,0.,flow.y)*height*height*.9;
        offset *= (1.-.35*cos(wetPoint.x*31.+wetPoint.z*17.+waterTime*.6));
        offset *= smoothstep(.001,.009,waterTime);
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
      varying float wetOcclusion;
      uniform float waterTime;
      `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse *= wetOcclusion;
      vec2 flow = wetPoint.xz*113.;
      float crest = abs(sin(flow.x+.8*sin(flow.y*.71+waterTime*.52)+waterTime*.71)
                      + sin(flow.y*.83+.6*sin(flow.x*.61-waterTime*.45)));
      float glint = smoothstep(1.63,1.97,crest);
      float depth = smoothstep(.015,.42,wetPoint.y);
      reflectedLight.directDiffuse *= mix(1.,wetOcclusion,.37)*(1.+glint*.27*(.35+.65*depth)*wetOcclusion);
    `).replace('#include <opaque_fragment>',`
      vec3 towardCamera = normalize(cameraPosition - wetPoint);
      vec3 wall = mix(vec3(-.447,.003,-.222),vec3(.447,.414,.222),step(vec3(0.),towardCamera));
      vec3 exits = abs(wall-wetPoint)/max(abs(towardCamera),vec3(.0001));
      float waterPath = min(min(exits.x,exits.y),exits.z);
      float submerged = 1.-smoothstep(.411,.417,wetPoint.y);
      vec3 transmission = exp(-vec3(.99,.40,.23)*waterPath*submerged);
      outgoingLight = outgoingLight*transmission + vec3(.10,.23,.22)*(1.-transmission);
      ${fish ? `float flash = pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        float blue = smoothstep(.09,.31,diffuseColor.b-diffuseColor.r);
        outgoingLight += vec3(.008,.20,.27)*blue*(.42+.58*flash);` : ''}
      #include <opaque_fragment>
    `);
  };
}
