import { JOB_LABELS_CN } from './jobNames';
import { labels, displayText, caption, npcName } from '@core/displayNames';
import {MenuLayer} from './MenuLayer';
import { isVoyage } from '@core/voyages';
import { actorScale } from '@render/actorScale';
import {schoolStep,voyageMotions} from '@render/voyageMotion';
import React, { useEffect, useRef, useState } from 'react';
import {
  BLADE_MASTER_ROSTER,
  REGIONAL_TOWN_RESIDENTS,
  claimTownKeepsake,
  evaluateTownEvolution,
  getResidentsForDistrict,
  lorienBladeFor,
  type BladeMasterSeat,
  type PlayerCampaignProfile,
  type TownDistrictId,
  type TownResidentDef,
} from '@core/index';
import { GRIPS, HERO_CELL, LORIEN_ART } from '@render/lorienArt';
import {
  AVATAR_WING_SHEET_READY,
  resolveJobActorUrl,
  resolveJobCoatUrl,
  resolveJobLocomotionUrls,
  resolveResidentPortraitArt,
} from '@render/artRegistry';
import { artURL, coatColor, gearURL, weaponArtId } from '@render/worldLooks';
import {actorGrips} from '@render/worldArt';
import { AVATAR_WING_SPEC, armorCrest, armorCrestPose, avatarWingFrame, resolveActiveFivePieceSetVisual } from '@render/appearanceLayer';
import { BladeMasterPortrait, ResidentPortrait } from './RegionalPortrait';
import { getValidatedLocomotionSheet, LOCOMOTION_SHEET_SPEC } from '@render/locomotionAtlas';
import { fitWeapon } from '@render/weaponFit';
import { masterCarryAngle } from '@render/weaponMasterArt';
import swordSockets from '@data/art/sword-sockets.json';
import techniqueSockets from '@data/art/technique-sockets.json';
import handSockets from '@data/art/hand-sockets.json';
import { handActor } from '@core/handCombat';
import { handGuard } from '@render/handForms';
import { isSwordForm } from '@core/weaponCombat';
import { SWORD_LOOKS } from '@render/swordForms';
import { finishColor, paintBladeLight, reinforcementColor } from '@render/weaponFinish';

export interface TownNpcDef {
  id: string;
  name: string;
  role: string;
  x: number;
  color: string;
  targetTab: string;
  action?: 'dojo' | 'studio';
  dialogueSummary?: string;
}

const REGIONAL_RESIDENT_IDS = new Set(REGIONAL_TOWN_RESIDENTS.map((r) => r.id));
const SIRAN_SPAR_SEAT: BladeMasterSeat =
  BLADE_MASTER_ROSTER.find((bm) => bm.id === 'siran') ?? BLADE_MASTER_ROSTER[0]!;

const TOWN_REGIONS: Array<{ id: string; name: string; skyA: string; skyB: string; floor: string }> = [
  { id: 'elvengard', name: caption("苔岭防线"), skyA: '#1d2738', skyB: '#2b3e30', floor: '#3e3429' },
  { id: 'hendon_myre', name: caption("钟楼城大街"), skyA: '#231b32', skyB: '#3b283f', floor: '#44362c' },
  { id: 'west_coast', name: caption("西湾港口"), skyA: '#162c46', skyB: '#2a4c6b', floor: '#3d3a35' },
  { id: 'underfoot', name: caption("幽石城广场"), skyA: '#1a1224', skyB: '#321c3c', floor: '#2d2433' },
  { id: 'ghent', name: caption("云上界·岚京皇都"), skyA: '#2b241d', skyB: '#4c3825', floor: '#4a433d' },
  { id: 'shonan', name: caption("青漪·武道圣地"), skyA: '#261a26', skyB: '#4f2c33', floor: '#463732' },
  { id: 'noblesky', name: caption("星环号甲板"), skyA: '#2b1514', skyB: '#592318', floor: '#3b2e2e' },
  { id: 'ridge', name: caption("霜石雪原"), skyA: '#415076', skyB: '#709bc0', floor: '#708fac' },
  { id: 'observatory', name: '异次元裂缝船舱', skyA: '#1c1531', skyB: '#563870', floor: '#543438' },
  { id: 'quay', name: caption("浮岬悬港"), skyA: '#d28d61', skyB: '#edcf8a', floor: '#864526' },
];

const districts = [
  {guide:'shell_artist',name:caption("芙宁 · 苔岭引导"),route:'lorien_1',task:caption("通关松灯林后，可在旅馆免费补充活力和药品"),tab:'rest',label:caption("前往芙宁旅馆"),residents:[0,5,4,1]},
  {guide:'knot_maker',name:caption("盲剑师 · 钟楼城导师"),route:'gf_shadow_thunderland',task:caption("通关夜幕雷墟并达到 Lv.18，接取职业转职试炼"),tab:'job',label:'接取转职试炼',residents:[0,1,2,3,4,5,6]},
  {guide:'lens_smith',name:'磨镜师艾蔻',route:'sky_castellan_chamber',task:'到塔顶测一次逆光',tab:'forge',label:'调校装备',residents:[2,3,0,4,5]},
  {guide:'map_seller',name:'绘路员南枝',route:'ancient_kings_ruin',task:'从废墟带回王印拓本',tab:'ancient',label:'查看远古兑换',residents:[1,3,5,2]},
  {guide:'pilot',name:'引航者维克',route:'gh_outskirts',task:'打通外港的第一段航道',tab:'sources',label:'查询战利品',residents:[6,2,0,5]},
  {guide:'fengzhen',name:'武馆教头',route:'oc_pirates_train',task:'护送列车驶出海湾',tab:'arena',label:'参加武道馆',residents:[4,1,0,3]},
  {guide:'anton_cmd',name:'甲板联络员',route:'ps_grandine',task:'启动港区的供电线',tab:'anton',label:'前往攻坚',residents:[6,0,2,3,5]},
  {guide:'linus',name:'雪线守望者',route:'snow_skasa_lair',task:'穿过冰龙巢穴，重新点亮山口的引路灯',tab:'forge',label:'修整装备',residents:[5,0,4,1]},
  {guide:'grandis',name:'星盘观测员',route:'ov_void_rift',task:caption("校正空镜之境的方位，稳定船舱星盘"),tab:'hell',label:'查阅史诗',residents:[3,2,4,0]},
  {guide:'kiri',name:'西线机务员',route:'oc_westbound',task:caption("收复西线，升起货运站的通航旗"),tab:'bag',label:'查看航线战利品',residents:[2,5,6,0,4]},
];
const reports:Record<string,string>={
  elvengard:'林道已开，村口挂起了迎归的花环。',hendon_myre:'雷雨散去，索匠把断绳编成了节庆的彩旗。',
  west_coast:'塔顶的折光照亮了港口，镜匠在等你。',underfoot:'王印拓本已经送达，广场挂起了纪念旗。',
  ghent:'外港航道恢复，码头的信号灯又亮了。',shonan:'列车顺利驶出海湾，武馆开放挑战。',
  noblesky:'供电恢复，甲板已经发出集结信号。',ridge:'山口的引路灯已经点亮，向导正在接回最后一支商队。',
  observatory:'星盘已稳定，船舱可以再次观测裂缝。',quay:caption("西线复航，第一列货车已抵达海港。"),
};
function paintMilestone(ctx:CanvasRenderingContext2D,id:string,w:number) {
  ctx.save();
  if(id==='observatory'||id==='west_coast'){
    ctx.translate(w*.5,50);ctx.strokeStyle='#ffe5ae';ctx.lineWidth=1.45;
    for(const r of [36,42]){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();}
    for(let i=0;i<12;i++){
      ctx.rotate(Math.PI/6);ctx.fillStyle=i%3?'#faecbb':'#72ffff';
      ctx.fillRect(-1,-47,2,i%3?6:16);
    }
  }else if(id==='ridge'||id==='ghent'||id==='noblesky'){
    for(const x of [56,w-57]){
      ctx.fillStyle='#312337';ctx.fillRect(x-2,52,4,77);
      const bloom=ctx.createRadialGradient(x,53,1,x,53,33);
      bloom.addColorStop(0,'#fffbcb');bloom.addColorStop(.24,'#ffb444');bloom.addColorStop(1,'#ffb44400');
      ctx.fillStyle=bloom;ctx.fillRect(x-34,19,68,68);
      ctx.fillStyle='#503325';ctx.fillRect(x-8,43,16,3);ctx.fillRect(x-7,62,14,3);
      ctx.fillStyle='#fffacf';ctx.fillRect(x-4,46,8,16);
    }
  }else{
    const x=id==='elvengard'?10:w-260;
    ctx.strokeStyle='#463327';ctx.beginPath();ctx.moveTo(x,2);ctx.quadraticCurveTo(x+128,45,x+256,2);ctx.stroke();
    for(let i=1;i<11;i++){
      const u=i/11,px=x+256*u,py=2+86*u*(1-u);
      ctx.fillStyle=i%2?'#ffc669':id==='elvengard'?'#58c078':'#c53643';
      if(id==='elvengard'){ctx.beginPath();ctx.ellipse(px,py+4,10,4,i%2?.5:-.5,0,Math.PI*2);ctx.fill();}
      else{ctx.beginPath();ctx.moveTo(px-7,py);ctx.lineTo(px+7,py);ctx.lineTo(px,py+16);ctx.fill();}
    }
  }
  ctx.restore();
}
const rosters = TOWN_REGIONS.map((region) => {
  const list = getResidentsForDistrict(region.id as TownDistrictId);
  return list.map((npc, i) => ({
    ...npc,
    name:displayText('npc/'+npc.id+'/name',npc.name),
    role:displayText('npc/'+npc.id+'/role',npc.role),
    dialogueSummary:npc.dialogueSummary && displayText('npc/'+npc.id+'/dialogueSummary',npc.dialogueSummary),
    x: list.length === 1 ? 520 : Math.round(110 + (820 * i) / (list.length - 1)),
  }));
});

interface Props {
  home: TownDistrictId;
  findResidents:boolean;onFound:()=>void;
  onDistrict:(id:TownDistrictId)=>void;
  onGuideRoute: (id:string)=>void;
  profile: PlayerCampaignProfile;
  onSelectTownTab: (tab: string) => void;
  onOpenDojo: () => void;
  onStartBladeMasterSpar?: (master: BladeMasterSeat) => void;
  onProfileMutated?: (msg?: string) => void;
}

/**
 * P1-22 / S07: Interactive Walkable Tidemark Town Street (click-to-walk or Arrow keys + clickable NPCs).
 * Reflects world milestones visually (Ghent flags, Anton banner, Skasa trophy) and routes directly to NPC screens.
 */
export const WalkableTownStreet: React.FC<Props> = ({
  profile,
  home,onDistrict,findResidents,onFound,
  onSelectTownTab,
  onOpenDojo,
  onStartBladeMasterSpar,
  onGuideRoute,
  onProfileMutated,
}) => {
  const [townIdx, setTownIdx] = useState(() => Math.max(0,TOWN_REGIONS.findIndex(t=>t.id===home)));
  const [heroX, setHeroX] = useState(168);
  const [interacted, setInteracted] = useState(false);
  const [targetX, setTargetX] = useState<number | null>(null);
  const [facing, setFacing] = useState<1 | -1>(1);
  const [walkMode, setWalkMode] = useState(false);
  const [directory,setDirectory]=useState(false);
  useEffect(()=>{if(findResidents){setDirectory(true);onFound();}},[findResidents]);
  const [activeResident, setActiveResident] = useState<TownResidentDef | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const walkBtnRef = useRef<HTMLButtonElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const list=strip.current, item=list?.children[townIdx] as HTMLElement|undefined;
    if(list && item) list.scrollLeft=item.offsetLeft-(list.clientWidth-item.offsetWidth)/2;
  },[townIdx]);
  const shiftDistrict = (delta:number) => {
    const next=(townIdx+delta+TOWN_REGIONS.length)%TOWN_REGIONS.length;
    setTownIdx(next);
    onDistrict(TOWN_REGIONS[next].id as TownDistrictId);
    setInteracted(false);
    setActiveResident(null);
  };
  const town = TOWN_REGIONS[townIdx];
  const district=districts[townIdx],residents=rosters[townIdx];
  const evolution = evaluateTownEvolution(profile);
  // F14: Strictly match real permanent town evolution conditions (no legacy lorien_1 / gh_outer `||` leakage!)
  const completed =
    town.id === 'elvengard'
      ? evolution.elvengard.wreathVisible
      : town.id === 'west_coast'
        ? evolution.westCoast.gblSurvivorsRestored
        : town.id === 'hendon_myre'
          ? evolution.hendonMyreTavern.borodinHornDisplayed || evolution.hendonMyreTavern.skasaScaleDisplayed
          : town.id === 'ghent'
            ? evolution.ghent.stage === 'rebuilt'
            : profile.clearedDungeons.includes(district.route);
  const lantern=town.id==='hendon_myre' && !!profile.journey?.trails.lorien_deep?.sealed;
  const novice = profile.jobId === 'slayer_novice';
  const blade = lorienBladeFor(profile.equipped.weapon ?? null);
  const equipped = profile.equipped.weapon;
  const weaponId = weaponArtId(equipped?.templateId,equipped?.weaponSubType ?? 'katana');
  const sub=equipped?.weaponSubType??'katana';
  const form=profile.jobId==='weapon_master' && isSwordForm(sub) ? sub : null;
  const grip = handGuard(profile.jobId, sub);
  const poseDir = form ? (form === 'bludgeon' ? 'techniques' : 'swordcraft') : grip ? 'hand-forms' : null;
  const poseBody = poseDir === 'hand-forms' ? profile.jobId : 'duelist';
  const poseCoat = poseDir === 'hand-forms' ? profile.jobId + '-cloth' : 'cloth';
  const honors=profile.extendedEquipped;
  const activeSet=resolveActiveFivePieceSetVisual(profile);
  const [doll,setDoll] = useState<{body:HTMLImageElement;weapon:HTMLImageElement;street:HTMLImageElement;people:HTMLImageElement[];coat?:HTMLCanvasElement;forms?:HTMLImageElement;formCoat?:HTMLCanvasElement;pet?:HTMLImageElement;aura?:HTMLImageElement;crest?:HTMLImageElement;wings?:HTMLImageElement;walk?:HTMLImageElement;walkCoat?:HTMLCanvasElement}|null>(null);
  useEffect(()=>{
    let active=true;
    const load=async(url:string)=>{const image=new Image();image.src=url;await image.decode();return image;};
    const tint=honors?.avatar ? 0x47b8c0 : coatColor(profile.equipped.armor);
    const coatLayer=async(color:number,url:string)=>{
      const mask=await load(url);
      const surface=document.createElement('canvas');surface.width=mask.width;surface.height=mask.height;
      const ctx=surface.getContext('2d')!;
      ctx.drawImage(mask,0,0);ctx.globalCompositeOperation='multiply';ctx.fillStyle='#'+color.toString(16).padStart(6,'0');
      ctx.fillRect(0,0,surface.width,surface.height);ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
      return surface;
    };
    const walkUrls = getValidatedLocomotionSheet(profile.jobId).sheet ? resolveJobLocomotionUrls(profile.jobId) : null;
    void Promise.all([
      novice
        ? load(LORIEN_ART + 'duelist.webp')
        : load(resolveJobActorUrl(profile.jobId)).catch(() => load(artURL('actors', profile.jobId))),
      load(gearURL(weaponId)),
      load(artURL('scenes','town-'+town.id)),
      Promise.all(
        residents.map((n) => {
          const pArt = resolveResidentPortraitArt(n.id);
          if (!pArt.dedicated) return load(pArt.url);
          return load(pArt.url).then(image =>
            image.naturalWidth === 256 && image.naturalHeight === 320 ? image : load(pArt.fallbackUrl),
            () => load(pArt.fallbackUrl),
          );
        }),
      ),
      tint!==null
        ? coatLayer(tint, novice ? artURL('actors','travel-coat') : resolveJobCoatUrl(profile.jobId)).catch(() =>
            coatLayer(tint, novice ? artURL('actors', 'travel-coat') : artURL('coats', profile.jobId)),
          )
        : undefined,
      poseDir?load(artURL(poseDir,poseBody)):undefined,
      poseDir && tint!==null?coatLayer(tint,artURL(poseDir,poseCoat)):undefined,
      honors?.creature?load(artURL('objects','spirit-fox')):undefined,
      walkUrls ? load(walkUrls.body).catch(() => undefined) : undefined,
      walkUrls && tint !== null ? coatLayer(tint,walkUrls.coat).catch(() => undefined) : undefined,
      honors?.avatar && AVATAR_WING_SHEET_READY
        ? load(artURL('objects','avatar-wings')).then(image => {
            const {cellWidth, cellHeight, grid} = AVATAR_WING_SPEC;
            return image.naturalWidth === cellWidth * grid[0] && image.naturalHeight === cellHeight * grid[1]
              ? image : undefined;
          }).catch(() => undefined)
        : undefined,
      honors?.aura ? load(gearURL(honors.aura.templateId)).catch(()=>undefined) : undefined,
      activeSet ? load(artURL('objects',armorCrest(activeSet))).catch(()=>undefined) : undefined,
    ]).then(([body,weapon,street,people,coat,forms,formCoat,pet,walk,walkCoat,wings,aura,crest])=>{
      if(active)setDoll({body,weapon,street,people,coat,forms,formCoat,pet,walk,walkCoat,wings,aura,crest});
    }).catch(()=>{if(active)setDoll(null);});
    return ()=>{active=false;};
  },[novice,profile.jobId,honors?.avatar?.uid,honors?.aura?.templateId,activeSet,honors?.creature?.uid,profile.equipped.armor?.templateId,weaponId,town.id,poseDir,poseBody,poseCoat]);

  const nearNpc = interacted ? residents.find(n => Math.abs(n.x - heroX) <= 68) ?? null : null;

  const interactNpc = (npc: TownResidentDef) => {
    setTargetX(npc.x);
    setWalkMode(false);
    if (REGIONAL_RESIDENT_IDS.has(npc.id)) {
      setActiveResident(npc);
      return;
    }
    setActiveResident(null);
    onSelectTownTab(npc.id==='seria'?'rest':npc.id==='linus'?'workshop':npc.targetTab);
  };

  useEffect(()=>{
    if(walkMode)canvasRef.current?.focus({preventScroll:true});
  },[walkMode]);
  const closeResident=()=>{
    setActiveResident(null);
    setDirectory(false);
  };
  // F14: Pure-gamepad & keyboard street walk event bridge (Left/Right move, A interact nearest NPC, B exit walk mode!)
  useEffect(() => {
    const onToggle = () => {
      setWalkMode((prev) => {
        const next = !prev;
        if (next) setInteracted(true);
        return next;
      });
    };
    const onStreetPad = (ev: Event) => {
      const detail = (ev as CustomEvent<{ dx: -1 | 0 | 1; confirm: boolean; back: boolean }>).detail;
      if (!detail) return;
      if (detail.back) {
        setWalkMode(false);
        walkBtnRef.current?.focus({ preventScroll: true });
        return;
      }
      if (detail.dx !== 0) {
        setInteracted(true);
        setTargetX(null);
        setFacing(detail.dx);
        setHeroX((cur) => Math.max(40, Math.min(1000, cur + detail.dx * 22)));
        return;
      }
      if (detail.confirm) {
        const closest = residents.find((n) => Math.abs(n.x - heroX) <= 68) ?? null;
        if (closest) {
          interactNpc(closest);
        } else {
          setWalkMode(false);
          walkBtnRef.current?.focus({ preventScroll: true });
        }
      }
    };
    window.addEventListener('tidemark-street-toggle', onToggle);
    window.addEventListener('tidemark-street-pad', onStreetPad);
    return () => {
      window.removeEventListener('tidemark-street-toggle', onToggle);
      window.removeEventListener('tidemark-street-pad', onStreetPad);
    };
  }, [residents, heroX]);

  useEffect(() => {
    if (targetX === null) return;
    let raf = 0;
    const step = () => {
      setHeroX((cur) => {
        const dx = targetX - cur;
        if (Math.abs(dx) <= 6) {
          setTargetX(null);
          return targetX;
        }
        setFacing(dx >= 0 ? 1 : -1);
        return cur + Math.sign(dx) * 6;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetX]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width;
    const H = cv.height;
    const stature=.66*actorScale(profile.jobId);

    ctx.fillStyle=town.skyA;
    ctx.fillRect(0,0,W,H);
    if(!doll)return;
    ctx.imageSmoothingEnabled=false;
    // Crop the walkable stage into a street panorama without stretching its architecture.
    const cropH=Math.min(doll.street.height,doll.street.width*H/W);
    const top=townIdx>=7?doll.street.height-cropH:Math.max(0,doll.street.height*.42-cropH*.47);
    ctx.drawImage(doll.street,0,top,doll.street.width,cropH,0,0,W,H);
    if(completed)paintMilestone(ctx,town.id,W);
    if(lantern){
      ctx.save();
      ctx.strokeStyle='#f9b143';ctx.lineWidth=2;
      for(const x of [46,W-46]){
        ctx.fillStyle='#412438';ctx.fillRect(x-15,20,30,45);
        ctx.fillStyle='#ffda87';ctx.fillRect(x-10,26,20,28);
        ctx.fillStyle='#913837';ctx.fillRect(x-12,22,24,5);ctx.fillRect(x-12,54,24,5);
        for(const dx of [-5,5]){
          ctx.beginPath();ctx.arc(x+dx,65,6,0,Math.PI*2);ctx.stroke();
          ctx.fillStyle='#ea6346';ctx.fillRect(x+dx-1,71,3,14);
        }
      }
      ctx.restore();
    }
    if (profile.worldMilestones.includes('anton_raid_cleared')) {
      ctx.fillStyle = '#ff5470';
      ctx.fillRect(46, 12, 16, 26);
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(caption("★烬背巨兽凯旋旗"), 66, 28);
    }

    // Draw interactive NPCs
    for (const npc of residents) {
      const active = nearNpc?.id === npc.id;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(npc.x, H - 16, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      const portrait=doll.people[residents.indexOf(npc)];
      if(!portrait)continue;
      const h=H*.47,w=portrait.width/portrait.height*h;
      ctx.drawImage(portrait,npc.x-w/2,H-15-h,w,h);

      if (active) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2;
        ctx.beginPath();ctx.ellipse(npc.x,H-14,18,5,0,0,Math.PI*2);ctx.stroke();
      }
      ctx.fillStyle = active ? '#ffd43b' : '#f3ece0';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      const npcLabelY = Math.abs(npc.x - heroX) < 135 ? H - 21 : H - 20 - h;
      ctx.strokeStyle='#30261e';ctx.lineWidth=3;ctx.strokeText(npc.name,npc.x,npcLabelY);ctx.fillText(npc.name,npc.x,npcLabelY);
      ctx.fillStyle = '#bfb4a2';
      ctx.font = '10px sans-serif';
      ctx.fillText(npc.role, npc.x, H - 4);
    }

    // Draw walkable player avatar
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.ellipse(heroX, H - 14, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (honors?.aura && doll.aura) {
      ctx.save();ctx.imageSmoothingEnabled=true;
      ctx.drawImage(doll.aura,heroX-38,H-41,76,43);
      ctx.restore();
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wings = honors?.avatar && doll.wings;
    const animateWings = wings && !reduced && targetX === null;
    const snapshot = () => {
      const copy = document.createElement('canvas');
      copy.width = W;
      copy.height = H;
      copy.getContext('2d')!.drawImage(cv, 0, 0);
      return copy;
    };
    const drawWings = (index: number) => {
      if (!wings) return;
      const {cellWidth: w, cellHeight: h, backAnchor: [x, y]} = AVATAR_WING_SPEC;
      ctx.save();
      ctx.globalAlpha = 0.88;
      ctx.translate(heroX, H - 14 - 64*stature);
      ctx.scale(stature, stature);
      ctx.drawImage(wings, index*w, 0, w, h, -x, -y, w, h);
      ctx.restore();
    };
    // Composite the moving wings between two cached layers when standing still.
    const background = animateWings ? snapshot() : null;
    if (background) {
      ctx.clearRect(0, 0, W, H);
    } else if (wings) {
      drawWings(reduced ? 1 : avatarWingFrame(performance.now() * .06));
    }
    if (activeSet && doll.crest) {
      const pose=armorCrestPose(activeSet,reduced ? 0 : performance.now()*.06);
      const size=pose.size*stature;
      ctx.save();
      ctx.imageSmoothingEnabled=true;
      ctx.globalAlpha=pose.alpha;
      ctx.translate(heroX+pose.x*stature,H-14+pose.y*stature);
      ctx.rotate(pose.rotation);
      ctx.drawImage(doll.crest,-size/2,-size/2,size,size);
      ctx.restore();
    }
    if (doll.pet) {
      const w=33*doll.pet.width/doll.pet.height;
      ctx.drawImage(doll.pet,heroX-39*facing-w/2,H-48,w,33);
    }
    const voyage=isVoyage(profile.jobId)?voyageMotions[profile.jobId]:null;
    const pose=isVoyage(profile.jobId)?(targetX===null?voyageMotions[profile.jobId].poses[0]:schoolStep(profile.jobId,Math.floor(heroX/3))):
      novice?(targetX===null?(blade==='heavy'?9:0):[1,2,1,12][Math.floor(heroX/20)%4]):(targetX===null?0:Math.floor(heroX/15)%2);
    const standing = targetX === null && !!doll.forms && !!(form || grip);
    const walking = targetX !== null && doll.walk &&
      doll.walk.naturalWidth === LOCOMOTION_SHEET_SPEC.sheetWidth &&
      doll.walk.naturalHeight === LOCOMOTION_SHEET_SPEC.sheetHeight
      ? getValidatedLocomotionSheet(profile.jobId).sheet : null;
    const step = walking?.frames[Math.floor(heroX / 15) % 6];
    const body = step ? doll.walk! : standing ? doll.forms! : doll.body,
      coat = step ? doll.walkCoat : standing ? doll.formCoat : doll.coat;
    const guardRow = grip?.row ?? (form && form !== 'bludgeon' ? SWORD_LOOKS[form].row : 0);
    const sockets =
      grip && handActor(profile.jobId)
        ? handSockets[profile.jobId]
        : form === 'bludgeon'
          ? techniqueSockets
          : swordSockets;
    const sx = step ? (step.index % 4) * HERO_CELL.w : standing ? 0 : (pose % 3) * HERO_CELL.w,
      sy = (step ? Math.floor(step.index / 4) : standing ? guardRow : Math.floor(pose / 3)) * HERO_CELL.h;
    const [hx, hy] = step ? step.grip : standing
      ? sockets[guardRow * 4]
      : novice
        ? GRIPS[pose]
        : actorGrips[profile.jobId][pose];
    ctx.save();ctx.translate(heroX,H-14);ctx.scale(facing*stature,stature);
    ctx.drawImage(body,sx,sy,HERO_CELL.w,HERO_CELL.h,-96,-HERO_CELL.foot,HERO_CELL.w,HERO_CELL.h);
    if(coat)ctx.drawImage(coat,sx,sy,HERO_CELL.w,HERO_CELL.h,-96,-HERO_CELL.foot,HERO_CELL.w,HERO_CELL.h);
    const sourceHeight=sub==='twin_blade'?Math.floor(doll.weapon.height/2):doll.weapon.height;
    const {width,hand,anchorX:gripX,anchorY:gripY,firing:gun}=fitWeapon(profile.jobId,sub,weaponId,
      {width:doll.weapon.width,height:sourceHeight});
    const h=width*sourceHeight/doll.weapon.width;
    if(sub==='twin_blade'){
      const [rearX, rearY] = step?.offHand ?? [-15, -54];
      ctx.save();ctx.translate(rearX,rearY);ctx.rotate(-2.5);
      ctx.imageSmoothingEnabled=true;
      ctx.drawImage(doll.weapon,0,sourceHeight,doll.weapon.width,sourceHeight,-width*gripX,-h*gripY,width,h);
      ctx.restore();
    }
    ctx.save();ctx.translate(hx,hy);
    ctx.rotate(step && form ? (masterCarryAngle(form,'walk') ?? 0) + step.weaponAngle :
      standing && grip?grip.angle:voyage?.rests??hand?.angle??(standing && form?SWORD_LOOKS[form].angles[0]:gun?-.16:blade==='heavy'?-.88:-.35));
    const level = equipped?.reinforceLevel ?? 0;
    const lightAnchor = isSwordForm(sub) && reinforcementColor(level) ? ctx.getTransform() : null;
    const color = finishColor(equipped ?? undefined);
    if (color) {
      ctx.shadowColor = '#' + color.toString(16).padStart(6, '0');
      ctx.shadowBlur = level >= 12 ? 8 : level >= 7 ? 5 : 2;
    }
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(doll.weapon,0,0,doll.weapon.width,sourceHeight,-width*gripX,-h*gripY,width,h);
    ctx.restore();
    ctx.drawImage(body,sx+96+hx-4,sy+HERO_CELL.foot+hy-4,9,9,hx-4,hy-4,9,9);
    ctx.restore();

    ctx.fillStyle = '#7df9ff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    const labelText = `${honors?.title?'「'+honors.title.name+'」':''}${profile.characterName} (${JOB_LABELS_CN[profile.jobId].base})`;
    ctx.font = 'bold 11px sans-serif';
    const textW = ctx.measureText(labelText).width;
    const pillX = Math.max(textW / 2 + 8, Math.min(W - textW / 2 - 8, heroX));
    ctx.fillStyle = 'rgba(14, 18, 28, 0.85)';
    ctx.fillRect(pillX - textW / 2 - 6, 3, textW + 12, 16);
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pillX - textW / 2 - 6, 3, textW + 12, 16);
    ctx.fillStyle = '#7df9ff';
    ctx.textAlign = 'center';
    ctx.fillText(labelText, pillX, 15);

    if (!lightAnchor && !background) return;
    const drawLight = (time: number) => {
      if (!lightAnchor) return;
      ctx.save();
      ctx.setTransform(lightAnchor);
      paintBladeLight(ctx, weaponId, width * (1 - gripX), level, time * 0.06);
      ctx.restore();
    };
    if (targetX !== null || reduced) {
      drawLight(performance.now());
      return;
    }
    const foreground = snapshot();
    let last = -Infinity;
    let previousWing = -1;
    const animate = (now: number) => {
      const index = background ? avatarWingFrame(now * .06) : -1;
      if (index !== previousWing || (lightAnchor && now - last >= 1000 / 30)) {
        if (background) {
          ctx.drawImage(background, 0, 0);
          drawWings(index);
        }
        ctx.drawImage(foreground, 0, 0);
        drawLight(now);
        previousWing = index;
        last = now;
      }
      frame = requestAnimationFrame(animate);
    };
    let frame = 0;
    animate(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [activeSet, heroX, facing, town, nearNpc, profile, novice, blade, doll, targetX, equipped, equipped?.reinforceLevel, form, sub, weaponId, completed, lantern, townIdx]);

  return (
    <div className="section-card town-street" data-street-walk={walkMode ? 'true' : 'false'}>
      <div className="street-selector">
        <button className="district-step" type="button" aria-label="上一街区" onClick={()=>shiftDistrict(-1)}>‹</button>
        <div className="street-districts" ref={strip}>
          {TOWN_REGIONS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              className={`tide-btn ${idx === townIdx ? 'active' : ''}`}
              aria-pressed={idx===townIdx}
              onClick={event => {
                setTownIdx(idx);onDistrict(t.id as TownDistrictId);setInteracted(false); setActiveResident(null);
                event.currentTarget.scrollIntoView({block:'nearest',inline:'center'});
              }}
            >
              {t.name}
            </button>
          ))}
        </div>
        <button className="district-step" type="button" aria-label="下一街区" onClick={()=>shiftDistrict(1)}>›</button>
        <button type="button" className="tide-btn resident-list-btn" aria-haspopup="dialog" onClick={()=>{setWalkMode(false);setDirectory(true);}}>找居民</button>
        <button
          ref={walkBtnRef}
          type="button"
          className={`tide-btn ${walkMode ? 'primary' : ''}`}
          data-street-walk-toggle
          aria-pressed={walkMode}
          onClick={() => {
            setWalkMode((prev) => {
              const next = !prev;
              if (next) setInteracted(true);
              return next;
            });
          }}
        >
          {walkMode ? '退出走动' : '进入街区走动'}
        </button>
      </div>
      <div className="street-panorama">
        <canvas
          tabIndex={0}
          role="application"
          data-street-canvas
          aria-label={walkMode ? '街区走动中：左右移动角色，确认与最近居民交谈，返回退出' : '街区画布：按确认进入街区走动'}
          title="点击地面移动，点击居民交谈，或按确认键手柄漫步"
          ref={canvasRef}
          width={1040}
          height={158}
          onBlur={()=>setWalkMode(false)}
          onKeyDown={(ev) => {
            if (!walkMode) {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                setWalkMode(true);
                setInteracted(true);
              }
              return;
            }
            if (ev.key === 'ArrowLeft') {
              ev.preventDefault();
              setInteracted(true);
              setTargetX(null);
              setFacing(-1);
              setHeroX((cur) => Math.max(40, cur - 22));
            } else if (ev.key === 'ArrowRight') {
              ev.preventDefault();
              setInteracted(true);
              setTargetX(null);
              setFacing(1);
              setHeroX((cur) => Math.min(1000, cur + 22));
            } else if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              if (nearNpc) interactNpc(nearNpc);
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              setWalkMode(false);
              walkBtnRef.current?.focus({preventScroll:true});
            }
          }}
          onClick={(ev) => {
            setInteracted(true);
            const rect = ev.currentTarget.getBoundingClientRect();
            const relX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * ev.currentTarget.width;
            const clickedNpc = residents.find((n) => Math.abs(n.x - relX) <= 44);
            if (clickedNpc) {
              interactNpc(clickedNpc);
            } else {
              setTargetX(Math.max(40, Math.min(1000, Math.round(relX))));
            }
          }}
        />
      </div>
      <div className="district-brief">
        <img alt="" src={artURL(townIdx<5?'portraits':'people',district.guide)}/>
        <strong>{district.name}</strong>
        <span>
          {town.id === 'elvengard' && evolution.elvengard.wreathVisible
            ? caption("🌿 暗影惊雷废城已净化：托伦铁匠铺旁挂起森林花环，铭刻炉快捷入口已开放。")
            : town.id === 'west_coast' && evolution.westCoast.gblSurvivorsRestored
              ? `🐙 ${labels['monster/boss_lotus_apostle/shortName']}${caption("已被击退，西湾航路恢复（触须标本：")}${evolution.westCoast.tentacleKeepsakeState === 'claimed' ? '已收藏' : '待领取'}）。`
              : town.id === 'hendon_myre' && (evolution.hendonMyreTavern.borodinHornDisplayed || evolution.hendonMyreTavern.skasaScaleDisplayed)
                ? `${caption("🍺 弯月酒馆陈列：")}${[evolution.hendonMyreTavern.borodinHornDisplayed && caption("铸王断角"), evolution.hendonMyreTavern.skasaScaleDisplayed && caption("冰龙皑牙鳞片")].filter(Boolean).join(' + ')}${evolution.hendonMyreTavern.activeBladeMaster ? `${caption(" · 值守白锋剑客：")}${npcName(evolution.hendonMyreTavern.activeBladeMaster)}` : ''}`
                : town.id === 'ghent' && evolution.ghent.stage === 'mech_returned'
                  ? caption("🤖 岚京过渡态：南门机甲已归队，攻克黑栓军指挥部后将彻底修补弹孔并升旗。")
                  : town.id === 'ghent' && evolution.ghent.stage === 'rebuilt'
                    ? caption("🚩 岚京重建完成：弹孔已修补、皇都军旗升起、AT-5T 广场机甲列阵待命。")
                    : lantern
                      ? caption("渡船与迷路的旅人已经平安靠岸，芙宁把双环红绳系在了钟楼城城门的灯下。")
                      : completed
                        ? reports[town.id]
                        : district.task}
        </span>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {town.id === 'elvengard' && evolution.elvengard.linusQuickEngraveVisible && (
            <button className="tide-btn active" type="button" onClick={() => onSelectTownTab('inherit')}>
              {caption("🔥 托伦铭刻炉")}
            </button>
          )}
          {town.id === 'west_coast' && evolution.westCoast.tentacleKeepsakeState === 'claimable' && (
            <button
              className="tide-btn primary"
              type="button"
              onClick={() => {
                const res = claimTownKeepsake(profile, 'lotus_tentacle_specimen');
                if (res.ok) onProfileMutated?.('🐙 已领取'+labels['keepsake/lotus_tentacle_specimen/name']+'并收录至纪念图鉴（不占装备槽）！');
              }}
            >
              领取触须标本
            </button>
          )}
          {town.id === 'hendon_myre' && evolution.hendonMyreTavern.activeBladeMaster && (
            <button
              className="tide-btn primary"
              type="button"
              onClick={() => {
                const master = evolution.hendonMyreTavern.activeBladeMaster!;
                if (onStartBladeMasterSpar) onStartBladeMasterSpar(master);
                else onOpenDojo();
              }}
            >
              <BladeMasterPortrait master={evolution.hendonMyreTavern.activeBladeMaster} size={32} />{' '}
              ⚔ 签约切磋 · {npcName(evolution.hendonMyreTavern.activeBladeMaster)}
            </button>
          )}
          <button className="tide-btn" type="button" onClick={()=>completed ? onSelectTownTab(district.tab) : onGuideRoute(district.route)}>
            {completed?district.label:'查看任务关卡'}
          </button>
        </div>
      </div>
      {directory && <MenuLayer name="resident" title={town.name+' · 街区居民'} onClose={closeResident}>
        <section className="menu-window residents-window">
          <div className="menu-title"><h2>{town.name}</h2><span>选择居民办理事务</span>
            <button type="button" className="tide-btn" data-gamepad-back onClick={closeResident}>返回街区</button>
          </div>
          <div className="residents-list">
            {residents.map((npc,i)=><button key={npc.id} type="button" className="resident-link" data-default-focus={!i||undefined}
              onClick={()=>{setDirectory(false);interactNpc(npc);}}>
              <strong>{npc.name}</strong>
              <span>{npc.id==='seria'?'旅馆休整':npc.id==='linus'?'装备制作':npc.id==='fengzhen'?'武道馆与回放':
                npc.id==='gsd'?'职业导师':npc.id==='klonter'?'武器锻造':npc.role}</span>
            </button>)}
          </div>
          <footer className="menu-footer">
            <span>也可以在街区点击居民，或用方向键移动、回车交谈。</span>
            {residents.some(n=>n.id==='fengzhen') && <button className="tide-btn" onClick={onOpenDojo}>{caption("岑岳修炼场")}</button>}
            {residents.some(n=>n.id==='gsd') && <button className="tide-btn" onClick={()=>onSelectTownTab('awakening')}>觉醒试炼</button>}
          </footer>
        </section>
      </MenuLayer>}
      {activeResident && (() => {
        const activeBm = evolution.hendonMyreTavern.activeBladeMaster;
        const skyCleared = profile.clearedDungeons.includes('sky_castellan_chamber');
        const can2ndWake = profile.level >= 75 && (profile.awakeningTier ?? 0) >= 1;
        return (
          <MenuLayer name="resident" title={activeResident.name+' · '+activeResident.role} onClose={closeResident}>
          <div className="menu-window resident-dialog"
            data-resident-dialog={activeResident.id}
            style={{
              marginTop: 8,
              padding: '10px 14px',
              borderRadius: 8,
              background: 'rgba(20, 17, 29, 0.94)',
              border: `1.5px solid ${activeResident.color}`,
              display: 'flex',
              gap: 12,
              alignItems: 'flex-start',
              flexWrap: 'wrap',
            }}
          >
            <ResidentPortrait resident={activeResident} />
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <strong style={{ color: activeResident.color, fontSize: 14 }}>
                  {activeResident.name} <small style={{ color: '#bfb4a2', fontWeight: 400 }}>· {activeResident.role}</small>
                </strong>
                <button
                  type="button"
                  className="tide-btn"
                  data-gamepad-back
                  style={{ fontSize: 11, padding: '2px 8px' }}
                  onClick={() => {
                    setActiveResident(null);
                    canvasRef.current?.focus({ preventScroll: true });
                  }}
                >
                  关闭 (Esc)
                </button>
              </div>
              <p style={{ margin: '0 0 6px', fontSize: 12.5, color: '#f3ece0', lineHeight: 1.55 }}>
                “{activeResident.dialogueSummary ?? caption("欢迎来到澜陆街区。")}”
              </p>
              {activeResident.id === 'sharan' && (
                <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#cfc4e8' }}>
                  {skyCleared
                    ? caption("云阶之城光庭王座的逆光拓片已经归档，魔法师公会的秘术典籍正随时为你敞开。")
                    : caption("沿着西湾北端登上云阶之城，击败炫光城主伊铠后即可打通前往云海巨鲸的航路。")}
                </p>
              )}
              {activeResident.id === 'ophelia' && (
                <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#b7ebff' }}>
                  {evolution.westCoast.gblSurvivorsRestored
                    ? `${labels['stage/beh_second_spine/after']}（触须标本：${evolution.westCoast.tentacleKeepsakeState === 'claimed' ? '已收入纪念图鉴' : '可立即领取'}）。`
                    : labels['monster/boss_lotus_apostle/shortName']+'仍盘踞在'+labels['stage/beh_second_spine/name']+'深处。击败它后，我愿把这份纪念标本郑重托付给你。'}
                </p>
              )}
              {activeResident.id === 'klonter' && (
                <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#e2c4ff' }}>
                  {caption("幽石城巡队的战报已送达元老院。若要在裂隙与远古地下城站稳脚跟，不妨前往增幅与锻造工坊打磨兵器。")}
                </p>
              )}
              {activeResident.id === 'sosia' && (
                <div style={{ margin: '0 0 8px', fontSize: 11.5, color: '#ffd5e8' }}>
                  <div>
                    {caption("弯月酒馆陈列架：铸王断角（")}{evolution.hendonMyreTavern.borodinHornDisplayed ? '已陈列' : caption("通关铸王遗迹解锁")}{caption("） · 皑牙冰龙鳞（")}
                    {evolution.hendonMyreTavern.skasaScaleDisplayed ? '已陈列' : '通关冰龙巢穴解锁'}）
                  </div>
                  {activeBm && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <BladeMasterPortrait master={activeBm} />
                      <span>
                        {caption("今日值守白锋剑客【")}{npcName(activeBm)}】：“{activeBm.dialogue}”
                      </span>
                    </div>
                  )}
                </div>
              )}
              {activeResident.id === 'siran' && (
                <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#bfe7ff' }}>
                  {can2ndWake
                    ? `你的剑气已触及二次觉醒门槛（当前 Lv.${profile.level} · 觉醒阶段 ${profile.awakeningTier ?? 0}${caption("）。穿过时隙之门前，随时可以与我无奖过两招。")}`
                    : `二次觉醒需达到 Lv.75 并完成一觉（当前 Lv.${profile.level}）。即便尚未二觉，也可以随时与我来一场不计彩头的无奖切磋。`}
                </p>
              )}
              {activeResident.id === 'melvin' && (
                <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#ffe0b3' }}>
                  {evolution.ghent.stage === 'rebuilt'
                    ? caption("岚京皇都防线已全面重建，AT-5T 机甲列阵待命；动力中枢与星环号的通讯链路全部畅通。")
                    : evolution.ghent.stage === 'mech_returned'
                      ? caption("南门失散的 AT-5T 机甲已经归队，下一步只需攻克黑栓军指挥部即可彻底光复岚京。")
                      : caption("岚京正遭黑栓军围攻，优先突破南门取回机甲，再前往动力中枢夺回发电站。")}
                </p>
              )}
              <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {activeResident.id === 'ophelia' && evolution.westCoast.tentacleKeepsakeState === 'claimable' && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    title={labels['keepsake/lotus_tentacle_specimen/description']}
                    style={{ fontSize: 11.5, padding: '3px 10px' }}
                    onClick={() => {
                      const res = claimTownKeepsake(profile, 'lotus_tentacle_specimen');
                      if (res.ok) onProfileMutated?.('🐙 '+activeResident.name+'将'+labels['keepsake/lotus_tentacle_specimen/name']+'托付给了你（已收入纪念图鉴，不占装备槽）！');
                    }}
                  >
                    领取{labels['keepsake/lotus_tentacle_specimen/name']}
                  </button>
                )}
                {activeResident.id === 'sosia' && activeBm && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    style={{ fontSize: 11.5, padding: '3px 10px' }}
                    onClick={() => {
                      setActiveResident(null);
                      if (onStartBladeMasterSpar) onStartBladeMasterSpar(activeBm);
                      else onOpenDojo();
                    }}
                  >
                    ⚔ 签约切磋 · {npcName(activeBm)}
                  </button>
                )}
                {activeResident.id === 'siran' && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    style={{ fontSize: 11.5, padding: '3px 10px' }}
                    onClick={() => {
                      setActiveResident(null);
                      if (onStartBladeMasterSpar) onStartBladeMasterSpar(SIRAN_SPAR_SEAT);
                      else onOpenDojo();
                    }}
                  >
                    <BladeMasterPortrait master={SIRAN_SPAR_SEAT} size={32} />{' '}
                    {caption("⚔ 与白岭无奖切磋")}
                  </button>
                )}
                {activeResident.id==='siran' && <button className="tide-btn" onClick={()=>onSelectTownTab('awakening')}>查看觉醒条件</button>}
                <button
                  type="button"
                  className="tide-btn active"
                  data-default-focus
                  onClick={() => {
                    const dest = activeResident.id==='klonter'?'refine':activeResident.targetTab;
                    setActiveResident(null);
                    onSelectTownTab(dest);
                  }}
                >
                  {activeResident.id === 'ophelia'
                    ? caption("查看云海巨鲸手记")
                    : activeResident.id === 'sosia'
                      ? '前往酒馆出征料理'
                      : activeResident.id === 'sharan'
                        ? '前往职业导师与转职'
                        : activeResident.id === 'klonter'
                          ? '前往武器锻造'
                          : activeResident.id === 'siran'
                            ? caption("前往岑岳武道馆")
                            : '前往装备制作'}
                </button>
                {activeResident.id === 'melvin' && (town.id === 'noblesky' || profile.level >= 80) && (
                  <button
                    type="button"
                    className="tide-btn"
                    style={{ fontSize: 11.5, padding: '3px 10px' }}
                    onClick={() => {
                      setActiveResident(null);
                      onSelectTownTab('anton');
                    }}
                  >
                    {caption("前往烬背攻坚")}
                  </button>
                )}
              </div>
            </div>
          </div></MenuLayer>
        );
      })()}
      {nearNpc && !activeResident && (
        <div className="street-action"
          style={{
            marginTop: 4,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 11,
            color: '#ffd43b',
          }}
        >
          <span>
            {nearNpc.name} · {nearNpc.id==='linus'?'装备制作':nearNpc.id==='klonter'?'武器锻造':nearNpc.role}
          </span>
          <div className="btn-row">
            <button
              type="button"
              className="tide-btn primary"
              style={{ fontSize: 11, padding: '2px 8px' }}
              onClick={() => interactNpc(nearNpc)}
            >
              {REGIONAL_RESIDENT_IDS.has(nearNpc.id) ? `与 ${nearNpc.name} 交谈` : `打开 ${nearNpc.name} 功能面板`}
            </button>
            {nearNpc.action === 'dojo' && (
              <button
                type="button"
                className="tide-btn active"
                style={{ fontSize: 11, padding: '2px 8px' }}
                onClick={onOpenDojo}
              >
                {caption("直入岑岳修炼场")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
