import { gearName, skillName } from '@core/displayNames';
import { cooldownLabel } from './statusTime';
import { battleKey,type Controller } from './gamepad';
import { LORIEN_RACK, type AccountKeybindings, type DungeonRunEngine } from '@core/index';
import { LORIEN_ART } from '@render/lorienArt';
import { gearURL, weaponArtId } from '@render/worldLooks';

interface Props {
  engine: DungeonRunEngine;
  controller?:Controller;
  keys: AccountKeybindings;
  cast: (slot: string) => void;
  toolsOpen: boolean;
  toggleTools: () => void;
}

export function LorienCombatBar({ engine, keys, cast, toolsOpen, toggleTools, controller=null }: Props) {
  const p = engine.player;
  const held = engine.profile.equipped.weapon;
  const names = { carried: held?.templateId === 'm1_wpn_iron_katana' ? '锈铁刀' : held ? gearName(held) : '铁刀', steel: '精钢太刀', heavy: '炭炉重剑' };
  const eligible = engine.status === 'playing' && !engine.paused;
  const hasCycleKey = !Object.values(keys).includes('KeyB');
  return (
    <div className="lorien-dock">
      <section className="lorien-vitals" aria-label="角色状态">
        <div className="lorien-vital-title"><strong>林地剑士</strong><small>Lv. {engine.profile.level}</small></div>
        {(['hp', 'mp'] as const).map(kind => {
          const max = kind === 'hp' ? p.maxHp : p.maxMp;
          return <div className={'lorien-vital ' + kind} key={kind}>
            <b>{kind.toUpperCase()}</b><div><i style={{ width: (100 * p[kind] / max) + '%' }} /></div><span>{Math.ceil(p[kind])}</span>
          </div>;
        })}
      </section>
      <section className="lorien-rack" aria-label="首房试武架">
        <div className="lorien-bar-title"><strong>试武架</strong>{hasCycleKey && <span><kbd>B</kbd> 换武器</span>}</div>
        <div className="lorien-weapons">
          {LORIEN_RACK.map(slot => {
            const appearance=slot==='carried'?gearURL(weaponArtId(held?.templateId,held?.weaponSubType??'katana')):LORIEN_ART+slot+'.webp';
            const queued = engine.queuedLorienSlot === slot;
            return <button type="button" key={slot} className={'lorien-weapon' + (queued ? ' queued' : '')}
              aria-pressed={engine.lorienRackSlot === slot} disabled={!eligible}
              title={slot === 'carried' ? '使用随身武器' : '在本房借用，过门归还'}
              onClick={() => engine.selectLorienWeapon(slot)}>
              <img src={appearance} alt="" draggable={false} />
              <span>{queued ? '收招后换入' : names[slot]}</span>
            </button>;
          })}
        </div>
      </section>
      <section className="lorien-techniques" aria-label="战斗技能">
        <div className="lorien-bar-title"><strong>招式</strong><span><kbd>{battleKey('C',keys,controller)}</kbd> 跳跃</span></div>
        <div className="lorien-skills">
          {engine.getAvailableSkills().filter(s => ['X','Z','A'].includes(s.slotKey)).map(s => {
            const cd = p.cooldowns[s.id] ?? 0;
            const empty = (engine.profile.emptiedQuickSlots ?? []).includes(s.slotKey);
            return <button key={s.id} type="button" className={'lorien-skill skill-' + s.slotKey}
              aria-label={battleKey(s.slotKey,keys,controller) + ' ' + skillName(s)} disabled={!eligible || empty || cd > 0}
              title={skillName(s)} onClick={() => cast(s.slotKey)}>
              <i className="lorien-skill-art"><kbd>{battleKey(s.slotKey,keys,controller)}</kbd>{cd > 0 && <em>{cooldownLabel(cd)}</em>}</i>
              <span>{empty ? '空槽' : s.slotKey === 'X' ? '普攻' : skillName(s)}</span>
            </button>;
          })}
        </div>
      </section>
      <button type="button" className="lorien-tools-button" aria-expanded={toolsOpen} onClick={toggleTools}>补给与快捷栏</button>
    </div>
  );
}
