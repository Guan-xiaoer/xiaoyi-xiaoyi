import { useEffect, useState } from 'react';
import GearIcon from '../GearIcon/GearIcon';
import Sheet from '../Sheet/Sheet';
import { GEAR_CATEGORIES, formatBonusTag, getGearDef } from '../../lib/gear';
import { listGearStates, toggleGearEquip } from '../../lib/storage';
import type { GearCategory, GearState } from '../../types';
import styles from './EquipmentPanel.module.css';

interface EquipmentPanelProps {
  open: boolean;
  onClose: () => void;
  /** 穿脱后把最新状态抛给主页，立绘 / 加成 / 雷达图立即刷新 */
  onChanged?: (states: GearState[]) => void;
}

/**
 * 装备间（衣柜）：
 * - 底部 Sheet，5 类 Tab，只列出已拥有的装备
 * - 每件一个「穿上 / 脱下」开关；owned 且 equipped 才计入加成和立绘
 */
export default function EquipmentPanel({ open, onClose, onChanged }: EquipmentPanelProps) {
  const [states, setStates] = useState<GearState[]>([]);
  const [tab, setTab] = useState<GearCategory>('diagnostic');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void listGearStates()
      .then((rows) => {
        if (!alive) return;
        setStates(rows);
        const firstWithGear = GEAR_CATEGORIES.find((cat) =>
          rows.some((r) => r.owned && getGearDef(r.gearId)?.category === cat.key),
        );
        if (firstWithGear) setTab(firstWithGear.key);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const handleToggle = async (gearId: string) => {
    if (busyId) return;
    setBusyId(gearId);
    try {
      const next = await toggleGearEquip(gearId);
      const merged = states.map((s) => (s.gearId === gearId ? next : s));
      setStates(merged);
      onChanged?.(merged);
    } catch {
      const fresh = await listGearStates();
      setStates(fresh);
      onChanged?.(fresh);
    } finally {
      setBusyId(null);
    }
  };

  const owned = states.filter((s) => s.owned);
  const inTab = owned.filter((s) => getGearDef(s.gearId)?.category === tab);

  return (
    <Sheet open={open} onClose={onClose} label="装备间">
      <div className={styles.panel}>
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>🎒 装备间</h2>
            <p className={styles.sub}>穿上才算生效 · 同类只取加成最高的一件</p>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="关闭装备间">
            ×
          </button>
        </header>

        <div className={styles.tabs} role="tablist" aria-label="装备分类">
          {GEAR_CATEGORIES.map((cat) => {
            const count = owned.filter((s) => getGearDef(s.gearId)?.category === cat.key).length;
            return (
              <button
                key={cat.key}
                type="button"
                role="tab"
                aria-selected={tab === cat.key}
                className={`${styles.tab} ${tab === cat.key ? styles.tabActive : ''}`}
                onClick={() => setTab(cat.key)}
              >
                {cat.name}
                {count > 0 && <span className={styles.tabDot}>{count}</span>}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className={styles.empty}>正在打开衣柜…</div>
        ) : owned.length === 0 ? (
          <div className={styles.empty}>还没有装备，去商店挑一件吧</div>
        ) : inTab.length === 0 ? (
          <div className={styles.empty}>这一类还没有装备</div>
        ) : (
          <div className={styles.list}>
            {inTab.map((s) => {
              const def = getGearDef(s.gearId);
              return (
                <article
                  key={s.gearId}
                  className={`${styles.card} ${s.equipped ? styles.cardOn : ''}`}
                >
                  <div className={styles.icon}>
                    <GearIcon id={s.gearId} size={38} />
                  </div>
                  <div className={styles.info}>
                    <div className={styles.nameRow}>
                      <h3>{def?.name ?? s.gearId}</h3>
                      {def && <span className={styles.bonus}>{formatBonusTag(def.bonus)}</span>}
                    </div>
                    <p>{def?.desc ?? ''}</p>
                  </div>
                  <button
                    type="button"
                    className={`${styles.toggle} ${s.equipped ? styles.toggleOn : ''}`}
                    onClick={() => void handleToggle(s.gearId)}
                    disabled={busyId !== null}
                    aria-pressed={s.equipped}
                    aria-label={`${s.equipped ? '脱下' : '穿上'}${def?.name ?? s.gearId}`}
                  >
                    {busyId === s.gearId ? '…' : s.equipped ? '脱下' : '穿上'}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        <p className={styles.note}>同一小类只生效加成最高的一件，跨类相加，总加成封顶 +50%</p>
      </div>
    </Sheet>
  );
}
