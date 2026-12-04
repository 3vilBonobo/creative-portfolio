export const currentGLSL = `
vec2 aquariumCurrent(vec3 p,float t) {
  return vec2(.0038+.0044*sin(t*.71+p.z*16.+p.y*7.),.0031*cos(t*.57+p.x*9.));
}`;

export function currentX(y: number, z: number, t: number) {
  return .0038+.0044*Math.sin(t*.71+z*16+y*7);
}
export function currentZ(x: number,t: number) {
  return .0031*Math.cos(t*.57+x*9);
}
