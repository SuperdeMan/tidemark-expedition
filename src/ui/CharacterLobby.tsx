import { JOB_LABELS_CN } from './jobNames';
import { savedStageName, stageName, caption } from '@core/displayNames';
import React, { useState } from 'react';
import {
  formatVoyageClassTitle,
  isVoyage,
  validateCharacterName,
  type AccountSaveState,
  type ActiveRunSnapshot,
  type M1CampaignData,
  type PlayableJobId,
  type PlayerCampaignProfile,
  type SimulationConfigData,
} from '@core/index';
import { artURL,portraitURL,sceneURL,stageKey } from '@render/worldLooks';
import {expeditionFocus,preferredDifficulty} from './expeditionFocus';
import {DIFFICULTY_PARAMS} from '@core/progression';
import {useMenuShortcut} from './useMenuShortcut';
import { CharacterChoice } from './CharacterChoice';
import { SettingsButton } from './PlaySettings';
import { APP_DISPLAY_TITLE, APP_VERSION_TAG } from './surfaceNames';

interface Props {
  account: AccountSaveState;
  activeProfile: PlayerCampaignProfile;
  activeCheckpoint: ActiveRunSnapshot | null;
  coreData: SimulationConfigData;
  m1Data: M1CampaignData;
  saveNotice?: string | null;
  onEnterTown: () => void;
  inspectHero:(id:string)=>{pending?:string;room?:string};
  manageDispatch:()=>void;
  viewReward:()=>void;
  onOpenSettings: () => void;
  onResumeCheckpoint: () => void;
  onSwitchCharacter: (characterId: string) => void;
  onCreateCharacter: (name: string, job: PlayableJobId) => void;
  onRenameCharacter: (characterId: string, nextName: string) => { ok: boolean; error?: string };
  onOpenVkb?: (opts: { title: string; initialValue: string; maxLength: number; onSubmit: (val: string) => void }) => void;
}

const AWAKENING_LABEL = ['未觉醒', '一次觉醒', '二次觉醒', '真·觉醒'] as const;

/**
 * B4-18: Multi-Character Lobby shown on startup when >= 1 saved characters exist and accessible from Town Hub.
 * Strictly read-only on display: never auto-starts combat, auto-claims pending rewards, or switches active character.
 */
export const CharacterLobby: React.FC<Props> = ({
  account,
  activeProfile,
  activeCheckpoint,
  coreData,
  m1Data,
  saveNotice,
  onEnterTown,inspectHero,manageDispatch,viewReward,
  onOpenSettings,
  onResumeCheckpoint,
  onSwitchCharacter,
  onCreateCharacter,
  onRenameCharacter,
  onOpenVkb,
}) => {
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const {focus,town}=expeditionFocus(m1Data,activeProfile);
  const pending=activeProfile.pendingSettlement;
  const location=pending?savedStageName(pending):activeCheckpoint?savedStageName(activeCheckpoint):stageName(focus);
  const stage=m1Data.dungeonById[pending?.dungeonId??activeCheckpoint?.dungeonId??'']??focus;
  const rank=pending?.difficulty??activeCheckpoint?.difficulty??preferredDifficulty(activeProfile);
  const [search,setSearch]=useState('');
  const [records]=useState(()=>new Map(account.characters.filter(c=>c.characterId!==activeProfile.characterId)
    .map(c=>[c.characterId,inspectHero(c.characterId)])));
  const term=search.trim().toLocaleLowerCase();
  const heroes=account.characters.filter(c=>!term||[c.characterName,JOB_LABELS_CN[c.jobId].base,
    JOB_LABELS_CN[c.jobId].lineageCn].some(value=>value.toLocaleLowerCase().includes(term)))
    .sort((a,b)=>Number(b.characterId===activeProfile.characterId)-Number(a.characterId===activeProfile.characterId));
  useMenuShortcut(e=>{
    if(e.key!=='Escape' || e.defaultPrevented || e.repeat || e.isComposing || composing ||
      document.querySelector('[role=dialog],[role=alertdialog],dialog[open]'))return;
    e.preventDefault();
    if(renamingId){setRenamingId(null);setRenameError(null);}
    else if(creating)setCreating(false);
    else if(search)setSearch('');
    else onEnterTown();
  });

  const startRename = (characterId: string, currentName: string) => {
    setRenamingId(characterId);
    setRenameDraft(currentName);
    setRenameError(null);
  };

  const commitRename = () => {
    if (!renamingId || composing) return;
    const check = validateCharacterName(renameDraft);
    if (!check.ok) {
      setRenameError(check.error);
      return;
    }
    const res = onRenameCharacter(renamingId, check.name);
    if (!res.ok) {
      setRenameError(res.error ?? '改名失败，请重试。');
      return;
    }
    setRenamingId(null);
    setRenameError(null);
  };

  return (
    <div className="first-character-shell character-lobby-shell" data-focus-scope="character-lobby"
      style={{'--lobby-scene':'url("'+artURL('scenes','town-'+town)+'")'} as React.CSSProperties}>
      <section className="section-card first-character-card character-lobby-card" aria-label="角色大厅">
        <div className="section-label">
          <span>{APP_DISPLAY_TITLE} · 角色大厅</span>
          <span>
            v{APP_VERSION_TAG} · 共 {account.characters.length} 名角色 · 金库 {account.sharedVault.length} 件
          </span>
          <SettingsButton open={onOpenSettings}/>
        </div>

        {!creating && <><div className="lobby-journey" style={{backgroundImage:'linear-gradient(90deg,#120e16fc,#181019ad 53%,#110d181c),url("'+sceneURL(stageKey(stage,stage.rooms[0]))+'")'}}>
          <small>{pending?'通关奖励待领取':activeCheckpoint?'上次出征':'建议出征地点'}　·　{DIFFICULTY_PARAMS[rank].labelCn}</small>
          <strong>{location}</strong>
          <span>{activeProfile.characterName}　·　已通关 {activeProfile.clearedDungeons.filter(id=>m1Data.dungeonById[id]).length} / {m1Data.dungeons.length}</span>
        </div>
        {saveNotice && (
          <div className="save-warning-inline" role="status">
            {saveNotice}
          </div>
        )}

        {account.characters.length>2 && <div className="lobby-filter">
          <input className="tide-select" type="search" aria-label="查找已建角色" value={search}
            placeholder="按角色名、职业或职业系查找" onChange={e=>setSearch(e.target.value)}/>
          {search && <button className="tide-btn" data-gamepad-back={!renamingId||undefined} onClick={()=>setSearch('')}>清空</button>}
          <span>{heroes.length} / {account.characters.length} 名</span>
        </div>}
        {!heroes.length && <p className="task-note">没找到这个角色。清空搜索可查看全部角色。</p>}
        <div className="lobby-character-grid" role="list" aria-label="已建角色列表">
          {heroes.map((ch) => {
            const isActive = ch.characterId === activeProfile.characterId;
            const away=account.clubLedger?.activeDispatch?.dispatchedCharacterId===ch.characterId;
            const room=isActive?(activeCheckpoint?savedStageName(activeCheckpoint):undefined):records.get(ch.characterId)?.room;
            const reward=isActive?(pending?savedStageName(pending):undefined):records.get(ch.characterId)?.pending;
            const isRenaming = renamingId === ch.characterId;
            const meta = JOB_LABELS_CN[ch.jobId];

            return (
              <article
                key={ch.characterId}
                role="listitem"
                className={`lobby-char-card ${isActive ? 'selected' : ''}`}
                data-character-id={ch.characterId}
                data-active={isActive ? 'true' : 'false'}
              >
                <div className="lobby-char-head">
                  <img className="class-face" src={portraitURL(ch.jobId)} alt="" />
                  <div className="lobby-char-meta">
                    <div className="lobby-char-title">
                      <strong>{ch.characterName}</strong>
                      {isActive && <span className="lobby-badge active">当前角色</span>}
                      {away && <span className="lobby-badge room">派遣中</span>}
                      {room && !reward && <span className="lobby-badge room" title={room}>有房门进度</span>}
                      {reward && <span className="lobby-badge reward" title={reward}>有待领结算</span>}
                    </div>
                    <div className="weapon-sub">
                      Lv.{ch.level} ·{' '}
                      {isVoyage(ch.jobId)
                        ? formatVoyageClassTitle(ch.jobId, account.playOptions?.displayTitleMode ?? 'dual', meta.base)
                        : meta.base}{' '}
                      · {AWAKENING_LABEL[ch.awakeningTier ?? 0]}
                    </div>
                    {!isActive && (room||reward) && <small className="lobby-progress">{reward?'待领 · '+reward:'续玩 · '+room}</small>}
                  </div>
                </div>

                {isRenaming ? (
                  <div className="lobby-rename-box" role="group" aria-label="修改角色名">
                    <input
                      className="tide-select"
                      aria-label="输入新角色名"
                      maxLength={16}
                      autoFocus
                      value={renameDraft}
                      onCompositionStart={() => setComposing(true)}
                      onCompositionEnd={() => setComposing(false)}
                      onChange={(e) => {
                        setRenameDraft(e.target.value);
                        setRenameError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !composing) {
                          e.preventDefault();
                          commitRename();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setRenamingId(null);
                          setRenameError(null);
                        }
                      }}
                    />
                    {onOpenVkb && (
                      <button
                        type="button"
                        className="tide-btn"
                        onClick={() =>
                          onOpenVkb({
                            title: '修改角色名',
                            initialValue: renameDraft,
                            maxLength: 16,
                            onSubmit: (val) => setRenameDraft(val),
                          })
                        }
                      >
                        屏上键盘
                      </button>
                    )}
                    <button type="button" className="tide-btn primary" onClick={commitRename}>
                      保存名称
                    </button>
                    <button
                      type="button"
                      className="tide-btn"
                      data-gamepad-back
                      onClick={() => {
                        setRenamingId(null);
                        setRenameError(null);
                      }}
                    >
                      取消
                    </button>
                    {renameError && (
                      <div className="lobby-error" role="alert">
                        {renameError}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="btn-row lobby-char-actions">
                    {isActive ? (
                      <>
                        <button
                          type="button"
                          className="tide-btn primary"
                          autoFocus
                          data-default-focus="lobby-continue"
                          data-gamepad-back={!renamingId&&!search||undefined}
                          onClick={onEnterTown}
                        >
                          进入城镇
                        </button>
                        {reward && <button type="button" className="tide-btn active" onClick={viewReward}>查看通关奖励</button>}
                        {room && !reward && (
                          <button type="button" className="tide-btn active" onClick={onResumeCheckpoint}>
                            继续攻略 ({savedStageName(activeCheckpoint!)})
                          </button>
                        )}
                      </>
                    ) : (
                      away?<button type="button" className="tide-btn" onClick={manageDispatch}>前往召回</button>:<button
                        type="button"
                        className="tide-btn active"
                        onClick={() => onSwitchCharacter(ch.characterId)}
                      >
                        切换角色
                      </button>
                    )}
                    <button
                      type="button"
                      className="tide-btn"
                      onClick={() => startRename(ch.characterId, ch.characterName)}
                    >
                      改名
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div></>}

        <div className="lobby-footer-bar">
          <button
            type="button"
            className="tide-btn"
            aria-expanded={creating}
            data-gamepad-back={creating || undefined}
            onClick={() => {setRenamingId(null);setCreating(v=>!v);}}
          >
            {creating ? '← 返回角色列表' : '+ 创建新角色'}
          </button>
          <small>{creating?'新角色的进度独立，账号金库与工坊等级共享。':'Esc 返回当前城镇'}</small>
        </div>

        {creating && (
          <div className="lobby-create-wrap">
            <CharacterChoice
              mode="additional"
              core={coreData}
              world={m1Data}
              displayTitleMode={account.playOptions?.displayTitleMode}
              onChoose={(name, job) => {
                onCreateCharacter(name || `${caption("澜陆勇者 #")}${account.characters.length + 1}`, job);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
};
