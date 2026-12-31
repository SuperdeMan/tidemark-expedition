import { gearName, skillName, caption } from '@core/displayNames';
import React from 'react';
import {
  LORIEN_RACK,
  formatKeyCodeLabel,
  isSaviorWeapon,
  type AccountKeybindings,
  type DungeonRunEngine,
} from '@core/index';
import { battleKey, padKey, type Controller } from './gamepad';
import { SkillIcon, gearLabel } from './WorldArtUI';
import { BattleStatus, SUPPLIES } from './BattleStatus';
import type { DungeonHudModel, HudSkillSlotModel } from './dungeonHudModel';

interface Props {
  engine: DungeonRunEngine;
  model: DungeonHudModel;
  keybindings: AccountKeybindings;
  controller: Controller;
  basics: React.ReactNode;
  onTriggerSlot: (slotKey: string) => void;
  onInspect: () => void;
  onUseConsumable?: (slot: 1 | 2 | 3 | 4 | 5) => void;
  onUseWorldToy?: () => void;
  /** When expanded from Lorien starter room, integrate weapon rack & collapse toggle into ONE bar. */
  lorienIntegrated?: {
    onCollapse: () => void;
  };
}

function renderSlotButton(
  slot: HudSkillSlotModel,
  onTriggerSlot: (slotKey: string) => void
) {
  const isDisabled =
    slot.state === 'emptied' ||
    slot.state === 'locked' ||
    slot.state === 'unused';
  const titleText = slot.skill
    ? `${slot.tooltipName ?? skillName(slot.skill)}${slot.commandLabel ? ` · ${slot.commandLabel}` : ''}${
        slot.cubeCost > 0 ? ` · 无色 ${slot.cubeCost}` : ''
      }${slot.lockHint ? ` · ${slot.lockHint}` : ''}`
    : `快捷键 ${slot.keyLabel}`;

  return (
    <button
      key={slot.slotKey}
      type="button"
      data-slot-key={slot.slotKey}
      data-slot-state={slot.state}
      data-blood-tier={slot.bloodTier}
      className={`skill-slot ${slot.isAwakening ? 'awakening' : ''} ${
        slot.state === 'emptied' ? 'emptied' : ''
      } ${slot.state === 'locked' ? 'slot-locked' : ''} ${
        slot.state === 'unused' ? 'slot-unused' : ''
      }`}
      disabled={isDisabled}
      title={titleText}
      onClick={() => !isDisabled && onTriggerSlot(slot.slotKey)}
    >
      {(slot.iconKey || slot.skill) && slot.state !== 'locked' && (
        <SkillIcon id={slot.iconKey ?? slot.skill!.id} />
      )}
      <span className="slot-key">{slot.keyLabel}</span>
      {slot.cubeCost > 0 && slot.state !== 'locked' && (
        <span className="slot-cube-dot">◆{slot.cubeCost}</span>
      )}
      <span className="slot-name">{slot.displayName}</span>
      {slot.state === 'locked' && slot.lockHint ? (
        <span className="slot-lock-badge">{slot.lockHint}</span>
      ) : slot.commandLabel ? (
        <span className="slot-cmd">{slot.commandLabel}</span>
      ) : null}
      {slot.cooldownProgress !== null && (
        <div
          className="slot-cd-fill"
          style={{ height: `${Math.round(slot.cooldownProgress * 100)}%` }}
        />
      )}
      {slot.remainingLabel && (
        <div className="slot-cd-mask">{slot.remainingLabel}</div>
      )}
      {slot.state === 'linked_locked' && slot.linkedSlot && (
        <div className="slot-cd-mask" style={{ fontSize: 10 }}>
          锁{slot.linkedSlot}
        </div>
      )}
    </button>
  );
}

export const DungeonCombatBar: React.FC<Props> = ({
  engine,
  model,
  keybindings,
  controller,
  basics,
  onTriggerSlot,
  onInspect,
  onUseConsumable,
  onUseWorldToy,
  lorienIntegrated,
}) => {
  const triggerConsumable = (slot: 1 | 2 | 3 | 4 | 5) =>
    onUseConsumable ? onUseConsumable(slot) : engine.useConsumable(slot);
  const triggerWorldToy = () => {
    if (onUseWorldToy) onUseWorldToy();
    else engine.useWorldToy();
  };
  const v35Mech = engine.getV35ClassMechanicSnapshot();
  const toyCount = v35Mech.worldToyCount ?? engine.profile.consumables.worldToy ?? 0;
  const toyCd = v35Mech.worldToyCooldownTicks ?? 0;
  const toyImmunity = v35Mech.cleanseImmunityTicks ?? 0;
  const dollId=engine.profile.activeSupportDollId;
  const dolls=dollId?engine.profile.ownedDolls?.[dollId]??0:0;
  const assist=engine.profile.activeExplorerAssist;
  const registered=!!assist && (engine.weaponRules<17||engine.profile.explorerAssists?.includes(assist));
  const held = engine.combatWeapon;
  const otherWeapon = engine.weaponSwap.allowedInThisRun && engine.weaponSwap.getInactiveWeapon();
  const swapWait = engine.weaponSwap.getRemainingCooldownTicks(engine.tick);
  const showToy = engine.weaponRules >= 35;
  const lowHp = model.hp.pct <= 25 && !engine.isArenaMatch && !engine.isDeathTower;
  const pageLocked = Boolean(engine.transformBar.getActiveSpec(engine.player.buffs, engine.weaponRules)?.locksHotbarPage);
  const rackNames = {
    carried: held?.templateId === 'm1_wpn_iron_katana' ? '锈铁刀' : (held?gearName(held):'铁刀'),
    steel: '精钢太刀',
    heavy: '炭炉重剑',
  };
  const rackEligible = engine.status === 'playing' && !engine.paused;

  return (
    <div className="dungeon-hud-dock" role="region" aria-label="实战快捷栏与状态栏">
      <div className="dungeon-hud-main">
        {/* Left: HP Orb + Exact Numeric Readout */}
        <div className="dungeon-orb-col" data-low={model.hp.pct<=25} title={`生命值 ${model.hp.current} / ${model.hp.max}`}>
          <div className="orb-wrap">
            <div className="orb-liquid hp" style={{ height: `${model.hp.pct}%` }} />
            <div className="orb-gloss" />
            <div className="orb-readout">
              <span>HP</span>
              <span>{model.hp.pct}%</span>
            </div>
          </div>
          <span className="dungeon-orb-num" data-testid="hud-hp-num">
            {model.hp.current.toLocaleString()}/{model.hp.max.toLocaleString()}
          </span>
        </div>

        {/* Center: Optional Lorien Rack + Status/Buffs + Consumables + BasicMoves + 2x6 Skills */}
        <div className="dungeon-center-col">
          {lorienIntegrated && (
            <div className="dungeon-lorien-rack-bar" aria-label={caption("松灯林试武架")}>
              <div className="dungeon-lorien-rack-btns">
                <strong>试武架</strong>
                {LORIEN_RACK.map((slot) => {
                  const queued = engine.queuedLorienSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      className="tide-btn"
                      aria-pressed={engine.lorienRackSlot === slot}
                      disabled={!rackEligible}
                      onClick={() => engine.selectLorienWeapon(slot)}
                    >
                      {queued ? '收招换入' : rackNames[slot]}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="tide-btn active"
                aria-expanded={true}
                onClick={lorienIntegrated.onCollapse}
              >
                收起补给栏
              </button>
            </div>
          )}

          <div className="dungeon-top-strips">
            {/* Consumables / Support / Arena Rule */}
            <div className="dungeon-supplies-row">
              {engine.isArenaMatch && engine.weaponRules >= 15 ? (
                <span className="arena-rule">公平对战 · 不消耗活力 · 禁用药水与支援</span>
              ) : engine.isDeathTower ? (
                <span style={{ fontSize: 11, color: '#ff8a9e', fontWeight: 700 }}>
                  {caption("暮钟塔规则：禁用外部药水")}
                </span>
              ) : (
                <>
                  <button type="button" className="tide-btn" data-urgent={lowHp && engine.profile.consumables.remiKiss > 0}
                    disabled={!engine.profile.consumables.remiKiss} title={SUPPLIES[0].join(' · ')} onClick={() => triggerConsumable(1)}>
                    [{padKey('1', controller) || '1'}{caption("] 甘露×")}{engine.profile.consumables.remiKiss}
                  </button>
                  <button type="button" className="tide-btn" disabled={!engine.profile.consumables.warlordPotion}
                    title={SUPPLIES[1].join(' · ')} onClick={() => triggerConsumable(2)}>
                    [{padKey('2', controller) || '2'}] 斗神×{engine.profile.consumables.warlordPotion}
                  </button>
                  <button type="button" className="tide-btn" disabled={!engine.profile.consumables.fateCoin}
                    title={SUPPLIES[2].join(' · ')} onClick={() => triggerConsumable(3)}>
                    [{padKey('3', controller) || '3'}] 硬币×{engine.profile.consumables.fateCoin}
                  </button>
                  <button
                    type="button"
                    className={`tide-btn ${engine.mindStimulantTicks > 0 ? 'active' : ''}`}
                    disabled={!engine.profile.consumables.mindStimulant} title={SUPPLIES[3].join(' · ')}
                    onClick={() => triggerConsumable(4)}
                  >
                    [{padKey('4', controller) || '4'}] 刺激×{engine.profile.consumables.mindStimulant ?? 0}
                  </button>
                  <button
                    type="button"
                    className={`tide-btn ${engine.superArmorPotionTicks > 0 ? 'active' : ''}`}
                    disabled={!engine.profile.consumables.superArmorPotion} title={SUPPLIES[4].join(' · ')}
                    onClick={() => triggerConsumable(5)}
                  >
                    [{padKey('5', controller) || '5'}] 霸体×{engine.profile.consumables.superArmorPotion ?? 0}
                  </button>
                  {showToy && <button
                    type="button"
                    className={`tide-btn ${toyImmunity > 0 ? 'active' : ''}`}
                    disabled={toyCount <= 0 || toyCd > 0}
                    title={caption("净化铃：清除全部异常（清石化免崩裂）并获得 10s 全异常免疫（15s CD）")}
                    onClick={triggerWorldToy}
                  >
                    {!Object.values(keybindings).includes('Digit6') && '[6] '}玩具×{toyCount}
                    {toyCd > 0 ? `(${Math.ceil(toyCd / 60)}s)` : ''}
                  </button>}
                  <button
                    type="button"
                    className="tide-btn active"
                    disabled={!dolls || engine.supportDollCooldownTicks > 0}
                    title={!dolls?'人偶已用完，回城后可在工坊制作':engine.m1Data.dollById[dollId!]?.name}
                    onClick={() => engine.summonSupportDoll()}
                  >
                    [{padKey('doll', controller) || formatKeyCodeLabel(keybindings.dollTab)}] 人偶
                    {engine.supportDollCooldownTicks > 0
                      ? `(${Math.ceil(engine.supportDollCooldownTicks / 60)}s)`
                      : `×${
                          engine.profile.activeSupportDollId
                            ? (engine.profile.ownedDolls?.[engine.profile.activeSupportDollId] ?? 0)
                            : 0
                        }`}
                  </button>
                  {!engine.isArenaMatch && (
                    <button
                      type="button"
                      className="tide-btn active"
                      style={{ borderColor: '#7df9ff', color: '#7df9ff' }}
                      disabled={!registered||engine.explorerAssistCooldownTicks > 0}
                      title={registered?'呼叫主力支援兵':'回城后在「冒险团与编队 → 支援兵编队」登记主力'}
                      onClick={() => engine.summonExplorerAssist()}
                    >
                      [{padKey('assist', controller) || formatKeyCodeLabel(keybindings.assistV)}] {registered?'支援兵':'未编队'}
                      {engine.explorerAssistCooldownTicks > 0
                        ? `(${Math.ceil(engine.explorerAssistCooldownTicks / 60)}s)`
                        : ''}
                    </button>
                  )}
                  {isSaviorWeapon(held) && (
                    <button
                      type="button"
                      className={`tide-btn ${
                        engine.saviorLiberationTicks > 0 || engine.saviorEnergy >= 100 ? 'primary' : ''
                      }`}
                      onClick={() => engine.triggerSaviorLiberation()}
                    >
                      {engine.saviorLiberationTicks > 0
                        ? `✦魔能解放 ${(engine.saviorLiberationTicks / 60).toFixed(0)}s`
                        : `[${battleKey('Reset', keybindings, controller, engine.weaponRules)}] 魔能 ${engine.saviorEnergy}%`}
                    </button>
                  )}
                </>
              )}
            </div>

          </div>
          <div className="combat-readings">
            {otherWeapon && <button type="button" className="weapon-swap-readout"
              disabled={swapWait > 0 || !rackEligible} onClick={() => engine.tryHotSwapWeapon()}
              title={'切换至 ' + gearLabel(otherWeapon) + ' · 站立或行走时切换'}>
              <kbd>{battleKey('WeaponSwap',keybindings,controller)}</kbd>
              {engine.weaponSwap.activeIndex === 0 ? '主武器' : '副武器'}　{swapWait ? Math.ceil(swapWait/60)+'s' : '切换'}
            </button>}
            <button type="button" className="battle-status-open" onClick={onInspect} title="暂停并查看全部状态">
              <BattleStatus model={model} engine={engine}/>
              <small>战况详情 ›</small>
            </button>
          {engine.weaponRules >= 36 && model.offbarCooldowns.length > 0 && (
            <div
              className="offbar-cooldown-strip"
              data-testid="offbar-cooldown-strip"
              aria-label="脱栏与非当前页冷却监控"
            >
              {model.offbarCooldowns.map((item) => (
                <span
                  key={item.skillId}
                  className="dungeon-status-chip"
                  data-offbar-source={item.source}
                  title={`${item.name} (${item.commandLabel}) · 剩余 ${item.remainingLabel}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 6px', fontSize: 11 }}
                >
                  <span style={{ width: 18, height: 18, display: 'inline-flex', overflow: 'hidden', borderRadius: 3 }}>
                    <SkillIcon id={item.skillId} />
                  </span>
                  <span>{item.remainingLabel}</span>
                </span>
              ))}
            </div>
          )}

          </div>
          {basics}
          <div className="dungeon-skills-wrap">
            {engine.weaponRules >= 36 && (
              <button
                type="button"
                data-testid="hotbar-page-pill"
                className={`tide-btn page-switch ${model.isTransformBarActive ? 'primary' : model.activeHotbarPage === 1 ? 'active' : ''}`}
                disabled={pageLocked || !rackEligible}
                title={pageLocked ? '变身期间锁定快捷栏' : `切换技能栏页 (${model.hotbarPageToggleLabel}) · 另一页就绪 ${model.inactivePageReadyCount} / 冷却 ${model.inactivePageCooldownCount}`}
                onClick={() => onTriggerSlot('HotbarPage')}
              >
                <b>{model.isTransformBarActive ? '变身栏' : '页 ' + (model.activeHotbarPage === 0 ? 'A' : 'B')}</b>
                <kbd>{pageLocked ? '锁定' : model.hotbarPageToggleLabel}</kbd>
                <small>{model.activeHotbarPage === 0 ? 'B' : 'A'} 就绪 {model.inactivePageReadyCount}</small>
                {model.inactivePageCooldownCount > 0 && <small>冷却 {model.inactivePageCooldownCount}</small>}
              </button>
            )}
            <div className="dungeon-slot-rows" aria-label="双排技能快捷栏">
              <div className="dungeon-slot-row" data-skill-row="0">
                {model.skillRows[0].map((slot) => renderSlotButton(slot, onTriggerSlot))}
              </div>
              <div className="dungeon-slot-row" data-skill-row="1">
                {model.skillRows[1].map((slot) => renderSlotButton(slot, onTriggerSlot))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: MP Orb + Exact Numeric Readout */}
        <div className="dungeon-orb-col" title={`魔力值 ${model.mp.current} / ${model.mp.max}`}>
          <div className="orb-wrap">
            <div className="orb-liquid mp" style={{ height: `${model.mp.pct}%` }} />
            <div className="orb-gloss" />
            <div className="orb-readout">
              <span>MP</span>
              <span>{model.mp.pct}%</span>
            </div>
          </div>
          <span className="dungeon-orb-num" data-testid="hud-mp-num">
            {model.mp.current.toLocaleString()}/{model.mp.max.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Bottom 10-Segment EXP Bar & Economy Readout */}
      <div className="dungeon-exp-footer" aria-label="等级与经验条">
        <span>
          <strong>Lv.{model.exp.level}　EXP</strong>{' '}
          {model.exp.isMaxLevel
            ? 'MAX'
            : `${model.exp.pct}% (${model.exp.current.toLocaleString()}/${model.exp.required.toLocaleString()})`}
          {model.exp.pendingPreview && (
            <span className="dungeon-exp-pending">
              待领 +{model.exp.pendingPreview.expGain.toLocaleString()} EXP
              {model.exp.pendingPreview.levelsGained > 0
                ? ` → Lv.${model.exp.pendingPreview.resultingLevel}`
                : ''}
            </span>
          )}
        </span>
        <div className="dungeon-exp-track" role="progressbar" aria-label="角色经验" aria-valuenow={model.exp.pct} aria-valuemin={0} aria-valuemax={100}>
          {model.exp.segments.map((fill, idx) => (
            <div key={idx} className="dungeon-exp-seg">
              <i style={{ width: `${fill}%` }} />
            </div>
          ))}
        </div>
        <span>
          {model.practice?'练习补给 · 无消耗':'金币 +'+model.goldCollected.toLocaleString()} · 无色 {model.cubeDisplay}
        </span>
      </div>
    </div>
  );
};
