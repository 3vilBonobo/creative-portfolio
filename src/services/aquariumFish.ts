import * as THREE from "three";

export function makeTetra() {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const rings = [[-.5,.026,.022],[-.40,.061,.042],[-.29,.099,.062],[-.15,.122,.082],
    [.01,.128,.09],[.14,.11,.08],[.25,.085,.061],[.34,.06,.044],[.42,.034,.027],[.48,.032,.024]];
  const sides = 14;
  for (const [x,h,w] of rings) {
    for(let i=0;i<=sides;i++){
      const a=i/sides*Math.PI*2;
      positions.push(x,Math.sin(a)*h,Math.cos(a)*w);
      uv.push((x+.5)*.8,i/sides);
    }
  }
  for(let j=0;j<rings.length-1;j++){
    for(let i=0;i<sides;i++){
      const k=j*(sides+1)+i, n=k+sides+1;
      indices.push(k,n,n+1,k,n+1,k+1);
    }
  }
  for (const start of [0,(rings.length-1)*(sides+1)]) {
    for(let i=1;i<sides-1;i++) indices.push(start,start+(start ? i+1 : i),start+(start ? i : i+1));
  }
  function fin(points: number[][], faces: number[]) {
    const start=positions.length/3;
    for(const [x,y,z] of points){
      positions.push(x,y,z);
      uv.push(.83+Math.max(0,Math.min(1,(x+.4)/1.3))*.145,.5+y*1.35);
    }
    indices.push(...faces.map(i=>start+i));
  }
  fin([[.40,0,0],[.67,.126,0],[.88,.18,0],[.79,.069,0],[.65,0,0],
       [.79,-.062,0],[.88,-.169,0],[.66,-.119,0]],[0,1,4,1,2,3,1,3,4,0,4,7,4,5,7,5,6,7]);
  fin([[-.13,.098,0],[.02,.224,0],[.17,.169,0],[.18,.091,0]],[0,1,2,0,2,3]);
  fin([[.29,.05,0],[.35,.105,0],[.42,.039,0]],[0,1,2]);
  fin([[.00,-.108,0],[.17,-.174,0],[.33,-.141,0],[.4,-.038,0]],[0,1,2,0,2,3]);
  for(const s of [-1,1]) {
    fin([[-.21,-.019,s*.069],[-.03,-.092,s*.137],[.115,-.077,s*.146],[-.16,-.059,s*.081]],[0,1,2,0,2,3]);
    fin([[-.038,-.095,s*.034],[.057,-.171,s*.058],[.143,-.105,s*.047]],[0,1,2]);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Weld the duplicated UV seam normals while retaining independent UVs.
  const normals=geo.getAttribute("normal");
  const average=new THREE.Vector3();
  for(let j=0;j<rings.length;j++){
    const a=j*(sides+1), b=a+sides;
    average.set(normals.getX(a)+normals.getX(b),normals.getY(a)+normals.getY(b),normals.getZ(a)+normals.getZ(b)).normalize();
    normals.setXYZ(a,average.x,average.y,average.z); normals.setXYZ(b,average.x,average.y,average.z);
  }
  const sheet=document.createElement("canvas");
  sheet.width=512;
  sheet.height=256;
  const ctx=sheet.getContext("2d")!;
  const image=ctx.createImageData(512,256);
  for(let y=0;y<256;y++) for(let x=0;x<512;x++){
    const u=x/511, v=1-y/255;
    const h=Math.sin(v*Math.PI*2);
    const stripe=Math.exp(-((h-.13)**2)/.022);
    const red=(1-THREE.MathUtils.smoothstep(h,-.68,-.08))*THREE.MathUtils.smoothstep(u,.055,.165);
    const belly=THREE.MathUtils.smoothstep(-h,.78,1);
    const side=1-.28*Math.max(0,h);
    const scale=.94+.05*Math.sin(x*.72+Math.sin(y*.62)*2.1)*Math.sin(y*.68);
    const i=4*(y*512+x);
    image.data[i]=u>.81 ? 166 : (98*side+107*red+34*belly)*(1-.82*stripe)*scale;
    image.data[i+1]=u>.81 ? 150 : (91*side*(1-.83*red)+28*belly+152*stripe)*scale;
    image.data[i+2]=u>.81 ? 129 : (82*side*(1-.44*red)+27*belly+184*stripe)*scale;
    image.data[i+3]=u>.81 ? 120+52*Math.sin(x*.44)**2 : 255;
  }
  ctx.putImageData(image,0,0);
  for(const y of [65,190]){
    ctx.fillStyle="#a5a18e";
    ctx.beginPath(); ctx.ellipse(70,y,17,7,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#111923";
    ctx.beginPath(); ctx.ellipse(67,y,10,5,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#edfcff";
    ctx.beginPath(); ctx.ellipse(64,y-2,3,1.3,0,0,Math.PI*2); ctx.fill();
  }
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshStandardMaterial({map,roughness:.48,metalness:.06,
    side:THREE.DoubleSide,alphaTest:.47,alphaToCoverage:true});
  return {geo,material};
}
