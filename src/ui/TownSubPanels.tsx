import { JOB_LABELS_CN } from './jobNames';
import { gearName, skillName, displayText, caption } from '@core/displayNames';
import React, { useContext, useState } from 'react';
import {
  BUILD_TRANSFORMS,
  DISPATCH_ROOMS_PER_GRANT,
  EXPLORER_ASSIST_CATALOG,
  alchemyRecipe,
  canStartAlbertChallenge,
  checkSecondaryWeaponLifecycleGuard,
  claimDispatchReceipt,
  computeAltExpBonusPct,
  createDefaultAccountClubLedger,
  describeCommand,
  FIXED_SHORTCUT_SCAN_ORDER,
  assignSkillToHotbarSlotV36,
  formatKeyCodeLabel,
  isSkillAssignableToHotbar,
  migrateProfileToHotbarLayoutV36,
  type HotbarSlotKey,
  equipSkillRune,
  canLearnStealSkill,
  learnAlbertStealSkill,
  getBuffSwapSummary,
  getLearnedStealSkills,
  getStealPoolForJob,
  getV27PresetChoice,
  hasAlbertStealEligibility,
  isClassicT0Job,
  learnStealChoice,
  recallDispatchOrder,
  resolveAdventureClubProgress,
  runeFactors,
  startDispatchOrder,
  toggleBuffSwapRegisteredGear,
  toggleExplorerAssist,
  setActiveExplorerAssist,
  toggleExplorerGarrison,
  unequipSkillRune,
  updateV27PresetChoice,
  workshopQuote,
  type AccountSaveState,
  type AccountWorkshopLevels,
  type ClassId,
  type M1CampaignData,
  type PlayerCampaignProfile,
  type SimulationConfigData,
  type SkillRuneColor,
} from '@core/index';
import { chooseMentorTechnique, mentorTechniques } from '@core/combatChoices';
import { gearKind } from '@core/gearRecycle';
import {emptySlotHelp, emptySlotLabel} from './emptySlots';
import { bindingText, saveTownLayout, townSkillLoadout } from '@core/townSkillLoadout';
import {outfitStats,armorLabels} from '@core/gearInsights';
import {CURRENT_WEAPON_RULES} from '@core/types';
import { squadRoles } from '@core/antonRaid';
import {useTownField} from './TownTrail';
import { DecisionDialog, type Decision } from './DecisionDialog';
import {checkDispatchEligibility} from '@core/dispatch';
import {portraitURL} from '@render/worldLooks';
import type {Destination,TownSection} from './townDirectory';
import { CommandEditor } from './CommandEditor';
import { SaveState } from './SaveState';
import { workshopBenefit } from './workshopText';
import {GearInfoButton} from './GearBook';
import {gearMatches,itemKind,fitTag} from './gearPresentation';
import { gearNameMatches, weaponSearchKey } from './weaponReference';
import { EquipmentIcon, gearGrades, gearLabel } from './WorldArtUI';

const WORKSHOP_LABELS: Record<keyof AccountWorkshopLevels, string> = {
  disassembler: '便携分解机',
  enchanter: '附魔祭坛',
  alchemist: '炼金术台',
  animator: '控偶契约堂',
};

const RUNE_COLORS: Array<{ color: SkillRuneColor; label: string; dmg: number; cd: number; rng: number }> = [
  { color: 'purple', label: '紫符文 (+4%伤)', dmg: 4, cd: 0, rng: 0 },
  { color: 'red', label: '红符文 (+6%伤/+4%CD)', dmg: 6, cd: 4, rng: 0 },
  { color: 'blue', label: '蓝符文 (-4%CD)', dmg: 0, cd: -4, rng: 0 },
  { color: 'green', label: '绿符文 (-6%CD/-3%伤)', dmg: -3, cd: -6, rng: 0 },
  { color: 'yellow', label: '黄符文 (+8%范围)', dmg: 0, cd: 0, rng: 8 },
];

/** B4-19: Accurate top-of-bag Character Stats & Armor Mastery summary (replaces stale +20%/+8% text!). */
export const CharacterStatsStrip: React.FC<{
  profile: PlayerCampaignProfile;
  m1Data: M1CampaignData;
  core: SimulationConfigData;
}> = ({ profile, m1Data,core }) => {
  const readout=outfitStats(profile,m1Data,core);
  const {attack,flat:totals,set:sets,stats,armor:masteryV27}=readout;
  const {str,int}=stats;
  const meta = JOB_LABELS_CN[profile.jobId];
  const swap = getBuffSwapSummary(profile);
  const {fire,ice,light,dark}=stats;
  const sameElement=[ice,light,dark].every(value=>value===fire);
  return (
    <section className="section-card character-stats-strip" aria-label="角色综合属性">
      <div className="stats-bar-top">
        <span>
          <strong>综合面板 · {profile.characterName}</strong> (Lv.{profile.level} {meta.base}) · 本命{armorLabels[masteryV27.nativeMaterial]}{' '}
          {masteryV27.matchingCount}/5 ·{' '}
          {masteryV27.resonanceActive
            ? '共鸣 ×1.20'
            : `精通效果 ${Math.round(masteryV27.effectiveK*1000)/10}%`}
        </span>
        <div className="stats-primary-row">
          <span>物攻 <b>{attack.physAtk}</b></span>
          <span>魔攻 <b>{attack.magAtk}</b></span>
          <span>独立 <b>{attack.indepAtk}</b></span>
          <span>装备力智 <b>+{str}{str!==int && ' / +'+int}</b></span>
          {stats.physCrit===stats.magCrit?<span>暴击 <b>+{stats.physCrit}%</b></span>:
            <span>物暴 / 魔暴 <b>+{stats.physCrit}% / +{stats.magCrit}%</b></span>}
          <span>生命加成 <b>+{totals.hp}</b></span>
          {sameElement?(fire>0&&<span>全属强 <b>+{fire}</b></span>):<span>火 / 冰 / 光 / 暗 <b>{fire} / {ice} / {light} / {dark}</b></span>}
        </div>
      </div>
      <details className="stats-detail-fold">
        <summary>展开属性来源、精通与套装效果</summary>
        <div className="weapon-sub" style={{ marginTop: 6, lineHeight: 1.7 }}>
          <div>战役常驻效果　火强 +{stats.fire} · 冰强 +{stats.ice} · 光强 +{stats.light} · 暗强 +{stats.dark}　
            攻击属性 {readout.elements}　技能冷却缩减 {stats.cooldown}%</div>
          <div>物暴 +{stats.physCrit}% · 魔暴 +{stats.magCrit}% · 额外暴伤 +{stats.critical}% · 主黄字 +{stats.yellow}% · 生命上限 {stats.hp.toLocaleString()}</div>
          {readout.offense.whiteEntries.length>0&&<div>附加伤害　{readout.offense.whiteEntries.map(e=>e.label).join(' · ')}</div>}
          {sets.labels.map(label=><div key={label}>{label}</div>)}
          {readout.gear.tacticalFullAuraActive&&<div>战术光环 · 力量 / 智力 +600</div>}
          <div>只统计装备与精通，不含角色基础暴击、药剂、临时增益和下一次出征的契约。</div>
          <div>
            装备本体 · 力智 +{totals.str-attack.bonus.str} · 暴击 +{totals.crit-attack.bonus.crit-sets.crit}% · 生命 +{totals.hp-attack.bonus.hp-sets.hp}
          </div>
          <div>强化与荣誉 · 力智 +{attack.bonus.str} · 暴击 +{attack.bonus.crit}% · 生命 +{attack.bonus.hp} · 三攻 +{attack.bonus.attack}
            {(sets.hp>0||sets.crit>0)&&'　套装 · 生命 +'+sets.hp+' · 暴击 +'+sets.crit+'%'}
          </div>
          <div>
            本命甲精通（{armorLabels[masteryV27.nativeMaterial] ?? masteryV27.nativeMaterial}）：已穿戴 {masteryV27.matchingCount}/5 件
            {masteryV27.resonanceActive ? '（已激活5件共鸣 ×1.20）' : '（集齐5件正式防具激活共鸣 ×1.20）'}
            {masteryV27.attackSpeedPct > 0 && ` · 攻速 +${masteryV27.attackSpeedPct.toFixed(1)}%`}
            {masteryV27.castSpeedPct > 0 && ` · 施速 +${masteryV27.castSpeedPct.toFixed(1)}%`}
            {masteryV27.moveSpeedPct > 0 && ` · 移速 +${masteryV27.moveSpeedPct.toFixed(1)}%`}
            {masteryV27.physCritPct > 0 && ` · 物暴 +${masteryV27.physCritPct.toFixed(1)}%`}
            {masteryV27.magCritPct > 0 && ` · 魔暴 +${masteryV27.magCritPct.toFixed(1)}%`}
            {masteryV27.critDmgPct > 0 && ` · 爆伤 +${masteryV27.critDmgPct.toFixed(1)}%`}
            {masteryV27.maxHpPct > 0 && ` · HP +${masteryV27.maxHpPct.toFixed(1)}%`}
            {masteryV27.physDamageReductionPct > 0 && ` · 物减 +${masteryV27.physDamageReductionPct.toFixed(1)}%`}
            {masteryV27.castHyperArmor && ' · 施法霸体'}
          </div>
          <div>
            换装书：永久 {swap.purchasedLevel} 级 · 登记 {swap.registeredCount}/10 件 · 生效 {swap.effectiveLevel} 级（+
            {swap.skillAttackBonusPct.toFixed(1)}% 技攻）。
          </div>
          <div>
            防具减伤：物理 {(attack.bonus.physical / 10).toFixed(1)}% · 魔法 {(attack.bonus.magical / 10).toFixed(1)}%
            {(attack.enchant.str > 0 || attack.enchant.int > 0) &&
              ` · 附魔力量 +${attack.enchant.str} / 智力 +${attack.enchant.int}`}
          </div>
        </div>
      </details>
    </section>
  );
};

/** B4-19: Shared Account Vault & Same-Page Deposit/Withdraw migrated from Wave3SystemsPanel. */
export const SharedVaultPanel: React.FC<{
  initialItem?:string;
  account: AccountSaveState;
  profile: PlayerCampaignProfile;
  uniqueVault: boolean;
  setUniqueVault: (enabled: boolean) => void;
  onDepositVault: (gearUid: string) => void;
  onWithdrawVault: (gearUid: string) => void;
}> = ({ account, profile, uniqueVault, setUniqueVault, onDepositVault, onWithdrawVault,initialItem }) => {
  const saving = useContext(SaveState);
  const [queries,setQueries]=useState(()=>{const item=account.sharedVault.find(g=>g.templateId===initialItem);return {vault:item?gearName(item):'',bag:''}});
  const stored = new Set(account.sharedVault.map(gearKind));
  return <div className="forge-grid vault-transfer">
    {(['vault','bag'] as const).map(side=>{
      const vault=side==='vault';
      const items=vault ? account.sharedVault : profile.inventory;
      const query=weaponSearchKey(queries[side]);
      const results=items.filter(g=>!query || gearMatches(g,query)).reverse();
      const update=(text:string)=>setQueries({...queries,[side]:text});
      return <section key={side} className="section-card" aria-label={vault?'账号共享金库':'行囊存入共享金库'}>
        <div className="section-label">
          <span>{vault?'共享金库 · '+stored.size+' 款':profile.characterName+'的行囊'}</span>
          <span>{results.length} / {items.length} 件</span>
        </div>
        <div className="vault-search">
          <input type="search" className="tide-select" value={queries[side]} placeholder="输入装备名或武器类型"
            aria-label={vault?'查找要取出的装备':'查找存入金库的装备'} onChange={e=>update(e.target.value)}/>
          {queries[side] && <button className="tide-btn" onClick={()=>update('')}>清空</button>}
        </div>
        <div className="vault-tip">{vault?'所有角色共享。取出后可在行囊中穿戴。':
          <label className="vault-unique"><input type="checkbox" checked={uniqueVault} onChange={e=>setUniqueVault(e.target.checked)}/> 只存未收录</label>}</div>
        <div className="bag-list">
          {!results.length && <div className="empty-path"><strong>{query?'没有符合条件的装备':vault?'金库还是空的':'没有可存入的装备'}</strong>
            <p>{query?'换个关键词，或清空搜索查看全部。':vault?'把不常用的装备从行囊存进这里，换个角色就能使用。':'卸下已穿戴的装备，或出征获取战利品。'}</p></div>}
          {results.map(item=>{
            const duplicate=!vault && stored.has(gearKind(item));
            const blocked=!vault && !checkSecondaryWeaponLifecycleGuard(profile,item.uid,'vault_deposit').allowed;
            return <div key={item.uid} className="bag-row">
              <EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/>
              <div>
                <strong data-quality={item.rarity}>{gearLabel(item)}</strong> <GearInfoButton compact item={item} context={vault?'共享金库':'行囊存入'}/>
                <small>{gearGrades[item.rarity]} · Lv.{item.levelReq} · {itemKind(item)} {fitTag(profile,item)}{blocked?' · 请先解除副武器登记':duplicate?' · 金库已有同款':''}</small>
              </div>
              <button type="button" className={'tide-btn'+(vault?' active':'')}
                disabled={saving!=='ready' || blocked || (uniqueVault && duplicate)}
                onClick={()=>vault?onWithdrawVault(item.uid):onDepositVault(item.uid)}>
                {vault?'取出到当前角色':blocked?'已登记':uniqueVault && duplicate?'金库已有':'存金库'}
              </button>
            </div>;
          })}
        </div>
      </section>;
    })}
  </div>;
};

/** B4-19: Account-shared 4 Workshop Tech Trees migrated from Wave3SystemsPanel into Forge & Workshop. */
export const WorkshopUpgradesPanel: React.FC<{
  account: AccountSaveState;
  profile: PlayerCampaignProfile;
  onUpgradeWorkshop: (branch: keyof AccountWorkshopLevels, level: number, name: string) => void;
}> = ({ account, profile, onUpgradeWorkshop }) => (
  <section className="section-card" data-town-section="upgrade" aria-label="冒险团四大副职业工坊升级">
    <div className="section-label">
      <span>冒险团工坊升级</span>
      <span>全角色共享等级 · 当前角色出资</span>
    </div>
    <div className="workshop-ranks">
      {(Object.keys(WORKSHOP_LABELS) as Array<keyof AccountWorkshopLevels>).map((key) => {
        const lv = account.workshopLevels[key];
        const { maxed, cap, goldCost, cubeCost } = workshopQuote(key, lv);
        const missing =
          profile.materials.gold < goldCost
            ? '金币不足'
            : profile.materials.colorlessCubes < cubeCost
              ? '无色不足'
              : '';
        const title = WORKSHOP_LABELS[key];
        const benefit = (level: number) => {
          if (key !== 'alchemist') return workshopBenefit(key, level);
          const recipe = alchemyRecipe('remiKiss', { ...account.workshopLevels, alchemist: level });
          return `${recipe.batch} 瓶 ${recipe.goldCost.toLocaleString()} 金`;
        };
        return (
          <div key={key} className="workshop-rank" data-branch={key}>
            <div>
              <strong>
                {title} <small>Lv.{lv}/{cap}</small>
              </strong>
              <div>
                {key === 'alchemist' && caption("甘露 ")}
                {benefit(lv)}
                {!maxed && <em> → {benefit(lv + 1)}</em>}
              </div>
              {!maxed && (
                <small>
                  升级需 {goldCost.toLocaleString()} 金 · {cubeCost} 无色
                </small>
              )}
            </div>
            <button
              type="button"
              className="tide-btn active"
              disabled={maxed || !!missing}
              aria-label={title + (maxed ? '已满级' : `升级至 ${lv + 1} 级`)}
              onClick={() => onUpgradeWorkshop(key, lv, title)}
            >
              {maxed ? '已满级' : missing || '升级'}
            </button>
          </div>
        );
      })}
    </div>
  </section>
);

/** B4-19 + B3-13: Buff Swap Registration, 9-Rune Sockets, and v27 Profession Stance / Build Transform Choices. */
export const BuffSwapAndRunesPanel: React.FC<{
  section:'runes'|'swap';
  visit:(destination:Destination)=>void;
  profile: PlayerCampaignProfile;
  keyLabel: (slot: string) => string;
  coreData: SimulationConfigData;
  m1Data: M1CampaignData;
  onProfileMutated: (msg?: string) => void;
}> = ({ profile, coreData, m1Data, onProfileMutated, keyLabel, section, visit }) => {
  const saving = useContext(SaveState);
  const [findGear,setFindGear]=useState('');
  const [selectedRuneSkillId, setSelectedRuneSkillId] = useTownField<string>('runeSkill','');
  const swapSummary = getBuffSwapSummary(profile);
  const {selected:classSkills,layout,byId}=townSkillLoadout(profile,coreData,m1Data);
  const runeSkills = classSkills.filter((s) => s.slotKey !== 'X' && byId.has(s.id));
  const runeSkillId =
    runeSkills.find((s) => s.id === selectedRuneSkillId)?.id || runeSkills[4]?.id || runeSkills[0]?.id || '';
  const factors = runeFactors(profile, runeSkillId);
  const atLimit=(profile.equippedRunes??[]).length>=9;
  const registered=profile.buffSwapRegisteredUids??[];
  const matches=profile.inventory.filter(g=>!findGear.trim() || gearNameMatches(g,weaponSearchKey(findGear)))
    .sort((a,b)=>Number(registered.includes(b.uid))-Number(registered.includes(a.uid)));
  const binding=(original:string)=>{
    const skill=classSkills.find(s=>s.slotKey===original);
    return skill?bindingText(skill.id,layout,keyLabel):'未选用';
  };
  const presetChoice = getV27PresetChoice(profile);
  const jobTransforms = BUILD_TRANSFORMS.filter((t) => t.jobId === profile.jobId);

  return (
    <div className="task-panels">
      {section==='runes' && (
      <section className="section-card" data-town-section="runes" aria-label="九符文孔位与构筑形态开关">
        <div className="section-label">
          <span>符文镶嵌 ({(profile.equippedRunes ?? []).length}/9)</span>
          <span>
            伤害 ×{factors.damage.toFixed(3)} · 冷却 ×{factors.cooldown.toFixed(3)} · 范围 ×{factors.range.toFixed(3)}
          </span>
        </div>
        <p className="task-note">{!runeSkills.length?'当前没有可镶嵌符文的招式。升级或学习职业技能后再来。':
          atLimit?'已装满 9 枚符文。先卸下一枚，再选择其他效果。':'先选招式，再点下方符文镶嵌。可以叠加，随时可卸下。数值为当前招式的总倍率。'}</p>
        <div className="btn-row" style={{ marginBottom: 6 }}>
          <select
            className="tide-select"
            aria-label="选择符文目标技能"
            value={runeSkillId}
            onChange={(e) => setSelectedRuneSkillId(e.target.value)}
          >
            {runeSkills.map((s) => (
              <option key={s.id} value={s.id}>
                [{s.slotKey==='Z'?keyLabel('Z'):bindingText(s.id,layout,keyLabel)}] {skillName(s)}
              </option>
            ))}
          </select>
          {RUNE_COLORS.map((rc) => (
            <button
              key={rc.color}
              disabled={!runeSkillId || atLimit || saving!=='ready'}
              type="button"
              className="tide-btn active"
              onClick={() => {
                const sk = classSkills.find((s) => s.id === runeSkillId);
                const out = equipSkillRune(profile, {
                  id: `rune_${rc.color}_${runeSkillId}_${Date.now()}`,
                  color: rc.color,
                  targetSkillId: runeSkillId,
                  name: `${sk?.name ?? runeSkillId} · ${rc.label}`,
                  damagePct: rc.dmg,
                  cooldownPct: rc.cd,
                  rangePct: rc.rng,
                });
                onProfileMutated(out.ok ? (sk?skillName(sk):'已镶嵌')+' · '+rc.label : out.reason);
              }}
            >
              +{rc.label}
            </button>
          ))}
        </div>
        <div className="bag-list rune-list">
          {(profile.equippedRunes ?? []).map((r) => (
            <div key={r.id} className="bag-row">
              <span style={{ fontSize: 12, color: '#cfa5ff' }}>
                {displayText('skill/'+r.targetSkillId+'/name',r.name.split(' · ')[0])}{r.name.includes(' · ')?r.name.slice(r.name.indexOf(' · ')):''}
                {!runeSkills.some((s) => s.id === r.targetSkillId) && (
                  <strong style={{ color: '#ffbb8f' }}> · 当前技能栏未生效</strong>
                )}
              </span>
              <button
                type="button"
                className="tide-btn"
                onClick={() => {
                  unequipSkillRune(profile, r.id);
                  onProfileMutated('已卸下符文');
                }}
              >
                卸下
              </button>
            </div>
          ))}
        </div>

        {profile.jobId === 'weapon_master' && (
          <div style={{ marginBottom: 10 }}>
            <div className="section-label">
              <span>{caption("百兵剑士 · 开刃姿态")}　{binding('Q')}</span>
            </div>
            <div className="btn-row">
              {(
                [
                  ['default', '默认（无额外分支）'],
                  ['iron_strike', '斩铁式（剑技破防 8%）'],
                  ['steel_strike', '斩钢式（下击剑技 +8%）'],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  className={`tide-btn ${(presetChoice.wmStance ?? 'default') === mode ? 'active' : ''}`}
                  aria-pressed={(presetChoice.wmStance ?? 'default') === mode}
                  onClick={() => {
                    updateV27PresetChoice(profile, { wmStance: mode });
                    onProfileMutated(`${caption("已切换百兵剑士姿态：")}${lbl}`);
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {profile.jobId === 'berserker' && (
          <div style={{ marginBottom: 10 }}>
            <div className="section-label">
              <span>{caption("赤刃狂徒 · 血剑护石触发方式")}</span>
            </div>
            <div className="btn-row">
              {(
                [
                  ['legacy_q', caption("狂热冷却 · ")+binding('Q')],
                  ['blood_sword_h', caption("赤潮血剑瞬爆 · ")+binding('H')],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  className={`tide-btn ${(presetChoice.bloodInstantMode ?? 'legacy_q') === mode ? 'active' : ''}`}
                  aria-pressed={(presetChoice.bloodInstantMode ?? 'legacy_q') === mode}
                  onClick={() => {
                    updateV27PresetChoice(profile, { bloodInstantMode: mode });
                    onProfileMutated(`已切换血剑石模式：${lbl}`);
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {jobTransforms.length > 0 && (
          <div>
            <div className="section-label">
              <span>技能形态改造 · 装备对应护石或套装时生效</span>
            </div>
            {jobTransforms.map((spec) => {
              const disabledList = presetChoice.disabledTransforms ?? [];
              const optedOut = disabledList.includes(spec.id);
              const stone=spec.sourceKind==='cp';
              const source=stone?m1Data.talismanById[spec.itemId]:m1Data.chronicleById[spec.itemId];
              const equipped=stone?profile.equippedTalismans?.includes(spec.itemId):profile.activeChronicleSetId===spec.itemId;
              const state=optedOut?'改造已关闭':!equipped?(stone?'未镶嵌':'未穿戴'):
                !byId.has(spec.targetSkillId)?'未选用对应招式':
                spec.id==='CP02'&&presetChoice.bloodInstantMode!=='blood_sword_h'?caption("当前为狂热冷却模式"):'改造已生效';
              return (
                <label key={spec.id} className="bag-row" style={{ cursor: 'pointer' }}>
                  <span>
                    <strong>
                      {spec.title}
                    </strong>
                    <div className="weapon-sub">{source && caption(source.name)} · {state}</div>
                    <div className="weapon-sub">{caption(spec.summary)}</div>
                  </span>
                  <input
                    type="checkbox"
                    checked={!optedOut}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? disabledList.filter((id) => id !== spec.id)
                        : [...disabledList, spec.id];
                      updateV27PresetChoice(profile, { disabledTransforms: next });
                      onProfileMutated(`${spec.title}已${e.target.checked ? '启用' : '退出（保留原形态）'}`);
                    }}
                  />
                </label>
              );
            })}
          </div>
        )}
      </section>)}
      {section==='swap' && (
      <section className="section-card" data-town-section="swap" aria-label="Buff换装登记">
        <div className="section-label">
          <span>增益换装登记 ({swapSummary.registeredCount}/10)</span>
          <span>
            永久 {swapSummary.purchasedLevel} 级 · 生效 {swapSummary.effectiveLevel} 级 (+
            {swapSummary.skillAttackBonusPct.toFixed(1)}%)
          </span>
        </div>
        <div className="weapon-sub" style={{ marginBottom: 6 }}>
          从行囊登记装备，无需穿戴。撤销、分解或存入金库会解除该件登记，已购永久等级会保留。
        </div>
        <div className="btn-row">
          <input className="tide-select" type="search" aria-label="查找换装装备" value={findGear} placeholder="装备名或武器类型" onChange={e=>setFindGear(e.target.value)}/>
          <button className="tide-btn" onClick={()=>visit({sub:'inventory'})}>查看行囊</button>
          {registered.length>=10 && <span className="task-note">登记已满，先撤销一件再替换。</span>}
        </div>
        {!matches.length && <p className="task-note">{profile.inventory.length?'没有符合条件的装备。':'行囊里还没有可登记的装备。可先出征获取，或从共享金库取回。'}</p>}
        <div className="swap-list">
          {matches.map((item) => {
            const inSwap = (profile.buffSwapRegisteredUids ?? []).includes(item.uid);
            return (
              <div key={item.uid} className="bag-row">
                <span data-quality={item.rarity} style={{ fontSize: 12 }}>
                  {gearName(item)}
                </span>
                <button
                  type="button"
                  className={`tide-btn ${inSwap ? 'primary' : ''}`}
                  disabled={saving !== 'ready' || (!inSwap && swapSummary.registeredCount >= 10)}
                  onClick={() => {
                    if (saving !== 'ready') return;
                    const r = toggleBuffSwapRegisteredGear(profile, item.uid);
                    onProfileMutated(
                      r.registered
                        ? `已登记【${gearName(item)}】至换装书（生效 ${r.effectiveLevel} 级）`
                        : `已取消换装登记【${gearName(item)}】（生效 ${r.effectiveLevel} 级）`,
                    );
                  }}
                >
                  {inSwap ? '撤销登记' : '登记换装'}
                </button>
              </div>
            );
          })}
        </div>
      </section>)}
    </div>
  );
};

/** Both town entry points edit the same layout and preset. */
export const QuickslotsAndCommandsPanel: React.FC<{
  commands:boolean;pageKey:string;
  account: AccountSaveState;
  profile: PlayerCampaignProfile;
  coreData: SimulationConfigData;
  m1Data: M1CampaignData;
  onProfileMutated: (msg?: string) => void;
  onLocksChanged: (ids:string[]) => void;
}> = ({ account, profile, coreData, m1Data, onProfileMutated, onLocksChanged, commands, pageKey }) => {
  const [page,selectPage]=useTownField<0|1>('page',0);
  const deck=townSkillLoadout(profile,coreData,m1Data);
  const defaults=townSkillLoadout(profile,coreData,m1Data,CURRENT_WEAPON_RULES,true);
  const {layout,summary,byId}=deck;
  const pageMap=page===0?layout.pageA:layout.pageB;
  const choices=deck.available.filter(isSkillAssignableToHotbar);
  const key=(slot:HotbarSlotKey)=>formatKeyCodeLabel(account.keybindings[('slot'+slot) as `slot${HotbarSlotKey}`]);
  function assign(slot:HotbarSlotKey,id:string|null) {
    const base=migrateProfileToHotbarLayoutV36(profile,{coreData,m1Data});
    const next=assignSkillToHotbarSlotV36(base,page,slot,id);
    const removed=saveTownLayout(profile,next,deck.commands,account.playOptions?.lockedManualSkills,onLocksChanged);
    const totals=townSkillLoadout(profile,coreData,m1Data).summary;
    onProfileMutated(emptySlotLabel(profile,totals)+(removed?' · 已自动解除脱栏手搓锁':''));
  }
  return (
    <div className="task-panels">
      {!commands ? <section className="section-card" aria-label="快捷栏置空管理">
        <div className="section-label">
          <span>双页快捷栏 · 预设 {(profile.activeSkillPresetIndex??0)+1}</span>
          <span data-testid="quickslots-empty" title={emptySlotHelp}>{emptySlotLabel(profile,summary)}</span>
        </div>
        <div className="btn-row">
          {([0,1] as const).map(n=><button key={n} className={'tide-btn'+(page===n?' active':'')}
            aria-pressed={page===n} onClick={()=>selectPage(n)}>页 {n===0?'A':'B'} · {n===0?summary.occupiedStaticA:summary.occupiedStaticB}/12</button>)}
        </div>
        <p className="weapon-sub">战斗中按 <kbd>{pageKey}</kbd> 翻页。选择招式立即装配，置空后仍可用手搓指令施放。空槽加成需要武器支持。</p>
        <div className="quickslot-columns">
          {FIXED_SHORTCUT_SCAN_ORDER.map(slot=>{
            const id=pageMap[slot];
            const skill=id?byId.get(id):undefined;
            const chain=deck.chains.find(c=>c.boundPage===page&&c.boundSlotKey===slot);
            return <div key={slot} className="bag-row quickslot-edit" data-slot={slot}>
              <div>
                <strong>[{key(slot)}] {skill?skillName(skill):'空槽'}{chain&&' · 排链 '+(chain.chainIndex+1)+' 优先'}</strong>
                <div className="weapon-sub">{skill?skill.command.length>1?describeCommand(skill.command,account.keybindings):'仅快捷键施放':'选择招式装配'}</div>
              </div>
              <select aria-label={'装配 '+key(slot)} value={id??''} className="tide-select"
                onChange={e=>assign(slot,e.target.value||null)}>
                <option value="">空槽</option>
                {choices.map(s=><option key={s.id} value={s.id}>{skillName(s)}</option>)}
              </select>
              <button className="tide-btn" disabled={!skill || skill.command.length<2}
                onClick={()=>assign(slot,null)}>置空槽</button>
            </div>;
          })}
        </div>
      </section> : <section className="section-card" data-town-section="commands" aria-label="手搓指令编辑器">
        <div className="section-label">
          <span>自定义技能手搓指令</span>
          <span>改快捷键请点上方「键盘与手柄」</span>
        </div>
        <CommandEditor
          profile={profile}
          skills={deck.commands}
          base={defaults.commands}
          keys={account.keybindings}
          onSave={onProfileMutated}
        />
      </section>}
    </div>
  );
};

/** Borrowed skills are independent actions. Use the same pages and commands as combat. */
export const AlbertStealPanel: React.FC<{
  profile:PlayerCampaignProfile;
  coreData:SimulationConfigData;
  m1Data:M1CampaignData;
  account:AccountSaveState;
  visit:(destination:Destination)=>void;
  onStartAlbertChallenge:()=>void;
  onProfileMutated:(msg?:string)=>void;
  keyLabel:(slot:string)=>string;
  onLocksChanged:(ids:string[])=>void;
}> = ({profile,coreData,m1Data,account,visit,keyLabel,onStartAlbertChallenge,onProfileMutated,onLocksChanged})=>{
  const [decision,ask]=useState<Decision>();
  const saving=useContext(SaveState)!=='ready';
  const eligible=hasAlbertStealEligibility(profile);
  const direct=canLearnStealSkill(profile);
  const check=canStartAlbertChallenge(profile);
  const pool=getStealPoolForJob(profile.jobId);
  const learned=getLearnedStealSkills(profile);
  const deck=townSkillLoadout(profile,coreData,m1Data);
  const free=FIXED_SHORTCUT_SCAN_ORDER.find(key=>!deck.layout.pageB[key]);
  const classic=isClassicT0Job(profile.jobId);
  return <div className="task-columns albert-training">
    <section className="section-card" aria-label={caption("洛奇偷师试炼与通用战术")}>
      <div className="section-label"><span>{caption("Lv.35　洛奇")}</span><span>{eligible?'已获得偷师资格':direct?'可直接学习':'尚未习得'}</span></div>
      <p className="task-note">{classic?caption("击败洛奇后，可学习同系借技。挑战不消耗门票，也不影响天梯段位。"):
        caption("本职业在转职并达到 35 级后可直接学习通用战术，也可以挑战洛奇。")}</p>
      <strong className="task-gain">技能攻击力 +6%　·　解锁折步与回流</strong>
      {!eligible && <>
        {!check.ok && <p className="task-note">{check.reason}</p>}
        <div className="btn-row">
          {direct && <button className="tide-btn primary" disabled={saving} onClick={()=>{
            if(learnAlbertStealSkill(profile))onProfileMutated('已习得偷师战术，技能攻击力 +6%');
          }}>习得偷师</button>}
          {check.ok && <button className="tide-btn primary" disabled={saving} onClick={onStartAlbertChallenge}>{caption("挑战武道馆 · 洛奇")}</button>}
          {profile.jobId==='slayer_novice'?<button className="tide-btn" onClick={()=>visit({sub:'job'})}>前往导师</button>:
            !check.ok && <button className="tide-btn" onClick={()=>visit({sub:'dungeons'})}>前往出征地图</button>}
        </div>
      </>}
      <section aria-label="偷师战术">
        <div className="section-label">通用战术 <span>{eligible?'二选一，随时可换':'习得后可选'}</span></div>
        {mentorTechniques.map(mt=>{
          const active=profile.stealSkillId===mt.id;
          return <div className="bag-row" key={mt.id}><div><strong>{mt.name}</strong><p className="task-note">{mt.description}</p></div>
            {eligible && <button className="tide-btn" aria-pressed={active} disabled={saving} onClick={()=>{
              if(chooseMentorTechnique(profile,mt.id))onProfileMutated((active?'已取消':'已选用')+mt.name);
            }}>{active?'取消':'学习'}{mt.name}</button>}
          </div>;
        })}
      </section>
    </section>
    <section className="section-card" aria-label="同系借技学习与槽位装配">
      <div className="section-label"><span>同系借技</span><span>{classic?'已学 '+learned.length+' / 2':'本职业无借技'}</span></div>
      <p className="task-note">{classic?'每个职业最多学两招，学会后不可更换。可用手搓指令或装入任一页。天梯、导师试炼和职业实练中禁用。':
        '本职业可获得偷师的常驻加成与通用战术。可在技能树中查看本职和通用招式。'}</p>
      {pool.map(spec=>{
        const known=learned.includes(spec.id);
        const current=deck.stolen.find(s=>s.id===spec.id);
        const label=bindingText(spec.id,deck.layout,keyLabel);
        return <div className="bag-row" key={spec.id}>
          <div><strong>{caption(spec.name)}</strong>　{JOB_LABELS_CN[spec.donorJobId].base}
            <div className="task-note">{caption(spec.summary)}</div>
            {current && <span className="task-gain">已学 · {label}　{describeCommand(current.command,account.keybindings)}</span>}
          </div>
          {!known ? !eligible || learned.length>=2 ? <small>{!eligible?'需偷师资格':'已学满'}</small> :
            <button type="button" className="tide-btn active" disabled={saving} onClick={()=>ask({
              title:'学习「'+caption(spec.name)+'」？',confirm:'确认学习',message:'本职业剩余 '+(2-learned.length)+' 个借技名额。学习后无法换成其他招式，快捷栏位置可以随时调整。',
              apply:()=>{const result=learnStealChoice(profile,spec.id);onProfileMutated(result.ok?'已习得「'+caption(spec.name)+'」':result.reason);}
            })}>学习</button> :
            free && current && label==='脱栏' ? <button type="button" className="tide-btn active" disabled={saving} onClick={()=>{
              const base=migrateProfileToHotbarLayoutV36(profile,{coreData,m1Data});
              saveTownLayout(profile,assignSkillToHotbarSlotV36(base,1,free,spec.id),deck.commands,account.playOptions?.lockedManualSkills,onLocksChanged);
              onProfileMutated(caption(spec.name)+' 已装入 B 页 '+keyLabel(free));
            }}>装入 B 页 {keyLabel(free)}</button> :
            <button className="tide-btn" onClick={()=>visit({sub:'quickslots'})}>调整位置</button>}
        </div>;
      })}
      <div className="btn-row">
        <button className="tide-btn" onClick={()=>visit({sub:'build'})}>查看技能树</button>
        {classic && <button className="tide-btn" onClick={()=>visit({sub:'quickslots',section:'commands'})}>编辑手搓指令</button>}
      </div>
    </section>
    {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
  </div>;
};

const regions:Record<string,string>={lorien:caption("苔岭防线 · 松灯林"),grand_flores:caption("苍荫林海"),sky_tower:caption("云阶之城"),behemoth:caption("云海巨鲸"),ghent:caption("云上界岚京")};
const assistRoles={hold_burst:'控制',def_shred:'破防',invuln_shield:'保护',party_buff:'增益'};
export const EndgameSquadPanel: React.FC<{
  section?:TownSection;
  visit:(d:Destination)=>void;
  wheelKey:string;assistKey:string;
  profile: PlayerCampaignProfile;
  account: AccountSaveState;
  m1Data: M1CampaignData;
  antonRaidActive: boolean;
  loadCharacterProfile?: (characterId: string) => PlayerCampaignProfile | null;
  onProfileMutated: (msg?: string) => void;
  onAccountMutated?: (msg?: string) => void;
  onClaimDispatchReceipts?: () => void;
}> = ({ section,visit,assistKey,wheelKey,profile,account,m1Data,antonRaidActive, loadCharacterProfile, onProfileMutated, onAccountMutated, onClaimDispatchReceipts }) => {
  const saveState = useContext(SaveState);
  const assists = profile.explorerAssists ?? [];
  const garrison = profile.explorerGarrisonSquad ?? [];
  const companionIds = profile.companionCharacterIds ?? [];
  const ledger = account?.clubLedger ?? createDefaultAccountClubLedger();
  const clubInfo = resolveAdventureClubProgress(ledger.adventureClubExp);
  const deployed=account?.characters.find(c=>c.characterId===ledger.activeDispatch?.dispatchedCharacterId);
  const altSummaries = (account?.characters ?? []).filter((c) => c.characterId !== profile.characterId);
  const altExpBonus = computeAltExpBonusPct(profile, account?.characters ?? []);
  const [selectedAltId,setSelectedAltId]=useState(()=>altSummaries.find(c=>!companionIds.includes(c.characterId))?.characterId??altSummaries[0]?.characterId??'');
  const [selectedRegionId, setSelectedRegionId] = useState<string>('lorien');
  const pendingReceipts = ledger.pendingDispatchReceipts.filter(
    (r) => !r.claimed && r.targetCharacterId === profile.characterId,
  );
  const pendingSyncCount=profile.pendingAccountEvents?.length??0;
  const [role,setRole]=useState('');
  const [term,setTerm]=useState('');
  const [error,setError]=useState('');
  const onDispatch=!section && !ledger.activeDispatch;
  const candidate=React.useMemo(()=>onDispatch && selectedAltId?loadCharacterProfile?.(selectedAltId):null,
    [onDispatch,selectedAltId]);
  const eligible=(regionId:string)=>candidate?checkDispatchEligibility({candidateAlt:candidate,regionId,world:m1Data,
    activeMainCharacterId:profile.characterId,companionCharacterIds:new Set(companionIds),existingOrder:ledger.activeDispatch}):
    {ok:false,reason:'暂时无法读取该角色的存档。',unlockedHellTickets:false,unlockedFragments:false};
  const check=eligible(selectedRegionId);
  const readyRegion=Object.keys(regions).find(id=>eligible(id).ok);
  const pendingTotal=pendingReceipts.reduce((n,r)=>n+r.grantsCount,0);
  const match=(Object.keys(EXPLORER_ASSIST_CATALOG) as ClassId[]).filter(id=>{
    const spec=EXPLORER_ASSIST_CATALOG[id],job=JOB_LABELS_CN[id];
    return (!role || spec.effectType===role) && (!term.trim() ||
      [job.base,job.lineageCn,job.firstAwakening,job.secondAwakening,caption(spec.name),caption(spec.skillName),caption(spec.summary)].join(' ').includes(term.trim()));
  });
  const toggleAssist=(cid:ClassId)=>{
    const result=toggleExplorerAssist(profile,cid);
    if(!result.reason)onProfileMutated((result.registered?'已登记':'已撤下')+'支援兵 · '+JOB_LABELS_CN[cid].base+
      (profile.activeExplorerAssist?'　主力 '+JOB_LABELS_CN[profile.activeExplorerAssist].base:''));
  };
  const reward=(order:{unlockedHellTickets?:boolean;unlockedFragments?:boolean})=>[
    '无色 ×20',order.unlockedHellTickets && '深渊票 ×1',order.unlockedFragments && caption("裂隙碎片 ×1"),
  ].filter(Boolean).join(' · ');
  const emptyAlt=<div className="empty-path">
    <strong>还没有其他角色</strong><p>在角色大厅创建第二名角色，就能编入同行队伍。用该角色通关任一派遣区域的关卡后，还能派出驻守。</p>
    <button className="tide-btn active" onClick={()=>visit({action:'lobby'})}>去角色大厅</button>
  </div>;
  return (<div className="task-panels club-panels">
    {!section && <>
      <section className="section-card" aria-label="冒险团等级与房间数派遣">
        <div className="section-label"><span>冒险团 Lv.{clubInfo.level} / 30</span>
          <span>{clubInfo.level>=30?'已满级':'团经验 '+clubInfo.totalExp+' / '+clubInfo.nextLevelThreshold}</span>
        </div>
        <div className="club-bonuses">
          <span>力量、智力、体力、精神 <b>+{clubInfo.statBonusAllFour}</b></span>
          <span>防御减伤 <b>+{clubInfo.vitSprDrPct}%</b></span>
          <span>当前角色经验加成 <b>+{altExpBonus}%</b></span>
        </div>
        <p className="task-note">主线每清理一间有效房间获得 1 点团经验，通关再得 2 点。</p>
        {pendingSyncCount>0 && <span className="task-lack">还有 {pendingSyncCount} 条奖励待同步，下次保存或重启时会自动到账。</span>}
        <div className="section-label"><span>派遣驻守</span><span>每清理 {DISPATCH_ROOMS_PER_GRANT} 间有效房间带回一份物资</span></div>
        {ledger.activeDispatch ? (
          <div className="bag-row">
            <div>
              <strong>{deployed?.characterName??'派遣角色'} · {ledger.activeDispatch.regionName}</strong>
              <p className="task-note">下份物资　{ledger.activeDispatch.accumulatedRooms} / {DISPATCH_ROOMS_PER_GRANT} 间　·　已带回 {ledger.activeDispatch.totalGrantsIssued} 份</p>
              <span className="task-gain">{reward(ledger.activeDispatch)}</span>
              <p className="task-note">切换到这名角色前请先召回。下次派遣会保留已完成的房间数。</p>
            </div>
            <button type="button" className="tide-btn" disabled={saveState!=='ready'} onClick={()=>{
              const res=recallDispatchOrder(ledger);
              onAccountMutated?.('已召回'+(deployed?.characterName??'派遣角色')+'，保留 '+res.savedRemainder+' 间进度。');
            }}>召回派遣</button>
          </div>
        ) : !altSummaries.length ? emptyAlt : <>
          <div className="btn-row dispatch-select">
            <select aria-label="选择派遣副角色" className="tide-select" value={selectedAltId} onChange={e=>{setSelectedAltId(e.target.value);setError('');}}>
              {altSummaries.map(c=><option key={c.characterId} value={c.characterId}>{c.characterName} · Lv.{c.level} {JOB_LABELS_CN[c.jobId].base}
                {companionIds.includes(c.characterId)?' · 同行中':''}
                {ledger.dispatchRemainderByAlt?.[c.characterId]?' · 保留 '+ledger.dispatchRemainderByAlt[c.characterId]+' 间':''}
              </option>)}
            </select>
            <select aria-label="选择派遣区域" className="tide-select" value={selectedRegionId} onChange={e=>{setSelectedRegionId(e.target.value);setError('');}}>
              {Object.entries(regions).map(([id,label])=><option key={id} value={id}>{label}{eligible(id).ok?' · 可派遣':''}</option>)}
            </select>
            <button type="button" className="tide-btn primary" disabled={!check.ok||saveState!=='ready'}
              onClick={()=>{
                const realAlt=loadCharacterProfile?.(selectedAltId);
                if(!realAlt){setError('无法读取角色存档，本次未派出。');return;}
                const saved=ledger.dispatchRemainderByAlt?.[selectedAltId]??0;
                const started=startDispatchOrder({candidateAlt:realAlt,regionId:selectedRegionId,regionName:regions[selectedRegionId],
                  world:m1Data,activeMainCharacterId:profile.characterId,orderVersion:Date.now()&0xfffffff,
                  companionCharacterIds:new Set(profile.companionCharacterIds??[]),existingOrder:ledger.activeDispatch,initialAccumulatedRooms:saved});
                if(!started.ok || !started.order){setError(started.reason??'无法派遣');return;}
                if(ledger.dispatchRemainderByAlt)delete ledger.dispatchRemainderByAlt[selectedAltId];
                ledger.activeDispatch=started.order;
                account.clubLedger=ledger;
                setError('');
                onAccountMutated?.('已派出「'+realAlt.characterName+'」驻守'+regions[selectedRegionId]+'。');
              }}>发起派遣</button>
          </div>
          {check.ok?<span className="task-gain">每份物资　{reward(check)}</span>:<p className="task-lack">{check.reason}
            {readyRegion && <button className="tide-btn" onClick={()=>setSelectedRegionId(readyRegion)}>改派{regions[readyRegion]}</button>}
            {!readyRegion && companionIds.includes(selectedAltId) && <button className="tide-btn" onClick={()=>visit({sub:'squad',section:'companions'})}>调整同行</button>}
            {!readyRegion && !companionIds.includes(selectedAltId) && <button className="tide-btn" onClick={()=>visit({action:'lobby'})}>前往大厅切换角色</button>}
          </p>}
          {!!error && <p className="task-lack" role="status">{error}</p>}
          <p className="task-note">{caption("奖励按驻守角色计算。达到 50 级或通关冰龙可带回深渊票，达到 70 级或通关任一裂隙关卡可带回裂隙碎片。")}</p>
        </>}
        {pendingReceipts.length > 0 && (
          <div className="bag-row" style={{ borderColor: '#ffd43b' }}>
            <span>待领取 {pendingTotal} 份　·　无色 ×{pendingReceipts.reduce((n,r)=>n+r.materials.colorlessCubes,0)}　深渊票 ×{pendingReceipts.reduce((n,r)=>n+r.materials.hellTickets,0)}　{caption("裂隙碎片 ×")}{pendingReceipts.reduce((n,r)=>n+r.materials.interdimensionalFragments,0)}</span>
            <button
              type="button"
              className="tide-btn primary"
              disabled={saveState !== 'ready'}
              onClick={() => {
                if (!account?.clubLedger) return;
                if (onClaimDispatchReceipts) {
                  onClaimDispatchReceipts();
                  return;
                }
                let claimed = 0;
                for (const rec of account.clubLedger.pendingDispatchReceipts) {
                  if (!rec.claimed && rec.targetCharacterId === profile.characterId) {
                    const out = claimDispatchReceipt(profile, rec);
                    if (out.ok) claimed += 1;
                  }
                }
                if (claimed > 0) {
                  onProfileMutated(`🎁 已领取 ${claimed} 份冒险团派遣物资！`);
                  onAccountMutated?.();
                }
              }}
            >
              领取派遣物资
            </button>
          </div>
        )}
      </section>
    </>}
      {section==='companions' && <section className="section-card" data-town-section="companions">
        <div className="section-label">同行副官　{companionIds.length} / 2 <span>战术轮盘　{wheelKey}</span></div>
        <p className="task-note">最多携带两名账号角色出战，战力受他们穿戴的武器影响。派遣中的角色需要先召回。</p>
        {!altSummaries.length?emptyAlt:altSummaries.map(c=>{
          const selected=companionIds.includes(c.characterId),away=deployed?.characterId===c.characterId;
          return <div key={c.characterId} className="bag-row club-member">
            <img src={portraitURL(c.jobId)} alt=""/><div><strong>{c.characterName}</strong><p className="task-note">Lv.{c.level}　{JOB_LABELS_CN[c.jobId].base}</p></div>
            {away?<button className="tide-btn" onClick={()=>visit({sub:'squad'})}>派遣中 · 去召回</button>:
            <button type="button" className="tide-btn" aria-pressed={selected}
              disabled={saveState!=='ready'||(!selected&&companionIds.length>=2)} onClick={()=>{
                profile.companionCharacterIds=selected?companionIds.filter(id=>id!==c.characterId):[...companionIds,c.characterId];
                onProfileMutated((selected?'已撤下':'已编入同行副官')+' · '+c.characterName);
              }}>{selected?'撤下':companionIds.length>=2?'队伍已满':'编入同行'}</button>}
          </div>;
        })}
      </section>}
      {section==='assist' && <section className="section-card" data-town-section="assist" aria-label="支援兵编队">
        <div className="section-label">
          <span>支援兵　{assists.length} / 3</span>
          <span>按 {assistKey} 呼叫主力 · 天梯禁用</span>
        </div>
        <p className="task-note">首次登记会自动设为主力。可随时更换主力或单独撤下队员。支援兵和账号同行副官分别编队。</p>
        <div className="assist-roster">
          {assists.map(id=>{
            const active=profile.activeExplorerAssist===id;
            return <div className="club-member" key={id}>
              <img src={portraitURL(id)} alt=""/><div><strong>{JOB_LABELS_CN[id].base}</strong>
              <div className="btn-row">
                <button className="tide-btn" aria-pressed={active} disabled={active||saveState!=='ready'} onClick={()=>{
                  if(setActiveExplorerAssist(profile,id))onProfileMutated('主力支援兵 · '+JOB_LABELS_CN[id].base);
                }}>{active?'当前主力':'设为主力'}</button>
                <button className="tide-btn" disabled={saveState!=='ready'} onClick={()=>toggleAssist(id)}>撤下</button>
              </div></div>
            </div>;
          })}
          {assists.length<3 && <p className="task-note">可再登记 {3-assists.length} 名</p>}
        </div>
        <div className="btn-row assist-tools">
          <input type="search" className="tide-select" placeholder="职业、招式或效果" aria-label="查找支援兵" value={term} onChange={e=>setTerm(e.target.value)}/>
          <button className="tide-btn" aria-pressed={!role} onClick={()=>setRole('')}>全部</button>
          {Object.entries(assistRoles).map(([id,label])=><button key={id} className="tide-btn" aria-pressed={role===id} onClick={()=>setRole(id)}>{label}</button>)}
          <span>{match.length} 名</span>
        </div>
        {!match.length && <div className="empty-path">未找到匹配的支援兵。<button className="tide-btn" onClick={()=>{setRole('');setTerm('');}}>清空筛选</button></div>}
        <div className="support-catalog" key={role+term}>
          {match.map(id=>{
            const spec=EXPLORER_ASSIST_CATALOG[id],inRoster=assists.includes(id);
            return <div className="club-member" key={id} data-assist={id}>
              <img loading="lazy" src={portraitURL(id)} alt=""/>
              <div><strong>{JOB_LABELS_CN[id].base}</strong> · {caption(spec.skillName)}
                <p>{caption(spec.summary)} · 冷却 {spec.cooldownSec} 秒</p></div>
              <button className="tide-btn" disabled={saveState!=='ready'||inRoster||assists.length>=3} onClick={()=>toggleAssist(id)}>
                {inRoster?'已登记':assists.length>=3?'已满':'登记'}</button>
            </div>;
          })}
        </div>
      </section>}
      {section==='garrison' && <section className="section-card" data-town-section="garrison" aria-label={caption("烬背巨兽守备副队编队")}>
        <div className="section-label">
          <span>{caption("烬背巨兽守备副队")}</span>
          <span>
            {garrison.length}/2 {antonRaidActive ? '· 攻坚进行中已锁定' : '· 下场生效'}
          </span>
        </div>
        <p className="weapon-sub" style={{ marginBottom: 8 }}>
          最多编入 2 名队员，开始攻坚后锁定本场阵容。空缺位置由皇都副队守备。
        </p>
        <div className="btn-row" style={{ flexWrap: 'wrap' }}>
          {(Object.keys(squadRoles) as Array<keyof typeof squadRoles>).map((cid) => {
            const assigned = garrison.includes(cid);
            return (
              <button
                key={cid}
                type="button"
                className={`tide-btn ${assigned ? 'active' : ''}`}
                aria-pressed={assigned} disabled={saveState!=='ready'||antonRaidActive || (!assigned && garrison.length >= 2)}
                onClick={() => {
                  const r = toggleExplorerGarrison(profile, cid);
                  onProfileMutated(
                    r.reason
                      ? `⚠ ${r.reason}`
                      : `${caption("烬背巨兽守备副队已更新 (")}${r.list.map((c) => JOB_LABELS_CN[c].base).join(' + ') || '默认副队'})`,
                  );
                }}
              >
                {assigned ? '撤下 ' : '编入 '}
                {JOB_LABELS_CN[cid].base} · {squadRoles[cid]}
              </button>
            );
          })}
        </div>
        <button className="tide-btn active" onClick={()=>visit({sub:'anton'})}>{caption("前往烬背攻坚")}</button>
      </section>}
    </div>
  );
};
