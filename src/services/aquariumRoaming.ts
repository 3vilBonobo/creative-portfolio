import { Vector3 } from "three";

// Select a reachable stretch of open water. Short local moves let an animal
// work around a bank when the direct path across the tank is obstructed.
export function createSwimPlanner(min: Vector3, max: Vector3, blocked: (point: Vector3, radius:number)=>boolean) {
  const end=new Vector3(), sample=new Vector3();
  return (start: Vector3, radius:number, destination: Vector3) => {
    destination.copy(start);
    for(let i=0;i<24;i++){
      end.set(min.x+Math.random()*(max.x-min.x),min.y+Math.random()*(max.y-min.y),min.z+Math.random()*(max.z-min.z));
      if(i>=12)end.lerp(start,.55);
      const distance=start.distanceTo(end);
      if(distance<(i<12 ? .13 : .028))continue;
      const steps=Math.ceil(distance/.012);
      let clear=true;
      for(let j=1;j<=steps;j++){
        if(blocked(sample.lerpVectors(start,end,j/steps),radius)){clear=false;break;}
      }
      if(clear){destination.copy(end);break;}
    }
  };
}
