import { JOB_LABELS_CN } from './jobNames';
import { skillName, displayText, caption, gearName } from '@core/displayNames';
import {useLayoutEffect,useRef,useState} from 'react';
import {playLevel} from '@core/skillTraining';
import {initialWeapon,CURRENT_WEAPON_RULES,type ArmorMaterial,type ClassId,type M1CampaignData,
  type PlayableJobId,type SimulationConfigData} from '@core/index';
import {formatVoyageClassTitle,formatVoyageSkillTitle,isVoyage,voyageIds,type DisplayTitleMode} from '@core/voyages';
import {weaponTypeName} from '@core/relics';
import {portraitURL} from '@render/worldLooks';
import { EquipmentIcon,SkillIcon } from './WorldArtUI';
import { classifyJobGroup, JOB_DISPLAY_GROUP_LABELS } from './surfaceNames';
import './character-choice.css';

export const ARMOR_LABEL: Record<ArmorMaterial, string> = {
  cloth: '布甲',
  leather: '皮甲',
  light: '轻甲',
  heavy: '重甲',
  plate: '板甲',
};

export const PLAYABLE_CLASSES: ClassId[] = [
  'weapon_master',
  'berserker',
  'asura',
  'soul_bender',
  'striker',
  'nen_master',
  'brawler',
  'grappler',
  'ranger',
  'launcher',
  'mechanic',
  'spitfire',
  'elementalist',
  'summoner',
  'battle_mage',
  'witch',
  'monk',
  'crusader',
  'exorcist',
  'avenger',
  // M5 T1/T2 Expansion Season (8 Flagship Branches!)
  'sword_master',
  'vagabond',
  'demon_slayer',
  'rogue',
  'kunoichi',
  'dark_knight',
  'vanguard',
  'elven_knight',
  ...voyageIds,
];


const all:PlayableJobId[]=['slayer_novice',...PLAYABLE_CLASSES];
const searchKey = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[\s·]+/g,'');
const families=new Map(all.filter(job=>!isVoyage(job)).map(job=>[JOB_LABELS_CN[job].lineage,JOB_LABELS_CN[job].lineageCn]));
type Props={
  world:M1CampaignData; core:SimulationConfigData; mode:'first'|'additional'|'existing';
  displayTitleMode?:DisplayTitleMode;
  onChoose:(name:string,job:PlayableJobId)=>void;
};
export function CharacterChoice({world,core,mode,displayTitleMode='dual',onChoose}:Props){
  const [name,setName]=useState('');
  const [family,setFamily]=useState(mode==='first'?'classic_t0':'all');
  const [selected,setJob]=useState<PlayableJobId>(mode==='existing'?'weapon_master':'slayer_novice');
  const [query,setQuery]=useState('');
  const classTitle=(id:PlayableJobId)=>isVoyage(id)?formatVoyageClassTitle(id,displayTitleMode,JOB_LABELS_CN[id].base):JOB_LABELS_CN[id].base;
  const skillTitle=(s:{id:string;slotKey:string;name:string;displayName?:string})=>isVoyage(job)?formatVoyageSkillTitle(s,job,displayTitleMode):skillName(s);
  const choices=(group:string)=>all.filter(id=>(mode!=='existing'||id!=='slayer_novice') &&
    (group==='all'
      || (group==='classic_t0' ? classifyJobGroup(id)==='classic_t0'
        : group==='other_base' ? classifyJobGroup(id)==='other_base'
        : group==='voyage' || group==='extended' ? isVoyage(id)
        : !isVoyage(id) && JOB_LABELS_CN[id].lineage===group)));
  const term = searchKey(query);
  const list = term ? choices('all').filter(id => {
    const entry = JOB_LABELS_CN[id];
    const skills = id === 'slayer_novice' ? world.novicePack.skills : core.classPacks[id].skills;
    const names = [entry.base,entry.lineageCn,entry.firstAwakening,entry.secondAwakening,formatVoyageClassTitle(id,'dual',entry.base),
      ...entry.allowedWeapons.map(weaponTypeName), ...skills.map(s => formatVoyageSkillTitle(s,id,'dual'))];
    return names.some(s => !!s&&searchKey(s).includes(term));
  }) : choices(family);
  const job = list.includes(selected) ? selected : list[0] ?? selected;
  const meta=JOB_LABELS_CN[job],weapon=initialWeapon(world.gearPool,job);
  const pack=job==='slayer_novice'?world.novicePack:core.classPacks[job];
  const opener=pack.skills.find(s=>s.slotKey==='Z')!;
  const first = mode==='first';
  const choicesHost=useRef<HTMLDivElement>(null);
  const composing=useRef(false);
  useLayoutEffect(()=>{
    const host=choicesHost.current;
    const button=host?.querySelector<HTMLElement>('[aria-pressed=true]');
    if(!host||!button)return;
    const top=button.getBoundingClientRect().top-host.getBoundingClientRect().top;
    if(top<0 || top+button.offsetHeight>host.clientHeight)host.scrollTop+=top-Math.floor((host.clientHeight-button.offsetHeight)/2);
  },[job,term,family]);
  const signature=pack.skills.find(s=>s.slotKey==='A'&&s.unlockLevel<=20);
  return <form className="character-choice" aria-label="选择初始职业" onSubmit={event=>{
    event.preventDefault();
    if(!weapon || !list.length || composing.current)return;
    onChoose(name.trim(),job);
  }}>
    <div className="class-fields" role="group" aria-label="职业筛选">
      <select className="tide-select" aria-label="筛选职业系" value={term?'all':family} onChange={event=>{
        const group=event.target.value;setFamily(group);setQuery('');
        const nextList=choices(group);
        setJob(nextList.includes(job) ? job : nextList[0] ?? selected);
      }}>
        <option value="classic_t0">{JOB_DISPLAY_GROUP_LABELS.classic_t0}</option>
        <option value="other_base">{JOB_DISPLAY_GROUP_LABELS.other_base}</option>
        <option value="extended">{JOB_DISPLAY_GROUP_LABELS.extended}</option>
        <option value="all">全部职业（{mode==='existing'?'71':'71 + 见习'}）</option>
        {[...families].map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      <select className="tide-select" aria-label="初始职业" value={job} disabled={!list.length}
        onChange={event=>{setJob(event.target.value as PlayableJobId);if(term)setFamily('all');}}>
        {list.map(id=><option key={id} value={id}>{classTitle(id)}</option>)}
      </select>
      <div className="class-search">
        <input type="search" className="tide-select" aria-label="搜索全部职业" value={query} maxLength={32}
          placeholder="搜职业、觉醒名、武器或招式" autoComplete="off" onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{
            if (e.nativeEvent.isComposing) return;
            if (e.key==='Escape'&&term) { e.preventDefault(); setQuery(''); }
            if ((e.key==='ArrowDown'||e.key==='ArrowUp') && list.length) {
              e.preventDefault();
              const i=(list.indexOf(job)+(e.key==='ArrowDown'?1:-1)+list.length)%list.length;
              setJob(list[i]);
              if(term)setFamily('all');
            }
            if (e.key==='Enter') {
              e.preventDefault();
              if (list.length) { setJob(job);setFamily('all');setQuery(''); }
            }
          }}/>
        {term && <small role="status">{list.length} 个</small>}
      </div>
    </div>
    {list.length ? <div className="class-preview">
      <img className="class-face" src={portraitURL(job)} alt=""/>
      <div><strong title={displayText('job/'+job+'/title3','') || undefined}>{classTitle(job)}</strong><span>{meta.lineageCn} · {ARMOR_LABEL[meta.armorMastery]}精通</span>
        <span>{weapon && gearName(weapon)}　·　{skillTitle(opener)}</span></div>
      {mode!=='existing' && <div className="starting-techniques" aria-label="代表技能">
        {pack.skills.filter(s=>['A','S','D'].includes(s.slotKey)).map(skill=>{
          const label=skillTitle(skill);
          return <span key={skill.id} title={label}><SkillIcon id={skill.id}/>{label.replace(/\s*·\s*/g,'·').replace(/\s*[(（].*$/,'')}</span>;
        })}
      </div>}
      {weapon && <EquipmentIcon id={weapon.id} large/>}
    </div> : <div className="class-no-results">{caption("没有匹配的职业，试试「百兵剑士」「光剑」或「拔刀式」。")}
      <button type="button" className="tide-btn" onClick={()=>setQuery('')}>清空搜索</button></div>}
    {mode!=='existing' && <div ref={choicesHost} key={family+term} className="class-list" role="group" aria-label="职业一览">
      {list.map(id=><button className="class-option" key={id} title={classTitle(id)} type="button" aria-pressed={id===job}
        onClick={()=>{setJob(id);if(term)setFamily('all');}}>
        <img src={portraitURL(id)} alt="" loading="lazy"/><span>{classTitle(id)}<small>
          {weaponTypeName(id==='slayer_novice'?'katana':JOB_LABELS_CN[id].allowedWeapons[0])}</small></span>
      </button>)}
    </div>}
    <p>{!list.length?'清空搜索可返回职业列表。':job==='slayer_novice'?caption("经典路线 · 先体验缚刃者基础招式，达到 Lv.18 并通关夜幕雷墟后可接转职试炼。"):
      (signature?'Lv.'+playLevel(signature,CURRENT_WEAPON_RULES)+' 可体验「'+skillTitle(signature)+'」。':'从 Lv.1 开始，技能逐级解锁。')+caption("达到 Lv.18 并通关夜幕雷墟后可参加职业试炼。")}</p>
    <div className="class-submit">
      {mode!=='existing' && <>
        <input className="tide-select" aria-label="角色名" maxLength={16} autoComplete="off"
          placeholder="输入新角色名（可留空）" value={name}
          onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onChange={e=>setName(e.target.value)}/>
        <button
          type="button"
          className="tide-btn"
          aria-label="打开角色名屏上键盘"
          onClick={() => {
            window.dispatchEvent(
              new CustomEvent('tidemark-open-vkb', {
                detail: {
                  title: '输入角色名',
                  initialValue: name,
                  maxLength: 16,
                  onSubmit: (val: string) => setName(val),
                },
              }),
            );
          }}
        >
          屏上键盘
        </button>
      </>}
      <button disabled={!weapon || !list.length} className="tide-btn primary" type="submit">
        {first?'创建角色并出发':mode==='existing'?'为当前角色选择职业':'+ 创建独立新角色'}</button>
    </div>
  </form>;
}
