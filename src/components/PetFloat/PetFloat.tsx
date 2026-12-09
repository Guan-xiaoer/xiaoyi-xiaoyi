import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import PetGearOverlay from '../PetGearOverlay/PetGearOverlay';
import PetStage from '../PetStage/PetStage';
import { calcGear } from '../../lib/gear';
import { wornGearOf, type WornGear } from '../../lib/petGear';
import { pickGearVisual } from '../../lib/gearVisuals';
import { toDateKey } from '../../lib/stats';
import { getDailyStat, getSettings, listGearStates, updateSettings } from '../../lib/storage';
import petBase from '../../assets/pet/base.png';
import petHead from '../../assets/pet/head.png';
import styles from './PetFloat.module.css';

interface PetPosition {
  x: number;
  y: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  origin: PetPosition;
  current: PetPosition;
  moved: boolean;
  collapsed: boolean;
}

const EXPANDED_SIZE = { width: 96, height: 172 };
const COLLAPSED_SIZE = { width: 46, height: 46 };
const VIEWPORT_GAP = 8;
const PET_RESET_EVENT = 'medpet:reset-pet-position';

/** 旧坐标必须能完整落在当前视口内，否则返回 null 交给默认右下角 */
function restorePosition(position: PetPosition | null, collapsed: boolean): PetPosition | null {
  if (!position || typeof window === 'undefined') return null;

  const x = Number(position.x);
  const y = Number(position.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  const size = sizeOf(collapsed);
  const maxX = window.innerWidth - size.width - VIEWPORT_GAP;
  const maxY = window.innerHeight - size.height - VIEWPORT_GAP;

  // 旧手机 / 旧旋转方向保存的坐标可能远大于当前窗口，直接判废
  if (x < VIEWPORT_GAP || y < VIEWPORT_GAP || x > maxX || y > maxY) return null;

  return { x, y };
}

/* ============================================================
 * 台词池：按「今日刷题数」三档切换
 *   0        → 极度失望 / 扎心
 *   1 ~ 99   → 阴阳怪气 / 担忧
 *   >= 100   → 鼓励
 * ============================================================ */

const LAZY_LINES = [
  '说好的一起当主治呢？你连题都不刷？',
  '我今天在诊室等了你一整天，你是不是把我忘了？',
  '继续摆烂吧，反正病人也不会自己好。',
  '查房都查完了，我的主人还在刷手机。',
  '再这样下去，我连实习证明都不好意思给你开。',
  '你今天的刷题量是 0，我的血压是 180。',
  '白大褂都熨好了，就等你翻开题库。',
];

const lowLines = (n: number) => [
  `就刷了 ${n} 题？你是在给医学界挠痒痒吗？`,
  '这点题量，考试的时候怕是连蒙题都没底气哦。',
  '今天状态不太好？那下次多刷点补回来吧。',
  `${n} 题，连我一根听诊器的管子都没走完。`,
  '你是来打卡的，还是来打酱油的？',
  '再刷这么点，我可要在病历上写「依从性差」了。',
];

const goodLines = (n: number) => [
  `今天刷了 ${n} 题，状态不错，离主任医师又近了一步！`,
  '继续保持，未来的大医生！',
  `${n} 题到手，今天的我也有底气跟你一起查房了。`,
  '这个节奏下去，考试那天你会感谢现在的自己。',
  '不错嘛，白大褂穿在你身上越来越像回事了。',
  '记录一下：今天的主人是认真模式。',
];

function isLow(n: number) {
  return n > 0 && n < 100;
}

function pickLine(answered: number, prev: string): string {
  const pool =
    answered === 0 ? LAZY_LINES : isLow(answered) ? lowLines(answered) : goodLines(answered);
  let next = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && next === prev) {
    next = pool[(pool.indexOf(next) + 1) % pool.length];
  }
  return next;
}

function sizeOf(collapsed: boolean) {
  return collapsed ? COLLAPSED_SIZE : EXPANDED_SIZE;
}

function clampPosition(position: PetPosition, collapsed: boolean): PetPosition {
  if (typeof window === 'undefined') return position;
  const size = sizeOf(collapsed);
  const maxX = Math.max(VIEWPORT_GAP, window.innerWidth - size.width - VIEWPORT_GAP);
  const maxY = Math.max(VIEWPORT_GAP, window.innerHeight - size.height - VIEWPORT_GAP);

  return {
    x: Math.min(maxX, Math.max(VIEWPORT_GAP, position.x)),
    y: Math.min(maxY, Math.max(VIEWPORT_GAP, position.y)),
  };
}

function defaultPosition(): PetPosition {
  if (typeof window === 'undefined') return { x: 16, y: 16 };
  return clampPosition(
    {
      x: window.innerWidth - EXPANDED_SIZE.width - 14,
      y: window.innerHeight - EXPANDED_SIZE.height - 82,
    },
    false,
  );
}

/**
 * 全局悬浮小医小医
 * - Pointer Events 同时覆盖鼠标与触摸拖拽
 * - 位置、折叠状态写入 settings 表（IndexedDB）
 * - 点击时读取今日刷题数，从对应情绪台词池里抽一句
 */
export default function PetFloat() {
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [position, setPosition] = useState<PetPosition | null>(null);
  const [bubble, setBubble] = useState(false);
  const [line, setLine] = useState('');
  const [answered, setAnswered] = useState(0);
  const [worn, setWorn] = useState<WornGear[]>([]);
  const [dragging, setDragging] = useState(false);
  const [petImgOk, setPetImgOk] = useState(true);
  const [headImgOk, setHeadImgOk] = useState(true);

  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  // 有装备贴图时把底图藏起来，避免底图头发/衣角从贴图边缘漏出来
  const gearSprite = pickGearVisual(worn);

  // 挂载：位置 / 折叠 / 装备 / 今日题数
  useEffect(() => {
    let alive = true;

    const todayKey = toDateKey();

    void Promise.all([getSettings(), listGearStates(), getDailyStat(todayKey)])
      .then(([settings, gearStates, today]) => {
        if (!alive) return;
        const nextCollapsed = settings.petCollapsed;
        const restored = restorePosition(settings.petPosition, nextCollapsed);

        // 当前版本没有「隐藏小人」入口，旧数据里的 false 只会导致永久消失
        setVisible(true);
        setCollapsed(nextCollapsed);
        setPosition(restored ?? defaultPosition());

        if (!settings.petVisible || (settings.petPosition && !restored)) {
          void updateSettings({
            petVisible: true,
            ...(settings.petPosition && !restored ? { petPosition: null } : {}),
          }).catch(() => undefined);
        }
        setAnswered(today.answered);
        setWorn(wornGearOf(calcGear(gearStates).contributors));
      })
      .catch(() => {
        if (alive) setPosition(defaultPosition());
      })
      .finally(() => {
        if (alive) setReady(true);
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setPosition((current) => (current ? clampPosition(current, collapsed) : current));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [collapsed]);

  useEffect(() => {
    const handleReset = () => {
      dragRef.current = null;
      setDragging(false);
      setBubble(false);
      setLine('');
      setCollapsed(false);
      setVisible(true);
      setPosition(defaultPosition());
    };

    window.addEventListener(PET_RESET_EVENT, handleReset);
    return () => window.removeEventListener(PET_RESET_EVENT, handleReset);
  }, []);

  useEffect(() => {
    if (!bubble) return;
    const timer = window.setTimeout(() => setBubble(false), 5200);
    return () => window.clearTimeout(timer);
  }, [bubble, line]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!position || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: position,
      current: position,
      moved: false,
      collapsed,
    };
    setDragging(true);
    setBubble(false);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;

    event.preventDefault();
    drag.moved = true;
    const next = clampPosition(
      { x: drag.origin.x + dx, y: drag.origin.y + dy },
      drag.collapsed,
    );
    drag.current = next;
    setPosition(next);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    dragRef.current = null;
    setDragging(false);

    if (drag.moved) {
      suppressClickRef.current = true;
      const next = drag.current;
      void updateSettings({ petPosition: next }).catch(() => undefined);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const handlePointerCancel = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const runUnlessDragged = (action: () => void) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    action();
  };

  const handlePetClick = () => {
    runUnlessDragged(() => {
      // 点击时重新读一次今日数据，避免中途刷完题还挨骂
      void getDailyStat(toDateKey())
        .then((today) => {
          setAnswered(today.answered);
          setLine(pickLine(today.answered, line));
        })
        .catch(() => {
          setLine(pickLine(answered, line));
        })
        .finally(() => {
          setBubble(true);
        });
    });
  };

  const changeCollapsed = (next: boolean) => {
    setCollapsed(next);
    setBubble(false);
    setPosition((current) => (current ? clampPosition(current, next) : current));
    void updateSettings({ petCollapsed: next }).catch(() => undefined);
  };

  if (!ready || !visible || !position) return null;

  const rootStyle: CSSProperties = {
    left: `${Math.round(position.x)}px`,
    top: `${Math.round(position.y)}px`,
  };

  return (
    <aside
      className={`${styles.root} ${collapsed ? styles.rootCollapsed : ''} ${dragging ? styles.dragging : ''}`}
      style={rootStyle}
      aria-label="小医小医悬浮层"
    >
      {collapsed ? (
        <button
          type="button"
          className={styles.collapsedBtn}
          aria-label="展开小医小医，也可拖拽移动"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClick={() => runUnlessDragged(() => changeCollapsed(false))}
        >
          {headImgOk ? (
            <img
              className={styles.avatar}
              src={petHead}
              alt="小医小医"
              draggable={false}
              onError={() => setHeadImgOk(false)}
            />
          ) : (
            <span className={styles.avatarFallback} aria-hidden="true">
              医
            </span>
          )}
        </button>
      ) : (
        <div className={styles.expanded}>
          {bubble && (
            <div
              className={`${styles.bubble} ${
                answered === 0 ? styles.bubbleSad : answered >= 100 ? styles.bubbleHappy : ''
              }`}
              role="status"
            >
              <span>{line}</span>
              <button type="button" aria-label="关闭气泡" onClick={() => setBubble(false)}>
                ×
              </button>
            </div>
          )}

          <button
            type="button"
            className={styles.foldBtn}
            aria-label="折叠小医小医"
            onClick={() => changeCollapsed(true)}
          >
            −
          </button>

          <button
            type="button"
            className={styles.petButton}
            aria-label="点击和小医小医说话，也可拖拽移动"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
          >
            <PetStage
              breathe={!dragging}
              className={styles.petStage}
              onTap={() => runUnlessDragged(handlePetClick)}
            >
              <div className={styles.petFigure}>
                <span className={styles.shadow} aria-hidden="true" />

                {petImgOk ? (
                  <img
                    className={styles.petImage}
                    src={petBase}
                    alt="小医小医"
                    draggable={false}
                    style={gearSprite ? { visibility: 'hidden' } : undefined}
                    onError={() => setPetImgOk(false)}
                  />
                ) : (
                  <span className={styles.petFallback} aria-hidden="true">
                    医
                  </span>
                )}

                <PetGearOverlay worn={worn} />
              </div>
            </PetStage>
          </button>

          <span className={styles.dragHint}>拖拽移动 · 点击说话</span>
        </div>
      )}
    </aside>
  );
}
