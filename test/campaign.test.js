import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, FINAL_LEVEL, levelRules } from '../src/game.js';

function wait(g, fn, frame=()=>{}){
  for(let i=0;i<16000&&!fn();i++){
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
      if(level===5)assert.deepEqual(g.upgradeOffer,['machineGun']);
      if(level===15)assert.deepEqual(g.upgradeOffer,['laser','seeker','shotgun']);
      if(level===20)assert.deepEqual(g.upgradeOffer,['laser','shotgun']);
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
