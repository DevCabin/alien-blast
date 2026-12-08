export const RULES = Object.freeze({pairs:10, perPair:2, convoy:10, hp:3, pairGap:.65, convoyGap:.60, convoyFlight:2.15, grace:1.25, maxStep:.05});
export const FINAL_LEVEL=25;
export const BOSS=Object.freeze({armor:16,arrivalDelay:1.1,life:15,score:1500,scale:3.4});
export const SHIPS = RULES.pairs * RULES.perPair;
export const LOADOUTS=Object.freeze({first:Object.freeze(['grenade','machineGun']),ice:Object.freeze(['iceGrenade','iceCloud']),second:Object.freeze(['laser','bazooka']),third:Object.freeze(['seeker','shotgun'])});
export const LABELS=Object.freeze({grenade:'Grenades',machineGun:'Machine gun',laser:'Laser',bazooka:'Bazooka',iceGrenade:'Ice Grenade',iceCloud:'Ice Cloud',seeker:'Homing missile',shotgun:'Shotgun'});
export const SPECIALS=Object.freeze({grenade:Object.freeze({ammo:3,damage:2,radius:4.2}),laser:Object.freeze({ammo:1}),iceGrenade:Object.freeze({ammo:1,utility:true,radius:4.6,slowFor:2.2,rate:.32}),iceCloud:Object.freeze({ammo:1,utility:true,slowFor:1.6,rate:.30}),bazooka:Object.freeze({ammo:1,direct:5,splash:3,radius:3.8}),seeker:Object.freeze({ammo:1}),shotgun:Object.freeze({ammo:1,direct:5,splash:3,radius:3.8})});
export function levelRules(level){
  const extra=Math.max(0,level-2);
  return {pairs:RULES.pairs+extra,ships:SHIPS+extra*RULES.perPair,convoy:RULES.convoy+extra*2};
}
const ARMOR_PATTERN = Object.freeze([1,1,2,1,2,3,1,2,1,3]);
const TAU = Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
export function shipPose(ship) {
  const t=Math.min(1,ship.age/ship.life), dir=ship.side;
  return {x:dir*(mix(ship.nearX,ship.farX,t) + Math.sin(t*Math.PI)*ship.curve),
          y:mix(ship.nearY,ship.farY,t)+Math.sin(t*Math.PI)*ship.arc,
          z:mix(ship.nearZ,ship.farZ,t)};
}

// Each pair gets one formation; banking and hit volumes still follow shipPose.
const SKY_CYCLE=Object.freeze(['split','highLow','parallel','split','parallel','highLow']);
export function skyFlightPair(level,pair){
  const warmup=level===1?2:1, offset=Math.max(0,level-1)%SKY_CYCLE.length;
  const pattern=pair<=warmup?'parallel':SKY_CYCLE[(pair-warmup-1+offset)%SKY_CYCLE.length];
  const pace=Math.max(2.28,3.65-(pair-1)*.14);
  // Alternate which ship leads so the faster target isn't always on one side.
  const leadSide=(pair+level)%2===0?-1:1;
  const drift=(pair-1)%3;
  return [-1,1].map(side=>{
    const lead=side===leadSide;
    const ship={type:'ufo',pattern,side,lead,life:pace+(lead?0:.10),
      nearX:1.55+drift*.13,farX:9.7+drift*.72,nearY:9.4+(side>0?.35:0),
      farY:4.0,nearZ:15.4,farZ:98,curve:.55,arc:2.55};
    if(pattern==='split'){
      // Start close; break outward as they retreat. The leading saucer
      // leaves sooner, but both keep the earlier minimum shooting window.
      Object.assign(ship,{life:Math.max(2.46,pace)+(lead?-.18:.10),
        nearX:1.65,farX:(lead?24.0:19.7)+drift*.65,nearY:9.25+(side>0?.5:0),
        farY:4.25,nearZ:lead?17.5:16.5,curve:-3.2,arc:2.7});
    }else if(pattern==='highLow'){
      const high=lead;
      Object.assign(ship,{life:Math.max(2.43,pace)+(high?-.15:.13),
        nearX:high?2.05:2.38,farX:high?15.6:17.4,nearY:high?12.2:8.15,
        farY:high?10.7:3.9,nearZ:high?18.2:16.5,curve:high?2.0:-.7,arc:high?4.2:1.65});
    }
    return ship;
  });
}

export class Game {
  constructor(){this.level=1;this.owned=[];this.lastPick=0;this.reset();}
  reset(){
    this.stage='idle'; this.score=0; this.shots=0;this.shotHits=0;this.pendingShots=new Map(); this.hit=0; this.escaped=0; this.pair=0;
    this.convoySent=0; this.formationsSent=0; this.totalAliens=0; this.aliensSent=0; this.aliensHit=0;
    this.bossArrival=null;this.bossId=null;
    this.hp=RULES.hp; this.entities=new Map(); this.events=[]; this.id=0; this.wait=0;
    this.ammo=Object.fromEntries(Object.entries(SPECIALS).map(([kind,rule])=>[kind,this.has(kind)?rule.ammo:0]));
  }
  get accuracy(){return this.shots?Math.round(100*this.shotHits/this.shots):null;}
  get limits(){return levelRules(this.level);}
  get machineGun(){return this.has('machineGun')&&this.stage==='sky';}
  has(choice){return this.owned.includes(choice);}
  get boss(){return this.entities.get(this.bossId)??null;}
  get beaten(){return this.stage==='win'&&this.level===FINAL_LEVEL;}
  get upgradeOffer(){
    if(this.beaten||this.stage!=='win'||(this.level!==3&&this.level%5!==0)||this.lastPick===this.level)return null;
    const available=[...LOADOUTS.first,...(this.level>=5?LOADOUTS.ice:[]),...(this.level>=10?LOADOUTS.second:[]),...(this.level>=15?LOADOUTS.third:[])].filter(choice=>!this.has(choice));
    return available.length?available:null;
  }
  chooseUpgrade(choice){
    if(!this.upgradeOffer?.includes(choice))return false;
    this.owned.push(choice);this.lastPick=this.level;
    return true;
  }
  checkpoint(){
    return {level:this.level,owned:[...this.owned],lastPick:this.lastPick,won:this.stage==='win',
      hit:this.hit,escaped:this.escaped,totalAliens:this.totalAliens,score:this.score,hp:this.hp,shots:this.shots,shotHits:this.shotHits};
  }
  restore(data){
    if(!data||!Number.isSafeInteger(data.level)||data.level<1||data.level>FINAL_LEVEL||!Array.isArray(data.owned))return false;
    const choices=[...(data.level>=3?LOADOUTS.first:[]),...(data.level>=5?LOADOUTS.ice:[]),...(data.level>=10?LOADOUTS.second:[]),...(data.level>=15?LOADOUTS.third:[])];
    if(data.owned.some(x=>!choices.includes(x)))return false;
    this.level=data.level;this.owned=[...new Set(data.owned)];
    this.lastPick=Number.isSafeInteger(data.lastPick)&&data.lastPick>=0&&data.lastPick<=this.level?data.lastPick:0;
    this.reset();
    if(data.won===true){
      this.stage='win';
      for(const key of ['hit','escaped','totalAliens','score','hp','shots','shotHits'])if(Number.isSafeInteger(data[key])&&data[key]>=0)this[key]=data[key];
      this.shotHits=Math.min(this.shotHits,this.shots);
    }
    return true;
  }
  start(){
    if(!['idle','win','lose'].includes(this.stage)||this.upgradeOffer)return false;
    if(this.beaten){this.level=1;this.owned=[];this.lastPick=0;}
    else if(this.stage==='win')this.level++;
    this.reset(); this.stage='sky'; this.wait=.9; this.emit('stage'); return true;
  }
  spend(kind){
    if(!Object.hasOwn(SPECIALS,kind)||!this.ammo[kind]||this.stage!==(['laser','seeker','iceCloud'].includes(kind)?'sky':'ground'))return false;
    this.ammo[kind]--;if(!SPECIALS[kind].utility)this.shots++;
    this.pendingShots.set(kind,(this.pendingShots.get(kind)??0)+1);return true;
  }
  settleShot(kind,hit){
    const count=this.pendingShots.get(kind)??0;
    if(!count)return false;
    if(count===1)this.pendingShots.delete(kind);else this.pendingShots.set(kind,count-1);
    if(hit&&!SPECIALS[kind]?.utility)this.shotHits++;
    return true;
  }
  laser(ids){
    if(!this.spend('laser'))return false;
    let hit=false;
    for(const id of new Set(ids)){const e=this.entities.get(id);if(e?.type==='ufo'){this.damageTarget(e,1);hit=true;}}
    this.settleShot('laser',hit);
    return true;
  }
  finishSeeker(id){
    if(this.stage!=='sky')return false;
    const e=this.entities.get(id),hit=e?.type==='ufo';
    if(!this.settleShot('seeker',hit)||!hit)return false;
    return this.damageTarget(e,1);
  }
  chill(entity,rule){
    entity.slowLeft=Math.max(entity.slowLeft??0,rule.slowFor);
    entity.slowRate=Math.min(entity.slowRate??1,rule.rate);
    this.emit('chill',{id:entity.id});
  }
  iceCloud(){
    const pair=[...this.entities.values()].filter(e=>e.type==='ufo');
    if(!pair.length||!this.spend('iceCloud'))return 0;
    const pose={x:0,y:0,z:0};
    for(const e of pair){
      this.chill(e,SPECIALS.iceCloud);
      for(const key of ['x','y','z'])pose[key]+=e.pose[key]/pair.length;
    }
    this.settleShot('iceCloud',false);
    this.emit('frost',{kind:'iceCloud',pose});
    return pair.length;
  }
  iceGround(pose){
    if(this.stage!=='ground'||!Number.isFinite(pose?.x)||!Number.isFinite(pose?.z)||!this.settleShot('iceGrenade',false))return 0;
    const rule=SPECIALS.iceGrenade;
    let count=0;
    for(const e of this.entities.values())if(e.type==='alien'&&Math.hypot(e.pose.x-pose.x,e.pose.z-pose.z)<=rule.radius){
      this.chill(e,rule);count++;
    }
    this.emit('frost',{kind:'iceGrenade',pose});return count;
  }
  blast(kind,point,directId){
    const rule=Object.hasOwn(SPECIALS,kind)?SPECIALS[kind]:null;
    if(this.stage!=='ground'||!rule?.radius||rule.utility||!Number.isFinite(point?.x)||!Number.isFinite(point?.z)||!this.pendingShots.get(kind))return 0;
    let hits=0;
    for(const e of this.entities.values()){
      if(e.type!=='alien')continue;
      const isDirect=kind!=='grenade'&&e.id===directId;
      if(!isDirect&&Math.hypot(e.pose.x-point.x,e.pose.z-point.z)>rule.radius)continue;
      this.damageTarget(e,kind==='grenade'?rule.damage:isDirect?rule.direct:rule.splash);hits++;
    }
    this.settleShot(kind,hits>0);
    return hits;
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
    this.shots++;this.emit('shot');
    const e=this.entities.get(id);
    if(!e||e.type==='convoy'||(this.stage==='sky'&&e.type!=='ufo')||(this.stage==='ground'&&e.type!=='alien'))return false;
    this.shotHits++;return this.damageTarget(e,1);
  }
  damageTarget(e,amount){
    if(e.type==='alien'&&(e.armorRemaining-=amount)>0){
      this.emit('armor',{id:e.id,remaining:e.armorRemaining,pose:{...e.pose}});
      return true;
    }
    if(e.boss)this.score+=BOSS.score;
    else if(e.type==='ufo'){this.hit++;this.score+=100;}else{this.aliensHit++;this.score+=50;}
    this.emit('hit',{id:e.id,kind:e.boss?'boss':e.type,hitNumber:e.type==='ufo'?this.hit:undefined,pose:{...e.pose}});
    this.remove(e);
    if(e.boss)this.finish('win');
    else if(this.stage==='ground')this.resolveGround(0);
    return true;
  }
  finish(result){this.stage=result;this.emit('stage');}
  skyPair(){
    this.pair++;
    const ships=skyFlightPair(this.level,this.pair);
    for(const ship of ships)this.add(ship);
    this.wait=RULES.pairGap;this.emit('pair',{pattern:ships[0].pattern});
  }
  convoyFormation(){
    // Later levels carry more ships per formation, not more idle seconds.
    const size=Math.min(12,4+Math.floor(this.level/3));
    const count=Math.min(size,this.limits.convoy-this.convoySent);
    const group=this.formationsSent++, offset=group%2?2.0:-2.0;
    for(let i=0;i<count;i++){
      const slot=i-(count-1)/2;
      const wing=Math.abs(slot);
      const side=slot+offset*.16<0?-1:1;
      this.add({type:'convoy',side,life:RULES.convoyFlight+wing*.045,
        nearX:side*(slot*1.72+offset),farX:side*(slot*3.5+offset*1.35),
        nearY:11.4+(group%3)*.8-wing*.34,farY:5.4+(group%3)*.45+wing*.30,
        nearZ:17+wing*2.2,farZ:105+wing,curve:.6,arc:3.0+group%2});
      this.convoySent++;
    }
    this.wait=RULES.convoyGap;
  }
  alienPose(e){
    if(e.boss){
      const t=Math.min(1,e.age/e.life);
      return {x:Math.sin(t*Math.PI*3)*3.2*(1-t),y:2.94+Math.abs(Math.sin(e.age*4.1))*.20,z:mix(40,5.8,t)};
    }
    const t=Math.min(1,e.age/e.life), remaining=1-(e.scout?Math.pow(t,1.16):t);
    return {x:e.lane*remaining+Math.sin(e.age*3.2+e.phase)*.48*remaining,y:.84+Math.abs(Math.sin(e.age*(e.scout?13.5:8.8)+e.phase))*.13,z:1.8+(e.depth-1.8)*remaining};
  }
  alien(){
    const i=this.aliensSent++;
    const lane=[-9,8,-4,5,0,-12,12,-6,6,-2,2][i%11];
    const depth=30+(i%5)*4;
    const armor=this.level>10&&i%9===7?5:ARMOR_PATTERN[i%ARMOR_PATTERN.length];
    const scout=armor===1;
    this.add({type:'alien',lane,depth,scout,armor,armorRemaining:armor,life:scout?4.35+(i%5)*.16:5.4+(i%5)*.48,phase:(i*.618%1)*TAU});
    this.wait=i<7?.49:.36;
  }
  resolveGround(dt){
    if(this.aliensSent!==this.totalAliens||this.entities.size)return;
    if(this.level!==FINAL_LEVEL){this.finish('win');return;}
    if(this.bossId!==null)return;
    if(this.bossArrival===null){
      this.bossArrival=BOSS.arrivalDelay;
      this.emit('bossIncoming');
      return;
    }
    this.bossArrival-=dt;
    if(this.bossArrival<=1e-8){
      this.bossArrival=null;
      this.bossId=this.add({type:'alien',boss:true,armor:BOSS.armor,armorRemaining:BOSS.armor,life:BOSS.life,phase:0}).id;
      this.emit('bossStart');
    }
  }
  continueGround(){
    if(this.stage!=='airReport')return false;
    this.stage='ground';this.wait=RULES.grace;this.emit('stage');
    return true;
  }
  update(dt){
    if(!(dt>0)||!Number.isFinite(dt)||this.stage==='idle'||this.stage==='airReport'||this.stage==='win'||this.stage==='lose')return;
    // Substeps keep a delayed rendering frame from skipping a spawn or a phase boundary.
    for(let left=dt;left>1e-8;left-=RULES.maxStep){
      this.step(Math.min(left,RULES.maxStep));
      if(this.stage==='win'||this.stage==='lose'||this.stage==='airReport')break;
    }
  }
  step(dt){
    const activeAtStart=this.entities.size>0;
    for(const e of this.entities.values()){
      const chilled=Math.min(dt,e.slowLeft??0);
      e.age+=dt-chilled*(1-(e.slowRate??1));
      if(chilled){e.slowLeft=Math.max(0,e.slowLeft-chilled);if(!e.slowLeft)e.slowRate=1;}
      e.pose=e.type==='alien'?this.alienPose(e):shipPose(e);
      if(e.age<e.life)continue;
      this.remove(e);
      if(e.type==='ufo'){this.escaped++;this.emit('escape');}
      if(e.type==='alien'){
        this.hp=e.boss?0:this.hp-1;this.emit('damage');
        if(!this.hp){this.finish('lose');return;}
      }
    }
    if(this.stage==='sky'){
      if(this.entities.size)return;
      if(!activeAtStart)this.wait-=dt;
      if(this.wait>1e-8)return;
      if(this.pair<this.limits.pairs)this.skyPair();
      else{this.stage='convoy';this.wait=.65;this.emit('stage');}
    }else if(this.stage==='convoy'){
      this.wait-=dt;
      if(this.wait<=1e-8&&this.convoySent<this.limits.convoy)this.convoyFormation();
      if(this.convoySent===this.limits.convoy&&!this.entities.size){
        this.stage='airReport';this.totalAliens=this.limits.convoy+this.escaped;this.emit('stage');
      }
    }else if(this.stage==='ground'){
      this.wait-=dt;
      if(this.wait<=1e-8&&this.aliensSent<this.totalAliens)this.alien();
      // If one or two troopers breached but the line survived, the encounter is still over.
      this.resolveGround(dt);
    }
  }
}
