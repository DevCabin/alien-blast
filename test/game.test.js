import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,RULES,SHIPS,FINAL_LEVEL,shipPose,skyFlightPair,levelRules} from '../src/game.js';
function until(g,fn,limit=5000,each=()=>{}){
  for(let i=0;i<limit;i++){if(fn())return;if(g.stage==='airReport')g.continueGround();g.update(.04);each(g);}
  throw Error('Timed out in '+g.stage);
}
function runSky(keep){
  const g=new Game();g.start();
  const spawn=[];
  until(g,()=>g.stage==='convoy',5000,m=>{
    for(const e of m.drain())if(e.type==='spawn')spawn.push(e.entity.type);
    for(const e of m.entities.values())if(e.type==='ufo'&&keep(e))m.fire(e.id);
    assert.ok(m.entities.size<=2);
  });
  assert.equal(spawn.length,20); assert.equal(g.pair,10); assert.equal(g.hit+g.escaped,20); return g;
}
test('20 shootable ships in ten simultaneous pairs',()=>{
  const g=new Game(); g.start(); until(g,()=>g.pair===1);
  assert.equal(g.entities.size,2); const e=[...g.entities.values()][0], z=e.pose.z; g.update(.8);assert.ok(e.pose.z>z);
  const perfect=runSky(()=>true); assert.equal(perfect.hit,SHIPS);
});
test('10 convoy ships cannot be shot and are separate from misses',()=>{
  const g=runSky(e=>e.side<0);
  const seen=new Set();
  until(g,()=>g.stage==='ground',5000,m=>{
    for(const e of m.entities.values()){
      assert.equal(e.type,'convoy');seen.add(e.id);assert.equal(m.fire(e.id),false);
    }
  });
  assert.equal(seen.size,RULES.convoy);assert.equal(g.escaped,10);assert.equal(g.totalAliens,20);
});
test('perfect and fully missed phases produce minimum and maximum ground waves',()=>{
  for(const [keep,n] of [[()=>true,10],[()=>false,30]]){
    const g=runSky(keep);until(g,()=>g.stage==='ground');assert.equal(g.totalAliens,n);
    until(g,()=>g.stage==='win',5000,m=>{for(const e of m.entities.values())m.fire(e.id);});
    assert.equal(g.aliensHit,n);
  }
});
test('three breaches lose; replay resets all counters',()=>{
  const g=runSky(()=>true);until(g,()=>g.stage==='lose');assert.equal(g.hp,0);
  assert.equal(g.start(),true);assert.deepEqual([g.hp,g.pair,g.escaped,g.score,g.entities.size],[3,0,0,0,0]);
});
test('a surviving player can clear the wave despite two breaches',()=>{
  const g=runSky(()=>true); until(g,()=>g.stage==='ground');
  const hold=new Set();
  until(g,()=>g.stage==='win',5000,m=>{
    for(const e of m.entities.values()){
      if(hold.size<2)hold.add(e.id);
      if(!hold.has(e.id))m.fire(e.id);
    }
  });
  assert.equal(g.aliensHit,8);assert.equal(g.hp,1);
});
test('processed targets cannot score twice; each run can only start once',()=>{
  const g=new Game();assert.equal(g.start(),true);assert.equal(g.start(),false);
  until(g,()=>g.pair===1);const id=[...g.entities.keys()][0];
  assert.equal(g.fire(id),true);assert.equal(g.fire(id),false);assert.equal(g.score,100);
});

test('trooper armor takes 1–3 hits, emits feedback, and scores once on defeat',()=>{
  const g=runSky(()=>true);until(g,()=>g.stage==='ground');
  const tiers=[];
  until(g,()=>tiers.length===10,5000,m=>{
    for(const e of m.entities.values()){
      assert.equal(e.armorRemaining,e.armor);
      const initialScore=m.score;
      tiers.push(e.armor);
      for(let n=e.armor;n>1;n--){
        assert.equal(m.fire(e.id),true);
        assert.equal(e.armorRemaining,n-1);
        assert.equal(m.score,initialScore);
        assert.equal(m.entities.has(e.id),true);
        assert.ok(m.drain().some(event=>event.type==='armor'&&event.id===e.id&&event.remaining===n-1));
      }
      assert.equal(m.fire(e.id),true);
      assert.equal(m.score,initialScore+50);
      assert.equal(m.entities.has(e.id),false);
    }
  });
  assert.deepEqual(tiers,[1,1,2,1,2,3,1,2,1,3]);
  assert.equal(g.stage,'win');
});

test('UFO hit events include visual identity without leaving game entities',()=>{
  const g=new Game();g.start();until(g,()=>g.pair===1);g.drain();
  const ids=[...g.entities.keys()];
  for(const id of ids)assert.equal(g.fire(id),true);
  const hits=g.drain().filter(e=>e.type==='hit');
  assert.deepEqual(hits.map(e=>[e.id,e.hitNumber]),ids.map((id,i)=>[id,i+1]));
  assert.ok(hits.every(e=>Number.isFinite(e.pose.y)));
  assert.equal(g.entities.size,0);assert.equal(g.escaped,0);
  until(g,()=>g.pair===2);assert.equal(g.entities.size,2);
});

test('the tutorial starts parallel before split and high-low pairs, and leads alternate sides',()=>{
  const gets=(level,pair)=>skyFlightPair(level,pair);
  assert.deepEqual([1,2,3,4].map(pair=>gets(1,pair)[0].pattern),['parallel','parallel','split','highLow']);
  const [leftSplit,rightSplit]=gets(1,3);
  assert.ok(leftSplit.lead&&leftSplit.life<rightSplit.life);
  assert.ok(leftSplit.farX+rightSplit.farX>2.1*gets(1,2)[0].farX);
  const [leftLow,rightHigh]=gets(1,4);
  assert.ok(rightHigh.lead&&rightHigh.life<leftLow.life);
  assert.ok(rightHigh.nearY-leftLow.nearY>3.5);
  assert.ok(rightHigh.farY-leftLow.farY>6);
  assert.notDeepEqual([2,3,4].map(p=>gets(2,p)[0].pattern),[2,3,4].map(p=>gets(6,p)[0].pattern));
});
test('all formations retreat inside a conservative forward sightline and keep readable lifetimes',()=>{
  for(let level=1;level<=FINAL_LEVEL;level++)for(let p=1;p<=levelRules(level).pairs;p++){
    const ships=skyFlightPair(level,p);
    assert.deepEqual(ships,skyFlightPair(level,p));
    assert.equal(ships.length,2);
    assert.deepEqual(ships.map(s=>s.side),[-1,1]);
    for(const ship of ships){
      assert.ok(ship.life>=2.27&&ship.life<=3.8);
      let past=0;
      for(let j=0;j<=20;j++){
        const pose=shipPose({...ship,age:j*ship.life/20});
        assert.ok(pose.z>past);past=pose.z;
        // Relative to the desktop camera at z=-7, y=1.75.
        assert.ok(Math.abs(pose.x)/(pose.z+7)<.27);
        assert.ok((pose.y-1.75)/(pose.z+7)<.49);
        assert.ok(pose.y>3);
      }
    }
  }
});
test('an early lead escaping never overlaps a new pair or double-counts a ground attacker',()=>{
  const g=new Game();g.start();until(g,()=>g.pair===3,5000,m=>{
    if(m.pair<3)for(const e of m.entities.values())m.fire(e.id);
  });
  const [lead,wing]=[...g.entities.values()].sort((a,b)=>a.life-b.life);
  until(g,()=>!g.entities.has(lead.id));
  assert.equal(g.pair,3);
  assert.equal(g.escaped,1);
  assert.equal(g.entities.size,1);
  assert.equal(g.fire(wing.id),true);
  until(g,()=>g.stage==='convoy',5000,m=>{for(const e of m.entities.values())if(e.type==='ufo')m.fire(e.id);});
  until(g,()=>g.stage==='airReport');
  assert.equal(g.escaped,1);
  assert.equal(g.hit,SHIPS-1);
  assert.equal(g.totalAliens,RULES.convoy+1);
});
