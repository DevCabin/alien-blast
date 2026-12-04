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
import { Game, RULES, SHIPS } from './game.js';
import './style.css';

const $=id=>document.getElementById(id);
const field=$('field'), cabinet=$('cabinet'), start=$('start'), vr=$('vr'), hud=$('hud'), banner=$('banner');
const cursor=$('cursor'), brief=$('brief'), game=new Game();
const V=(x,y,z)=>new Vector3(x,y,z), C=Color3.FromHexString;
const visuals=new Map(), effects=[], wrecks=[], beams=new Map();
let muted=false, audio, inXR=false, bannerTime=0, flashTime=0, lastHud='', xr, loadingXR=false;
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
  start.disabled=false;start.textContent='Start game';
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
let ufoBody,ufoDome,ufoGlow,convoyBody,convoyGlow,alienClaw,alienEyes,alienTeeth,alienMaw,sparkSky,sparkGround,armorMarks,smokeMat,flareMat;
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
  armorMarks=material('Armor marks','#abb6ae','#cbf3de',true);armorMarks.fogEnabled=false;
  alienClaw=material('Black chitin','#373039','#211421');
  alienEyes=material('Ember eyes','#65262a','#ff6646');
  alienTeeth=material('Worn bone','#a28371','#2b201c');
  alienMaw=material('Dark split jaw','#171113','#170c10');
  smokeMat=material('Blue charcoal smoke','#34313e','#373444',true);smokeMat.alpha=.84;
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
    root.scaling.setAll(1.65);
    part(root,CreateCylinder('Landing engine',{diameterTop:.75,diameterBottom:.39,height:.24,tessellation:10},scene),l,0,-.35,0);
  }
  return root;
}
function makeAlien(e){
  const alienShell=shells[e.armor];
  const root=new TransformNode('Alien trooper',scene);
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
  const marks=Array.from({length:e.armor},(_,i)=>
    part(root,CreateBox('Remaining armor',{width:.07,height:.092,depth:.021},scene),armorMarks,(i-(e.armor-1)/2)*.105,.15,-.55)
  );
  root.metadata={marks};
  return root;
}
function addVisual(e){
  const root=e.type==='alien'?makeAlien(e):makeUfo(e.type==='convoy','Saucer '+e.id);
  if(e.type!=='convoy'){
    const target=part(root,CreateSphere('Aim volume',{diameter:2,segments:8},scene),null,0,e.type==='alien'?.10:0,0);
    target.scaling=e.type==='alien'?V(.81,1.04,.56):V(1.1,.45,1.10);
    target.visibility=0;target.isPickable=true;target.metadata={target:e.id};
  }
  visuals.set(e.id,root);setPose(root,e);
}
function setPose(root,e){
  root.position.set(e.pose.x,e.pose.y,e.pose.z);
  if(e.type!=='alien'){root.rotation.y=e.age*1.45;root.rotation.z=e.side*.17*Math.cos(e.age*2.3);root.rotation.x=.10+Math.sin(e.age*2.15)*.1;}
  else{root.rotation.z=Math.sin(e.age*8.8+e.phase)*.12;}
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
    else f.p.scaling.setAll(Math.min(1,f.left*5));
  }
}
function sound(note){
  if(muted||!audio||audio.state!=='running')return;
  const tones={shot:[255,90,.075,'triangle',.08],hit:[380,765,.14,'sine',.08],armor:[620,275,.085,'triangle',.085],damage:[100,43,.25,'sawtooth',.075],alarm:[115,175,.22,'triangle',.05],clear:[261,523,.33,'sine',.08],boom:[91,32,.31,'triangle',.10]};
  const [from,to,duration,type,level]=tones[note], when=audio.currentTime, osc=audio.createOscillator(), vol=audio.createGain();
  osc.type=type;osc.frequency.setValueAtTime(from,when);osc.frequency.exponentialRampToValueAtTime(to,when+duration);
  vol.gain.setValueAtTime(level,when);vol.gain.exponentialRampToValueAtTime(.0001,when+duration);
  osc.connect(vol).connect(audio.destination);osc.start();osc.stop(when+duration);
}
function resumeAudio(){try{audio??=new AudioContext();audio.resume().catch(()=>{});}catch{}}
function notices(text,seconds=1.35){banner.textContent=text;bannerTime=seconds;banner.hidden=false;lastHud='';}
function startRound(){
  if(!game.start())return;
  for(const v of visuals.values())v.dispose();visuals.clear();
  for(const f of effects)f.p.dispose();effects.length=0;
  for(const w of wrecks)w.root.dispose();wrecks.length=0;
  previewShip.setEnabled(false);brief.hidden=true;hud.hidden=false;
  cabinet.classList.add('live');lastHud='';resumeAudio();
  events();refresh();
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
      burst(e.kind,e.pose);sound('hit');
      if(e.kind==='ufo'&&e.hitNumber%4===2&&e.pose.z<77)launchWreck(e.pose,e.id);
    }
    else if(e.type==='armor'){
      burst('armor',e.pose);sound('armor');
      visuals.get(e.id)?.metadata?.marks?.[e.remaining]?.setEnabled(false);
    }
    else if(e.type==='shot'){sound('shot');flashTime=.09;cursor.classList.add('fire');}
    else if(e.type==='damage'){sound('damage');cabinet.classList.remove('damage');void cabinet.offsetWidth;cabinet.classList.add('damage');}
    else if(e.type==='stage')stageChanged();
  }
}
function stageChanged(){
  armorLegend.hidden=game.stage!=='ground';
  if(game.stage==='sky'){notices('SKY TRAP · INTERCEPT TEN PAIRS',.84);}
  if(game.stage==='convoy'){sound('alarm');notices('ARMORED FLYOVER · HOLD FIRE',10);}
  if(game.stage==='ground'){sound('alarm');notices('GROUND ASSAULT · '+RULES.convoy+' + '+game.escaped+' = '+game.totalAliens+' ALIENS',1.8);}
  if(game.stage==='win'||game.stage==='lose'){
    if(game.stage==='win')sound('clear');
    const won=game.stage==='win';
    $('title').replaceChildren(document.createTextNode('LINE'),document.createElement('br'),Object.assign(document.createElement('em'),{textContent:won?'HELD':'BREACHED'}));
    $('intro').textContent='Downed '+game.hit+' of '+SHIPS+' UFOs. '+RULES.convoy+' convoy + '+game.escaped+' escaped = '+game.totalAliens+' attackers. Score: '+game.score.toLocaleString()+'.';
    $('hint').textContent='TRY AGAIN · SAME RULES';
    start.textContent='Play again';brief.hidden=false;hud.hidden=true;banner.hidden=true;bannerTime=0;
    cabinet.classList.remove('live','aiming');lastHud='';
    for(const m of visuals.values())m.dispose();visuals.clear();
  }
}
function statusValues(){
  const pad=n=>String(n).padStart(2,'0');
  const s=game.stage;
  if(s==='sky')return ['SKY TRAP','UFOs HIT',pad(game.hit)+' / '+SHIPS,'ESCAPED',pad(game.escaped)];
  if(s==='convoy')return ['FLYOVER','ARMORED',pad(game.convoySent)+' / '+RULES.convoy,'ESCAPED',pad(game.escaped)];
  if(s==='ground')return ['ASSAULT','ALIENS HIT',pad(game.aliensHit)+' / '+pad(game.totalAliens),'SHIELDS',''+game.hp+' / '+RULES.hp];
  return [s==='win'?'LINE HELD':s==='lose'?'BREACHED':'ALIEN BLAST','UFOs HIT',pad(game.hit)+' / 20','ESCAPED',pad(game.escaped)];
}
function refresh(){
  const [phase,label,meter,label2,value]=statusValues();
  const score=String(game.score).padStart(5,'0');
  const sub=bannerTime>0?banner.textContent:game.stage==='win'||game.stage==='lose'?'TRIGGER TO PLAY AGAIN':game.stage==='convoy'?'HOLD FIRE':game.stage==='ground'?'MINT 1 · BLUE 2 · RED 3 HITS':'TRIGGER TO FIRE';
  const key=[phase,label,meter,label2,value,score,sub,inXR].join('|');
  if(key===lastHud)return;lastHud=key;
  $('phase').textContent=phase;$('score').textContent=score;$('meter-label').textContent=label;$('meter').textContent=meter;$('extra-label').textContent=label2;$('extra').textContent=value;
  if(!inXR)return;
  const x=xrTexture.getContext();x.clearRect(0,0,768,256);x.fillStyle='#0b2029ee';x.fillRect(0,0,768,256);x.strokeStyle='#72f5d6';x.lineWidth=5;x.strokeRect(6,6,756,244);
  for(const [str,y,size,col] of [[phase,60,43,'#83f8d9'],['SCORE '+score+'   '+label+' '+meter,117,28,'#effcf5'],[label2+' '+value,161,28,'#effcf5'],[sub,220,23,'#ffc88a']]){
    x.font='bold '+size+'px monospace';x.fillStyle=col;x.fillText(str,30,y,715);
  }
  xrTexture.update();
}
function step(dt,time){
  if(game.stage==='idle'&&previewShip){previewShip.rotation.y=time*.41;previewShip.rotation.z=-.14;previewShip.position.y=10.2+Math.sin(time*1.8)*.23;}
  game.update(dt);events();
  for(const e of game.entities.values()){const v=visuals.get(e.id);if(v)setPose(v,e);}
  updateWrecks(dt);updateEffects(dt);
  if(bannerTime>0){bannerTime-=dt;if(bannerTime<=0)banner.hidden=true;}
  if(flashTime>0){flashTime-=dt;if(flashTime<=0)cursor.classList.remove('fire');}
  if(inXR)updateBeams();
  refresh();
}
function pickable(m){return m.metadata?.target!==undefined;}
function fireAt(x,y){
  const hit=scene.pick(x,y,pickable,false,camera);
  shot(hit?.pickedMesh?.metadata.target);
}
start.addEventListener('click',startRound);
$('audio').addEventListener('click',()=>{
  muted=!muted; $('audio').textContent=muted?'Sound off':'Sound on';$('audio').setAttribute('aria-pressed',String(!muted));if(!muted)resumeAudio();
});
field.addEventListener('pointermove',e=>{
  if(inXR||!cabinet.classList.contains('live')||e.pointerType==='touch')return;
  cabinet.classList.add('aiming');cursor.style.left=e.clientX+'px';cursor.style.top=e.clientY+'px';
});
field.addEventListener('pointerleave',()=>cabinet.classList.remove('aiming'));
field.addEventListener('pointerdown',e=>{
  if(inXR||!cabinet.classList.contains('live')||e.button!==0)return;
  const box=field.getBoundingClientRect();
  fireAt(e.clientX-box.left,e.clientY-box.top);
});
field.addEventListener('keydown',e=>{if(!inXR&&(e.code==='Space'||e.code==='Enter')){e.preventDefault();fireAt(field.clientWidth/2,field.clientHeight/2);}});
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
      session.addEventListener('selectstart',e=>{
        if(!inXR)return;
        const control=[...beams.keys()].find(c=>c.inputSource===e.inputSource);
        if(!control)return;
        const {ray}=beams.get(control);
        control.getWorldPointerRayToRef(ray);ray.length=140;
        const hit=scene.pickWithRay(ray,pickable);
        shot(hit?.pickedMesh?.metadata.target);
      });
    });
    xr.baseExperience.onStateChangedObservable.add(state=>{
      inXR=state===WebXRState.IN_XR;
      xrPanel.setEnabled(inXR);for(const b of beams.values())b.beam.setEnabled(inXR);
      if(inXR){if(game.stage==='idle')startRound();cabinet.classList.remove('aiming');}
      lastHud='';refresh();
    });
    vr.hidden=false;
  }catch(err){console.warn('VR preparation unavailable:',err);}
}
vr.addEventListener('click',async()=>{
  if(!xr||loadingXR)return;
  resumeAudio();loadingXR=true;vr.disabled=true;
  try{await xr.baseExperience.enterXRAsync('immersive-vr','local-floor');}
  catch(err){console.warn('VR did not start:',err);notices('VR COULDN’T START · TRY AGAIN',2.8);}
  finally{loadingXR=false;vr.disabled=false;}
});
function bindController(controller){
  const ray=new Ray(Vector3.Zero(),Vector3.Forward(),140);
  const beam=CreateLines('Controller aim',{points:[Vector3.Zero(),Vector3.One()],updatable:true},scene);
  beam.color=C('#91ffe7');beam.isPickable=false;
  const endpoint=Vector3.Zero(), muzzle=Vector3.Zero(), points=[muzzle,endpoint];
  beams.set(controller,{ray,beam,endpoint,muzzle,points});beam.setEnabled(inXR);
}
function updateBeams(){
  for(const [controller,b] of beams){
    controller.getWorldPointerRayToRef(b.ray);
    b.muzzle.copyFrom(b.ray.origin);b.endpoint.copyFrom(b.ray.direction).scaleInPlace(22).addInPlace(b.muzzle);
    CreateLines('Controller aim',{points:b.points,instance:b.beam});
  }
}
try{init();}
catch(e){console.error(e);$('intro').textContent='This device couldn’t start the 3D scene. Try a browser with WebGL enabled.';start.textContent='3D unavailable';}
