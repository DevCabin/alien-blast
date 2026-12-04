// Mouse and VR can share game actions without sharing button priorities.
export function desktopRightSpecial(stage,ammo){
  if(stage==='sky')return 'seeker';
  if(stage!=='ground')return null;
  if(ammo.iceGrenade>0)return 'iceGrenade';
  if(ammo.grenade>0)return 'grenade';
  return null;
}
