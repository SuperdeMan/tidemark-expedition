import { caption } from './displayNames';
import { getHoldTrackingKey, isPhysicalKeyDown, type ResolvedCastInputSource } from './input';
import {profession} from './professions';
import {moveNote} from './skillTips';
import type {PlayableJobId} from './progression';
import {formById} from './skillForms';
import type {RawInputState, SkillDefinition, SkillHitEvent, WeaponSubType, Facing, Vec3} from './types';
import {isStudioTimeline} from './hitboxStudio';
import {isSkillDelegatedToPrimitives} from './skillPrimitives';
import {GAUNTLET} from './giantGauntlet';
import {clamp,WALKABLE_Y_MIN,WALKABLE_Y_MAX} from './physics';

const keys=(value:string)=>new Set(value.split(/\s+/));
// Reviewed groups from the local v12 ledger. Never infer behaviour from a tooltip.
const holds=keys('wm_draw_sword el_awakening2_sixth_element nen_master_t st_awakening2_empress_fist avenger_r mk_awakening_big_bang_punch alt_breakline alt_dunes alt_petalfall alt_toll alt_wheelstep avenger_h avenger_z battle_mage_h battle_mage_q battle_mage_s battle_mage_w battle_mage_z brawler_h crusader_d crusader_z dk_d ek_a el_arctic_burst el_black_hole el_halloween_buster el_lantern_firebomb el_lightning_strike el_sky_assault el_void exorcist_a exorcist_e exorcist_q exorcist_z grappler_q kun_z launcher_a launcher_f launcher_h launcher_w mk_giant_weapon_launcher nen_master_a nv_ghost_slash rog_z sm_w soul_bender_a soul_bender_q summoner_z vag_h witch_h witch_q witch_z wm_charge_crash');
const steering=keys('wm_illusion_sword_dance bz_awakening2_blood_rive rg_awakening2_seventh_flow spitfire_t vag_t ek_r el_awakening_astral_storm grappler_r launcher_r rg_awakening_scud_genocide spt_true_awakening alt_bluecoal alt_breakline alt_petalfall alt_shadebreak alt_thunderheel alt_wheelstep avenger_e avenger_h battle_mage_d battle_mage_s battle_mage_z brawler_e brawler_f bz_blood_sword bz_outrage_break crusader_e ds_e ds_w ek_f ek_w el_basic_missile el_flame_strike el_lightning_strike el_sky_assault exorcist_e exorcist_h exorcist_q grappler_e grappler_f grappler_q grappler_s grappler_w kun_d kun_s launcher_a launcher_q launcher_w mk_hurricane_roll rg_moving_shot rg_multi_headshot rg_triple_tap rog_f sm_a sm_w soul_bender_q soul_bender_s spitfire_a spitfire_d spitfire_e spitfire_s st_beat_drive st_crushing_fist st_iron_shoulder summoner_z vag_e vag_h vag_q van_d van_f van_s van_w witch_a witch_f witch_h witch_q witch_z wm_meteor_fall wm_raging_dragon');
const repeats=keys('wm_draw_sword wm_illusion_sword_dance avenger_t kun_t wm_awakening2_myriad_swords asura_r brawler_r bz_extreme_overkill grappler_r nen_master_r witch_r alt_undertow alt_violetmist avenger_d avenger_e brawler_d bz_gore_cross dk_z ds_f el_arctic_burst el_black_hole exorcist_w grappler_s grappler_w kun_d kun_h launcher_a mk_gatling_punch mk_hurricane_roll mk_instant_punch mk_smasher nen_master_d nen_master_f nv_ghost_slash rg_wild_shot rog_a rog_h sm_s soul_bender_a soul_bender_d soul_bender_w spitfire_w summoner_a vag_z witch_s wm_raging_dragon');
const pulls=keys('ek_t el_awakening2_sixth_element grappler_t launcher_t rog_t st_awakening2_empress_fist summoner_t witch_t grappler_r mnk_true_awakening witch_r wm_storm_tempest alt_converge alt_redscale alt_toll alt_undertow alt_wellhook avenger_e battle_mage_d battle_mage_e battle_mage_w brawler_d brawler_f bz_bloody_twister crusader_d ds_d ds_h ek_q el_black_hole el_lightning_strike exorcist_e exorcist_q grappler_e kun_d kun_s launcher_e launcher_w mk_gatling_punch mk_hurricane_roll nen_master_q rog_e rog_f rog_w sm_e sm_f st_beat_drive st_rising_dragon summoner_e vag_s witch_d witch_f witch_q witch_s');
const patterns:Record<string,readonly number[]>={
  bz_mountain_wheel:[0,9],nv_mountain_wheel:[0,9],rog_s:[0,5,14],
  launcher_a:[0,4,8,12,16,20,24,28],brawler_w:[0,6,11,16,22,29,37],battle_mage_h:[0,4,8,12,16,21,27,34],
  witch_q:[0,5,10,15,20,25,31],witch_e:[0,8,16,24,32],witch_f:[0,6,12,18],
  exorcist_e:[0,9,18,29],exorcist_h:[0,6,12,18,24],avenger_d:[0,14],avenger_h:[0,5,10,15,20,25],
  rog_f:[0,4,8,12,16,20],rog_w:[0,4,9,13,18],rog_d:[0,6],rog_h:[0,5,10,15],
  sm_h:[0,5,10],sm_w:[0,6,12,18,27],vag_w:[0,5,10,15,20,27],vag_q:[0,6,12],
  ds_w:[0,10,17],dk_q:[0,4,8,12,16,24],dk_f:[0,8,16,24],van_q:[0,5,10,15,22],
  van_w:[0,7,14,21],kun_d:[0,5,10,15,20],kun_w:[0,6,12,18,24,31],spitfire_h:[0,10,20,30],
  brawler_h:[0,6,12,19],battle_mage_w:[0,10,17],exorcist_d:[0,7,14],nen_master_e:[0,8,17],
  dk_a:[0,7,14],dk_h:[0,8],ds_f:[0,6,12],ek_f:[0,8],spitfire_f:[0,5],
  rog_q:[0,6,14],rog_e:[0,8],sm_e:[0,10],vag_a:[0,7],vag_s:[0,8],van_e:[0,13],
};
// Do not turn passive, single launch, throw, follow-up or summon references
// into a flurry just because the upstream description mentions multiple hits.
export function splitBeats(skill:SkillDefinition,offsets:readonly number[],recovery=9):SkillDefinition {
  const {timeline}=skill,first=timeline.hits[0];
  if(timeline.hits.length!==1||!first||isStudioTimeline(skill))return skill;
  const start=first.activeTicks[0];
  const split=(amount:number,i:number)=>Math.round(amount*(i+1)/offsets.length)-Math.round(amount*i/offsets.length);
  const hits=offsets.map((offset,i):SkillHitEvent=>{
    const last=i===offsets.length-1;
    return {...first,activeTicks:[start+offset,start+offset+(last?3:2)],
      percentValue:split(first.percentValue,i),fixedValue:split(first.fixedValue,i),
      basePoiseDamage:split(first.basePoiseDamage,i),
      hitstopMult:last?first.hitstopMult:Math.min(first.hitstopMult,.25),
      statusInflict:last?first.statusInflict:null,
      launch:last?first.launch:{x:0,y:0,z:0}};
  });
  const totalTicks=Math.max(timeline.totalTicks,hits.at(-1)!.activeTicks[1]+recovery);
  return {...skill,timeline:{...timeline,hits,totalTicks,
    dashVelocityX:timeline.dashVelocityX*timeline.totalTicks/totalTicks}};
}
export function skillRhythm(skill:SkillDefinition, weaponRules = 0){
  if(weaponRules >= 34 && isSkillDelegatedToPrimitives(skill, undefined, weaponRules, 'replacesStaticHits'))return skill;
  if(skill.formId && formById.has(skill.formId) && (skill.formId.startsWith('short_')||skill.formId.startsWith('long_')))return skill;
  const offsets=patterns[skill.id];
  return offsets?splitBeats(skill,offsets):skill;
}

export function castOptions(skill:SkillDefinition,sub:WeaponSubType,job?:PlayableJobId,weaponRules=0){
  const isCore14 = (skill.skillOrigin ?? 'core14') === 'core14';
  const style=job && job!=='slayer_novice'?profession(job):undefined;
  const special=isCore14 && style && style.focus===skill.slotKey && skill.id!=='wm_draw_sword'?style.handling:undefined;
  const id=skill.id,draw=id==='wm_draw_sword',editable=!isStudioTimeline(skill)&&!!skill.timeline.hits.length;
  return {
    charge:editable&&(holds.has(id)||special==='charge')&&(!draw||sub==='zanbato'),
    aim:editable&&(steering.has(id)||special==='aim'),
    repeat:editable&&(repeats.has(id)||special==='repeat')&&(!draw||sub==='lightsabre'||sub==='katana'),
    gather:editable&&(special==='gather'||pulls.has(id)||!!formById.get(skill.formId??'')?.pull),
    returnBlades:editable&&id==='wm_awakening2_myriad_swords'&&weaponRules<36,
  };
}
type Player=Vec3 & {tempestRoute?:import('./tempest').TempestRoute;facing:Facing;activeSkill:SkillDefinition|null;skillTick:number;skillEffectiveTotalTicks:number;skillRawTotalTicks:number};
type Foe=Vec3 & {hp:number;invulnTicks:number;def:{anchored:boolean;weight:number};state:string};
const pressed=(input:RawInputState,slot:string)=>isPhysicalKeyDown(input,slot);
export class CastControl {
  // The set, stone and rune modifiers are fixed for the entire cast.
  // Charge can still change every frame, including before the first hit.
  areaScale=1;
  get scaledReach(){return this.reach*this.areaScale;}
  gateOffset=0;
  // The fist grows out of the portal. Keep its mouth fixed when gear extends the arm.
  gauntletOffset(facing:Facing){
    return this.gateOffset+facing*GAUNTLET.gateX*(1-this.areaScale);
  }
  kickRate=1;
  private interactive=false;
  private cue='';
  private kickRelease=false;
  private finishRequested=false;
  charge=0;
  lane=0;
  taps=0;
  suspended=0;
  private slotHeld=false;
  private attackHeld=false;
  private released=false;
  private primitiveCharge=false;
  private primitiveGather=false;
  private primitiveRepeat=false;
  private opt?:ReturnType<typeof castOptions>;
  private action?:SkillDefinition;
  private sub?:WeaponSubType;
  private holdKey?:string;
  get options(){return this.opt;}
  get isReleased(){return this.released;}
  get text(){
    if(this.cue)return this.cue;
    if(this.interactive&&this.action?.id==='mechanic_r')return '← → 调整裂隙 · 冲击前锁定';
    if(this.interactive&&this.action?.id==='st_awakening_power_kick')return '连按普攻加速聚拢 · 再按一觉提前踢出';
    if(this.suspended&&!this.released)return '悬刃 · 再按二觉收剑';
    if(this.charge&&!this.released)return '蓄力 '+Math.floor(this.charge/42*100)+'% · 松开释放';
    if(this.opt?.repeat&&this.action?.id==='wm_draw_sword')return this.taps?'追斩已接入':caption("再按拔刀式追加回斩");
    if(this.opt?.aim||this.opt?.repeat)return [this.opt.aim?'↑↓ 调整纵向':'',this.opt.repeat?(this.taps?'加速 ×'+this.taps:'连按加速'):''].filter(Boolean).join('　');
    return this.opt?.charge?'按住蓄力':'';
  }
  clear(){
    this.cue='';
    this.areaScale=1;
    this.gateOffset=0;this.kickRate=1;this.kickRelease=this.interactive=this.finishRequested=false;
    this.charge=this.lane=this.taps=this.suspended=0;
    this.slotHeld=this.attackHeld=this.released=this.charged=this.primitiveCharge=this.primitiveGather=this.primitiveRepeat=false;
    this.action=undefined;this.opt=undefined;this.sub=undefined;this.holdKey=undefined;
  }
  start(
    skill:SkillDefinition,
    sub:WeaponSubType,
    version=13,
    job?:PlayableJobId,
    areaScale=1,
    primitiveDelegation?:{charge?:boolean;repeat?:boolean;gather?:boolean},
    inputSource?:ResolvedCastInputSource,
    revisedCasts=false,
  ){
    this.clear();
    if(version>=33)this.areaScale=areaScale;
    this.action=skill;this.opt=castOptions(skill,sub,version>=25?job:undefined,version);this.sub=sub;
    this.holdKey=version>=36&&inputSource?getHoldTrackingKey(inputSource,skill.slotKey):skill.slotKey;
    this.interactive=version>=14&&!isStudioTimeline(skill);
    if(this.interactive&&version>=36&&revisedCasts&&!skill.formId)
      this.cue=moveNote(skill.id,true);
    if(skill.swordArray||skill.stagedSequence&&['avenger_t','ds_f','witch_t'].includes(skill.id))this.opt.repeat=true;
    if(skill.stagedSequence&&(skill.id==='vag_t'||skill.id==='van_d'))this.opt.aim=false;
    if(skill.formSpec?.field?.dedupeKey==='witch_heated_stones'||skill.formSpec?.field?.dedupeKey==='witch_drill_teeth'){
      this.opt.aim=false;
    }
    if(skill.timeline.hits[0]?.vfxType==='scud_stomp'){
      this.opt.aim=false;this.opt.repeat=true;
    }
    if(skill.timeline.hits[0]?.sweep&&(skill.id==='rog_f'||skill.id==='exorcist_s'))this.opt.aim=false;
    if(this.interactive&&(skill.id==='bz_thirst'||skill.id==='vag_g'))this.opt.charge=true;
    if(primitiveDelegation?.charge)this.primitiveCharge=true;
    if(primitiveDelegation?.gather)this.primitiveGather=true;
    if(primitiveDelegation?.repeat)this.primitiveRepeat=true;
    this.slotHeld=true;
  }
  /** Preserve the active cast's area and input state when a successful
   * interaction replaces its timeline, e.g. Holy Shatter consuming a wall. */
  adoptTimeline(previous:SkillDefinition|null, next:SkillDefinition){
    if(this.action===previous&&previous?.id===next.id)this.action=next;
  }
  read(p:Player,input:RawInputState){
    if(!this.action||this.action!==p.activeSkill||!this.opt){if(this.action)this.clear();return;}
    const down=pressed(input,this.holdKey??this.action.slotKey);
    if(this.interactive&&this.action.id==='mechanic_r'&&p.skillTick<28){
      const direction=Number(input.right)-Number(input.left);
      this.gateOffset=clamp(this.gateOffset+direction*5,-108,108);
    }
    if(this.interactive&&this.action.id==='st_awakening_power_kick'){
      if(input.attack&&!this.attackHeld)this.kickRate=Math.min(2.3,this.kickRate+.32);
      if(down&&!this.slotHeld)this.kickRelease=true;
    }
    const auxiliary=this.action.stagedSequence&&['avenger_t','ds_f','witch_t'].includes(this.action.id);
    if(auxiliary&&input.jump&&p.skillTick>1)this.finishRequested=true;
    const extra=(down&&!this.slotHeld)||((auxiliary||this.action.swordArray||this.action.id==='wm_illusion_sword_dance'||this.action.pullOnRepeat||this.action.timeline.hits[0]?.vfxType==='scud_stomp')&&input.attack&&!this.attackHeld);
    if(this.action.stopRushOnRepeat && extra){
      const {timeline}=this.action;
      timeline.dashVelocityX=0;
      const raw=Math.round((p.skillTick+1)*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks));
      const hit=timeline.hits[0];
      if(hit&&raw<hit.activeTicks[0])hit.activeTicks=[raw,raw+5];
    }
    if(this.opt.repeat&&extra)this.taps=Math.min(4,this.taps+1);
    if(this.action.pullOnRepeat&&extra)this.opt.gather=true;
    this.slotHeld=down;this.attackHeld=input.attack;
    if(this.opt.aim)this.lane=clamp(this.lane+(Number(input.down)-Number(input.up))*3,-88,88);
  }
  // Returns 0 when the clock is held. Never skip an active window on acceleration.
  advance(p:Player):number{
    const s=this.action,o=this.opt;
    if(!s||s!==p.activeSkill||!o)return 1;
    const first=s.timeline.hits[0]?.activeTicks[0]??8;
    const raw=(p.skillTick+1)*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks);
    if(this.finishRequested){
      const end=s.id==='ds_f'?p.skillRawTotalTicks:s.id==='avenger_t'?115:219;
      if(raw<end)return Math.max(1,Math.ceil(end*p.skillEffectiveTotalTicks/p.skillRawTotalTicks)-p.skillTick);
    }
    if(this.kickRelease&&raw>=24&&raw<38)return 2;
    if(o.charge&&!this.primitiveCharge&&!this.released&&raw>=Math.max(2,first-2)){
      if(this.slotHeld&&this.charge<42){this.charge++;return 0;}
      this.released=true;
    }
    if(o.returnBlades&&!this.released&&raw>first+5){
      if(!this.taps&&this.suspended<108){this.suspended++;return 0;}
      this.released=true;
    }
    if(!o.repeat||this.primitiveRepeat||!this.taps||s.id==='wm_draw_sword'||s.pullOnRepeat||o.returnBlades)return 1;
    if(p.skillTick%(5-this.taps)!==0)return 1;
    const after=Math.round(raw+p.skillRawTotalTicks/p.skillEffectiveTotalTicks);
    if(s.timeline.hits[0]?.vfxType==='scud_stomp'){
      const previous=Math.round(p.skillTick*p.skillRawTotalTicks/p.skillEffectiveTotalTicks);
      return after-previous<=3&&p.skillTick%3!==1?2:1;
    }
    return s.timeline.hits.some(h=>h.activeTicks[0]>=Math.round(raw)&&h.activeTicks[0]<=after)?1:2;
  }
  // The optional pulse spends gauge on its own emission frame. A paused
  // combat clock, a whiff or a second target must never spend it twice.
  extendRoar(skill:SkillDefinition,previous:number,raw:number,state:{avengerDemonGauge:number}){
    const n=skill.roarPulses,hits=skill.timeline.hits;
    if(!n||!this.slotHeld||this.action!==skill||hits.length>=n+2||state.avengerDemonGauge<1)return;
    const at=hits.at(-1)!.activeTicks[0]+(n===3?6:5);
    if(previous>=at||raw<at)return;
    const first=hits[0]!;
    const echo={...first,activeTicks:[at,at+3] as [number,number],statusInflict:null};
    for(const k of ['fixedValue','percentValue','basePoiseDamage'] as const)
      echo[k]=Math.round(hits.slice(0,n).reduce((sum,h)=>sum+h[k],0)/12);
    state.avengerDemonGauge--;
    hits.push(echo);
  }
  enabled(index:number){
    return !(index>0&&this.opt?.repeat&&(this.action?.id==='wm_draw_sword'||this.action?.pullOnRepeat)&&!this.taps);
  }
  get reach(){return 1+this.charge/42*.28;}
  // Adjust the numbers on cast-local copies so contact identity and source
  // data are stable for delayed hits and the frame editor.
  prepare(skill:SkillDefinition,sub:WeaponSubType,job?:PlayableJobId,delegateCharge=false){
    const o=castOptions(skill,sub,job);
    if((!o.charge||delegateCharge)&&!(o.repeat&&skill.id==='wm_draw_sword'))return skill;
    const hits=skill.timeline.hits.map(h=>({...h}));
    if(skill.id==='wm_draw_sword'&&o.repeat&&!skill.timeline.hits[0]?.sweep){
      for(const key of ['percentValue','fixedValue','basePoiseDamage'] as const)
        hits[0][key]=hits.reduce((n,h)=>n+h[key],0);
    }
    return {...skill,timeline:{...skill.timeline,hits}};
  }
  applyCharge(){
    if(!this.action||!this.charge||!this.released||this.charged)return;
    this.charged=true;
    for(const hit of this.action.timeline.hits){
      const power=1+this.charge/42*(this.sub==='zanbato'?.38:.25);
      hit.percentValue=Math.round(hit.percentValue*power);
      hit.fixedValue=Math.round(hit.fixedValue*power);
    }
  }
  private charged=false;
  attract(p:Player,foe:Foe,protectedTarget:boolean){
    const s=this.action;
    const recall=!!s?.pullOnRepeat&&this.taps>0;
    if(!(this.opt?.gather||recall)||this.primitiveGather||!s||s!==p.activeSkill||protectedTarget||foe.def.anchored||foe.hp<=0||
       foe.invulnTicks>0||foe.z>0||foe.state==='downed')return;
    const raw=p.skillTick*p.skillRawTotalTicks/p.skillEffectiveTotalTicks;
    if(raw>=s.timeline.hits.at(-1)!.activeTicks[0]||raw<2)return;
    if(recall && (raw<10 || (foe.x-p.x)*p.facing<0 ||
        (foe.x-p.x)*p.facing>306*this.scaledReach || Math.abs(foe.y-p.y)>73*this.scaledReach))return;
    if(s.swordArray&&p.tempestRoute){
      const center=p.tempestRoute.center,dx=center.x-foe.x,dy=center.y-foe.y;
      const d=Math.hypot(dx,dy*1.85);
      if(d>10&&d<=194*this.scaledReach){
        const f=Math.min(1,5.7/Math.max(.65,foe.def.weight)/d);
        foe.x+=dx*f;foe.y=clamp(foe.y+dy*f,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
      }
      return;
    }
    const span=Math.max(...s.timeline.hits.map(h=>h.hitbox.x[1]))*this.scaledReach;
    const x=p.x+p.facing*(recall?59:Math.min(span*.55,132)),y=p.y+this.lane;
    const dist=Math.hypot(foe.x-x,(foe.y-y)*1.7);
    if(dist>Math.min(420,span*.73+44)||dist<8)return;
    const t=Math.min(1,(recall?20:4.2+this.charge*.045)/Math.max(.5,foe.def.weight)/dist);
    foe.x+=(x-foe.x)*t;
    foe.y=clamp(foe.y+(y-foe.y)*t,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
  }
}
