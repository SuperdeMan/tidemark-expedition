import { monsterName, stageName, savedStageName, caption } from '@core/displayNames';
import {useState} from 'react';
import {checkpointTitle} from '@core/campaignRoutes';
import {captainOrder,orderTip} from '@core/campaignCaptains';
import { chapterLetter,campaignMaps,stageTip } from '@core/journey';
import { DIFFICULTY_PARAMS, type ActiveRunSnapshot,type DungeonDefinition,type DungeonDifficulty,
  type M1CampaignData,type PlayerCampaignProfile } from '@core/index';
import { artURL } from '@render/worldLooks';

interface Props {
  profile:PlayerCampaignProfile;
  world:M1CampaignData;
  checkpoint:ActiveRunSnapshot|null;
  difficulty:DungeonDifficulty;
  focus:DungeonDefinition;
  hell:string;
  insufficient:boolean;
  target?:string;
  training?:string;
  onTraining:()=>void;
  openBook:()=>void;
  onEquip:()=>void;
  onResume:()=>void;
  onLaunch:(d:DungeonDefinition,difficulty:DungeonDifficulty,hell:boolean)=>void;
  onReset:()=>void;
  onClaim:()=>void;
}

export function JourneyPanel({profile,world,checkpoint,difficulty,hell,insufficient,focus:d,target,training,onTraining,onEquip,
  onResume,onLaunch,onReset,onClaim,openBook}:Props) {
  const [skip,setSkip]=useState(false);
  const maps=campaignMaps(world);
  const n=maps.filter(m=>profile.clearedDungeons.includes(m.id)).length;
  const route=target && world.dungeonById[target];
  const behind = route && route.id!==d.id;
  const pending=profile.pendingSettlement;
  const worn=profile.equipped.weapon;
  const canImprove=profile.level>=65 && (worn?.levelReq??0)<45;
  const isHell=!!hell && d.recommendedLevel[1]>=45;
  const resume=checkpoint && !pending && !target;
  const mentor=training && !target && !resume;
  const stage=world.dungeonById[pending?.dungeonId ?? (resume ? checkpoint.dungeonId : d.id)] ?? d;
  const title=pending ? savedStageName(pending) : resume ? savedStageName(checkpoint) : mentor ? training : stageName(d);
  const order=captainOrder(d.bossId,1,false);
  const message=pending ? '通关奖励已经锁定，领取后可继续冒险。' :
    resume ? checkpointTitle(stage,checkpoint.currentRoomCoord,checkpoint.weaponRules??8)+'　·　HP '+checkpoint.playerHp+'　·　从本次出征继续' :
    mentor ? (profile.jobId==='slayer_novice'?caption("盲剑师 轻叩木剑：“苔岭防线的试炼已经通过，接下来该由你自己选择剑道流派了。”前往职业导师处转职。"):'导师在公会等你。选择新的招式，解锁下一段旅程。') :
    behind ? '目标「'+stageName(route)+'」尚未开放。先从这里打通前置路线。' :
    d.id==='gf_shadow_thunderland' && profile.jobId!=='slayer_novice'?'达到 Lv.18 并通关此处，可找职业导师接取转职试炼。':order?
      monsterName(world.monsterById[d.bossId])+'　'+orderTip(order)+'。'+(d.rooms.some(r=>r.patrol?.formation==='outpost')?'拿下蓝旗哨站可削韧并延缓首领起手。':'') :stageTip(d);
  const letter=!pending && !mentor && !resume && !behind && chapterLetter(profile,d.id);
  const image=artURL('thumbs',stage.theme==='lorien_forest'?'lorien-path':stage.theme);
  return <section aria-label="冒险指引" className="journey-panel" style={{backgroundImage:
    'linear-gradient(90deg,#100e13f2 0%,#151218b0 68%,#100e1370),linear-gradient(0deg,#110f14aa,transparent),url("'+image+'")'}}>
    <div className="journey-kicker">
      <span>{pending?'等待领取':resume?'未完成的出征':mentor?'职业突破':target?'任务追踪':n===maps.length?'终局探索':'主线战役'}</span>
      <button type="button" className="book-link" onClick={openBook}>旅程手记</button>
      <span>{n} / {maps.length}</span>
    </div>
    <h2>{title}</h2>
    <p>{message}</p>
    {letter && <div className="chapter-note">
      <button type="button" className="journey-link" onClick={()=>setSkip(!skip)}>{skip?'展开来信':'收起来信'}</button>
      <b>{letter.speaker}</b>{!skip && '　'+letter.line}
    </div>}
    <div className="journey-actions">
      <button className="journey-go" disabled={!pending && !resume && !mentor && isHell && insufficient} onClick={pending ? onClaim : resume ? onResume :
        mentor ? onTraining : ()=>onLaunch(d,difficulty,isHell)}>
        {pending?'查看奖励':resume?'继续出征':mentor?'前往导师':isHell && insufficient?'深渊票不足':'正式出征 · '+DIFFICULTY_PARAMS[difficulty].labelCn+(isHell?' · '+hell:'')} <span>❯</span>
      </button>
      {target ? <button className="journey-link" onClick={onReset}>回到主线</button> :
        (canImprove || profile.inventory.length>0) &&
        <button className="journey-link" onClick={onEquip}>{canImprove?'制作武器':'查看战利品'}</button>}
    </div>
  </section>;
}
