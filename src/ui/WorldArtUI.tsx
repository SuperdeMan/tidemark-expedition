import { skillName as displaySkill } from '@core/displayNames';
import { createContext, useContext, type CSSProperties } from 'react';
import type { GearRarity } from '@core/progression';
import type { SkillDefinition } from '@core/types';
import type { AwakeningRenderState } from '@render/awakeningPresentation';
import { reinforcementColor } from '@render/weaponFinish';
import {ENEMY_ATLASES,resolveEnemyArtId} from '@render/enemyMotion';
import {
  ART_JOBS,
  artURL,
  awakeningTier,
  gearURL,
  iconURL,
  portraitURL,
  type ArtJob,
} from '@render/worldLooks';
import './world-art.css';

export const gearGrades: Record<GearRarity,string> = {
  common:'普通', uncommon:'高级', rare:'稀有', unique:'神器', legendary:'传说', epic:'史诗',
};
export const gearRarities = Object.keys(gearGrades) as GearRarity[];

export {gearLabel} from './gearTitles';

export function EquipmentIcon({ id, large = false, reinforceLevel }: {
  id: string; large?: boolean; reinforceLevel?: number;
}) {
  const tint = reinforcementColor(reinforceLevel);
  return (
    <picture className={'equipment-frame' + (large ? ' large' : '')}>
      <img
        key={id}
        className="world-equipment-icon"
        data-reinforced={tint ? reinforceLevel : undefined}
        style={tint ? { '--forge-glow': '#' + tint.toString(16).padStart(6, '0') } as CSSProperties : undefined}
        src={gearURL(id)}
        onLoad={({currentTarget: image})=>{
          // Long items use the diagonal in small slots. Keep the frame,
          // its rarity border and the original full-size sprite untouched.
          const ratio=image.naturalWidth/image.naturalHeight;
          if(ratio>=4.2)image.dataset.shape=ratio>=6.25?'slim':'long';
        }}
        alt=""
        loading="lazy"
        draggable={false}
      />
    </picture>
  );
}
export const SimplifiedSkillIcons = createContext(false);
export function SkillIcon({ id }: { id: string }) {
  const simplified = useContext(SimplifiedSkillIcons);
  return <img className="world-skill-icon" src={iconURL(id, simplified)} alt="" loading="lazy" draggable={false} />;
}

export function FoeIcon({id,lazy=false}:{id:string;lazy?:boolean}){
  const foe=resolveEnemyArtId(id), atlas=ENEMY_ATLASES[foe];
  return <img alt="" draggable={false} loading={lazy?'lazy':'eager'} data-atlas={!!atlas}
    src={atlas?artURL('enemy-motion',atlas):artURL('foes',foe)}/>;
}
export function AwakeningCutInOverlay({
  state,
  onArtworkError,
}: {
  state: AwakeningRenderState | null | undefined;
  onArtworkError?: (castKey: string) => void;
}) {
  if (!state || !state.visible || !state.banner || state.mode === 'off') return null;
  const { asset, castKey } = state.banner;
  const tierName = ['', '一次觉醒', '二次觉醒', '真·觉醒'][asset.tier];
  const skillName = asset.skillName.replace(/\s*[（(](?:一觉|二觉|真觉|真·觉醒)[)）]$/, '');
  const style = {
    '--seal': asset.accentColorHex,
    '--cutin-opacity': String(state.opacity),
    '--cutin-shift': `${state.slideOffsetPx}px`,
    '--cutin-max-w': `${state.maxWidthPct}%`,
    '--cutin-max-h': `${state.maxHeightPct}%`,
    '--cutin-zoom': String(state.zoomScale ?? 1),
  } as CSSProperties;

  if (state.mode === 'compact') {
    return (
      <div
        key={castKey}
        className={`awakening-cutin-1b mode-compact side-${state.side} tier-${asset.tier}`}
        data-awakening-mode="compact"
        data-awakening-tier={asset.tier}
        data-awakening-side={state.side}
        data-awakening-skill={asset.skillId}
        style={style}
      >
        <img className="world-awakening-face" src={asset.portraitUrl} alt="" draggable={false} />
        <div className="cutin-1b-text">
          <span className="cutin-title">{tierName}</span>
          <strong className="cutin-skill">{skillName}</strong>
        </div>
        <img className="world-awakening-seal" src={asset.iconUrl} alt="" draggable={false} />
      </div>
    );
  }

  const isTheater = state.mode === 'theater';
  return (
    <>
      {state.theaterBars && (
        <div className="cutin-theater-bars" data-awakening-tier={asset.tier} style={style}>
          <div className="cutin-theater-bar top" />
          <div className="cutin-theater-band" />
          <div className="cutin-theater-bar bottom" />
        </div>
      )}
      <div
        key={castKey}
        className={`awakening-cutin-1b ${isTheater ? 'mode-theater' : 'mode-full'} side-${state.side} tier-${asset.tier} kind-${asset.kind}`}
        data-awakening-mode={state.mode}
        data-awakening-tier={asset.tier}
        data-awakening-side={state.side}
        data-awakening-skill={asset.skillId}
        style={style}
      >
        <div className="cutin-1b-art-frame">
          {state.emblemRing && <div className="cutin-emblem-ring" aria-hidden="true" />}
          <img
            className="cutin-1b-art-img"
            src={asset.imageUrl}
            alt=""
            draggable={false}
            onError={() => onArtworkError?.(castKey)}
          />
        </div>
        <div className="cutin-1b-caption">
          <div className="cutin-1b-text">
            <span className="cutin-title">{tierName}</span>
            <strong className="cutin-skill">{skillName}</strong>
          </div>
        </div>
      </div>
    </>
  );
}

export function AwakeningArt({
  job,
  skill,
  title,
}: {
  job: ArtJob;
  skill: SkillDefinition;
  title?: string;
}) {
  const tier = awakeningTier(skill);
  if (!tier) return null;
  const color = '#' + ART_JOBS[job].color.toString(16).padStart(6, '0');
  return (
    <div
      key={skill.id}
      className={'awakening-cutin world-awakening tier-' + tier}
      style={{ '--seal': color } as CSSProperties}
    >
      <img className="world-awakening-face" src={portraitURL(job)} alt="" />
      <div>
        <span className="cutin-title">{title ?? ['', '一次觉醒', '二次觉醒', '真·觉醒'][tier]}</span>
        <strong className="cutin-skill">{displaySkill(skill)}</strong>
      </div>
      <img className="world-awakening-seal" src={iconURL(skill.id)} alt="" />
    </div>
  );
}
export function StageThumbnail({ theme }: { theme: string }) {
  return (
    <img
      loading="lazy"
      decoding="async"
      className="world-stage-thumbnail"
      alt=""
      src={artURL('thumbs', theme === 'lorien_forest' ? 'lorien-path' : theme)}
    />
  );
}
