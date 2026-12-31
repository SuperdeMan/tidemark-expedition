import type {SkillDefinition,WeaponSubType} from '@core/types';
import { isVoyage, voyages } from '@core/voyages';
import type {ArtJob} from './worldLooks';
import { authoredFigure } from './skillAtlas';

// Each cue is a drawing instruction, not a skill name or a tooltip. Fixing the
// order explicitly avoids relying on the order of the pack or the translated title.
const slots='XZASDFGHQWERTY';
const notes={
  edge:'顺斩',lift:'挑空',turn:'回刃',draw:'拔刀横闪',dance:'剑舞扇面',wind:'离体锋',
  rush:'冲锋',pierce:'穿刺',wheel:'回旋',bind:'收束',crash:'坠地',repeat:'交错残影',cut:'交叉斩',
  palm:'拳压',kick:'踢弧',chain:'连拳',throw:'抛摔',rushkick:'腾跃踢',grip:'锁握',
  pool:'地阵',gates:'对开门',wake:'增益环',wall:'冰壁',spin:'旋涡',well:'聚核',eye:'开眼',
  flare:'焰柱',rain:'天坠',fault:'地裂',arc:'落雷',halo:'圣轮',cross:'圣印',wards:'护幕',
  frost:'冰棱',beam:'横向光束',pillar:'垂直光柱',orb:'飞珠',poison:'毒雾',rose:'绽放',moon:'月轮',
  aid:'召唤阵',squad:'多重召唤',march:'列队出舱',forge:'装置运转',blast:'爆环',plume:'展翼',
  spark:'单发',burst:'连射',scatter:'扇射',mark:'瞄准',lob:'抛物',cinder:'焰浪',trap:'定点装置',
  frozen:'时停碎片',crown:'悬刃列阵',streak:'纵横折返',storm:'专属剑阵',giant:'专属巨拳',gather:'专属聚敌',
} as const;
export type Figure=keyof typeof notes;
export const figureNames=notes;
type Chart=Record<string,Figure[]>;
function row(text:string,count=14):Figure[]{
  const cells=text.trim().split(/\s+/);
  if(cells.length!==count||cells.some(c=>!Object.hasOwn(notes,c)))throw Error('Invalid cast score '+text);
  return cells as Figure[];
}
const base:Chart={
  weapon_master:row('edge lift turn bind rush pierce draw streak wake dance rain storm crown wind'),
  berserker:row('cut lift cut crash grip fault spin pierce wake flare crash flare rush cut'),
  striker:row('palm lift rush throw palm kick wake palm lift streak rushkick gather palm rushkick'),
  ranger:row('spark lift mark trap kick repeat wake scatter burst scatter wheel scatter streak mark'),
  elementalist:row('orb lift lob flare wall spin wake arc frost well rain rain well blast'),
  monk:row('palm lift rush grip chain crash repeat burst spin chain spin palm chain halo'),
  asura:row('edge lift fault bind frost cinder eye wind pool orb spin eye arc well'),
  soul_bender:row('edge lift cut moon frost bind repeat streak rain flare crash aid gates gates'),
  nen_master:row('palm lift orb wards repeat blast wake blast spin rush lift rose spin halo'),
  brawler:row('palm lift scatter lob grip bind poison crash scatter rain poison poison rush poison'),
  grappler:row('palm lift throw throw grip crash wards palm spin wheel crash spin throw crash'),
  launcher:row('spark kick burst spark beam cinder mark rain blast well lob pillar beam rain'),
  mechanic:row('spark kick trap trap blast forge wake rain aid forge burst giant march forge'),
  spitfire:row('spark kick lob arc frost cut wake cinder burst trap mark squad blast mark'),
  summoner:row('orb lift edge aid flare wards wake cinder frost halo crash aid moon gates'),
  battle_mage:row('pierce lift pierce palm wheel edge orb burst rush turn well halo crash spin'),
  witch:row('orb lift spark trap bind wheel wake forge frost lift arc forge wheel rain'),
  crusader:row('edge lift wind cross pierce arc halo wards crash pillar orb pillar plume cross'),
  exorcist:row('edge lift wake crash cinder aid pool wheel throw grip fault gates cinder arc'),
  avenger:row('edge lift grip crash wheel fault wake spin bind gates blast plume cut plume'),
  sword_master:row('edge lift orb rush repeat lift wake streak arc dance wind frozen crash crown'),
  vagabond:row('turn lift wheel rose rush palm wake wind moon dance crash rose moon wheel'),
  demon_slayer:row('edge lift pierce turn bind fault wake cut repeat rush edge dance crash fault'),
  rogue:row('cut lift kick pierce cut spin repeat rush arc streak moon moon bind streak'),
  kunoichi:row('spark lift orb spin wheel flare wake repeat lob cinder pool flare wind plume'),
  dark_knight:row('edge lift fault wind lift pool wake cut dance spin crash crown frozen frozen'),
  vanguard:row('edge lift turn crash rush cut wake edge dance wheel fault lift gates crash'),
  elven_knight:row('edge lift wheel rush palm wards wake cut bind crash blast rush aid fault'),
};
const alternate:Record<string,Figure>={
  alt_petalfall:'rose',alt_bluecoal:'cinder',alt_duskfall:'rain',alt_icethrust:'frost',alt_converge:'well',
  alt_lifeair:'wards',alt_redscale:'pillar',alt_ashdecoy:'trap',alt_emberstep:'repeat',alt_bait:'poison',
  alt_wellhook:'spin',alt_toll:'crash',alt_undertow:'bind',alt_redwake:'dance',alt_ivylock:'mark',
  alt_violetmist:'pool',alt_wheelstep:'turn',alt_shadebreak:'cut',alt_dunes:'scatter',alt_breakline:'rush',
  alt_thunderheel:'kick',alt_ribbons:'streak',
};
const schools:Record<keyof typeof voyages,Figure[]>={
  ink_walker:row('wind pool frozen',3),glass_warden:row('wards frozen crown',3),red_ferry:row('rush gates cinder',3),
  lime_fang:row('grip bind poison',3),sun_palm:row('palm halo blast',3),rope_tide:row('bind lift throw',3),
  blue_runner:row('kick streak rushkick',3),clock_rivet:row('forge march blast',3),rose_turn:row('turn rose scatter',3),
  bell_keeper:row('spark pillar beam',3),tide_engineer:row('trap gates march',3),flag_scout:row('lob flare rain',3),
  wing_commander:row('plume scatter squad',3),shell_saint:row('wards cross halo',3),scarlet_judge:row('lift cut fault',3),
  rain_scribe:row('pool arc rain',3),sable_mask:row('spin aid cinder',3),glass_boxer:row('palm frozen chain',3),
  prism_sail:row('orb forge blast',3),rime_sail:row('frost wall frozen',3),wine_doctor:row('lob poison spin',3),
  rift_surveyor:row('gates repeat beam',3),gale_sail:row('wind lift spin',3),violet_thread:row('trap bind squad',3),
  dusk_scepter:row('aid gates moon',3),silent_keel:row('rush pierce streak',3),echo_pact:row('repeat aid squad',3),
  moon_shield:row('moon wards gates',3),coral_wing:row('flare rush plume',3),letter_runner:row('mark cut frozen',3),
  breakwater:row('palm wall crash',3),night_courier:row('repeat moon streak',3),wave_motor:row('forge arc wheel',3),
  north_pike:row('pierce lift crown',3),flare_pike:row('rush flare pillar',3),night_pike:row('bind pierce beam',3),
  tide_lyre:row('orb spin halo',3),dusk_compass:row('mark wind beam',3),wild_horn:row('lob fault blast',3),
  fox_compass:row('trap rose aid',3),prism_compass:row('frozen wards gates',3),mapwright:row('pool gates frozen',3),
  coral_anchor:row('bind crash march',3),
};
const forms={rush:'rush',wave:'wind',snare:'bind',arc:'lift',pounce:'kick',salvo:'scatter',ward:'wards',
  blink:'streak',storm:'spin',break:'crash',beam:'beam',fall:'rain'} as const;
export function figureFor(job:ArtJob,s:SkillDefinition):Figure{
  // Page B, transformations, voyage specials and learned skills can share
  // slotKey with unrelated moves. Prefer the permanent skill identity.
  const identity=authoredFigure(s.id);
  if(identity)return identity;
  if(s.id.startsWith('air_basic_')||s.id.startsWith('step_basic_')){
    const air=s.id.startsWith('air_basic_');
    const effect=s.timeline.hits[0]?.vfxType;
    if(effect==='gun_shot')return air?'spark':'burst';
    if(effect==='magic_orb')return air?'orb':'scatter';
    if(effect==='punch')return air?'kick':'chain';
    return air?'cut':'rush';
  }
  const alt=alternate[s.id];
  if(alt)return alt;
  if(job==='slayer_novice'){
    const novice:Record<string,Figure>={X:'edge',Z:'lift',A:'cut',S:'turn',D:'rush',F:'crash',Q:'pool'};
    return novice[s.slotKey]??'edge';
  }
  const i=slots.indexOf(s.slotKey);
  if(isVoyage(job)){
    const v=voyages[job];
    if(i>=11)return schools[job][i-11];
    const a=forms[v.opener],b=forms[v.middle],d=forms[v.finish];
    const list:Figure[]=[a,'lift',a,b,d,v.resource==='guard'?'wards':'rushkick','wake',
      b==='bind'?'grip':b==='spin'?'wheel':b,a==='rush'?'streak':a==='wind'?'turn':a,
      b==='rain'?'fault':b==='scatter'?'burst':b,d==='crash'?'fault':d==='wind'?'cut':d];
    return list[i]??'edge';
  }
  return base[job]?.[i]??'edge';
}

export const fullStage=new Set<Figure>(['storm','giant','gather']);
const thrust=new Set<Figure>(['pierce','rush','palm','grip','chain','kick','rushkick','throw']);
const shoot=new Set<Figure>(['spark','burst','scatter','beam','mark','lob']);
const cut=new Set<Figure>(['edge','turn','cut','lift','dance','draw','wind','streak','repeat','wheel','moon']);
const tone:Partial<Record<Figure,number>>={frost:0x87eaff,wall:0x7acfff,flare:0xff7538,cinder:0xff9342,arc:0x98dfff,
  rose:0xffa0cc,poison:0xb3e952,halo:0xffde86,cross:0xffefaf,eye:0xb4a2ff,moon:0xaeaafa};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));

export function actionAt(job:ArtJob,s:SkillDefinition,raw:number,sub:WeaponSubType,nativeColor:number,rangeScale=1){
  const figure=figureFor(job,s), hits=s.timeline.hits;
  const stage='RTY'.indexOf(s.slotKey)+1;
  const idx=Math.max(0,hits.reduce((n,h,i)=>h.activeTicks[0]<=raw?i:n,0));
  const hit=hits[idx],last=idx===hits.length-1;
  const total=s.timeline.totalTicks;
  const start=hit?.activeTicks[0]??Math.round(total*.4);
  const first=hits[0]?.activeTicks[0]??start,final=hits.at(-1)?.activeTicks[0]??start;
  const elapsed=raw-start, charging=raw<first;
  const fraction=clamp(raw/total);
  const pre=clamp(raw/first),release=clamp((raw-first)/Math.max(1,final-first)),tail=clamp((raw-final)/(total-final));
  const turn=clamp((elapsed+3)/7),recover=tail>.53;
  const kind=thrust.has(figure)?'thrust':shoot.has(figure)?'shoot':cut.has(figure)?'blade':'cast';
  const down=idx%2===0 && figure!=='lift';
  const swing=down?-1.98+2.54*turn:.67-2.14*turn;
  const angle=figure==='draw'?charging?-2.92+.24*pre:-.14+.27*turn:
    kind==='blade'?swing:kind==='shoot'?-.04-(1-turn)*.31:
      kind==='thrust'?.09-.23*turn:charging?-1.38-.63*pre:-1.26+.73*turn;
  const pose=raw<first*.46?2:recover?4:charging?kind==='thrust'?8:kind==='cast'?4:2:
    kind==='blade'?(down?3:4):kind==='shoot'?3:kind==='thrust'?(idx%2?8:3):idx%2?4:8;
  const energy=stage?1.48+stage*.13:s.slotKey==='X'?.62:('QWE'.includes(s.slotKey)?1.22:1);
  return {figure,stage,idx,last,start,first,final,elapsed,pre,charging,tail,fraction,release,pose,turn,
    angle:recover?angle*(1-tail)-.43*tail:angle,energy:energy*rangeScale,kind,color:tone[figure]??nativeColor,
    rangeScale,depth:Math.max(18,hit?.hitbox.y[1]??42)*rangeScale,left:Math.min(hit?.hitbox.x[0]??-37,(hit?.hitbox.x[0]??-37)*rangeScale),
    reach:Math.max(45,hit?.hitbox.x[1]??72)*rangeScale,facingHeavy:sub==='zanbato'||sub==='bludgeon',
    opacity:clamp(raw/3)*clamp((total-raw)/6)};
}
export type ActionCue=ReturnType<typeof actionAt>;
