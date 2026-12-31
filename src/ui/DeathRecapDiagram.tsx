import React from 'react';
import { WALKABLE_Y_MAX, WALKABLE_Y_MIN, type AABB3D, type DeathRecapInfo } from '@core/index';

interface Props {
  recap: DeathRecapInfo;
}

const SHAPE_LABELS: Record<NonNullable<DeathRecapInfo['geometry']>['shape'], string> = {
  ellipse: '落雷椭圆判定',
  lane: '冰霜通道判定',
  charge: '冲锋预告与致死扫掠盒',
  ring: '环形冲击判定',
  rect: '实际致死判定盒',
};

function expandBounds(
  acc: { minX: number; maxX: number; minY: number; maxY: number },
  box: AABB3D
) {
  acc.minX = Math.min(acc.minX, box.xMin);
  acc.maxX = Math.max(acc.maxX, box.xMax);
  acc.minY = Math.min(acc.minY, box.yMin);
  acc.maxY = Math.max(acc.maxY, box.yMax);
}

export const DeathRecapDiagram: React.FC<Props> = ({ recap }) => {
  const g = recap.geometry;
  if (!g) return null;

  const bounds = {
    minX: Math.min(g.attackerPos.x, g.playerPos.x),
    maxX: Math.max(g.attackerPos.x, g.playerPos.x),
    minY: Math.min(g.attackerPos.y, g.playerPos.y),
    maxY: Math.max(g.attackerPos.y, g.playerPos.y),
  };
  expandBounds(bounds, g.attackBox);
  expandBounds(bounds, g.playerHurtbox);
  if (g.telegraphBox) expandBounds(bounds, g.telegraphBox);
  if (g.ellipse) {
    bounds.minX = Math.min(bounds.minX, g.ellipse.cx - g.ellipse.rx);
    bounds.maxX = Math.max(bounds.maxX, g.ellipse.cx + g.ellipse.rx);
    bounds.minY = Math.min(bounds.minY, g.ellipse.cy - g.ellipse.ry);
    bounds.maxY = Math.max(bounds.maxY, g.ellipse.cy + g.ellipse.ry);
  }

  const padX = 48;
  const padY = 36;
  const rawW = Math.max(180, bounds.maxX - bounds.minX + padX * 2);
  const rawH = Math.max(110, bounds.maxY - bounds.minY + padY * 2);
  // Keep a clean readable horizontal aspect ratio (~2.3:1) without distorting X/Y scale!
  const targetAspect = 2.3;
  let viewW = rawW;
  let viewH = rawH;
  if (viewW / viewH < targetAspect) {
    viewW = viewH * targetAspect;
  } else {
    viewH = viewW / targetAspect;
  }
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const vx = cx - viewW / 2;
  const vy = cy - viewH / 2;

  const atkW = Math.max(2, g.attackBox.xMax - g.attackBox.xMin);
  const atkH = Math.max(2, g.attackBox.yMax - g.attackBox.yMin);
  const hurtW = Math.max(2, g.playerHurtbox.xMax - g.playerHurtbox.xMin);
  const hurtH = Math.max(2, g.playerHurtbox.yMax - g.playerHurtbox.yMin);
  const arrowLen = Math.min(46, Math.max(24, viewW * 0.1));
  const dir = g.facing >= 0 ? 1 : -1;

  return (
    <figure
      className="recap-diagram"
      data-recap-shape={g.shape}
      aria-label={`致死几何复盘：${SHAPE_LABELS[g.shape]}，第 ${g.tick} 刻`}
    >
      <div className="recap-diagram-head">
        <span>{SHAPE_LABELS[g.shape]}</span>
        <span>
          第 {g.tick} 刻 · 朝向 {dir > 0 ? '→ 右' : '← 左'}
          {recap.lowAttack ? ' · 低段(可跳)' : ''}
          {g.playerPos.z > 0 ? ` · 角色离地 z=${Math.round(g.playerPos.z)}` : ''}
          {g.worldWidth && g.worldWidth > 1280 ? ` · 宽房(${g.worldWidth}px · 视口左端 ${Math.round(g.viewportLeft ?? 0)})` : ''}
        </span>
      </div>
      <svg
        className="recap-diagram-svg"
        viewBox={`${vx.toFixed(1)} ${vy.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}`}
        role="img"
        aria-label={`${recap.attackerName} ${recap.moveLabel} 致死范围与角色受击盒`}
      >
        <rect x={vx} y={vy} width={viewW} height={viewH} fill="#110e17" />
        {/* Walkable Y corridor reference lines */}
        <line
          x1={vx}
          y1={WALKABLE_Y_MIN}
          x2={vx + viewW}
          y2={WALKABLE_Y_MIN}
          stroke="#3b3248"
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
        <line
          x1={vx}
          y1={WALKABLE_Y_MAX}
          x2={vx + viewW}
          y2={WALKABLE_Y_MAX}
          stroke="#3b3248"
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />

        {/* Charge full telegraph corridor (distinct from the lethal tick sweep box) */}
        {g.shape === 'charge' && g.telegraphBox && (
          <rect
            data-layer="telegraph"
            x={g.telegraphBox.xMin}
            y={g.telegraphBox.yMin}
            width={Math.max(2, g.telegraphBox.xMax - g.telegraphBox.xMin)}
            height={Math.max(2, g.telegraphBox.yMax - g.telegraphBox.yMin)}
            fill="rgba(255, 180, 74, 0.14)"
            stroke="#ffb84d"
            strokeWidth={2}
            strokeDasharray="7 5"
          />
        )}

        {/* Primary lethal danger shape */}
        {g.shape === 'ellipse' && g.ellipse ? (
          <g data-layer="lethal-ellipse">
            {/* Reference outer rectangle outline (unfilled) to show corners are outside the ellipse */}
            <rect
              x={g.attackBox.xMin}
              y={g.attackBox.yMin}
              width={atkW}
              height={atkH}
              fill="none"
              stroke="rgba(165, 152, 188, 0.35)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
            <ellipse
              cx={g.ellipse.cx}
              cy={g.ellipse.cy}
              rx={g.ellipse.rx}
              ry={g.ellipse.ry}
              fill="rgba(255, 76, 108, 0.28)"
              stroke="#ff5c7a"
              strokeWidth={2.2}
            />
            <line
              x1={g.ellipse.cx - 8}
              y1={g.ellipse.cy}
              x2={g.ellipse.cx + 8}
              y2={g.ellipse.cy}
              stroke="#ffd452"
              strokeWidth={1.6}
            />
            <line
              x1={g.ellipse.cx}
              y1={g.ellipse.cy - 8}
              x2={g.ellipse.cx}
              y2={g.ellipse.cy + 8}
              stroke="#ffd452"
              strokeWidth={1.6}
            />
          </g>
        ) : g.shape === 'ring' ? (
          <ellipse
            data-layer="lethal-ring"
            cx={g.attackBox.xMin + atkW / 2}
            cy={g.attackBox.yMin + atkH / 2}
            rx={atkW / 2}
            ry={atkH / 2}
            fill="rgba(255, 76, 108, 0.26)"
            stroke="#ff5c7a"
            strokeWidth={2.2}
          />
        ) : (
          <rect
            data-layer={g.shape === 'lane' ? 'lethal-lane' : 'lethal-rect'}
            x={g.attackBox.xMin}
            y={g.attackBox.yMin}
            width={atkW}
            height={atkH}
            fill={g.shape === 'lane' ? 'rgba(98, 212, 255, 0.24)' : 'rgba(255, 76, 108, 0.28)'}
            stroke={g.shape === 'lane' ? '#7be0ff' : '#ff5c7a'}
            strokeWidth={2.2}
          />
        )}

        {/* Attacker marker + directional facing arrow */}
        <g data-layer="attacker">
          <circle cx={g.attackerPos.x} cy={g.attackerPos.y} r={5.5} fill="#ff9f43" stroke="#180f14" strokeWidth={1.5} />
          <line
            x1={g.attackerPos.x}
            y1={g.attackerPos.y}
            x2={g.attackerPos.x + dir * arrowLen}
            y2={g.attackerPos.y}
            stroke="#ffd452"
            strokeWidth={2.2}
          />
          <polygon
            points={`${g.attackerPos.x + dir * (arrowLen + 7)},${g.attackerPos.y} ${g.attackerPos.x + dir * (arrowLen - 2)},${g.attackerPos.y - 5} ${g.attackerPos.x + dir * (arrowLen - 2)},${g.attackerPos.y + 5}`}
            fill="#ffd452"
          />
        </g>

        {/* Player hurtbox and exact ground coordinate */}
        <g data-layer="player">
          <rect
            x={g.playerHurtbox.xMin}
            y={g.playerHurtbox.yMin}
            width={hurtW}
            height={hurtH}
            fill="rgba(109, 245, 154, 0.24)"
            stroke="#6df59a"
            strokeWidth={2}
          />
          <circle cx={g.playerPos.x} cy={g.playerPos.y} r={4} fill="#6df59a" stroke="#0d1712" strokeWidth={1.2} />
        </g>
      </svg>
      <figcaption className="recap-diagram-legend">
        <span><i className={g.shape === 'lane' ? 'swatch lane' : 'swatch danger'} />致死判定</span>
        {g.shape === 'charge' && <span><i className="swatch telegraph" />冲锋整段预告</span>}
        <span><i className="swatch attacker" />施招者与朝向</span>
        <span><i className="swatch player" />角色受击盒</span>
      </figcaption>
    </figure>
  );
};
