import { skillName, caption, gearName, displayText } from '@core/displayNames';
import {cooldownLabel} from './statusTime';
import {BasicMoves} from './BasicMoves';
import {hudSkillName} from './dungeonHudModel';
import { battleKey,battleCommand,type Controller } from './gamepad';
import { PhraseMeter } from './PhraseMeter';
import { ProfessionPromptBadge } from './professionPrompt';
import { AwakeningCutInOverlay, SkillIcon } from './WorldArtUI';
import type { AwakeningRenderState } from '@render/awakeningPresentation';
import React from 'react';
import {
  DEFAULT_KEYBINDINGS,
  FIXED_SHORTCUT_SCAN_ORDER,
  formatVoyageClassTitle,
  formatVoyageSkillTitle,
  type AccountKeybindings,
  type CombatSimulation,
  type DisplayTitleMode,
  type HotbarSlotKey,
} from '@core/index';

interface Props {
  sim: CombatSimulation;
  fps: number;
  p95Ms: number;
  p99Ms?: number;
  controller?:Controller;
  gamepadConnected: boolean;
  telemetry: boolean;
  onPause: () => void;
  keybindings?: AccountKeybindings;
  displayTitleMode?: DisplayTitleMode;
  awakeningState?: AwakeningRenderState | null;
  onAwakeningArtError?: (castKey: string) => void;
  onTriggerSlot: (slotKey: string) => void;
}

const HP_BAR_COLORS = ['#D92638', '#E66A24', '#DFB624', '#39A84B', '#2886D9', '#8A4CE0'];

export const CombatHud: React.FC<Props> = ({
  sim,
  fps,
  p95Ms,
  p99Ms,
  controller=null,
  gamepadConnected, telemetry, onPause,
  keybindings,
  displayTitleMode = 'dual',
  awakeningState,
  onAwakeningArtError,
  onTriggerSlot,
}) => {
  const activeKb = keybindings ?? DEFAULT_KEYBINDINGS;
  const p = sim.player;
  const e = sim.enemy;

  // Multi-bar Tidemark Boss Health computation
  const hpPerBar = e.maxHp / e.def.hpBars;
  const currentBarIndex = Math.max(0, Math.ceil(e.hp / hpPerBar) - 1);
  const currentBarHp = e.hp - currentBarIndex * hpPerBar;
  const barFillPct = Math.max(0, Math.min(100, (currentBarHp / hpPerBar) * 100));
  const topBarColor = HP_BAR_COLORS[currentBarIndex % HP_BAR_COLORS.length];
  const underBarColor =
    currentBarIndex > 0
      ? HP_BAR_COLORS[(currentBarIndex - 1) % HP_BAR_COLORS.length]
      : '#1c1219';

  const t = e.toughness;
  const tPct = Math.max(0, Math.min(100, (t.current / Math.max(1, t.max)) * 100));
  const tColor =
    t.phase === 'groggy'
      ? 'linear-gradient(90deg, #ff6ef2, #c85aff)'
      : t.phase === 'refill_lock'
        ? '#7f8999'
        : 'linear-gradient(90deg, #7434bf, #b46cff)';

  const hpPct = Math.round((p.hp / p.maxHp) * 100);
  const mpPct = Math.round((p.mp / p.maxMp) * 100);
  const rank = sim.getStyleRank();

  // Display 12 primary quickbar skills (V36 uses active Page A/B + TransformBar > DKChain > Page projection)
  const isV36 = sim.weaponRules >= 36;
  const carried = isV36 ? sim.skillPrimitives.getCarriedBloodSword() : null;
  const activeHotbarV36 = isV36 ? sim.getActiveHotbarSlotsV36() : null;
  const pageToggleLabel = battleKey('HotbarPage', activeKb, controller, sim.weaponRules);
  const slotOrder: readonly HotbarSlotKey[] = FIXED_SHORTCUT_SCAN_ORDER;
  const legacySlotSkills = slotOrder
    .map((key) => sim.classPack.skills.find((s) => s.slotKey === key))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const v36OffbarCooldowns = isV36 && activeHotbarV36
    ? (() => {
        const activeIds = new Set(
          Object.values(activeHotbarV36.slotSkills)
            .filter((s): s is NonNullable<typeof s> => Boolean(s))
            .map((s) => s.id),
        );
        return [...sim.classPack.skills, ...activeHotbarV36.universalSkills]
          .filter((s) => s.slotKey !== 'X' && s.slotKey !== 'Z' && s.id !== carried?.skillId && !activeIds.has(s.id))
          .map((s) => ({
            skill: s,
            rem:
              s.id === 'univ_leap'
                ? Math.max(0, p.cooldowns['univ_leap'] ?? 0, p.leapCooldownTicks ?? 0)
                : Math.max(0, p.cooldowns[s.id] ?? 0),
          }))
          .filter((item) => item.rem > 0)
          .sort((a, b) => a.rem - b.rem)
          .slice(0, 6);
      })()
    : [];

  return (
    <>
      {p.activeSkill && sim.control.text ? <div className="voyage-charge">{sim.control.text}</div> :
        <PhraseMeter level={85} rules={sim.weaponRules} controller={controller} job={p.classId} keys={activeKb} phrase={sim.phrase} charge={sim.voyageCharge} tick={sim.tick} discipline={sim.discipline}/>}
      <ProfessionPromptBadge prompt={sim.getProfessionPrompt()} keybindings={activeKb} controller={controller} />
      <AwakeningCutInOverlay state={awakeningState} onArtworkError={onAwakeningArtError} />
      {/* TOP BAR: Boss Multi-Bar HP + Toughness & Style/Perf Telemetry */}
      <div className="hud-top-bar">
        <div className="boss-plate">
          <div className="boss-plate-header">
            <span className="boss-name" title={displayText('target/'+e.def.id+'/name',e.def.name)}>
              Lv.{e.def.level} {displayText('target/'+e.def.id+'/name',e.def.name)}
            </span>
            <span className="boss-meta">
              {{humanoid:'人形',beast:'野兽',undead:'不死',demon:'恶魔',spirit:'精灵',dragon:'龙族',machine:'机械',insect:'虫族',structure:'建筑'}[e.race]} · {e.def.anchored ? '固定靶' : `体重 ${e.def.weight}`}
            </span>
          </div>

          <div className="boss-hp-track">
            <div className="boss-hp-under" style={{ background: underBarColor }} />
            <div
              className="boss-hp-fill"
              style={{ width: `${barFillPct}%`, background: topBarColor }}
            />
            <div className="boss-hp-text">
              <span>×{currentBarIndex + 1}</span>
              <span>
                {e.hp.toLocaleString()} / {e.maxHp.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="toughness-row">
            <span className="toughness-label">
              {t.phase === 'groggy'
                ? `破韧 ${(t.phaseRemainingTicks / 60).toFixed(1)}s`
                : t.phase === 'refill_lock'
                  ? `保护 ${(t.phaseRemainingTicks / 60).toFixed(1)}s`
                  : `韧性 ${t.current}/${t.max}`}
            </span>
            <div className="toughness-track">
              <div
                className="toughness-fill"
                style={{ width: `${tPct}%`, background: tColor }}
              />
              <div className="toughness-segments" />
            </div>
          </div>
        </div>

        <div className="style-telemetry">
          <div className="perf-pill">
            {telemetry && <>
              <span>FPS <strong>{fps}</strong></span>
              <span>P95 <strong>{p95Ms}ms</strong>{p99Ms !== undefined ? ' / P99 ' + p99Ms + 'ms' : ''}</span>
              <span>Tick <strong>{sim.tick}</strong></span>
            </>}
            <span style={{ color: gamepadConnected ? '#6df59a' : '#9f9282' }}>
              {gamepadConnected ? '手柄已连接' : '键盘 / 鼠标'}
            </span>
            <button type="button" className="tide-btn" disabled={sim.paused} onClick={onPause}>暂停　Esc</button>
          </div>

          <div className="combo-plate">
            <div>
              <div className="combo-count">{p.comboCount} HITS</div>
              <div className="combo-sub">
                破招 {sim.dpsMetrics.counterCount} · 背击 {sim.dpsMetrics.backAttackCount} · 破韧{' '}
                {sim.dpsMetrics.groggyBreaks}
              </div>
            </div>
            <div className={`rank-letter rank-${rank}`}>{rank}</div>
          </div>
        </div>
      </div>

      {/* BOTTOM Tidemark ARCADE BAR */}
      <div className="hud-bottom-dock">
        {/* Ruby HP Orb */}
        <div className="orb-wrap" title="生命值 HP">
          <div className="orb-liquid hp" style={{ height: `${hpPct}%` }} />
          <div className="orb-gloss" />
          <div className="orb-readout">
            <span>HP</span>
            <span>{hpPct}%</span>
          </div>
        </div>

        {/* Keep both pages in the same two-row arrangement as the campaign. */}
        <div className="quickbar-center">
          <div className="quickbar-meta">
            <span title={gearName(sim.weapon)}>
              <strong style={{ color: '#F4D68C' }}>
                {formatVoyageClassTitle(sim.classPack.classId, displayTitleMode, sim.classPack.classNameCn)}
              </strong> ·{' '}
              <span style={{ color: sim.weapon.rarity === 'epic' ? '#F5B938' : '#F562B3' }}>
                {gearName(sim.weapon)}
              </span>{' '}
              ({sim.weapon.weaponSubTypeCn} · 顿帧{sim.weapon.baseHitstopTicks}刻 · 攻速
              {sim.getEffectiveAttackSpeedPct() >= 0 ? '+' : ''}
              {sim.getEffectiveAttackSpeedPct()}%) · 无色 {p.colorlessCubes}
            </span>
            <div className="buff-strip">
              {sim.crystalElement && (
                <span className="buff-pill">晶体契约:{sim.crystalElement.toUpperCase()}</span>
              )}
              {p.buffs.map((b) => (
                <span key={b.id} className="buff-pill">
                  {caption(b.name)} {Math.ceil(b.remainingTicks / 60)}s
                </span>
              ))}
            </div>
            {isV36 && v36OffbarCooldowns.length > 0 && (
              <div className="offbar-cooldown-strip" data-testid="dojo-offbar-cd-strip">
                {v36OffbarCooldowns.map(({ skill, rem }) => (
                  <span key={skill.id} className="buff-pill" title={skillName(skill)}>
                    <SkillIcon id={skill.id}/>{cooldownLabel(rem)}
                  </span>
                ))}
              </div>
            )}
          </div>
          <BasicMoves job={p.classId} level={85} skills={sim.classPack.skills} keys={activeKb} pad={controller}
            rules={sim.weaponRules} cooldowns={p.cooldowns} cast={onTriggerSlot}/>
          <div className="dojo-skill-pages">
            {isV36 && activeHotbarV36 && (
              <button
                type="button"
                data-testid="dojo-hotbar-page-pill"
                className={`tide-btn ${activeHotbarV36.isTransformActive ? 'primary' : sim.activeHotbarPage === 1 ? 'active' : ''}`}
                disabled={sim.paused || Boolean(sim.transformBar.getActiveSpec(p.buffs,sim.weaponRules)?.locksHotbarPage)}
                onClick={() => onTriggerSlot('HotbarPage')}
              >
                {activeHotbarV36.isTransformActive
                  ? '变身栏'
                  : `页 ${sim.activeHotbarPage === 0 ? 'A' : 'B'} [${pageToggleLabel}]`}
              </button>
            )}
            <div className="slot-grid">
              {isV36 && activeHotbarV36
                ? (() => {
                    const tfProjBySlot = new Map(
                      sim.getHotbarSlotProjectionsV36().map((pr) => [pr.slotKey, pr] as const),
                    );
                    return slotOrder.map((slotKey) => {
                    const tfProj = tfProjBySlot.get(slotKey);
                    const skill = activeHotbarV36.slotSkills[slotKey] ?? null;
                    const isTransformLocked = Boolean(tfProj?.isLockedByTransform);
                    const isTransformSub = Boolean(tfProj?.isTransformedSlot);
                    const isEmptied = !skill && !isTransformLocked;
                    const slam = !isTransformSub && skill && skill.id === carried?.skillId ? carried : null;
                    const cdTicks = slam ? 0 : isTransformSub
                      ? Math.max(0, tfProj!.cooldownRemainingTicks)
                      : skill
                        ? skill.id === 'univ_leap'
                          ? Math.max(0, p.cooldowns['univ_leap'] ?? 0, p.leapCooldownTicks ?? 0)
                          : (p.cooldowns[skill.id] ?? 0)
                        : 0;
                    const isAwakening =
                      !isTransformSub && (skill?.slotKey === 'R' || skill?.slotKey === 'T' || skill?.slotKey === 'Y');
                    const linkedSlot = sim.trueAwakeningLink === 'first' ? 'R' : 'T';
                    const linkedSkill = sim.classPack.skills.find((s) => s.slotKey === linkedSlot);
                    const linkedLocked =
                      !isTransformSub && skill?.slotKey === 'Y' && linkedSkill && (p.cooldowns[linkedSkill.id] ?? 0) > 0;
                    const iconId = isTransformSub ? (tfProj!.iconKey ?? skill?.id ?? '') : (skill?.id ?? '');
                    return (
                      <button
                        key={slotKey}
                        type="button"
                        data-slot-key={slotKey}
                        data-blood-tier={slam?.tier}
                        disabled={isTransformLocked}
                        className={`skill-slot ${isAwakening ? 'awakening' : ''} ${
                          isEmptied ? 'emptied' : ''
                        } ${isTransformLocked ? 'slot-locked' : ''}`}
                        title={
                          isTransformLocked
                            ? '变身期间锁定槽位'
                            : slam
                              ? caption("绯狱血刃 · 再次施放下劈")
                              : skill
                              ? `${isTransformSub ? caption(tfProj!.displayName) : formatVoyageSkillTitle(skill, sim.classPack.classId, displayTitleMode)} | 指令: ${battleCommand(skill.command, activeKb, controller)} | CD ${skill.cooldownSec}s | 无色 ${skill.cubeCost}`
                              : `空槽 ${battleKey(slotKey, activeKb, controller, sim.weaponRules)}`
                        }
                        onClick={() => !isEmptied && !isTransformLocked && onTriggerSlot(slotKey)}
                      >
                        {iconId && !isTransformLocked && <SkillIcon id={iconId} />}
                        <span className="slot-key">{battleKey(slotKey, activeKb, controller, sim.weaponRules)}</span>
                        {skill && !isTransformSub && !slam && skill.cubeCost > 0 && <span className="slot-cube-dot">◆{skill.cubeCost}</span>}
                        <span className="slot-name">
                          {isTransformLocked
                            ? '锁定'
                            : isEmptied
                              ? '空槽'
                              : slam ? '下劈 · '+slam.tier+'阶' : hudSkillName(
                                  isTransformSub
                                    ? caption(tfProj!.displayName)
                                    : formatVoyageSkillTitle(skill!, sim.classPack.classId, displayTitleMode),
                                )}
                        </span>
                        <span className="slot-cmd">
                          {isTransformLocked
                            ? '变身'
                            : isTransformSub
                              ? '变身技'
                              : skill
                                ? battleCommand(skill.command, activeKb, controller)
                                : ''}
                        </span>
                        {cdTicks > 0 && !isEmptied && !isTransformLocked && (
                          <div className="slot-cd-mask">
                            {cooldownLabel(cdTicks)}
                          </div>
                        )}
                        {cdTicks <= 0 && linkedLocked && !isEmptied && !isTransformLocked && (
                          <div className="slot-cd-mask" style={{ fontSize: 10 }}>
                            锁{linkedSlot}
                          </div>
                        )}
                      </button>
                    );
                  });
                  })()
                : legacySlotSkills.map((skill) => {
                    const cdTicks = p.cooldowns[skill.id] ?? 0;
                    const isEmptied = sim.emptyQuickSlots.has(skill.slotKey);
                    const isAwakening = skill.slotKey === 'R' || skill.slotKey === 'T' || skill.slotKey === 'Y';
                    const linkedSlot = sim.trueAwakeningLink === 'first' ? 'R' : 'T';
                    const linkedSkill = sim.classPack.skills.find((s) => s.slotKey === linkedSlot);
                    const linkedLocked =
                      skill.slotKey === 'Y' && linkedSkill && (p.cooldowns[linkedSkill.id] ?? 0) > 0;
                    const formattedTitle = formatVoyageSkillTitle(skill, sim.classPack.classId, displayTitleMode);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        className={`skill-slot ${isAwakening ? 'awakening' : ''} ${
                          isEmptied ? 'emptied' : ''
                        }`}
                        title={`${formattedTitle} | 指令: ${battleCommand(skill.command,activeKb,controller)} | CD ${skill.cooldownSec}s | 无色 ${skill.cubeCost}`}
                        onClick={() => !isEmptied && onTriggerSlot(skill.slotKey)}
                      >
                        <SkillIcon id={skill.id}/>
                        <span className="slot-key">{battleKey(skill.slotKey,activeKb,controller)}</span>
                        {skill.cubeCost > 0 && <span className="slot-cube-dot">◆{skill.cubeCost}</span>}
                        <span className="slot-name">
                          {isEmptied ? '空槽' : hudSkillName(formattedTitle)}
                        </span>
                        <span className="slot-cmd">{battleCommand(skill.command,activeKb,controller)}</span>
                        {cdTicks > 0 && !isEmptied && (
                          <div className="slot-cd-mask">
                            {cooldownLabel(cdTicks)}
                          </div>
                        )}
                        {cdTicks <= 0 && linkedLocked && !isEmptied && (
                          <div className="slot-cd-mask" style={{ fontSize: 10 }}>
                            锁{linkedSlot}
                          </div>
                        )}
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>

        {/* Sapphire MP Orb */}
        <div className="orb-wrap" title="魔法值 MP">
          <div className="orb-liquid mp" style={{ height: `${mpPct}%` }} />
          <div className="orb-gloss" />
          <div className="orb-readout">
            <span>MP</span>
            <span>{mpPct}%</span>
          </div>
        </div>
      </div>
    </>
  );
};
