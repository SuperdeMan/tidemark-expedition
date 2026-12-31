import { JOB_LABELS_CN } from './jobNames';
import { monsterName, stageName, displayText, caption, regionName } from '@core/displayNames';
import {useTownField} from './TownTrail';
import {useState} from 'react';
import {
  DIFFICULTY_PARAMS,
  buildAwakeningCeremonyScript,
  canReplayAwakeningCeremony,
  type AccountKeybindings,
  type AwakeningCeremonyScript,
  type AwakeningCeremonyTier,
  type DungeonDifficulty,
  type M1CampaignData,
  type PendingClearSettlement,
  type PlayerCampaignProfile,
  type SimulationConfigData,
} from '@core/index';
import {bestFor,formatTicks,nextSeal,objectiveReading,qualifies,sealPayText,trialGoal} from '@core/journeyBook';
import {routeJunction,trailRewards} from '@core/sideRoutes';
import {accessibleStage,campaignMaps,chapterArchiveEntry} from '@core/journey';
import {AwakeningCeremony} from './AwakeningCeremony';
import {sceneURL,stageKey} from '@render/worldLooks';
import {StageThumbnail} from './WorldArtUI';
import './journeyBook.css';

const letters:Record<string,[string,string]>={
  lorien_deep:[caption("芙宁收起旅馆门前的信号灯。“北边的灯棚还有两盏灯没灭。把灯芯扶正，雾林外迷路的渡船就能看见岸边。”"),caption("芙宁捎来一段系好的双环红绳。“你点亮的灯把迷路的旅人和渡船都带回来了。我把双环系在了城门灯下，进城就能看见。”")],
  sky_golem_tower:['塔边的小升降机停了。去浮石平台搭把手，工匠们还等着把最后一批石料运上来。','升降机重新响起来了。栏杆上多了一枚小石鸟，嘴里衔着你的徽印。'],
  sky_castellan_chamber:['回廊的镜片总会早一步映出雷光。帮守塔人记下第一道光落在哪里。','磨镜师把裂纹修成了星图。下次雷暴来临时，塔顶会先亮起一盏灯。'],
  beh_first_spine:['沉船的木箱里还有干燥的药草。沿骨脊向下找，别踩断箱子上的旧绳结。','药草交到了船医手里。晾晒架上已经挂满一排排新扎好的小包。'],
  beh_second_spine:['一只信鸥落在北侧栈桥，脚上的铜筒还封着蜡。把它的信带回码头。','信只有五个字，写的是「明早涨大潮」。岸边的渔船当晚就都系牢了。'],
  und_molten_cavern:['北边冶炉的火快熄了。守炉人只求你带出一块还发红的炉心。','新炉里冒出了第一粒火星。守炉人拿它烧成了一颗透亮的玻璃珠。'],
  und_dark_elf_cemetery:['哨兵听见断桥那头有马蹄声。找到南侧哨点，等对方露出冲锋的方向。','桥头挂起了两串风铃。铁骑刚一转身，守夜人就能听到铃声。'],
  snow_ice_palace:['冰下还封着上一支队伍的粮袋。巡山人认得袋子上那枚蓝色的结。','雪线外升起了炊烟。粮袋里的一小撮种子被留到了春天。'],
  snow_skasa_lair:['向南走有一处背风坡。给迷路的人留几根路标，也让自己喘口气。','新的路标一直通到山下。最后一根上系着旅人送给你的旧围巾。'],
  myre_hamelin:['钟楼的第四声总是慢半拍。进北侧密道，看看是谁卡住了传动轮。','钟楼准点报时。钟匠把卡住齿轮的那枚旧钱打成了护身符。'],
  ancient_vilmark:['冷却阀室还有一条旁路。打开北边的阀门，别让蒸汽烧坏了记事簿。','蒸汽散去，簿子上显出一页学徒名单。他们的工号终于有了名字。'],
  gh_supply_line:['港外还压着一车帆布。护送员要赶在日落前取回它，给伤员搭个棚子。','夜里下了场雨。棚子顶住了，门口的一双双鞋也都是干的。'],
  oc_pirates_train:['最末一节客舱从里面锁住了。绕到南侧，听听车轮声里有没有人敲门。','乘客留下了一张打孔的旧票。下一站的站名已经被海水泡花了。'],
  tg_great_blaze:['钟楼里藏着旧城的水巷图。在火烧到塔尖之前，把图纸带到北边。','水巷图上添了一条新线。沿这条路，最后一批人也撤出了火场。'],
  ps_grandine:['北侧备用机房能接上保险。抢修后首领初始韧性降低，还能自动切断一次失控的过载。','主闸合上了。城里第一盏亮起来的灯，照着车站的归家时刻表。'],
  ta_ghost_train:['末节行李车里有一只写了地址的皮箱。去北边找找，也许还有人在等它。','箱里只有一沓空白明信片。收件人在第一张上画下了今天的海。'],
  anton_black_volcano:['观测站的仪表还在转。记录最后一次读数，趁南面的岩道尚未封闭撤出来。','记录纸的末尾是一条平直的线。观测员终于把一直背着的闹钟停了。'],
};

type Props={
  profile:PlayerCampaignProfile;
  world:M1CampaignData;
  coreData?:SimulationConfigData;
  keybindings?:AccountKeybindings;
  lowFlash?:boolean;
  muted?:boolean;
  difficulty:DungeonDifficulty;
  locate:(id:string,rank:DungeonDifficulty)=>void;
  back:()=>void;
};

export function JourneyBookView({profile,world,coreData,keybindings,lowFlash,muted,difficulty,locate,back}:Props){
  const book=profile.journey;
  const routes=world.dungeons.flatMap(map=>map.rooms.flatMap(r=>r.side?[{map,room:r,side:r.side}]:[]));
  const completed=routes.filter(row=>book?.trails[row.map.id]?.sealed).length;
  const [id,setId]=useTownField<string>('id',()=>routes.find(row=>!book?.trails[row.map.id]?.sealed)?.map.id??routes[0].map.id);
  const [query,setQuery]=useTownField<string>('query','');
  const term=query.trim().toLowerCase();
  const [filter,setFilter]=useTownField<'all'|'todo'|'done'>('filter','all');
  const [rank,setRank]=useTownField<DungeonDifficulty>('rank',difficulty);
  const list=routes.filter(row=>(filter==='all'||!!book?.trails[row.map.id]?.sealed===(filter==='done')) &&
    (!term || [stageName(row.map),regionName(row.map),row.side.name,trialGoal[row.side.reward]].join(' ').toLowerCase().includes(term)));
  const chosen=list.find(row=>row.map.id===id)??list[0];
  const step=chosen && accessibleStage(world,profile,chosen.map.id);
  const trail=chosen && book?.trails[chosen.map.id];
  const story=chosen && letters[chosen.map.id];
  const last=book?.recent??[];
  const mainCleared = campaignMaps(world).filter((d) => profile.clearedDungeons.includes(d.id));
  const [chapterReviewOpen, setChapterReviewOpen] = useTownField<boolean>('review',false);
  const [chapterQuery,setChapterQuery]=useTownField<string>('chapterQuery','');
  const chapters=mainCleared.filter(d=>[regionName(d),stageName(d),world.monsterById[d.bossId] && monsterName(world.monsterById[d.bossId])].join(' ').includes(chapterQuery.trim()));
  const [selectedChapterId, setSelectedChapterId] = useTownField<string>('chapter','');
  const [replayCeremony, setReplayCeremony] = useState<AwakeningCeremonyScript | null>(null);
  const activeChapterId=chapters.find(d=>d.id===selectedChapterId)?.id??chapters.at(-1)?.id??'';
  const activeArchive = activeChapterId ? chapterArchiveEntry(profile, activeChapterId) : null;
  return <section className="journey-book" aria-label="旅程手记">
    <header>
      <div><small>冒险者公会　/　{profile.characterName}</small><h2>冒险手记</h2></div>
      <div className="book-marks"><strong>{completed} <small>/ {routes.length}</small></strong> 枚印记
        <div>{routes.map(row=><i key={row.map.id} className={book?.trails[row.map.id]?.sealed?'done':''}/>)}</div></div>
      <button type="button" autoFocus className="tide-btn" onClick={back}>返回战役地图</button>
    </header>
    {/* F13 & F15: Main-story chapter reflection archive (回看来信) + Awakening ceremony replay */}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
      <button
        type="button"
        className={`tide-btn ${chapterReviewOpen ? 'active' : ''}`}
        aria-expanded={chapterReviewOpen} onClick={() => setChapterReviewOpen((v) => !v)}
      >
        {chapterReviewOpen?'收起来信与通关回响':'回看来信与通关回响'}　{mainCleared.length} / {campaignMaps(world).length}
      </button>
      {([1, 2, 3] as AwakeningCeremonyTier[]).map((tier) =>
        canReplayAwakeningCeremony(profile, tier) ? (
          <button
            key={tier}
            type="button"
            className="tide-btn"
            onClick={() => setReplayCeremony(buildAwakeningCeremonyScript(profile, tier, true))}
          >
            重看{tier === 1 ? '一觉' : tier === 2 ? '二觉' : '真觉'}仪式
          </button>
        ) : null,
      )}
    </div>
    {chapterReviewOpen && (
      <section className="section-card" aria-label="主线通关回看来信" style={{ marginBottom: 12 }}>
        <div className="section-label">
          <span>主线来信 · 回看不重复发奖</span>
          <span>已通关 {mainCleared.length} 关</span>
        </div>
        {mainCleared.length === 0 ? (
          <p className="weapon-sub">尚未通关主线关卡，首通任意主线后即可在此回看来信与战后回响。</p>
        ) : (
          <>
            <input type="search" className="tide-select book-search" value={chapterQuery} aria-label="搜索通关来信" placeholder="按关卡、地区或领主查找来信" onChange={e=>setChapterQuery(e.target.value)}/>
            {!chapters.length && <p className="task-note">没有相关来信。试试已经通关的主线关卡。</p>}
            <div className="archive-chapters">
              {chapters.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`tide-btn ${activeChapterId === d.id ? 'active' : ''}`}
                  aria-pressed={d.id===activeChapterId}
                  onClick={() => setSelectedChapterId(d.id)}
                >
                  {regionName(d)} · {stageName(d)}
                </button>
              ))}
            </div>
            {activeArchive && (
              <div className="book-letter">
                <strong>
                  {displayText('stage/'+activeArchive.stageId+'/name',world.dungeonById[activeArchive.stageId]?.name ?? activeArchive.stageId)} · {activeArchive.speaker} 的原始来信与通关回响
                </strong>
                <p>
                  <small>【原始来信】</small> {activeArchive.before}
                </p>
                <p><small>【通关回响】</small> {activeArchive.after}</p>
                <button className="tide-btn" type="button" onClick={()=>locate(activeChapterId,rank)}>在地图中查看</button>
              </div>
            )}
          </>
        )}
      </section>
    )}
    {replayCeremony && (
      <AwakeningCeremony
        script={replayCeremony}
        coreData={coreData}
        keybindings={keybindings}
        lowFlash={lowFlash}
        muted={muted}
        onClose={() => setReplayCeremony(null)}
      />
    )}
    <div className="book-split">
      <div className="book-routes">
        <div className="book-filters" role="group" aria-label="筛选委托">
          {([['all','全部'],['todo','未完成'],['done','已盖印']] as const).map(([key,label])=>
            <button type="button" aria-pressed={filter===key} key={key} onClick={()=>setFilter(key)}>{label}</button>)}
        </div>
        <input className="tide-select book-search" aria-label="查找支路委托" placeholder="委托、地区或关卡名"
          type="search" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="book-index" key={query+filter}>
          {list.map(({map,side})=>{
            const seal=book?.trails[map.id];
            return <button type="button" key={map.id} onClick={()=>setId(map.id)} aria-pressed={chosen.map.id===map.id}>
              <StageThumbnail theme={map.theme}/>
              <span><small>{stageName(map)}</small><b>{side.name}</b></span>
              <em className={seal?.sealed?'done':''}>{seal?.sealed?'已盖印':seal?'已到访':'未到访'}</em>
            </button>;
          })}
          {!list.length && <p>{term?'没有匹配的委托，试试地区名或部分名称。':filter==='done'?'还没有印记。完成任意支路委托后，回城就能读到回信。':'所有支路都已盖印。'}</p>}
        </div>
      </div>
      {chosen && <article className="book-page">
        <div className="book-scene" style={{backgroundImage:'linear-gradient(0deg,#16171dfc,transparent 96%), url("'+sceneURL(stageKey(chosen.map,chosen.room))+'")'}}>
          <span>{regionName(chosen.map)}　/　{stageName(chosen.map)}</span>
          <h3>{chosen.side.name}</h3>
          <span>{routeJunction(chosen.room.coord).turn}向{routeJunction(chosen.room.coord).direction}　·　{trailRewards[chosen.side.reward]}{chosen.map.id==='lorien_deep' && ' · 首次预警 +0.4 秒'}</span>
        </div>
        <div className="book-letter">
          <strong>{trail?.sealed?'寄给你的回信':'沿途来信'}</strong>
          <p>{story?.[trail?.sealed?1:0]}</p>
        </div>
        <div className="book-goal">
          <div><small>{trail?.sealed?'委托完成':'清理支路后达成'}</small>
            <b>{trialGoal[chosen.side.reward]}</b>
            <span>{trail?.sealed?'已领取':'首达奖励'}　{sealPayText}</span></div>
          {step && <button type="button" className="journey-go" onClick={()=>locate(chosen.map.id,rank)}>
            {step.id===chosen.map.id?'定位关卡':'查看前置路线'}　›</button>}
        </div>
        <div className="book-best">
          <select aria-label="纪录难度" value={rank} onChange={e=>setRank(e.currentTarget.value as DungeonDifficulty)}>
            {(Object.keys(DIFFICULTY_PARAMS) as DungeonDifficulty[]).map(v=>
              <option key={v} value={v}>{DIFFICULTY_PARAMS[v].labelCn}</option>)}
          </select>
          {[false,true].map(side=>{
            const best=bestFor(profile,chosen.map.id,rank,side);
            return <span key={String(side)}>{side?'绕行':'直达'}最快 <b>{best?formatTicks(best.ticks):'—'}</b>
              {best && <small>{JOB_LABELS_CN[best.job].base}</small>}</span>;
          })}
        </div>
        <p className="book-caption">普通战役各难度均可收信。整局用过助航或旧房门缺少助航记录时，不计最快时间。深渊、沙盘和练习不记入手记。</p>
      </article>}
      {!chosen && <div className="book-empty"><h3>{term?'暂无匹配委托':filter==='done'?'第一枚印记在等你':'委托全部完成'}</h3>
        <button type="button" className="tide-btn" onClick={()=>{setFilter('all');setQuery('');}}>查看全部委托</button></div>}
    </div>
    <div className="book-recent">
      <h3>最近通关 <small>累计 {book?.runs??0} 次　战斗计时 {formatTicks(book?.ticks??0)}</small></h3>
      {!last.length && <p>通关并领取翻牌后，最近的成绩会出现在这里。</p>}
      {last.map((row,i)=><button type="button" key={i} onClick={()=>locate(row.stage,row.difficulty)}>
        <b>{displayText('stage/'+row.stage+'/name',world.dungeonById[row.stage]?.name??row.stage)}
          {!!row.fragments && <small>　{caption("裂隙碎片 +")}{row.fragments}</small>}</b>
        <span>{JOB_LABELS_CN[row.job].base}</span>
        <span>{DIFFICULTY_PARAMS[row.difficulty].labelCn} · {row.side?'绕行':'直达'}{row.assisted?' · 助航':row.priorAssistUnknown?' · 旧房门未计时':''}</span>
        <span>受击 {row.taken}　连击 {row.combo}</span>
        <strong>{formatTicks(row.ticks)}</strong>
        <em>{row.rank}</em>
      </button>)}
    </div>
  </section>;
}

export function ClearRecord({result,profile}:{result:PendingClearSettlement;profile:PlayerCampaignProfile}){
  const f=result.field;
  if(!f)return null;
  const best=bestFor(profile,result.dungeonId,result.difficulty,!!f.side);
  return <div className="book-result">
    <span>{f.side?'绕行':'直达'}　{formatTicks(f.ticks)}　{f.assisted?'助航 · 不计最快':f.priorAssistUnknown?'旧房门 · 不计最快':best ? f.ticks<best.ticks ?
      '快了 '+((best.ticks-f.ticks)/60).toFixed(2)+' 秒' : '此前最快 '+formatTicks(best.ticks) : '首份纪录'}</span>
    {f.side && <strong>{nextSeal(profile,result)?'委托达成 · 领取翻牌时获得 '+sealPayText :
      qualifies(f)?'委托已盖印 · '+objectiveReading(f) :
      objectiveReading(f)+'　·　挑战目标 '+trialGoal[f.side]}</strong>}
  </div>;
}
