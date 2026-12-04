// Pick a fixed lower-center point for desktop visuals, without changing the aim ray.
export function shotEffectOrigin(aimRay,desktop){
  const source=desktop?desktop.rayAt(desktop.width*.5,desktop.height*.84):aimRay;
  return source.origin.add(source.direction.scale(.62));
}

// Convert an animation fraction into a short moving dash, not a full ray.
export function tracerSegment(distance, progress){
  if(!(distance>0)||!Number.isFinite(distance))return [0,0];
  const t=Math.max(0,Math.min(1,progress));
  const dash=Math.min(distance,Math.max(.30,Math.min(1.55,distance*.10)));
  const head=dash+(distance-dash)*t;
  return [head-dash,head];
}
