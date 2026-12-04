export const RULES = Object.freeze({pairs:10, perPair:2, convoy:10, hp:3, pairGap:.65, convoyGap:.50, convoyFlight:2.40, grace:1.25, maxStep:.05});
export const SHIPS = RULES.pairs * RULES.perPair;
const ARMOR_PATTERN = Object.freeze([1,1,2,1,2,3,1,2,1,3]);
const TAU = Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
export function shipPose(ship) {
  const t=Math.min(1,ship.age/ship.life), dir=ship.side;
  return {x:dir*(mix(ship.nearX,ship.farX,t) + Math.sin(t*Math.PI)*ship.curve),
          y:mix(ship.nearY,ship.farY,t)+Math.sin(t*Math.PI)*ship.arc,
          z:mix(ship.nearZ,ship.farZ,t)};
}

export class Game {
  constructor(){this.reset();}
  reset(){
    this.stage='idle'; this.score=0; this.hit=0; this.escaped=0; this.pair=0;
    this.convoySent=0; this.totalAliens=0; this.aliensSent=0; this.aliensHit=0;
    this.hp=RULES.hp; this.entities=new Map(); this.events=[]; this.id=0; this.wait=0;
  }
  start(){
    if(!['idle','win','lose'].includes(this.stage))return false;
    this.reset(); this.stage='sky'; this.wait=.9; this.emit('stage'); return true;
  }
  emit(type,data={}){this.events.push({type,...data});}
  drain(){return this.events.splice(0);}
  add(entity){
    const e={age:0,id:++this.id,...entity};
    e.pose=e.type==='alien'?this.alienPose(e):shipPose(e);
    this.entities.set(e.id,e); this.emit('spawn',{entity:e});
    return e;
  }
  remove(e){this.entities.delete(e.id); this.emit('remove',{id:e.id});}
  fire(id){
    if(this.stage!=='sky'&&this.stage!=='ground')return false;
    this.emit('shot');
    const e=this.entities.get(id);
    if(!e||e.type==='convoy'||(this.stage==='sky'&&e.type!=='ufo')||(this.stage==='ground'&&e.type!=='alien'))return false;
    if(e.type==='alien'&&--e.armorRemaining>0){
      this.emit('armor',{id:e.id,remaining:e.armorRemaining,pose:{...e.pose}});
      return true;
    }
    if(e.type==='ufo'){this.hit++;this.score+=100;}else{this.aliensHit++;this.score+=50;}
    this.emit('hit',{id:e.id,kind:e.type,hitNumber:e.type==='ufo'?this.hit:undefined,pose:{...e.pose}});
    this.remove(e);
    if(this.stage==='ground'&&this.aliensHit===this.totalAliens)this.finish('win');
    return true;
  }
  finish(result){this.stage=result;this.emit('stage');}
  skyPair(){
    this.pair++;
    const variant=(this.pair-1)%5;
    for(const side of [-1,1]){
      const odd=side===1;
      this.add({type:'ufo',side,life:Math.max(2.28,3.65-(this.pair-1)*.14+(odd?.12:0)),
        nearX:1.35+variant*.27+(odd?.30:0), farX:11+variant*2.8+(odd?5:0),
        nearY:9.1+(odd?1.6:0)+(variant%3)*.45, farY:3.4+(odd?1.65:0), nearZ:12+(odd?4:0),farZ:98,
        curve:(variant%2?-2.7:3.1),arc:2.8+variant*.47});
    }
    this.wait=RULES.pairGap; this.emit('pair');
  }
  convoyShip(){
    const i=this.convoySent++; const side=i%2?1:-1;
    this.add({type:'convoy',side,life:RULES.convoyFlight,nearX:1.8+(i%3)*1.0,farX:8+(i%4)*3,
      nearY:11.5+(i%3)*1.05,farY:5.2+(i%2),nearZ:16,farZ:100,curve:3.4,arc:4.4});
    this.wait=RULES.convoyGap;
  }
  alienPose(e){
    const remaining=Math.max(0,1-e.age/e.life);
    return {x:e.lane*remaining+Math.sin(e.age*3.2+e.phase)*.48*remaining,y:.84+Math.abs(Math.sin(e.age*8.8+e.phase))*.13,z:1.8+(e.depth-1.8)*remaining};
  }
  alien(){
    const i=this.aliensSent++;
    const lane=[-9,8,-4,5,0,-12,12,-6,6,-2,2][i%11];
    const depth=30+(i%5)*4;
    const armor=ARMOR_PATTERN[i%ARMOR_PATTERN.length];
    this.add({type:'alien',lane,depth,armor,armorRemaining:armor,life:5.4+(i%5)*.48,phase:(i*.618%1)*TAU});
    this.wait=i<7?.49:.36;
  }
  update(dt){
    if(!(dt>0)||!Number.isFinite(dt)||this.stage==='idle'||this.stage==='win'||this.stage==='lose')return;
    // Substeps keep a delayed rendering frame from skipping a spawn or a phase boundary.
    for(let left=dt;left>1e-8;left-=RULES.maxStep){
      this.step(Math.min(left,RULES.maxStep));
      if(this.stage==='win'||this.stage==='lose')break;
    }
  }
  step(dt){
    const activeAtStart=this.entities.size>0;
    for(const e of this.entities.values()){
      e.age+=dt; e.pose=e.type==='alien'?this.alienPose(e):shipPose(e);
      if(e.age<e.life)continue;
      this.remove(e);
      if(e.type==='ufo'){this.escaped++;this.emit('escape');}
      if(e.type==='alien'){
        this.hp--;this.emit('damage');
        if(!this.hp){this.finish('lose');return;}
      }
    }
    if(this.stage==='sky'){
      if(this.entities.size)return;
      if(!activeAtStart)this.wait-=dt;
      if(this.wait>1e-8)return;
      if(this.pair<RULES.pairs)this.skyPair();
      else{this.stage='convoy';this.wait=1.25;this.emit('stage');}
    }else if(this.stage==='convoy'){
      this.wait-=dt;
      if(this.wait<=1e-8&&this.convoySent<RULES.convoy)this.convoyShip();
      if(this.convoySent===RULES.convoy&&!this.entities.size){
        this.stage='ground';this.totalAliens=RULES.convoy+this.escaped;this.wait=RULES.grace;this.emit('stage');
      }
    }else if(this.stage==='ground'){
      this.wait-=dt;
      if(this.wait<=1e-8&&this.aliensSent<this.totalAliens)this.alien();
      // If one or two troopers breached but the line survived, the encounter is still over.
      if(this.aliensSent===this.totalAliens&&!this.entities.size)this.finish('win');
    }
  }
}
