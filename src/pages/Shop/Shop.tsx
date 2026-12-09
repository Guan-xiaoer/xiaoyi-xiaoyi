import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  GEAR_CATEGORIES,
  calcGear,
  canBuy,
  formatBonusTag,
  formatCategoryBestLine,
  formatGearTopLine,
  isOwned,
  isUnlocked,
  itemsOfCategory,
} from '../../lib/gear';
import GearIcon, { CategoryIcon, CoinIcon } from '../../components/GearIcon/GearIcon';
import { levelFromExp } from '../../lib/level';
import { getProfile, listGearStates, purchaseGear } from '../../lib/storage';
import type { GearState, GearItem, Profile } from '../../types';
import styles from './Shop.module.css';

interface ShopData {
  profile: Profile;
  states: GearState[];
}

type Notice = { kind: 'success' | 'error'; text: string } | null;

export default function Shop() {
  const location = useLocation();
  const [data, setData] = useState<ShopData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const reload = useCallback(async () => {
    const [profile, states] = await Promise.all([getProfile(), listGearStates()]);
    setData({ profile, states });
    setError(null);
  }, []);

  useEffect(() => {
    let alive = true;

    void Promise.all([getProfile(), listGearStates()])
      .then(([profile, states]) => {
        if (!alive) return;
        setData({ profile, states });
        setError(null);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : '商店数据加载失败');
      });

    return () => {
      alive = false;
    };
  }, [location.key]);

  const handleBuy = async (item: GearItem) => {
    if (!data || busyId) return;

    setBusyId(item.gearId);
    setNotice(null);

    try {
      const result = await purchaseGear(item.gearId);
      await reload();

      if (result.ok) {
        setNotice({ kind: 'success', text: `已购入「${item.name}」，${formatBonusTag(item.bonus)} 已生效` });
      } else {
        const reason =
          result.reason === 'ALREADY_OWNED'
            ? '这件装备已经购买过了'
            : result.reason === 'LEVEL_LOCKED'
              ? `需要达到 Lv.${item.unlockLv} 才能购买`
              : result.reason === 'NOT_ENOUGH_COINS'
                ? '金币不足，先去刷题攒一点吧'
                : '装备不存在或暂时无法购买';
        setNotice({ kind: 'error', text: reason });
      }
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : '购买失败，请稍后重试' });
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) {
    return <div className={styles.state}>商店加载失败：{error}</div>;
  }

  if (!data) {
    return <div className={styles.state}>正在整理器械柜…</div>;
  }

  const level = levelFromExp(data.profile.exp).level;
  const gear = calcGear(data.states);
  const ownedCount = data.states.filter((s) => s.owned).length;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.titleRow}>
          <div>
            <h1 className={styles.title}>装备商店</h1>
            <p className={styles.subtitle}>类内取最高，跨类相加，只加成题次经验</p>
          </div>
          <div className={styles.wallet} aria-label={`金币余额 ${data.profile.coins}`}>
            <CoinIcon size={17} />
            <strong>{Math.floor(data.profile.coins).toLocaleString('zh-CN')}</strong>
          </div>
        </div>

        <div className={styles.bonusCard}>
          <div className={styles.bonusTop}>
            <span>{formatGearTopLine(gear)}</span>
            {gear.capReached && <span className={styles.capTag}>已封顶</span>}
          </div>
          <div
            className={styles.bonusTrack}
            role="progressbar"
            aria-label="装备总加成"
            aria-valuemin={0}
            aria-valuemax={50}
            aria-valuenow={Math.round(gear.cappedTotal * 100)}
          >
            <div
              className={styles.bonusFill}
              style={{ width: `${Math.min(100, gear.cappedTotal * 200)}%` }}
            />
          </div>
          <div className={styles.bonusMeta}>
            <span>当前 Lv.{level}</span>
            <span>已拥有 {ownedCount} 件</span>
            {!gear.capReached && <span>距上限 +{Math.round(gear.toCap * 100)}%</span>}
          </div>
        </div>

        {notice && (
          <p className={`${styles.notice} ${notice.kind === 'error' ? styles.noticeError : ''}`} role="status">
            {notice.text}
          </p>
        )}
      </header>

      <div className={styles.categories}>
        {GEAR_CATEGORIES.map((category) => {
          const best = gear.byCategory.find((c) => c.key === category.key);
          const items = itemsOfCategory(category.key);

          return (
            <section key={category.key} className={styles.category}>
              <div className={styles.categoryHead}>
                <div className={styles.categoryTitle}>
                  <span className={styles.categoryIcon} aria-hidden="true">
                    <CategoryIcon id={category.key} size={34} />
                  </span>
                  <div>
                    <h2>{category.name}</h2>
                    <p>{best ? formatCategoryBestLine(best) : '本类暂无生效装备'}</p>
                  </div>
                </div>
                <span className={styles.categoryBonus}>+{Math.round((best?.bonus ?? 0) * 100)}%</span>
              </div>

              <div className={styles.items}>
                {items.map((item) => {
                  const owned = isOwned(data.states, item.gearId);
                  const unlocked = isUnlocked(item, level);
                  const check = canBuy(item, {
                    level,
                    coins: data.profile.coins,
                    owned: data.states,
                  });
                  const buying = busyId === item.gearId;
                  const disabled = owned || !unlocked || !check.ok || busyId !== null;

                  return (
                    <article key={item.gearId} className={`${styles.item} ${owned ? styles.itemOwned : ''}`}>
                      <div className={styles.itemIcon} aria-hidden="true">
                        <GearIcon id={item.gearId} size={42} />
                      </div>

                      <div className={styles.itemInfo}>
                        <div className={styles.itemNameRow}>
                          <h3>{item.name}</h3>
                          <span className={styles.bonusTag}>{formatBonusTag(item.bonus)}</span>
                        </div>
                        <p className={styles.itemDesc}>{item.desc || '医学学习装备'}</p>
                        <div className={styles.itemMeta}>
                          <span className={styles.price}>
                            <CoinIcon size={13} /> {item.price.toLocaleString('zh-CN')}
                          </span>
                          <span>Lv.{item.unlockLv} 解锁</span>
                          {owned && <span className={styles.ownedText}>已拥有</span>}
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`${styles.buyBtn} ${owned ? styles.buyOwned : ''}`}
                        disabled={disabled}
                        onClick={() => void handleBuy(item)}
                      >
                        {owned
                          ? '已购买'
                          : buying
                            ? '购买中…'
                            : !unlocked
                              ? `Lv.${item.unlockLv} 解锁`
                              : check.reason === 'NOT_ENOUGH_COINS'
                                ? '金币不足'
                                : '购买'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <p className={styles.footNote}>购买后立即生效；总经验加成最高 +50%，不额外增加金币或任务奖励。</p>
    </div>
  );
}
