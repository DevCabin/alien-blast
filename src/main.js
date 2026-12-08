import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Ray } from '@babylonjs/core/Culling/ray.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import '@babylonjs/core/Culling/ray.js';
import '@babylonjs/core/XR/webXRDefaultExperience.js';
import { WebXRState } from '@babylonjs/core/XR/webXRTypes.js';
import { Game, RULES, FINAL_LEVEL, BOSS, LABELS, SPECIALS } from './game.js';
import { groundTraceRange, shotEffectOrigin, tracerSegment } from './tracer.js';
import { controllerGripSpecial, controllerPrimarySpecial, desktopRightSpecial } from './controls.js';
import { makeSoundtrack, musicShouldPlay, readAudioPreferences, saveAudioPreferences } from './audio.js';
import './style.css';

const $=id=>document.getElementById(id);
const field=$('field'), cabinet=$('cabinet'), start=$('start'), vr=$('vr'), hud=$('hud'), banner=$('banner');
const cursor=$('cursor'), brief=$('brief'), game=new Game();
const V=(x,y,z)=>new Vector3(x,y,z), C=Color3.FromHexString;
const visuals=new Map(), effects=[], wrecks=[], projectiles=[], beams=new Map();
const checkpointKey='alien-blast-campaign-v1', pilotKey='alien-blast-pilot-v1';
const pilotInput=$('pilot'),pilotEntry=$('pilot-entry'),roundAccuracy=$('round-accuracy');
const cleanName=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,24);
let pilotName='';
try{pilotName=cleanName(localStorage.getItem(pilotKey));}catch{}
pilotInput.value=pilotName;
function savePilot(){
  pilotName=cleanName(pilotInput.value);pilotInput.value=pilotName;
  try{if(pilotName)localStorage.setItem(pilotKey,pilotName);else localStorage.removeItem(pilotKey);}catch{}
}
const accuracyText=()=>game.accuracy===null?'—':game.accuracy+'%';
const pilotReport=()=>'Pilot: '+(pilotName||'Guest');
const accuracyReport=()=>game.shotHits+' / '+game.shots+' hits · '+(game.accuracy===null?'No shots fired':accuracyText()+' accuracy');
try{game.restore(JSON.parse(localStorage.getItem(checkpointKey)));}catch{}
const save=()=>{try{localStorage.setItem(checkpointKey,JSON.stringify(game.checkpoint()));}catch{}};
const pointer={x:0,y:0,valid:false,held:false};
let autoWait=0,shopIndex=0;
const descriptions={grenade:'Ground · three per wave · 2 damage nearby',machineGun:'Sky · hold fire for automatic tracers',iceGrenade:'Ground · slows nearby troopers · one per wave',iceCloud:'Sky · slows both UFOs in the pair · one per wave',laser:'Sky · one piercing shot per wave',bazooka:'Ground · 5 direct / 3 nearby · one per wave',seeker:'Sky · one homing shot per wave',shotgun:'Ground · 5 direct / 3 nearby · one per wave'};
const audioPrefs=readAudioPreferences(()=>window.localStorage), music=makeSoundtrack($('soundtrack'));
let musicArmed=false,enteringXRMusic=false;
let audio, inXR=false, bannerTime=0, flashTime=0, lastHud='', xr, loadingXR=false;
let engine,scene,camera,xrPanel,xrTexture,previewShip;
function material(name,color,glow=null,flat=false){
  const m=new StandardMaterial(name,scene);
  m.diffuseColor=C(color);m.specularColor=new Color3(.16,.18,.24);m.disableLighting=flat;
  if(glow)m.emissiveColor=C(glow);
  return m;
}
function part(parent,mesh,mat,x,y,z){
  mesh.parent=parent;mesh.material=mat;mesh.position.set(x,y,z);mesh.isPickable=false;
  return mesh;
}
function rand(seed){
  let x=seed>>>0;return ()=>((x=Math.imul(x,1664525)+1013904223|0)>>>0)/4294967296;
}

function init(){
  engine=new Engine(field,true,{preserveDrawingBuffer:false,stencil:true,powerPreference:'high-performance'},true);
  engine.setHardwareScalingLevel(Math.max(.8,1/Math.min(window.devicePixelRatio||1,1.25)));
  scene=new Scene(engine);scene.clearColor=new Color4(.12,.16,.22,1);
  scene.fogMode=Scene.FOGMODE_EXP2;scene.fogDensity=.0082;scene.fogColor=C('#9d777c');
  camera=new FreeCamera('Desktop: fixed sightline',V(0,1.75,-7),scene);
  camera.setTarget(V(0,7.4,52)); camera.fov=1.0;camera.minZ=.08;camera.maxZ=400;
  scene.activeCamera=camera;
  const air=new HemisphericLight('Twilight sky',V(-.1,1,0),scene);
  air.intensity=.82;air.diffuse=C('#baccf5');air.groundColor=C('#82636a');
  const amber=new DirectionalLight('Sunset',V(-.65,-.38,-.5),scene);
  amber.intensity=1.18;amber.diffuse=C('#ffc38d');
  buildLandscape();
  createMaterials();
  previewShip=makeUfo(false,'Poster saucer');
  previewShip.position.set(10.1,11.0,28);
  previewShip.scaling.setAll(2.7);
  xrTexture=new DynamicTexture('XR instrument raster',{width:768,height:256},scene,false);
  const display=new StandardMaterial('Illuminated XR panel',scene);
  display.diffuseTexture=xrTexture;display.emissiveTexture=xrTexture;display.diffuseColor=Color3.Black();display.useEmissiveAsIllumination=true;display.disableLighting=true;display.backFaceCulling=false;display.useAlphaFromDiffuseTexture=true;display.fogEnabled=false;
  xrTexture.hasAlpha=true;
  xrPanel=CreatePlane('XR instrument panel',{width:2.2,height:.73},scene);
  xrPanel.position=V(-2.18,2.95,-1.5); xrPanel.rotation.y=.38;xrPanel.material=display;xrPanel.isPickable=false;xrPanel.setEnabled(false);
  let prev=performance.now();
  engine.runRenderLoop(()=>{
    const now=performance.now(),dt=Math.min(.1,Math.max(0,(now-prev)/1000));prev=now;
    if(!document.hidden||inXR)step(dt,now/1000);
    scene.render();
  });
  new ResizeObserver(()=>engine.resize()).observe(field);
  start.disabled=false;start.textContent=game.level===1?'Start game':'Resume level '+game.level;
  if(game.stage==='win')showEnd();
  window.__horizon={
    status:()=>({stage:game.stage,pair:game.pair,hit:game.hit,escaped:game.escaped,convoy:game.convoySent,aliens:game.totalAliens,remaining:game.totalAliens-game.aliensHit,hp:game.hp,score:game.score}),
    targets:()=>[...game.entities.values()].map(e=>({kind:e.type,...project(e.pose)}))
  };
  prepareXR();
}
function project(p){
  // Translate a world position to CSS pixels for repeatable playtest diagnostics.
  const box=field.getBoundingClientRect(), w=engine.getRenderWidth(),h=engine.getRenderHeight();
  const point=Vector3.Project(V(p.x,p.y,p.z),Matrix.Identity(),scene.getTransformMatrix(),camera.viewport.toGlobal(w,h));
  return {x:box.left+point.x/w*box.width,y:box.top+point.y/h*box.height};
}

function buildLandscape(){
  const tex=new DynamicTexture('Dusk star field',{width:2048,height:1024},scene,false);
  const ctx=tex.getContext(), g=ctx.createLinearGradient(0,0,0,1024);
  for(const [p,c] of [[0,'#111727'],[.31,'#233149'],[.47,'#655374'],[.53,'#c88b83'],[.59,'#a96c5a'],[.7,'#493746'],[1,'#171e2e']])g.addColorStop(p,c);
  ctx.fillStyle=g;ctx.fillRect(0,0,2048,1024);
  const next=rand(98714);
  for(let i=0;i<1200;i++){const x=next()*2048,y=next()*505,s=next()>.95?1.6:.74;ctx.fillStyle='rgba(224,234,246,'+(next()*.67+.1)+')';ctx.fillRect(x,y,s,s);}
  tex.update();
  const skyMat=material('Painted horizon','#000000',null,true);
  skyMat.emissiveTexture=tex;skyMat.useEmissiveAsIllumination=true;skyMat.backFaceCulling=false;skyMat.disableDepthWrite=true;skyMat.fogEnabled=false;skyMat.specularColor=Color3.Black();
  const sky=CreateSphere('Sky sphere',{diameter:580,segments:30,sideOrientation:Mesh.BACKSIDE},scene);
  sky.material=skyMat;sky.infiniteDistance=true;sky.isPickable=false;sky.renderingGroupId=0;
  const sun=material('Cool morning sun','#000000','#ffe0ad',true);sun.fogEnabled=false;
  part(null,CreateSphere('Distant disk',{diameter:15,segments:16},scene),sun,44,14,183);
  const rockA=material('Far basalt','#4d4860');
  const rockB=material('Near basalt','#292938');
  function ridge(name,z,color,count,seed){
    const random=rand(seed),pos=[],idx=[],norm=[];
    for(let i=0;i<=count;i++){
      const x=-180+i*(360/count),peak=1.15+9.5*random()+4*Math.sin((i+seed)*.9);
      pos.push(x,0,z+(random()-.5)*15,x,peak,z+(random()-.5)*19);
      if(i)idx.push(i*2-2,i*2-1,i*2+1,i*2-2,i*2+1,i*2);
    }
    const m=new Mesh(name,scene);VertexData.ComputeNormals(pos,idx,norm);
    const d=new VertexData();d.positions=pos;d.indices=idx;d.normals=norm;d.applyToMesh(m);
    color.backFaceCulling=false;m.material=color;m.isPickable=false;
  }
  ridge('Far ridgeline',118,rockA,38,943);
  ridge('Near ridgeline',94,rockB,52,521);
  part(null,CreateGround('Salt flat',{width:310,height:320},scene),material('Salt plain','#575265'),0,0,125);
  const grit=material('Dark surface shards','#3f3a49'), glint=material('Lighter shards','#665263');
  for(let i=0;i<64;i++){
    const x=(next()-.5)*98,z=2+next()*91,s=.12+next()*.66;if(Math.abs(x)<1.6&&z<9)continue;
    const r=part(null,CreateCylinder('Salt shard',{diameter:s,height:s*.42,tessellation:5},scene),i%3?grit:glint,x,.035,z);
    r.rotation.y=next()*6.3; r.scaling.z=.7+next();
  }
  const rail=material('Range stripe','#65908c','#243f37');
  for(const side of [-1,1]){
    for(let i=0;i<11;i++){
      part(null,CreateBox('Range ticks',{width:.09,height:.021,depth:.88},scene),rail,side*(4.1+i*.2),.012,3+i*4.1);
    }
  }
  const dock=material('Defense pad','#344554');
  part(null,CreateCylinder('Player pad',{height:.15,diameter:5.2,tessellation:12},scene),dock,0,.02,-6.8);
  const edge=material('Perimeter sentry lights','#29443d','#60c7a8');
  for(const x of [-3.2,3.2])part(null,CreateBox('Defense post',{width:.29,height:.7,depth:.27},scene),edge,x,.36,-2.75);
}
let ufoBody,ufoDome,ufoGlow,convoyBody,convoyGlow,alienClaw,alienEyes,alienTeeth,alienMaw,sparkSky,sparkGround,armorMarks,smokeMat,flareMat,specialMat,frostMat,frostMist;
const shells={};
const armorLegend=$('armor-legend');
function createMaterials(){
  ufoBody=material('Brushed patrol saucer alloy','#4a7d92');
  ufoDome=material('Cyan pilot dome','#306786','#468da9');
  ufoGlow=material('Patrol running lights','#101e19','#81ffe2');
  convoyBody=material('Armored landing ship','#784652');
  convoyGlow=material('Armored amber lights','#29180e','#ff9b54');
  shells[1]=material('Scout: mint chitin','#358776','#174f43');
  shells[2]=material('Guard: blue chitin','#405caa','#192f74');
  shells[3]=material('Heavy: red chitin','#af3e44','#6e1921');
  shells[5]=material('Elite: navy chitin','#223463','#101b4d');
  shells.boss=material('Behemoth: molten purple carapace','#8045a5','#662549');
  armorMarks=material('Armor marks','#abb6ae','#cbf3de',true);armorMarks.fogEnabled=false;
  alienClaw=material('Black chitin','#373039','#211421');
  alienEyes=material('Ember eyes','#65262a','#ff6646');
  alienTeeth=material('Worn bone','#a28371','#2b201c');
  alienMaw=material('Dark split jaw','#171113','#170c10');
  smokeMat=material('Blue charcoal smoke','#34313e','#373444',true);smokeMat.alpha=.84;
  frostMat=material('Ice crystal','#9ef7ff','#58d8ff',true);frostMat.fogEnabled=false;
  frostMist=material('Frost mist','#39657f','#74c6eb',true);frostMist.alpha=.35;
  specialMat=material('Special shot core','#577e7d','#98ffdf',true);
  flareMat=material('UFO impact flare','#000000','#fff2bb',true);flareMat.fogEnabled=false;
  sparkSky=material('Sky hit spark','#000000','#85ffea',true);sparkSky.fogEnabled=false;
  sparkGround=material('Ground hit spark','#000000','#ffd084',true);sparkGround.fogEnabled=false;
}
function makeUfo(convoy,name){
  const root=new TransformNode(name,scene), m=convoy?convoyBody:ufoBody, l=convoy?convoyGlow:ufoGlow;
  part(root,CreateCylinder('Spinning hull',{diameterTop:1.35,diameterBottom:2.05,height:.22,tessellation:24},scene),m,0,.03,0);
  part(root,CreateCylinder('Hull base',{diameterTop:2.05,diameterBottom:1.22,height:.24,tessellation:24},scene),m,0,-.19,0);
  const top=part(root,CreateSphere('Cockpit dome',{diameter:1.24,segments:12},scene),convoy?m:ufoDome,0,.24,0);top.scaling.y=.55;
  part(root,CreateCylinder('Light ring',{diameter:2.06,height:.038,tessellation:26},scene),l,0,-.08,0);
  for(let i=0;i<6;i++){const a=i*Math.PI/3;part(root,CreateSphere('Underside lamps',{diameter:.13,segments:5},scene),l,Math.cos(a)*.76,-.27,Math.sin(a)*.76);}
  if(convoy){
    part(root,CreateCylinder('Landing engine',{diameterTop:.75,diameterBottom:.39,height:.24,tessellation:10},scene),l,0,-.35,0);
    // Keep formations cheap to render: flatten the hull and lamps separately,
    // then scale the root after the geometry is baked.
    for(const material of [m,l]){
      const group=root.getChildMeshes().filter(mesh=>mesh.material===material);
      const batch=Mesh.MergeMeshes(group,true,true);
      if(batch){batch.parent=root;batch.material=material;batch.isPickable=false;}
    }
    root.scaling.setAll(1.65);
  }
  return root;
}
function makeAlien(e){
  const alienShell=e.boss?shells.boss:shells[e.armor];
  const root=new TransformNode(e.boss?'Rift Behemoth':'Alien trooper',scene);
  const groups=new Map();
  const add=(mesh,mat,x,y,z)=>{
    const m=part(root,mesh,mat,x,y,z);
    if(!groups.has(mat))groups.set(mat,[]);
    groups.get(mat).push(m);
    return m;
  };
  // Broad armored back, narrow overhanging skull and pointed limbs: even at a
  // distance, the silhouette reads before the eye slits or teeth do.
  const back=add(CreateSphere('Carapace',{diameter:1.31,segments:5},scene),alienShell,0,.08,.11);
  back.scaling.set(.95,1.09,.79);back.rotation.x=-.42;
  const chest=add(CreateCylinder('Ribbed chest',{diameterTop:.85,diameterBottom:.52,height:.87,tessellation:5},scene),alienClaw,0,-.09,-.15);
  chest.rotation.x=-.48;
  const skull=add(CreateSphere('Angular skull',{diameter:.84,segments:5},scene),alienShell,0,.64,-.39);
  skull.scaling.set(.91,.73,1.20);skull.rotation.x=-.22;
  const split=add(CreateBox('Maw shadow',{width:.39,height:.27,depth:.28},scene),alienMaw,0,.43,-.68);
  split.rotation.x=.15;
  for(let i=0;i<5;i++){
    const fang=add(CreateCylinder('Upper fang',{diameterTop:.076,diameterBottom:0,height:i===0||i===4?.15:.10,tessellation:3},scene),alienTeeth,(i-2)*.083,.43,-.835);
    fang.rotation.z=(i-2)*-.12;
  }
  for(let i=0;i<3;i++){
    const spine=add(CreateCylinder('Dorsal spine',{diameterTop:0,diameterBottom:.18,height:.48-i*.065,tessellation:4},scene),alienClaw,0,.83-i*.17,.23+i*.21);
    spine.rotation.x=.52+.15*i;
  }
  for(const side of [-1,1]){
    if(e.boss){
      const horn=add(CreateCylinder('Crown horn',{diameterTop:0,diameterBottom:.28,height:1.0,tessellation:5},scene),alienShell,side*.39,.98,-.35);
      horn.rotation.z=side*-.44;
      add(CreateSphere('Glowing shoulder node',{diameter:.25,segments:6},scene),alienEyes,side*.52,.57,-.37);
    }
    const brow=add(CreateBox('Slanted ember slit',{width:.19,height:.035,depth:.09},scene),alienEyes,side*.19,.70,-.752);
    brow.rotation.z=side*.22;
    add(CreateBox('Split mandible',{width:.11,height:.30,depth:.25},scene),alienClaw,side*.27,.37,-.62).rotation.z=side*.27;
    add(CreateCylinder('Shoulder blade',{diameterTop:0,diameterBottom:.39,height:.63,tessellation:4},scene),alienShell,side*.55,.48,.08).rotation.z=side*-.48;
    add(CreateCylinder('Bent upper limb',{diameterTop:.27,diameterBottom:.16,height:.70,tessellation:5},scene),alienClaw,side*.59,.02,.10).rotation.z=side*.53;
    const hook=add(CreateCylinder('Hooked forelimb',{diameterTop:.25,diameterBottom:0,height:.78,tessellation:4},scene),alienShell,side*.76,-.29,-.27);
    hook.rotation.x=.69;hook.rotation.z=side*-.45;
    add(CreateCylinder('Reversed shin',{diameterTop:.27,diameterBottom:.11,height:.72,tessellation:5},scene),alienClaw,side*.29,-.57,.01).rotation.x=side*.27;
    add(CreateSphere('Clawed foot',{diameter:.34,segments:4},scene),alienShell,side*.31,-.84,-.17).scaling.set(.73,.36,1.32);
  }
  // Flatten fixed parts by material to keep draw calls low when many troopers
  // are on screen. The aim volume is added separately and is not merged.
  for(const [material,meshes] of groups){
    if(meshes.length===1)continue;
    const merged=Mesh.MergeMeshes(meshes,true,true);
    if(merged){merged.parent=root;merged.material=material;merged.isPickable=false;}
  }
  const marks=Array.from({length:e.boss?0:e.armor},(_,i)=>
    part(root,CreateBox('Remaining armor',{width:.07,height:.092,depth:.021},scene),armorMarks,(i-(e.armor-1)/2)*.105,.15,-.55)
  );
  root.metadata={marks};
  return root;
}
function addVisual(e){
  const root=e.type==='alien'?makeAlien(e):makeUfo(e.type==='convoy','Saucer '+e.id);
  if(e.type!=='convoy'){
    const target=part(root,CreateSphere('Aim volume',{diameter:2,segments:8},scene),null,0,e.boss?.28:e.type==='alien'?.10:0,0);
    target.scaling=e.boss?V(1.02,1.27,.69):e.type==='alien'?V(.81,1.04,.56):V(1.1,.45,1.10);
    target.visibility=0;target.isPickable=true;target.metadata={target:e.id};
  }
  if(e.boss)root.scaling.setAll(BOSS.scale);
  visuals.set(e.id,root);setPose(root,e);
}
function setPose(root,e){
  root.position.set(e.pose.x,e.pose.y,e.pose.z);
  if(root.metadata?.frost)root.metadata.frost.setEnabled(e.slowLeft>0);
  if(e.type!=='alien'){root.rotation.y=e.age*1.45;root.rotation.z=e.side*.17*Math.cos(e.age*2.3);root.rotation.x=.10+Math.sin(e.age*2.15)*.1;}
  else if(e.boss){root.rotation.z=Math.sin(e.age*4.1)*.055;root.rotation.x=.07;}
  else{root.rotation.z=Math.sin(e.age*(e.scout?13.5:8.8)+e.phase)*(e.scout?.16:.12);root.rotation.x=e.scout?-.19:0;}
}
function burst(kind,point){
  const aerial=kind==='ufo'||kind==='impact', armor=kind==='armor';
  const next=rand(game.score+31+(kind==='impact'?139:0)),size=Math.max(1,point.z*.025);
  for(let k=0;k<(aerial?17:armor?4:7);k++){
    const a=next()*Math.PI*2, lift=next()*(aerial?5:1.7)+(aerial?-1.7:.5);
    const mat=aerial?(k%3?sparkGround:sparkSky):sparkGround;
    const p=part(null,CreateSphere('Arcade spark',{diameter:size*(aerial?.14+next()*.15:.13),segments:4},scene),mat,point.x,point.y,point.z);
    const life=aerial?.35+next()*.45:.24+next()*.15;
    const speed=(aerial?4.6+next()*5:2.5)*size;
    effects.push({p,v:V(Math.cos(a)*speed,lift,Math.sin(a)*speed*.58),left:life,life,gravity:aerial?8:0});
  }
  if(!aerial)return;
  const flash=part(null,CreateSphere('Impact flash',{diameter:1.55*size,segments:6},scene),flareMat,point.x,point.y,point.z);
  effects.push({p:flash,v:Vector3.Zero(),left:.105,life:.105,flare:true});
  const ring=CreateLines('Expanding shock ring',{points:Array.from({length:33},(_,i)=>V(Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16),0))},scene);
  ring.position.set(point.x,Math.max(.55,point.y),point.z);ring.color=C('#ffc477');ring.isPickable=false;
  ring.scaling.setAll(.32*size);
  if(kind==='impact')ring.rotation.x=Math.PI/2;
  effects.push({p:ring,v:Vector3.Zero(),left:.34,life:.34,ring:size});
}
function frostRing(name,radius){
  const ring=CreateLines(name,{points:Array.from({length:33},(_,i)=>V(radius*Math.cos(i*Math.PI/16),radius*Math.sin(i*Math.PI/16),0))},scene);
  ring.color=C('#90efff');ring.isPickable=false;
  return ring;
}
function markChilled(id){
  const root=visuals.get(id),e=game.entities.get(id);
  if(!root||!e)return;
  root.metadata??={};
  if(!root.metadata.frost){
    const wing=e.type==='ufo',halo=frostRing('Chilled target halo',wing?1.17:.73);
    halo.parent=root;halo.position.set(0,wing?-.16:-.68,0);
    halo.rotation.x=Math.PI*.46;root.metadata.frost=halo;
  }
  root.metadata.frost.setEnabled(true);
}
function frostBurst(kind,point){
  const ground=kind==='iceGrenade', size=ground?SPECIALS.iceGrenade.radius:Math.max(2.0,point.z*.10);
  const ring=frostRing('Frost shockwave',1);
  ring.position.set(point.x,ground?.19:point.y,point.z);
  ring.scaling.setAll(size*.13);
  if(ground)ring.rotation.x=Math.PI*.5;
  effects.push({p:ring,v:Vector3.Zero(),left:.60,life:.60,ring:size/2.87});
  const r=rand(821+game.score+(ground?9:0));
  for(let i=0;i<11;i++){
    const a=i*2.399, pace=1.9+r()*4, w=i%3===0;
    const p=part(null,CreateSphere(w?'Icy cloud puff':'Ice shard',{diameter:w?.8:.20,segments:5},scene),
      w?frostMist:frostMat,point.x,Math.max(.25,point.y),point.z);
    const life=.44+r()*.45;
    effects.push({p,v:V(Math.cos(a)*pace,ground?.45+r()*1.1:(r()-.45)*4,Math.sin(a)*pace*(ground?1:.5)),left:life,life,smoke:w});
  }
}
function launchWreck(point,id){
  const alive=visuals.get(id),root=makeUfo(false,'Falling UFO wreck');
  // The wreck has no aim volume, no entity ID in the rules, and never affects scoring.
  root.position.set(point.x,point.y,point.z);
  if(alive)root.rotation.copyFrom(alive.rotation);
  const side=point.x<0?-1:1;
  wrecks.push({root,side,vx:side*3.8,vy:1.5,vz:12.5,ttl:2.6,smokeIn:0});
}
function updateWrecks(dt){
  for(let i=wrecks.length-1;i>=0;i--){
    const w=wrecks[i],p=w.root.position;
    w.ttl-=dt;w.vy-=19*dt;
    p.x+=w.vx*dt;p.y+=w.vy*dt;p.z+=w.vz*dt;
    w.root.rotation.z+=w.side*3.65*dt;w.root.rotation.x+=2.6*dt;w.root.rotation.y+=1.3*dt;
    if(p.y<=.3||w.ttl<=0){
      burst('impact',{x:p.x,y:.35,z:p.z});
      sound('boom');w.root.dispose();wrecks.splice(i,1);continue;
    }
    w.smokeIn-=dt;
    if(w.smokeIn<=0){
      const puff=part(null,CreateSphere('Wreck smoke',{diameter:.55,segments:5},scene),smokeMat,p.x,p.y,p.z);
      effects.push({p:puff,v:V(-w.side*.35,1.3,-.25),left:1.05,life:1.05,smoke:true});
      w.smokeIn=.069;
    }
  }
}
function updateEffects(dt){
  for(let i=effects.length-1;i>=0;i--){
    const f=effects[i];f.left-=dt;
    if(f.left<=0){f.p.dispose();effects.splice(i,1);continue;}
    const t=1-f.left/f.life;
    if(f.gravity)f.v.y-=f.gravity*dt;
    f.p.position.addInPlace(f.v.scale(dt));
    if(f.smoke){f.p.scaling.setAll(.62+2.9*t);f.p.visibility=1-t;}
    else if(f.ring){f.p.scaling.setAll((.32+2.55*t)*f.ring);f.p.visibility=1-t;}
    else if(f.flare)f.p.scaling.setAll(.7+1.1*t);
    else if(f.dash)updateDash(f,t);
    else if(!f.fixed)f.p.scaling.setAll(Math.min(1,f.left*5));
  }
}
function sound(note){
  if(!audioPrefs.sfx||!audio||audio.state!=='running')return;
  const tones={shot:[255,90,.075,'triangle',.08],hit:[380,765,.14,'sine',.08],armor:[620,275,.085,'triangle',.085],damage:[100,43,.25,'sawtooth',.075],alarm:[115,175,.22,'triangle',.05],clear:[261,523,.33,'sine',.08],boom:[91,32,.31,'triangle',.10],laser:[750,340,.13,'sine',.09],ice:[980,435,.26,'sine',.075]};
  const [from,to,duration,type,level]=tones[note], when=audio.currentTime, osc=audio.createOscillator(), vol=audio.createGain();
  osc.type=type;osc.frequency.setValueAtTime(from,when);osc.frequency.exponentialRampToValueAtTime(to,when+duration);
  vol.gain.setValueAtTime(level,when);vol.gain.exponentialRampToValueAtTime(.0001,when+duration);
  osc.connect(vol).connect(audio.destination);osc.start();osc.stop(when+duration);
}
function resumeAudio(){if(!audioPrefs.sfx)return;try{audio??=new AudioContext();audio.resume().catch(()=>{});}catch{}}
function syncMusic(){
  music.sync(audioPrefs.music&&musicShouldPlay({armed:musicArmed,stage:game.stage,beaten:game.beaten,
    visible:!document.hidden,inXR,enteringXR:enteringXRMusic}));
}
function updateAudioControls(){
  for(const [id,label,on] of [['music','Music',audioPrefs.music],['audio','SFX',audioPrefs.sfx]]){
    $(id).textContent=label+(on?' on':' off');$(id).setAttribute('aria-pressed',String(on));
  }
}
function notices(text,seconds=1.35){banner.textContent=text;bannerTime=seconds;banner.hidden=false;lastHud='';}
function startRound(){
  const fresh=game.stage==='idle'||game.stage==='lose'||game.beaten;
  if(!game.start())return;
  if(fresh&&!enteringXRMusic)music.restart();
  musicArmed=true;syncMusic();
  if(!pilotEntry.hidden)savePilot();
  pilotEntry.hidden=true;roundAccuracy.hidden=true;
  for(const v of visuals.values())v.dispose();visuals.clear();
  for(const f of effects)f.p.dispose();effects.length=0;
  for(const w of wrecks)w.root.dispose();wrecks.length=0;
  clearProjectiles();pointer.held=false;autoWait=0;shopIndex=0;
  for(const b of beams.values())b.held=false;
  previewShip.setEnabled(false);brief.hidden=true;hud.hidden=false;
  $('shop').hidden=true;$('milestone').hidden=true;start.hidden=false;cabinet.classList.remove('shop-open');
  cabinet.classList.add('live');lastHud='';resumeAudio();
  events();refresh();
}
function continueGround(){
  if(!game.continueGround())return;
  events();refresh();
}
function showWaveReport(){
  $('wave-level').textContent='LEVEL '+game.level+' / '+FINAL_LEVEL;
  $('wave-pilot').textContent=pilotReport();
  $('wave-accuracy').textContent=accuracyReport();
  $('wave-incoming').textContent=game.limits.convoy+' landed + '+game.escaped+' escaped = '+game.totalAliens+' attackers';
  $('wave-report').hidden=false;hud.hidden=true;banner.hidden=true;bannerTime=0;
  cabinet.classList.remove('aiming');
  pointer.held=false;for(const b of beams.values())b.held=false;
  clearProjectiles();
  if(!inXR)$('wave-continue').focus({preventScroll:true});
}
function shot(id){
  if(['win','lose','idle'].includes(game.stage)){
    if(inXR)startRound();
    return;
  }
  game.fire(id);
  events();refresh();
}
function events(){
  for(const e of game.drain()){
    if(e.type==='spawn')addVisual(e.entity);
    else if(e.type==='remove'){visuals.get(e.id)?.dispose();visuals.delete(e.id);}
    else if(e.type==='hit'){
      burst(e.kind==='boss'?'impact':e.kind,e.pose);sound(e.kind==='boss'?'boom':'hit');
      if(e.kind==='ufo'&&e.hitNumber%4===2&&e.pose.z<77)launchWreck(e.pose,e.id);
    }
    else if(e.type==='chill'){markChilled(e.id);}
    else if(e.type==='frost'){frostBurst(e.kind,e.pose);sound('ice');}
    else if(e.type==='armor'){
      burst('armor',e.pose);sound('armor');
      visuals.get(e.id)?.metadata?.marks?.forEach((m,i)=>m.setEnabled(i<e.remaining));
    }
    else if(e.type==='shot'){sound('shot');flashTime=.09;cursor.classList.add('fire');}
    else if(e.type==='damage'){sound('damage');cabinet.classList.remove('damage');void cabinet.offsetWidth;cabinet.classList.add('damage');}
    else if(e.type==='bossIncoming'){armorLegend.hidden=true;sound('alarm');notices('FINAL BOSS APPROACHING',BOSS.arrivalDelay);}
    else if(e.type==='bossStart'){notices('RIFT BEHEMOTH · STOP IT BEFORE IT REACHES YOU',1.7);}
    else if(e.type==='stage')stageChanged();
  }
}
function stageChanged(){
  syncMusic();
  armorLegend.hidden=game.stage!=='ground';$('elite-legend').hidden=game.level<=10;
  if(game.stage==='sky'){save();notices('LEVEL '+game.level+' · INTERCEPT '+game.limits.pairs+' PAIRS',.84);}
  if(game.stage==='convoy'){sound('alarm');notices('ARMORED FORMATIONS · HOLD FIRE',1.4);}
  if(game.stage==='airReport')showWaveReport();
  if(game.stage==='ground'){$('wave-report').hidden=true;hud.hidden=false;sound('alarm');notices('GROUND ASSAULT · '+game.limits.convoy+' LANDED + '+game.escaped+' ESCAPED = '+game.totalAliens+' INCOMING',2.0);}
  if(game.stage==='win'||game.stage==='lose'){
    if(game.stage==='win')sound('clear');
    clearProjectiles();pointer.held=false;
    for(const b of beams.values())b.held=false;
    for(const m of visuals.values())m.dispose();visuals.clear();
    save();showEnd();
  }
}
function showEnd(){
  const won=game.stage==='win', offer=game.upgradeOffer, shop=$('shop'), milestone=$('milestone');
  const title=game.beaten?['GAME','BEATEN']:offer?['CHOOSE','UPGRADE']:['LINE',won?'HELD':'BREACHED'];
  $('title').replaceChildren(document.createTextNode(title[0]),document.createElement('br'),Object.assign(document.createElement('em'),{textContent:title[1]}));
  $('intro').textContent='Level '+game.level+' / '+FINAL_LEVEL+' · '+game.hit+' of '+game.limits.ships+' UFOs hit · '+game.totalAliens+' attackers · '+game.score.toLocaleString()+' points.';
  pilotEntry.hidden=!game.beaten;
  roundAccuracy.textContent=pilotReport()+' · Level accuracy: '+accuracyReport();
  roundAccuracy.hidden=false;
  milestone.textContent=game.level<3?'POWER UPS AFTER LEVEL 3':offer?'PICK ONE · UNCHOSEN UPGRADES STAY IN THE SHOP':game.beaten?'ALL 25 LEVELS CLEARED':'';
  milestone.hidden=!milestone.textContent;
  $('hint').textContent=offer?'ONE PICK AT THIS CHECKPOINT':game.beaten?'CAMPAIGN COMPLETE':game.owned.length?'LOADOUT: '+game.owned.map(x=>LABELS[x]).join(' / ').toUpperCase():'';
  start.textContent=game.beaten?'Play a new campaign':won?'Start level '+(game.level+1):'Retry level '+game.level;
  start.hidden=Boolean(offer);shop.hidden=!offer;shop.replaceChildren();
  if(offer)for(const choice of offer){
    const b=document.createElement('button');b.type='button';
    b.append(Object.assign(document.createElement('strong'),{textContent:LABELS[choice]}),Object.assign(document.createElement('small'),{textContent:descriptions[choice]}));
    b.addEventListener('click',()=>buy(choice));shop.append(b);
  }
  brief.hidden=false;hud.hidden=true;banner.hidden=true;bannerTime=0;
  cabinet.classList.toggle('shop-open',Boolean(offer));cabinet.classList.remove('live','aiming');lastHud='';
}
function buy(choice){
  if(!game.chooseUpgrade(choice))return false;
  save();showEnd();refresh();return true;
}
function loadoutLabel(vrMode=false){
  const g=game.ammo, h=key=>game.has(key);
  if(game.stage==='sky')return [game.machineGun?'HOLD '+(vrMode?'TRIGGER':'CLICK')+' · AUTO FIRE':'',
    h('seeker')?(vrMode?'A/X':'RIGHT CLICK')+' · HOMING '+g.seeker:'',
    h('laser')?(vrMode?'B/Y':'Q')+' · LASER '+g.laser:'',
    h('iceCloud')?(vrMode?'STICK':'E')+' · ICE CLOUD '+g.iceCloud:''].filter(Boolean).join('  |  ');
  if(game.stage==='ground'){
    const next=desktopRightSpecial(game.stage,g);
    const desktopGrenades=next==='iceGrenade'?'RIGHT CLICK · ICE GRENADE '+g.iceGrenade+(g.grenade?' → GRENADES '+g.grenade:''):
      next==='grenade'?'RIGHT CLICK · GRENADES '+g.grenade:h('grenade')||h('iceGrenade')?'GRENADES EMPTY':'';
    return [vrMode?(h('grenade')?'A/X · GRENADES '+g.grenade:''):desktopGrenades,
      h('bazooka')?(vrMode?'B/Y':'Q')+' · BAZOOKA '+g.bazooka:'',
      h('shotgun')?(vrMode?'GRIP':'F')+' · SHOTGUN '+g.shotgun:'',
      vrMode&&h('iceGrenade')?'STICK · ICE GRENADE '+g.iceGrenade:''].filter(Boolean).join('  |  ');
  }
  return '';
}
function statusValues(){
  const pad=n=>String(n).padStart(2,'0');
  const s=game.stage;
  if(s==='sky')return ['SKY TRAP','UFOs HIT',pad(game.hit)+' / '+game.limits.ships,'ESCAPED',pad(game.escaped)];
  if(s==='convoy')return ['FLYOVER','ARMORED',pad(game.convoySent)+' / '+game.limits.convoy,'ESCAPED',pad(game.escaped)];
  if(s==='ground'&&game.boss)return ['FINAL BOSS','BOSS HEALTH',game.boss.armorRemaining+' / '+BOSS.armor,'SHIELDS',game.hp+' / '+RULES.hp];
  if(s==='ground')return ['ASSAULT','ALIENS HIT',pad(game.aliensHit)+' / '+pad(game.totalAliens),'SHIELDS',''+game.hp+' / '+RULES.hp];
  return [game.beaten?'GAME BEATEN':s==='win'?'LINE HELD':s==='lose'?'BREACHED':'ALIEN BLAST','UFOs HIT',pad(game.hit)+' / '+game.limits.ships,'ESCAPED',pad(game.escaped)];
}
function refresh(){
  const [phase,label,meter,label2,value]=statusValues();
  const boss=game.stage==='ground'?game.boss:null;
  const score=String(game.score).padStart(5,'0');
  const offer=game.upgradeOffer, item=offer?.[shopIndex%offer.length];
  const sub=item?'A/X NEXT · B/Y PICK: '+LABELS[item].toUpperCase()
    :bannerTime>0?banner.textContent:game.stage==='win'||game.stage==='lose'?'TRIGGER · '+start.textContent.toUpperCase()
    :game.stage==='convoy'?'HOLD FIRE':loadoutLabel(true)||(boss?'STOP THE RIFT BEHEMOTH':game.stage==='ground'?'MINT 1 · BLUE 2 · RED 3'+(game.level>10?' · NAVY 5':''):'TRIGGER TO FIRE');
  const gear=loadoutLabel();
  const isReport=['airReport','win','lose'].includes(game.stage);
  const key=[game.level,game.stage,phase,label,meter,label2,value,score,gear,sub,inXR,game.shotHits,game.shots,pilotName].join('|');
  if(key===lastHud)return;lastHud=key;
  $('level-meter').textContent='LEVEL '+game.level+' / '+FINAL_LEVEL;
  $('phase').textContent=phase;$('score').textContent=score;$('meter-label').textContent=label;$('meter').textContent=meter;$('extra-label').textContent=label2;$('extra').textContent=value;
  $('accuracy-pct').textContent=accuracyText();
  $('accuracy-count').textContent=game.shotHits+' / '+game.shots+' HITS';
  $('boss-health').hidden=!boss;
  if(boss)$('boss-health').value=boss.armorRemaining/BOSS.armor;
  $('loadout').textContent=gear;$('loadout').hidden=!gear;
  if(!inXR)return;
  const x=xrTexture.getContext();x.clearRect(0,0,768,256);x.fillStyle='#0b2029ee';x.fillRect(0,0,768,256);x.strokeStyle='#72f5d6';x.lineWidth=5;x.strokeRect(6,6,756,244);
  const isAirReport=game.stage==='airReport';
  const lines=isReport?[
    [(isAirReport?'AIR WAVE REPORT':phase)+' · LV '+game.level+'/'+FINAL_LEVEL,57,34,'#83f8d9'],
    [pilotReport(),105,31,'#effcf5'],[accuracyReport(),148,29,'#effcf5'],
    [isAirReport?game.totalAliens+' ATTACKERS INCOMING': 'LEVEL SCORE '+score,186,23,'#effcf5'],
    [isAirReport?'TRIGGER · START GROUND WAVE':sub,226,23,'#ffc88a']
  ]:[[phase+' · LV '+game.level+'/'+FINAL_LEVEL,60,40,'#83f8d9'],['SCORE '+score+'   '+label+' '+meter,117,28,'#effcf5'],[label2+' '+value+' · AIM '+game.shotHits+'/'+game.shots+' '+accuracyText(),161,26,'#effcf5'],[sub,220,23,'#ffc88a']];
  for(const [str,y,size,col] of lines){
    x.font='bold '+size+'px monospace';x.fillStyle=col;x.fillText(str,30,y,715);
  }
  if(boss){x.fillStyle='#33253a';x.fillRect(30,232,708,9);x.fillStyle='#ff8bce';x.fillRect(30,232,708*boss.armorRemaining/BOSS.armor,9);}
  xrTexture.update();
}
function step(dt,time){
  if(game.stage==='idle'&&previewShip){previewShip.rotation.y=time*.41;previewShip.rotation.z=-.14;previewShip.position.y=10.2+Math.sin(time*1.8)*.23;}
  game.update(dt);events();
  for(const e of game.entities.values()){const v=visuals.get(e.id);if(v)setPose(v,e);}
  updateProjectiles(dt);updateWrecks(dt);updateEffects(dt);
  if(bannerTime>0){bannerTime-=dt;if(bannerTime<=0)banner.hidden=true;}
  if(flashTime>0){flashTime-=dt;if(flashTime<=0)cursor.classList.remove('fire');}
  if(inXR)updateBeams();
  autoFire(dt);refresh();
}
function pickable(m){return m.metadata?.target!==undefined;}
function desktopRay(x,y){return scene.createPickingRay(x,y,Matrix.Identity(),camera);}
function targetOf(ray){const hit=scene.pickWithRay(ray,pickable);return {hit,id:hit?.pickedMesh?.metadata.target};}
function endpoint(ray,distance){return ray.origin.add(ray.direction.scale(distance));}
function muzzle(ray){
  if(inXR)return shotEffectOrigin(ray);
  const {width,height}=field.getBoundingClientRect();
  return shotEffectOrigin(ray,{width,height,rayAt:desktopRay});
}
function tracer(ray,to,color,life=.12){
  const line=CreateLines('Arcade tracer',{points:[muzzle(ray),to]},scene);
  line.color=C(color);line.isPickable=false;
  effects.push({p:line,v:Vector3.Zero(),left:life,life,fixed:true});
}
function bulletDash(ray,to,ground=false){
  const origin=muzzle(ray),offset=to.subtract(origin),length=offset.length();
  if(length<.06)return;
  const axis=offset.scale(1/length), life=(ground?.22:.14)+Math.min(.16,length*.002);
  const points=[origin.clone(),origin.add(axis.scale(tracerSegment(length,0)[1]))];
  const p=CreateLines('Moving bullet dash',{points,updatable:true},scene);
  p.color=C(ground?'#a8fff6':'#ffe494');p.isPickable=false;
  effects.push({p,v:Vector3.Zero(),left:life,life,dash:true,origin,axis,length,points});
}
function updateDash(f,t){
  const [tail,head]=tracerSegment(f.length,t);
  f.points[0].copyFrom(f.axis).scaleInPlace(tail).addInPlace(f.origin);
  f.points[1].copyFrom(f.axis).scaleInPlace(head).addInPlace(f.origin);
  CreateLines('Moving bullet dash',{points:f.points,instance:f.p});
}
function fireRay(ray){
  const {hit,id}=targetOf(ray);
  const ground=game.stage==='ground';
  if(ground||game.machineGun){
    const to=hit?.pickedPoint??endpoint(ray,ground?groundTraceRange(ray):90);
    bulletDash(ray,to,ground);
  }
  shot(id);
}
function clearProjectiles(){for(const w of projectiles)w.mesh.dispose();projectiles.length=0;}
function aimGround(ray,id){
  const e=game.entities.get(id);
  if(e?.type==='alien')return V(e.pose.x,.24,e.pose.z);
  const t=ray.direction.y<-.015?-ray.origin.y/ray.direction.y:28;
  const p=endpoint(ray,Math.min(52,Math.max(3,t)));
  return V(Math.max(-25,Math.min(25,p.x)),.24,Math.min(56,Math.max(1.5,p.z)));
}
function queueProjectile(kind,ray,to,id,duration,arc){
  const from=muzzle(ray);
  const shell=part(null,CreateSphere('Arcade '+kind,{diameter:kind==='grenade'||kind==='iceGrenade'?.26:.22,segments:6},scene),kind==='iceGrenade'?frostMat:kind==='grenade'?sparkGround:specialMat,from.x,from.y,from.z);
  projectiles.push({kind,from,to,id,age:0,duration,arc,mesh:shell});
}
function updateProjectiles(dt){
  for(let i=projectiles.length-1;i>=0;i--){
    const w=projectiles[i];if(!w)continue;const inSky=w.kind==='seeker';
    if(game.stage!==(inSky?'sky':'ground')){w.mesh.dispose();projectiles.splice(i,1);continue;}
    w.age+=dt;
    const t=Math.min(1,w.age/w.duration),e=game.entities.get(w.id);
    if((inSky||w.kind==='bazooka')&&e)w.to.set(e.pose.x,inSky?e.pose.y:.35,e.pose.z);
    const p=Vector3.Lerp(w.from,w.to,t);p.y+=Math.sin(Math.PI*t)*w.arc;
    w.mesh.position.copyFrom(p);
    if(t<1)continue;
    w.mesh.dispose();projectiles.splice(i,1);
    if(inSky)game.finishSeeker(w.id);
    else if(w.kind==='iceGrenade')game.iceGround(w.to);
    else{game.blast(w.kind,w.to,w.id);burst('impact',w.to);sound('boom');}
    // End-of-level processing may clear other queued effects.
    events();
  }
}
function special(kind,ray){
  if(!game.has(kind))return;
  if(kind==='iceCloud'){
    if(game.iceCloud()){events();refresh();}
    else if(game.stage==='sky'&&game.ammo.iceCloud)notices('WAIT FOR THE NEXT UFO PAIR',.8);
    return;
  }
  if(kind==='laser'){
    const hits=scene.multiPickWithRay(ray,pickable)??[];
    if(game.laser(hits.map(h=>h.pickedMesh?.metadata.target))){
      tracer(ray,endpoint(ray,110),'#71ffe7',.26);sound('laser');events();refresh();
    }
    return;
  }
  if(kind==='seeker'){
    if(game.stage!=='sky')return;
    let id, best=-Infinity;
    for(const e of game.entities.values()){
      if(e.type!=='ufo')continue;
      const direction=V(e.pose.x,e.pose.y,e.pose.z).subtract(ray.origin).normalize();
      const angle=Vector3.Dot(direction,ray.direction);
      if(angle>best){best=angle;id=e.id;}
    }
    if(id===undefined){notices('NO UFO TO LOCK ONTO',.8);return;}
    if(game.spend(kind)){
      const e=game.entities.get(id);
      queueProjectile(kind,ray,V(e.pose.x,e.pose.y,e.pose.z),id,.42,1.0);sound('laser');refresh();
    }
    return;
  }
  if(!game.spend(kind))return;
  const {id}=targetOf(ray),p=aimGround(ray,id);
  if(kind==='shotgun'){
    for(let i=-2;i<=2;i++)tracer(ray,p.add(V(i*.54,.25+(i%2?.28:0),0)),'#ffd681',.145);
    game.blast(kind,p,id);sound('boom');burst('armor',p);events();
  }else{
    const lob=kind==='grenade'||kind==='iceGrenade';
    queueProjectile(kind,ray,p,lob?undefined:id,lob?.58:.18,lob?2.8:.12);
    sound('laser');
  }
  refresh();
}
function autoFire(dt){
  if(!game.machineGun)return;
  const activeXR=inXR?[...beams.values()].find(b=>b.held):null;
  const ray=activeXR?.ray??(!inXR&&pointer.held&&pointer.valid?desktopRay(pointer.x,pointer.y):null);
  if(!ray)return;
  autoWait-=dt;
  if(autoWait<=0){autoWait=.105;fireRay(ray);}
}
function aimPointer(e){
  const box=field.getBoundingClientRect();
  pointer.x=e.clientX-box.left;pointer.y=e.clientY-box.top;pointer.valid=true;
}
function backupSpecial(){return game.stage==='sky'?'laser':'bazooka';}
function iceSpecial(){return game.stage==='sky'?'iceCloud':'iceGrenade';}
start.addEventListener('click',startRound);
$('wave-continue').addEventListener('click',continueGround);
pilotInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!start.hidden&&!start.disabled){e.preventDefault();startRound();}});
updateAudioControls();
$('audio').addEventListener('click',()=>{
  audioPrefs.sfx=!audioPrefs.sfx;updateAudioControls();saveAudioPreferences(()=>window.localStorage,audioPrefs);resumeAudio();
});
$('music').addEventListener('click',()=>{
  audioPrefs.music=!audioPrefs.music;updateAudioControls();saveAudioPreferences(()=>window.localStorage,audioPrefs);syncMusic();
});
document.addEventListener('visibilitychange',syncMusic);
window.addEventListener('pagehide',()=>music.sync(false));
window.addEventListener('pageshow',syncMusic);
field.addEventListener('pointermove',e=>{
  if(inXR||game.stage==='airReport'||!cabinet.classList.contains('live'))return;
  aimPointer(e);
  if(e.pointerType!=='touch'){
    cabinet.classList.add('aiming');cursor.style.left=e.clientX+'px';cursor.style.top=e.clientY+'px';
  }
});
field.addEventListener('pointerleave',()=>{pointer.held=false;cabinet.classList.remove('aiming');});
field.addEventListener('pointerdown',e=>{
  if(inXR||game.stage==='airReport'||!cabinet.classList.contains('live')||![0,2].includes(e.button))return;
  aimPointer(e);
  const ray=desktopRay(pointer.x,pointer.y);
  if(e.button===2){
    e.preventDefault();
    const kind=desktopRightSpecial(game.stage,game.ammo);
    if(kind)special(kind,ray);
    return;
  }
  pointer.held=true;autoWait=.105;fireRay(ray);
});
field.addEventListener('contextmenu',e=>{if(cabinet.classList.contains('live'))e.preventDefault();});
window.addEventListener('pointerup',e=>{if(e.button===0)pointer.held=false;});
window.addEventListener('pointercancel',()=>{pointer.held=false;});
window.addEventListener('blur',()=>{pointer.held=false;});
window.addEventListener('keydown',e=>{
  if(inXR||game.stage==='airReport'||!cabinet.classList.contains('live')||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  const kinds={KeyQ:backupSpecial(),KeyF:'shotgun',
    KeyG:game.stage==='sky'?'seeker':null,KeyE:game.stage==='sky'?'iceCloud':null};
  if(kinds[e.code]){
    e.preventDefault();special(kinds[e.code],desktopRay(pointer.valid?pointer.x:field.clientWidth/2,pointer.valid?pointer.y:field.clientHeight/2));return;
  }
  if(e.target===field&&(e.code==='Space'||e.code==='Enter')){
    e.preventDefault();fireRay(desktopRay(field.clientWidth/2,field.clientHeight/2));
  }
});
if(matchMedia('(pointer: coarse)').matches)$('hint').textContent='TAP A TARGET TO FIRE';

async function prepareXR(){
  if(!navigator.xr||!window.isSecureContext)return;
  try{
    if(!await navigator.xr.isSessionSupported('immersive-vr'))return;
    // Prepare before showing the button, so the click can enter XR immediately.
    xr=await scene.createDefaultXRExperienceAsync({disableDefaultUI:true,disableTeleportation:true,disablePointerSelection:true,
      inputOptions:{doNotLoadControllerMeshes:true},optionalFeatures:false});
    if(!xr.baseExperience)throw Error('VR setup unavailable');
    xr.input.onControllerAddedObservable.add(bindController);
    xr.input.onControllerRemovedObservable.add(c=>{beams.get(c)?.beam.dispose();beams.delete(c);});
    xr.baseExperience.sessionManager.onXRSessionInit.add(session=>{
      // Standard WebXR primary action: no controller profile download is needed.
      const source=e=>[...beams].find(([c])=>c.inputSource===e.inputSource);
      session.addEventListener('selectstart',e=>{
        if(!inXR)return;
        const entry=source(e);
        if(!entry)return;
        const [control,beam]=entry;
        if(game.upgradeOffer)return;
        if(game.stage==='airReport'){continueGround();return;}
        control.getWorldPointerRayToRef(beam.ray);beam.ray.length=140;
        beam.held=true;autoWait=.105;fireRay(beam.ray);
      });
      session.addEventListener('selectend',e=>{const entry=source(e);if(entry)entry[1].held=false;});
      session.addEventListener('squeezestart',e=>{
        const entry=source(e);if(!inXR||!entry)return;
        const [control,beam]=entry;control.getWorldPointerRayToRef(beam.ray);
        const kind=controllerGripSpecial(game.stage,game.has('shotgun'),Boolean(game.upgradeOffer));
        if(kind)special(kind,beam.ray);
      });
    });
    xr.baseExperience.onStateChangedObservable.add(state=>{
      inXR=state===WebXRState.IN_XR;
      xrPanel.setEnabled(inXR);for(const b of beams.values()){b.beam.setEnabled(inXR);if(!inXR)b.held=false;}
      if(inXR){if(game.stage==='idle')startRound();cabinet.classList.remove('aiming');}
      syncMusic();lastHud='';refresh();
    });
    vr.hidden=false;
  }catch(err){console.warn('VR preparation unavailable:',err);}
}
vr.addEventListener('click',async()=>{
  if(!xr||loadingXR)return;
  resumeAudio();loadingXR=true;vr.disabled=true;
  // Start from the browser's actual button press; the XR state callback is asynchronous.
  if(game.stage==='idle'){music.restart();enteringXRMusic=true;}
  syncMusic();
  try{await xr.baseExperience.enterXRAsync('immersive-vr','local-floor');}
  catch(err){console.warn('VR did not start:',err);notices('VR COULDN’T START · TRY AGAIN',2.8);}
  finally{enteringXRMusic=false;syncMusic();loadingXR=false;vr.disabled=false;}
});
function bindController(controller){
  const ray=new Ray(Vector3.Zero(),Vector3.Forward(),140);
  const beam=CreateLines('Controller aim',{points:[Vector3.Zero(),Vector3.One()],updatable:true},scene);
  beam.color=C('#91ffe7');beam.isPickable=false;
  const endpoint=Vector3.Zero(), muzzle=Vector3.Zero(), points=[muzzle,endpoint];
  beams.set(controller,{ray,beam,endpoint,muzzle,points,held:false,a:false,b:false,stick:false});beam.setEnabled(inXR);
}
function updateBeams(){
  for(const [controller,b] of beams){
    controller.getWorldPointerRayToRef(b.ray);
    b.muzzle.copyFrom(b.ray.origin);b.endpoint.copyFrom(b.ray.direction).scaleInPlace(22).addInPlace(b.muzzle);
    CreateLines('Controller aim',{points:b.points,instance:b.beam});
    const pad=controller.inputSource.gamepad;
    const a=pad?.mapping==='xr-standard'&&Boolean(pad.buttons[4]?.pressed);
    const y=pad?.mapping==='xr-standard'&&Boolean(pad.buttons[5]?.pressed);
    const stick=pad?.mapping==='xr-standard'&&Boolean(pad.buttons[3]?.pressed);
    const aDown=a&&!b.a, yDown=y&&!b.b, stickDown=stick&&!b.stick;b.a=a;b.b=y;b.stick=stick;
    const offer=game.upgradeOffer;
    if(offer){
      if(aDown){shopIndex=(shopIndex+1)%offer.length;lastHud='';}
      if(yDown)buy(offer[shopIndex%offer.length]);
    }else{
      const primary=controllerPrimarySpecial(game.stage);
      if(aDown&&primary)special(primary,b.ray);
      if(yDown)special(backupSpecial(),b.ray);
      if(stickDown)special(iceSpecial(),b.ray);
    }
  }
}
try{init();}
catch(e){console.error(e);$('intro').textContent='This device couldn’t start the 3D scene. Try a browser with WebGL enabled.';start.textContent='3D unavailable';}
