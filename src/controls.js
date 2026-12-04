// Mouse and VR can share game actions without sharing button priorities.
export function desktopRightSpecial(stage,ammo){
  if(stage==='sky')return 'seeker';
  if(stage!=='ground')return null;
  if(ammo.iceGrenade>0)return 'iceGrenade';
  if(ammo.grenade>0)return 'grenade';
  return null;
}

export function controllerPrimarySpecial(stage){
  return stage==='sky'?'seeker':stage==='ground'?'grenade':null;
}

export function controllerGripSpecial(stage,hasShotgun,shopOpen){
  if(shopOpen)return null;
  if(stage==='ground'&&hasShotgun)return 'shotgun';
  return controllerPrimarySpecial(stage);
}
