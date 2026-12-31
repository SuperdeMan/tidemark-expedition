import { arenaOpponent } from '@core/displayNames';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArenaInputTape,
  createArenaPlayback,
  createDojoPlayback,
  resolveArenaReplayPlan,
  type ArenaReplayRecord,
  type M1CampaignData,
  type SimulationConfigData,
} from '@core/index';
import type { PlayOptions } from '@core/persistence';
import { DungeonGameViewport } from '@render/dungeonViewport';
import { DojoGameViewport } from '@render/gameViewport';
import { isViewportFrozenSaveState, SaveState } from './SaveState';
import { AppAudioContext } from './AudioContext';

interface Props {
  record: ArenaReplayRecord;
  settings: PlayOptions;
  core: SimulationConfigData;
  world: M1CampaignData;
  close: () => void;
}

export function ArenaFilm({ record, core, world, settings, close }: Props) {
  const saveState = useContext(SaveState);
  const { mixer: sharedAudioMixer, music: musicDirector } = useContext(AppAudioContext);
  const host = useRef<HTMLDivElement>(null);
  const control = useRef<(() => void) | null>(null);
  const viewportRef = useRef<DungeonGameViewport | DojoGameViewport | null>(null);
  const [pass, restart] = useState(0);
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const plan = useMemo(() => resolveArenaReplayPlan(record, world, core), [record, world, core]);

  useEffect(() => {
    viewportRef.current?.setExternalFreeze(isViewportFrozenSaveState(saveState));
  }, [saveState]);

  useEffect(() => {
    viewportRef.current?.setOptions(settings);
  }, [settings]);

  useEffect(() => {
    if (!musicDirector) return;
    musicDirector.setForegroundScene('arena_film', {
      inCombatView: true,
      roomType: 'combat',
      suspended: paused || isViewportFrozenSaveState(saveState),
    });
    return () => {
      musicDirector.clearForegroundScene('arena_film');
    };
  }, [musicDirector, paused, saveState]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let alive = true;
    let viewport: DungeonGameViewport | DojoGameViewport | null = null;
    setError('');
    setDone(false);
    setPaused(false);
    setTick(0);

    if (!plan.canPlay || !plan.mode) {
      setError(plan.playReason ?? '该录像缺少回放所需上下文，无法启动回放。');
      return;
    }

    try {
      const tape = new ArenaInputTape(record, plan.mode);
      const engine =
        plan.mode === 'arena_dungeon'
          ? createArenaPlayback(core, world, record)
          : createDojoPlayback(core, record);
      const sync = () => {
        if (!alive) return;
        setTick(engine.tick);
        setPaused(engine.paused);
        setDone(engine.tick >= tape.total || ('status' in engine && engine.status !== 'playing'));
      };
      viewport =
        plan.mode === 'arena_dungeon'
          ? new DungeonGameViewport(
              engine as ReturnType<typeof createArenaPlayback>,
              { onSync: sync },
              undefined,
              tape,
              sharedAudioMixer ?? undefined,
              { label: 'arena-film', exclusiveForeground: true }
            )
          : new DojoGameViewport(
              engine as ReturnType<typeof createDojoPlayback>,
              { onUiSync: sync },
              undefined,
              tape,
              sharedAudioMixer ?? undefined,
              { label: 'arena-film', exclusiveForeground: true }
            );
      viewportRef.current = viewport;
      viewport.setOptions(settings);
      viewport.setExternalFreeze(isViewportFrozenSaveState(saveState));
      control.current = () => {
        if (!viewport) return;
        viewport.audio.unlock();
        engine.setPaused(!engine.paused, engine.paused ? null : '回放暂停');
        sync();
      };
      void viewport.mount(el).catch((reason) => {
        if (alive) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });
    } catch (reason) {
      if (viewport) {
        viewport.destroy();
        viewport = null;
      }
      viewportRef.current = null;
      control.current = null;
      setError(reason instanceof Error ? reason.message : String(reason));
    }

    return () => {
      alive = false;
      control.current = null;
      viewportRef.current = null;
      viewport?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record, core, world, pass, plan, sharedAudioMixer]);

  const modeLabel =
    plan.mode === 'arena_dungeon'
      ? '实战回放'
      : plan.mode === 'dojo_sim'
        ? '演示回放'
        : '未知类型录像';

  return (
    <section className="world-film" role="dialog" aria-modal="true" aria-label="武道馆录像回放">
      <div ref={host} className="pixi-host" />
      <div className="world-film-bar">
        <strong>
          {arenaOpponent(record.tier,record.opponentName)} · {modeLabel}
        </strong>
        <span>
          {error
            ? error
            : `${done ? '已播完 · ' : ''}${(tick / 60).toFixed(1)} 秒${plan.evidenceNotice ? ` · ⚠ ${plan.evidenceNotice}` : ''}`}
        </span>
        <button className="tide-btn" disabled={done || !!error || !plan.canPlay} onClick={() => control.current?.()}>
          {paused ? '继续播放' : '暂停回放'}
        </button>
        <button className="tide-btn" disabled={!plan.canPlay} onClick={() => restart((n) => n + 1)}>
          从头播放
        </button>
        <button autoFocus className="tide-btn primary" onClick={close}>
          关闭回放
        </button>
      </div>
    </section>
  );
}
