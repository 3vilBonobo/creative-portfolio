import * as THREE from "three";

// Shared surface phases link the displaced surface, reflection normals and light below.
export const reefWaves = `
  vec2 reefPhase(vec2 p,float t){
    return vec2(dot(p,vec2(48.,27.))-t*1.83+.58*sin(p.y*18.+t*.41),
                dot(p,vec2(-24.,72.))+t*2.31+.46*sin(p.x*21.-t*.32));
  }
`;

// Paint light across the substrate in world metres; the sand UVs never move.
export function lightReefFloor(material: THREE.MeshStandardMaterial, time: { value: number }) {
  material.customProgramCacheKey = () => "reef-floor-light";
  material.onBeforeCompile = shader => {
    shader.uniforms.reefTime = time;
    shader.vertexShader = "varying vec2 floorXZ;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nfloorXZ=(modelMatrix*vec4(transformed,1.)).xz;");
    shader.fragmentShader = reefWaves + "varying vec2 floorXZ; uniform float reefTime;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>", `
        vec2 phase=reefPhase(floorXZ,reefTime);
        float focus=abs(sin(phase.x+.7*cos(phase.y))+sin(phase.y));
        outgoingLight*=.95+.23*smoothstep(1.48,1.98,focus);
        #include <opaque_fragment>
      `);
  };
}

// Low-resolution planar reflection. Ripples run at the main render rate, while
// reflected scenery refreshes less frequently and immediately on camera movement.
export function createReefSurface(scene: THREE.Scene, time: {value:number}) {
  const level=.410;
  const reflection=new THREE.WebGLRenderTarget(384,192);
  const reflectedCamera=new THREE.PerspectiveCamera();
  const projector=new THREE.Matrix4(), previousCamera=new THREE.Matrix4();
  const target=new THREE.Vector3(), up=new THREE.Vector3();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{reefTime:time,projector:{value:projector},reflection:{value:reflection.texture}},
    vertexShader:`
      ${reefWaves}
      uniform float reefTime;uniform mat4 projector;
      varying vec2 patchPoint;varying vec4 reflectedCoord;varying vec3 worldPos;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);patchPoint=p.xz;
        vec2 phase=reefPhase(p.xz,reefTime);
        p.y+=dot(sin(phase),vec2(.0021,.0011));
        worldPos=p.xyz;reflectedCoord=projector*p;gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      ${reefWaves}
      uniform float reefTime;uniform sampler2D reflection;
      varying vec2 patchPoint;varying vec4 reflectedCoord;varying vec3 worldPos;
      void main(){
        vec2 p=patchPoint;
        vec2 c=cos(reefPhase(p,reefTime))*vec2(.0021,.0011);
        vec2 slope=vec2(48.*c.x+(-24.+9.66*cos(p.x*21.-reefTime*.32))*c.y,
                        (27.+10.44*cos(p.y*18.+reefTime*.41))*c.x+72.*c.y);
        vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 v=normalize(cameraPosition-worldPos);
        vec2 uv=reflectedCoord.xy/reflectedCoord.w*.5+.5+slope*vec2(.16,.27);
        vec3 color=texture2D(reflection,clamp(uv,.004,.996)).rgb;
        float grazing=pow(1.-abs(dot(v,n)),2.);
        float glint=pow(max(0.,dot(reflect(v,n),normalize(vec3(.20,.36,-1.)))),48.);
        color=color*vec3(.69,.90,1.)+vec3(.23,.60,.82)*glint+.022*vec3(.18,.48,.75);
        gl_FragColor=vec4(color,.38+.39*grazing);
        #include <colorspace_fragment>
      }`
  });
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(1.02,.52,70,30),material);
  surface.rotation.x=-Math.PI/2;surface.position.y=level;scene.add(surface);
  let last=-1;
  function capture(renderer:THREE.WebGLRenderer,camera:THREE.PerspectiveCamera){
    camera.updateMatrixWorld();
    if(time.value-last<.15 && previousCamera.equals(camera.matrixWorld))return;
    last=time.value;previousCamera.copy(camera.matrixWorld);
    reflectedCamera.copy(camera,false);
    camera.getWorldDirection(target).add(camera.position);
    target.y=2*level-target.y;
    reflectedCamera.position.y=2*level-camera.position.y;
    up.set(0,1,0).applyQuaternion(camera.quaternion);up.y*=-1;
    reflectedCamera.up.copy(up);reflectedCamera.lookAt(target);reflectedCamera.updateMatrixWorld();
    projector.multiplyMatrices(reflectedCamera.projectionMatrix,reflectedCamera.matrixWorldInverse);
    const previous=renderer.getRenderTarget();surface.visible=false;
    try{renderer.setRenderTarget(reflection);renderer.render(scene,reflectedCamera);}
    finally{renderer.setRenderTarget(previous);surface.visible=true;}
  }
  return {capture,dispose:()=>reflection.dispose()};
}
