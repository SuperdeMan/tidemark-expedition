import { JOB_LABELS_CN } from './jobNames';
import { caption, gearName, skillName } from '@core/displayNames';
import {CharacterChoice} from './CharacterChoice';
import {gearKind} from '@core/gearRecycle';
import { weaponAttack } from '@core/weaponAttack';
import { workshopBenefit } from './workshopText';
import { CommandEditor } from './CommandEditor';
import {Wardrobe} from './Wardrobe';
import type {Destination} from './townDirectory';
import { gearGrades, gearLabel } from './WorldArtUI';
import {skillLock,eligibleOptions} from '@core/skillTraining';
import { bindingConflict,describeCommand,runeFactors } from '@core/index';
import { selectedSkills } from '@core/skillOptions';
import React, { useContext, useState } from 'react';
import { SaveState } from './SaveState';
import {
  DEFAULT_KEYBINDINGS,
  equipSkillRune,
  getBuffSwapSummary,
  toggleBuffSwapRegisteredGear,
  unequipSkillRune,
  workshopQuote, alchemyRecipe,
  type AccountKeybindings,
  type AccountSaveState,
  type AccountWorkshopLevels,
  type M1CampaignData,
  type PlayerCampaignProfile, type PlayableJobId,
  type SimulationConfigData,
  type SkillRuneColor,
} from '@core/index';

interface Props {
  visit:(destination:Destination)=>void;
  account: AccountSaveState;
  profile: PlayerCampaignProfile;
  coreData: SimulationConfigData;
  m1Data: M1CampaignData;
  onProfileMutated: (msg?: string) => void;
  onAccountMutated: (msg?: string) => void;
  onUpgradeWorkshop: (branch:keyof AccountWorkshopLevels,level:number,name:string) => void;
  onSwitchCharacter: (characterId: string) => void;
  onCreateCharacter: (name: string,job:PlayableJobId) => void;
  uniqueVault:boolean;
  setUniqueVault:(enabled:boolean)=>void;
  onDepositVault: (gearUid: string) => void;
  onWithdrawVault: (gearUid: string) => void;
}

const WORKSHOP_LABELS: Record<keyof AccountWorkshopLevels, string> = {
  disassembler: '便携分解机',
  enchanter: '附魔祭坛',
  alchemist: '炼金术台',
  animator: '控偶契约堂',
};

const KEYBIND_LABELS: Array<[keyof AccountKeybindings, string]> = [
  ['left','向左'], ['right','向右'], ['up','向上'], ['down','向下'],
  ['attack', '普通攻击 (X)'],
  ['skillZ', '浮空/指令技 (Z)'],
  ['jump', '跳跃/受身蹲伏 (C)'],
  ['space', 'Buff/指令确认 (Space)'],
  ['slotA', '技能槽 A'],
  ['slotS', '技能槽 S'],
  ['slotD', '技能槽 D'],
  ['slotF', '技能槽 F'],
  ['slotG', '技能槽 G'],
  ['slotH', '技能槽 H'],
  ['slotQ', '技能槽 Q'],
  ['slotW', '技能槽 W'],
  ['slotE', '技能槽 E'],
  ['slotR', '一觉槽 R'],
  ['slotT', '二觉槽 T'],
  ['slotY', '真觉槽 Y'],
  ['dollTab','召唤人偶'], ['assistV','支援兵'],
  ['resetWheelF1', '次元复位手轮 / 魔能解放'],
];

const RUNE_COLORS: Array<{ color: SkillRuneColor; label: string; dmg: number; cd: number; rng: number }> = [
  { color: 'purple', label: '紫符文 (+4%伤)', dmg: 4, cd: 0, rng: 0 },
  { color: 'red', label: '红符文 (+6%伤/+4%CD)', dmg: 6, cd: 4, rng: 0 },
  { color: 'blue', label: '蓝符文 (-4%CD)', dmg: 0, cd: -4, rng: 0 },
  { color: 'green', label: '绿符文 (-6%CD/-3%伤)', dmg: -3, cd: -6, rng: 0 },
  { color: 'yellow', label: '黄符文 (+8%范围)', dmg: 0, cd: 0, rng: 8 },
];

export const Wave3SystemsPanel: React.FC<Props> = ({
  visit,
  account,
  profile,
  coreData,
  m1Data,
  onProfileMutated,
  onAccountMutated, onUpgradeWorkshop,
  onSwitchCharacter,
  onCreateCharacter,
  uniqueVault, setUniqueVault,
  onDepositVault,
  onWithdrawVault,
}) => {
  const [capturingKey, setCapturingKey] = useState<keyof AccountKeybindings | null>(null);
  const [selectedRuneSkillId, setSelectedRuneSkillId] = useState<string>('');

  const saving = useContext(SaveState);
  const swapSummary = getBuffSwapSummary(profile);
  const attack = weaponAttack(profile,m1Data,profile.equipped.weapon);
  const baseSkills =
    profile.jobId === 'slayer_novice'
      ? m1Data.novicePack.skills
      : selectedSkills(coreData.classPacks[profile.jobId],eligibleOptions(profile));
  const classSkills = profile.jobId==='slayer_novice' ? baseSkills :
    selectedSkills(coreData.classPacks[profile.jobId],eligibleOptions(profile),undefined,profile.commandBindings);
  const runeSkills=classSkills.filter(s=>s.slotKey!=='X'&&!skillLock(profile,s));
  const runeSkillId = runeSkills.find(s=>s.id===selectedRuneSkillId)?.id || runeSkills[4]?.id || runeSkills[0]?.id || '';
  const factors=runeFactors(profile,runeSkillId);
  const [bindingError,setBindingError] = useState('');
  const [bagQuery,setBagQuery] = useState('');
  const stored=new Set(account.sharedVault.map(gearKind));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Row 1: Multi-Character Roster + Account Shared Vault + 4-Profession Tech Trees (P1-02) */}
      <div className="forge-grid">
        <div className="section-card">
          <div className="section-label">
            <span>角色列表</span>
            <span>角色数: {account.characters.length} · 金库: {account.sharedVault.length}件</span>
          </div>
          <CharacterChoice mode="additional" core={coreData} world={m1Data}
            onChoose={(name,job)=>onCreateCharacter(name||caption("澜陆勇者 #")+(account.characters.length+1),job)}/>
          <div className="bag-list" style={{ maxHeight: 130, marginBottom: 8 }}>
            {account.characters.map((ch) => (
              <div key={ch.characterId} className="bag-row">
                <div>
                  <strong style={{ color: ch.characterId === profile.characterId ? '#ffd43b' : '#dfd4c0', fontSize: 12 }}>
                    {ch.characterId === profile.characterId ? '★ ' : ''}
                    {ch.characterName} · Lv.{ch.level} {JOB_LABELS_CN[ch.jobId].base}
                  </strong>
                  <div className="weapon-sub">{['未觉醒','一次觉醒','二次觉醒','真觉'][ch.awakeningTier]}</div>
                </div>
                <button
                  type="button"
                  className="tide-btn active"
                  disabled={ch.characterId === profile.characterId}
                  onClick={() => onSwitchCharacter(ch.characterId)}
                >
                  {ch.characterId === profile.characterId ? '当前出战' : '切换角色'}
                </button>
              </div>
            ))}
          </div>

          <div className="section-label">
            <span>共享金库 · {stored.size} 款 / {account.sharedVault.length} 件</span>
            <label className="vault-unique"><input type="checkbox" checked={uniqueVault}
              onChange={e=>setUniqueVault(e.target.checked)}/> 只存未收录</label>
          </div>
          <div className="bag-list" style={{ maxHeight: 140 }}>
            {account.sharedVault.length === 0 ? (
              <div className="weapon-sub">金库暂无装备。可从右侧角色背包存入跨角色共享。</div>
            ) : (
              account.sharedVault.map((g) => (
                <div key={g.uid} className="bag-row">
                  <span style={{ fontSize: 12 }} data-quality={g.rarity}>
                    {g.reinforceLevel>0 && '+'+g.reinforceLevel+' '}{gearLabel(g)} · {gearGrades[g.rarity]} · Lv.{g.levelReq}
                  </span>
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => onWithdrawVault(g.uid)}
                  >
                    取出到当前角色
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="section-card">
          <div className="section-label">
            <span>冒险团工坊</span><span>全角色共享 · 当前角色出资</span>
          </div>
          <div className="workshop-ranks">
            {(Object.keys(WORKSHOP_LABELS) as Array<keyof AccountWorkshopLevels>).map((key) => {
              const lv = account.workshopLevels[key];
              const {maxed,cap,goldCost,cubeCost} = workshopQuote(key,lv);
              const missing = profile.materials.gold < goldCost ? '金币不足' : profile.materials.colorlessCubes < cubeCost ? '无色不足' : '';
              const title = WORKSHOP_LABELS[key];
              const benefit = (level:number) => {
                if (key !== 'alchemist') return workshopBenefit(key,level);
                const recipe = alchemyRecipe('remiKiss',{...account.workshopLevels,alchemist:level});
                return recipe.batch + ' 瓶 ' + recipe.goldCost.toLocaleString() + ' 金';
              };
              return <div key={key} className="workshop-rank" data-branch={key}>
                <div><strong>{title} <small>Lv.{lv}/{cap}</small></strong>
                  <div>{key==='alchemist' && caption("甘露 ")}{benefit(lv)}{!maxed && <em> → {benefit(lv+1)}</em>}</div>
                  {!maxed && <small>升级需 {goldCost.toLocaleString()} 金 · {cubeCost} 无色</small>}
                </div>
                <button type="button" className="tide-btn active" disabled={maxed || !!missing}
                  aria-label={title + (maxed ? '已满级' : '升级至 '+(lv+1)+' 级')}
                  onClick={()=>onUpgradeWorkshop(key,lv,title)}>{maxed ? '已满级' : missing || '升级'}</button>
              </div>;
            })}
          </div>
          <div className="section-label">
            <span>背包存入账号金库 / 登记换装装备 ({swapSummary.registeredCount}/10)</span>
          </div>
          <div className="weapon-sub" style={{ marginBottom: 6 }}>
            当前换装：永久 {swapSummary.purchasedLevel} 级 · 登记 {swapSummary.registeredCount} 件 · 生效 {swapSummary.effectiveLevel} 级 (+{swapSummary.skillAttackBonusPct.toFixed(1)}% 技攻)。撤销、分解或存入金库仅移除该件临时登记，不降低已购永久等级。
          </div>
          <div className="bag-list" style={{ maxHeight: 135 }}>
            <input aria-label="查找存入金库的装备" className="tide-select" placeholder="按装备名查找" value={bagQuery}
              onChange={e=>setBagQuery(e.target.value)} />
            {profile.inventory.filter(it=>gearName(it).includes(bagQuery.trim())).map((item) => {
              const inSwap = (profile.buffSwapRegisteredUids ?? []).includes(item.uid);
              const duplicate=stored.has(gearKind(item));
              return (
                <div key={item.uid} className="bag-row">
                  <span data-quality={item.rarity} style={{ fontSize: 11 }}>{gearName(item)}</span>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="tide-btn"
                      style={{ fontSize: 10, padding: '2px 6px' }}
                      disabled={saving !== 'ready' || (uniqueVault && duplicate)}
                      onClick={() => onDepositVault(item.uid)}
                    >
                      {uniqueVault && duplicate ? '金库已有' : '存金库'}
                    </button>
                    <button
                      type="button"
                      className={`tide-btn ${inSwap ? 'primary' : ''}`}
                      style={{ fontSize: 10, padding: '2px 6px' }}
                      disabled={saving !== 'ready' || (!inSwap && swapSummary.registeredCount>=10)}
                      onClick={() => {
                        if (saving !== 'ready') return;
                        const r = toggleBuffSwapRegisteredGear(profile, item.uid);
                        onProfileMutated(
                          r.registered
                            ? `已登记【${gearName(item)}】至换装书（永久 ${r.purchasedLevel} 级 · 登记 ${r.registeredCount} 件 · 生效 ${r.effectiveLevel} 级）`
                            : `已取消换装登记【${gearName(item)}】（永久 ${r.purchasedLevel} 级 · 登记 ${r.registeredCount} 件 · 生效 ${r.effectiveLevel} 级）`
                        );
                      }}
                    >
                      {inSwap ? '★已换装' : '登记换装'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <Wardrobe visit={visit} profile={profile} world={m1Data} core={coreData} vault={account.sharedVault}/>

      {/* Row 3: 11,750 SP / 43 TP 3-Preset Skill Tree + Free Reset + 9 Runes + Empty Quickslots (P1-20 & P1-18) */}
      <div className="forge-grid">
        <div className="section-card">
          <div className="section-label">
            <span>快捷栏与角色面板 · 加点请到「技能构筑」</span>
          </div>
          <div className="btn-row" style={{marginBottom:6}}>
            <div className="workshop-hint" style={{width:'100%'}}>含附魔 · 物攻 {attack.physAtk}　魔攻 {attack.magAtk}　独立 {attack.indepAtk}
              {(attack.bonus.str || attack.bonus.hp || attack.bonus.attack || attack.bonus.element || attack.bonus.physical || attack.bonus.magical) ?
                <div>装备加成 · 力智 +{attack.bonus.str}　暴击 +{attack.bonus.crit}%　生命 +{attack.bonus.hp}　全属强 +{attack.bonus.element}　物理 / 魔法减伤 {attack.bonus.physical/10}% / {attack.bonus.magical/10}%</div>:null}
              {(attack.enchant.str > 0 || attack.enchant.int > 0) && '　附魔力量 +'+attack.enchant.str+' / 智力 +'+attack.enchant.int}</div>
          </div>
          <div className="bag-list" style={{ maxHeight: 200 }}>
            {classSkills
              .filter((s) => s.slotKey !== 'X')
              .map((sk) => {
                const isEmptied = (profile.emptiedQuickSlots ?? []).includes(sk.slotKey);
                return (
                  <div key={sk.id} className="bag-row">
                    <div>
                      <strong style={{ fontSize: 12, color: '#f3ece0' }}>
                        [{sk.slotKey}] {skillName(sk)}
                      </strong>
                      <div className="weapon-sub">
                        {skillLock(profile,sk)||'已解锁'} · {describeCommand(sk.command,account.keybindings)}
                      </div>
                    </div>
                    <div className="btn-row">
                      {sk.slotKey!=='Z' && <button
                        type="button"
                        disabled={!isEmptied && sk.command.length<2}
                        title={sk.command.length<2 ? '请先设置手搓指令' : '空槽后请用 '+describeCommand(sk.command,account.keybindings)}
                        className={`tide-btn ${isEmptied ? 'primary' : ''}`}
                        style={{ fontSize: 10, padding: '2px 5px' }}
                        onClick={() => {
                          const list = profile.emptiedQuickSlots ?? [];
                          profile.emptiedQuickSlots = isEmptied
                            ? list.filter((k) => k !== sk.slotKey)
                            : [...list, sk.slotKey];
                          onProfileMutated(
                            `已置空 ${profile.emptiedQuickSlots.length} 个快捷槽`
                          );
                        }}
                      >
                        {isEmptied ? '恢复快捷键' : '置空槽'}
                      </button>}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* 9-Rune Sockets + Custom Persistent Keybindings (P1-20 & P1-04) */}
        <div className="section-card">
          <div className="section-label">
            <span>💎 九符文孔位 ({(profile.equippedRunes ?? []).length}/9) &amp; 全键位自定义改键</span>
          </div>
          <p className="weapon-sub">本招符文合计　伤害 ×{factors.damage.toFixed(3)}　冷却 ×{factors.cooldown.toFixed(3)}　范围 ×{factors.range.toFixed(3)}</p>
          <div className="btn-row" style={{ marginBottom: 6 }}>
            <select
              className="tide-select"
              value={runeSkillId}
              onChange={(e) => setSelectedRuneSkillId(e.target.value)}
            >
              {runeSkills.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.slotKey}] {skillName(s)}
                  </option>
                ))}
            </select>
            {RUNE_COLORS.map((rc) => (
              <button
                key={rc.color} disabled={!runeSkillId}
                type="button"
                className="tide-btn active"
                style={{ fontSize: 10, padding: '2px 6px' }}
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
                  onProfileMutated(out.ok ? `✓ 镶嵌符文成功！` : `⚠ ${out.reason}`);
                }}
              >
                +{rc.label}
              </button>
            ))}
          </div>
          <div className="bag-list" style={{ maxHeight: 85, marginBottom: 8 }}>
            {(profile.equippedRunes ?? []).map((r) => (
              <div key={r.id} className="bag-row">
                <span style={{ fontSize: 11, color: '#cfa5ff' }}>{r.name}
                  {!runeSkills.some(s=>s.id===r.targetSkillId) &&
                    <strong style={{color:'#ffbb8f'}}> · 当前技能栏未生效</strong>}
                </span>
                <button
                  type="button"
                  className="tide-btn"
                  style={{ fontSize: 10, padding: '1px 6px' }}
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

          <CommandEditor profile={profile} skills={classSkills} base={baseSkills} keys={account.keybindings} onSave={onProfileMutated}/>
          <div className="section-label">
            <span>键位设置 · Esc 取消录入</span>
            <button
              type="button"
              className="tide-btn"
              style={{ fontSize: 10 }}
              onClick={() => {
                setBindingError('');
                setCapturingKey(null);
                account.keybindings = { ...DEFAULT_KEYBINDINGS };
                onAccountMutated(caption("已恢复默认经典键位"));
              }}
            >
              恢复默认
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 4,
              maxHeight: 135,
              overflowY: 'auto',
            }}
            onKeyDown={(ev) => {
              if (!capturingKey) return;
              ev.preventDefault();
              if (ev.code === 'Escape') {setCapturingKey(null); setBindingError(''); return;}
              const reason=bindingConflict(account.keybindings,capturingKey,ev.code);
              setBindingError(reason);
              if (reason) return;
              account.keybindings={...account.keybindings, [capturingKey]:ev.code};
              setCapturingKey(null);
              onAccountMutated(`✓ 已将键位改绑为 ${ev.code}`);
            }}
            tabIndex={0}
          >
            {bindingError && <span style={{gridColumn:'1 / -1',color:'#ffb08f'}} role="alert">{bindingError}</span>}
            {KEYBIND_LABELS.map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`tide-btn ${capturingKey === k ? 'primary' : ''}`}
                style={{ fontSize: 10, padding: '3px 5px', textAlign: 'left' }}
                onClick={() => { setBindingError(''); setCapturingKey(k); }}
              >
                {lbl}: <b>{capturingKey === k ? '按键…' : account.keybindings[k]}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
