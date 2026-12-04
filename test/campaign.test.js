import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, FINAL_LEVEL, BOSS, levelRules } from '../src/game.js';
import { desktopRightSpecial } from '../src/controls.js';

function wait(g, fn, frame=()=>{}){
  for(let i=0;i<16000&&!fn();i++){
    if(g.stage==='airReport')g.continueGround();
    g.update(.05);frame(g);g.drain();
  }
  assert.ok(fn(),'Timed out at level '+g.level+' in '+g.stage);
}
function finish(g, miss=()=>false){
  wait(g,()=>g.stage==='ground',m=>{
    if(m.stage==='sky')for(const e of m.entities.values())if(e.type==='ufo'&&!miss(e,m))m.fire(e.id);
  });
  const wave = g.totalAliens;
  const armor=new Set();
  wait(g,()=>g.stage==='win',m=>{
    for(const e of m.entities.values()){
      armor.add(e.armor);
      while(m.entities.has(e.id))m.fire(e.id);
    }
  });
  return {wave,armor};
}
function loadAt(level,owned){
  const g=new Game();assert.ok(g.restore({level,owned,lastPick:0,won:false}));assert.ok(g.start());return g;
}

test('sky and convoy stay at 20/10 for levels 1–2, then add 2 each through the finale',()=>{
  for(const [level,air,convoy]of [[1,20,10],[2,20,10],[3,22,12],[5,26,16],[10,36,26],[15,46,36],[25,66,56]]){
    const r=levelRules(level);
    assert.deepEqual([r.ships,r.convoy,r.pairs],[air,convoy,air/2]);
  }
  const x=loadAt(3,[]);
  const report=finish(x,(e,g)=>g.pair===2&&e.side===1);
  assert.equal(x.hit,21);assert.equal(x.escaped,1);assert.equal(report.wave,13);
});

test('all 25 levels can be cleared; shops carry options forward and permit one pick per checkpoint',()=>{
  const g=new Game();
  const picks={3:'grenade',5:'machineGun',10:'bazooka',15:'seeker',20:'shotgun'};
  for(let level=1;level<=FINAL_LEVEL;level++){
    assert.equal(g.start(),true);
    assert.equal(g.level,level);
    const report=finish(g);
    assert.equal(report.wave,levelRules(level).convoy);
    assert.equal(report.armor.has(5),level>=11);
    if(picks[level]){
      assert.ok(g.upgradeOffer.includes(picks[level]));
      if(level===3)assert.deepEqual(g.upgradeOffer,['grenade','machineGun']);
      if(level===5)assert.deepEqual(g.upgradeOffer,['machineGun','iceGrenade','iceCloud']);
      if(level===15)assert.deepEqual(g.upgradeOffer,['iceGrenade','iceCloud','laser','seeker','shotgun']);
      if(level===20)assert.deepEqual(g.upgradeOffer,['iceGrenade','iceCloud','laser','shotgun']);
      assert.equal(g.start(),false);
      assert.equal(g.chooseUpgrade(picks[level]),true);
      assert.equal(g.chooseUpgrade('laser'),false);
    }else assert.equal(g.upgradeOffer,null);
  }
  assert.equal(g.beaten,true);
  assert.ok(g.owned.includes('shotgun'));
  assert.equal(g.start(),true);
  assert.equal(g.level,1);
  assert.deepEqual(g.owned,[]);
  assert.equal(g.beaten,false);
});

test('checkpoint preserves pending shop, chosen gear, and retry level',()=>{
  const g=loadAt(3,[]);finish(g);
  const h=new Game();assert.equal(h.restore(g.checkpoint()),true);
  assert.deepEqual(h.upgradeOffer,['grenade','machineGun']);
  h.chooseUpgrade('grenade');
  const j=new Game();assert.ok(j.restore(h.checkpoint()));assert.ok(j.start());assert.equal(j.level,4);
  assert.equal(j.ammo.grenade,3);
  wait(j,()=>j.stage==='lose');
  assert.ok(j.start());assert.equal(j.level,4);assert.equal(j.ammo.grenade,3);
});

test('grenades deal 2 to all nearby, have 3 charges, and are ground-only',()=>{
  const g=loadAt(4,['grenade']);
  assert.equal(g.spend('grenade'),false);
  wait(g,()=>g.stage==='ground');wait(g,()=>g.entities.size>=3);
  const [a,b,c]=g.entities.values();const xyz={x:0,y:0,z:15};
  a.pose=xyz;b.pose={x:2,y:0,z:15};c.pose={x:8,y:0,z:15};
  a.armorRemaining=5;b.armorRemaining=3;c.armorRemaining=5;
  assert.ok(g.spend('grenade'));assert.equal(g.blast('grenade',xyz),2);
  assert.deepEqual([a.armorRemaining,b.armorRemaining,c.armorRemaining],[3,1,5]);
  assert.ok(g.spend('grenade'));assert.ok(g.spend('grenade'));assert.equal(g.spend('grenade'),false);
});

test('bazooka and shotgun each hit for 5 direct and 3 nearby, only one shot per wave',()=>{
  for(const kind of ['bazooka','shotgun']){
    const g=loadAt(16,[kind]);wait(g,()=>g.stage==='ground');wait(g,()=>g.entities.size>=3);
    const [a,b,c]=g.entities.values(),xyz={x:0,y:0,z:15};
    a.pose=xyz;b.pose={x:2,y:0,z:15};c.pose={x:8,y:0,z:15};
    for(const e of [a,b,c])e.armorRemaining=5;
    assert.ok(g.spend(kind));assert.equal(g.blast(kind,xyz,a.id),2);
    assert.equal(g.entities.has(a.id),false);
    assert.deepEqual([b.armorRemaining,c.armorRemaining],[2,5]);
    assert.equal(g.spend(kind),false);
  }
});

test('laser pierces a pair, homing only travels to a shootable UFO, machine gun stays sky-only',()=>{
  const g=loadAt(16,['laser','seeker','machineGun']);
  assert.ok(g.machineGun);wait(g,()=>g.pair===1);
  const [a,b]=g.entities.values();
  assert.ok(g.laser([a.id,a.id,b.id]));assert.equal(g.hit,2);assert.equal(g.laser([a.id]),false);
  wait(g,()=>g.pair===2);const [c]=g.entities.values();
  assert.ok(g.spend('seeker'));assert.ok(g.finishSeeker(c.id));assert.equal(g.hit,3);
  assert.equal(g.finishSeeker(c.id),false);assert.equal(g.spend('seeker'),false);
  wait(g,()=>g.stage==='convoy'&&g.entities.size>0);
  const [transport]=g.entities.values();assert.equal(g.machineGun,false);assert.equal(g.finishSeeker(transport.id),false);
});

test('accuracy counts attempts and successful shots, never individual splash targets',()=>{
  const g=loadAt(16,['laser','grenade','bazooka']);
  assert.equal(g.accuracy,null);
  g.fire(-1);
  wait(g,()=>g.pair===1);const [ufo]=g.entities.values();
  assert.ok(g.fire(ufo.id));
  wait(g,()=>g.pair===2);
  const ids=[...g.entities.keys()];
  assert.equal(g.laser([...ids,ids[0]]),true);
  assert.deepEqual([g.shots,g.shotHits,g.accuracy],[3,2,67]);
  assert.equal(g.laser(ids),false);assert.equal(g.shots,3);
  wait(g,()=>g.stage==='convoy'&&g.entities.size>0);
  for(const e of g.entities.values())g.fire(e.id);
  assert.equal(g.shots,3);
  wait(g,()=>g.stage==='ground');wait(g,()=>g.entities.size>=3);
  const [a,b,c]=g.entities.values(),q={x:0,y:0,z:20};
  for(const e of [a,b,c]){e.pose=q;e.armorRemaining=5;}
  assert.ok(g.spend('grenade'));
  assert.equal(g.blast('grenade',q),3);
  assert.equal(g.blast('grenade',q),0);
  assert.equal(g.shotHits,3);
  assert.ok(g.fire(a.id)); // Landing on armor counts even without a defeat.
  assert.deepEqual([g.shots,g.shotHits,g.accuracy],[5,4,80]);
  wait(g,()=>g.stage==='lose');
  assert.ok(g.start());assert.deepEqual([g.shotHits,g.shots,g.accuracy],[0,0,null]);
});

test('saved win restores per-level counters; unresolved missiles remain misses',()=>{
  const g=loadAt(16,['seeker']);wait(g,()=>g.pair===1);
  const [target]=g.entities.values();
  assert.ok(g.spend('seeker'));assert.ok(g.fire(target.id));
  assert.equal(g.finishSeeker(target.id),false);
  assert.deepEqual([g.shots,g.shotHits],[2,1]);
  finish(g);
  const next=new Game();assert.ok(next.restore(g.checkpoint()));
  assert.equal(next.shots,g.shots);assert.equal(next.shotHits,g.shotHits);
  assert.equal(next.accuracy,g.accuracy);
  assert.ok(next.start());assert.equal(next.shots,0);
});

test('formation flyovers preserve every transport and ship a late wave in under seven seconds',()=>{
  for(const level of [1,5,10,25]){
    const g=loadAt(level,[]);
    wait(g,()=>g.stage==='convoy',m=>{if(m.stage==='sky')for(const e of m.entities.values())m.fire(e.id);});
    const batches=[];let previous=0,elapsed=0;
    while(g.stage==='convoy'&&elapsed<7){
      g.update(.025);elapsed+=.025;
      if(g.convoySent>previous){batches.push(g.convoySent-previous);previous=g.convoySent;}
      for(const e of g.entities.values())assert.equal(g.fire(e.id),false);
    }
    assert.equal(g.stage,'airReport');
    assert.ok(batches.some(n=>n>=4));
    assert.equal(batches.reduce((a,b)=>a+b,0),levelRules(level).convoy);
    assert.equal(g.totalAliens,levelRules(level).convoy);
  }
});

test('mint scouts are quicker than guards without adding armor or changing the headcount',()=>{
  const g=loadAt(1,[]);wait(g,()=>g.stage==='ground');wait(g,()=>g.entities.size>=3);
  const [first,second,guard]=g.entities.values();
  assert.ok(first.scout&&second.scout&&!guard.scout);
  assert.equal(first.armorRemaining,1);assert.equal(guard.armorRemaining,2);
  assert.ok(first.life<guard.life && second.life<guard.life);
  assert.equal(g.totalAliens,30);
});

test('Ice Cloud slows both active UFOs temporarily and preserves shots, points, and charges before a pair',()=>{
  const g=loadAt(6,['iceCloud']);
  assert.equal(g.iceCloud(),0);assert.equal(g.ammo.iceCloud,1);
  wait(g,()=>g.pair===1);
  const pair=[...g.entities.values()],start=pair.map(e=>e.age);
  assert.equal(g.iceCloud(),2);assert.equal(g.ammo.iceCloud,0);
  assert.equal(g.iceCloud(),0);
  g.update(.5);
  pair.forEach((e,i)=>assert.ok(Math.abs(e.age-start[i]-.15)<1e-8));
  g.update(1.15);
  pair.forEach(e=>assert.ok(!e.slowLeft));
  const ages=pair.map(e=>e.age);g.update(.25);
  pair.forEach((e,i)=>assert.ok(Math.abs(e.age-ages[i]-.25)<1e-8));
  assert.deepEqual([g.shots,g.shotHits,g.score,g.escaped],[0,0,0,0]);
});

test('Ice Grenade slows only nearby ground troops and deals no damage',()=>{
  const g=loadAt(6,['iceGrenade']);assert.equal(g.spend('iceGrenade'),false);
  wait(g,()=>g.stage==='ground');wait(g,()=>g.entities.size>=3);
  const [a,b,c]=g.entities.values(),q={x:0,y:.24,z:20};
  a.pose={...q};b.pose={...q,z:24};c.pose={...q,z:26};
  const armor=[a,b,c].map(e=>e.armorRemaining);
  assert.ok(g.spend('iceGrenade'));assert.equal(g.iceGround(q),2);
  assert.equal(g.iceGround(q),0);assert.equal(g.spend('iceGrenade'),false);
  const ages=[a,b,c].map(e=>e.age);g.update(.5);
  const delta=[a,b,c].map((e,i)=>Math.round((e.age-ages[i])*100));
  assert.deepEqual(delta,[16,16,50]);
  assert.deepEqual([a,b,c].map(e=>e.armorRemaining),armor);
  assert.deepEqual([g.shots,g.shotHits,g.score],[0,0,0]);
});


test('desktop right-click spends ice first, then standard grenades, and stops when empty',()=>{
  for(const [owned,expected] of [
    [[],[]],
    [['grenade'],['grenade','grenade','grenade']],
    [['iceGrenade'],['iceGrenade']],
    [['grenade','iceGrenade'],['iceGrenade','grenade','grenade','grenade']]
  ]){
    const g=loadAt(6,owned);
    const next=()=>desktopRightSpecial(g.stage,g.ammo);
    assert.equal(next(),'seeker');
    wait(g,()=>g.stage==='convoy');
    assert.equal(next(),null);
    wait(g,()=>g.stage==='ground');
    for(const kind of expected){
      assert.equal(next(),kind);
      assert.ok(g.spend(kind));
    }
    assert.equal(next(),null);
    assert.equal(g.shots,expected.filter(kind=>kind==='grenade').length);
  }
});


function reachFinale(owned=[]){
  const g=loadAt(FINAL_LEVEL,owned);
  wait(g,()=>g.stage==='ground',m=>{
    if(m.stage==='sky')for(const e of m.entities.values())m.fire(e.id);
  });
  wait(g,()=>g.bossArrival!==null,m=>{
    for(const e of m.entities.values())while(m.entities.has(e.id))m.fire(e.id);
  });
  assert.equal(g.stage,'ground');
  assert.equal(g.beaten,false);
  assert.equal(g.boss,null);
  assert.equal(g.aliensHit,g.limits.convoy);
  wait(g,()=>Boolean(g.boss));
  assert.equal(g.entities.size,1);
  return g;
}

test('the final boss is mandatory, beatable with basic fire, and scored separately',()=>{
  const g=reachFinale();
  const {id}=g.boss, score=g.score, hits=g.shotHits;
  assert.equal(g.boss.armorRemaining,BOSS.armor);
  for(let i=0;i<BOSS.armor-1;i++){assert.equal(g.fire(id),true);g.update(.48);}
  assert.equal(g.boss.armorRemaining,1);
  assert.equal(g.stage,'ground');
  assert.equal(g.score,score);
  assert.equal(g.fire(id),true);
  assert.equal(g.beaten,true);
  assert.equal(g.boss,null);
  assert.equal(g.aliensHit,g.limits.convoy);
  assert.equal(g.score,score+BOSS.score);
  assert.equal(g.shotHits,hits+BOSS.armor);
  assert.equal(g.fire(id),false);
  const restored=new Game();
  assert.ok(restored.restore(g.checkpoint()));assert.equal(restored.beaten,true);
});

test('the boss takes ground specials and can breach even with full shields',()=>{
  const g=reachFinale(['iceGrenade','bazooka']);
  const boss=g.boss;
  assert.ok(g.spend('iceGrenade'));assert.equal(g.iceGround(boss.pose),1);
  g.update(1);assert.ok(boss.age<.5);
  assert.ok(g.spend('bazooka'));assert.equal(g.blast('bazooka',boss.pose,boss.id),1);
  assert.equal(boss.armorRemaining,BOSS.armor-5);
  assert.equal(g.hp,3);
  wait(g,()=>g.stage==='lose');
  assert.equal(g.hp,0);assert.equal(g.beaten,false);
  assert.ok(g.start());assert.equal(g.level,FINAL_LEVEL);assert.equal(g.boss,null);
});


test('the air report pauses play without counting new shots and resumes the ground wave once',()=>{
  const g=loadAt(1,[]);
  wait(g,()=>g.entities.size===2);
  const id=[...g.entities.keys()][0];
  assert.ok(g.fire(id));assert.equal(g.fire(id),false);
  wait(g,()=>g.stage==='airReport');
  assert.equal(g.totalAliens,29);
  assert.deepEqual([g.shotHits,g.shots,g.accuracy],[1,2,50]);
  g.update(100);
  assert.equal(g.stage,'airReport');assert.equal(g.entities.size,0);
  assert.equal(g.fire(),false);
  assert.deepEqual([g.shotHits,g.shots,g.accuracy],[1,2,50]);
  assert.ok(g.continueGround());assert.equal(g.continueGround(),false);
  g.update(.2);assert.equal(g.entities.size,0);
  wait(g,()=>g.entities.size>0);
  assert.ok(g.fire([...g.entities.keys()][0]));
  assert.deepEqual([g.shotHits,g.shots,g.accuracy],[2,3,67]);
});
