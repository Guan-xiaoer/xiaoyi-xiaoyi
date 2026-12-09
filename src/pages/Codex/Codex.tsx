import { useCallback, useEffect, useMemo, useState } from 'react';
import CardFront from '../../components/CardFront/CardFront';
import { codexProgress, isLit, loadCardBank, pickPool, type CodexProgress } from '../../lib/cards';
import { subjectKeyOf } from '../../lib/stats';
import { listCardStates } from '../../lib/storage';
import type { Card, CardState, CardSubjectKey, Rarity } from '../../types';
import styles from './Codex.module.css';

type RarityFilter = Rarity | 'all';
type StatusFilter = 'all' | 'lit' | 'unlit';

const SUBJECT_LABEL: Record<CardSubjectKey, string> = {
  pharm: '药理学',
  path: '病理学',
  physio: '病理生理学',
};

const SUBJECT_ORDER: CardSubjectKey[] = ['physio', 'path', 'pharm'];

const RARITY_OPTIONS: RarityFilter[] = ['all', 'N', 'R', 'SR', 'SSR'];

const STATUS_OPTIONS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'lit', label: '已点亮' },
  { key: 'unlit', label: '未点亮' },
];

const RARITY_RANK: Record<Rarity, number> = { SSR: 4, SR: 3, R: 2, N: 1 };

const RARITY_LABEL: Record<RarityFilter, string> = {
  all: '全部',
  N: 'N',
  R: 'R',
  SR: 'SR',
  SSR: 'SSR',
};

interface CodexData {
  cards: Card[];
  states: CardState[];
  progress: CodexProgress;
}

/**
 * 知识图鉴
 * - 科目 Tab（只显示当前卡片库里有卡的科目）
 * - 稀有度 + 点亮状态筛选
 * - 点亮卡直接展示完整卡面，点击放大查看
 * - 点亮只认关联题：答对 / 连对 / 章节通关，没有默认点亮
 */
export default function Codex() {
  const [data, setData] = useState<CodexData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<CardSubjectKey>('physio');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [zoomId, setZoomId] = useState<string | null>(null);

  const buildData = useCallback(async (): Promise<CodexData> => {
    const cards = loadCardBank();
    const states = await listCardStates();
    return { cards, states, progress: codexProgress(cards, states) };
  }, []);

  useEffect(() => {
    let alive = true;

    void (async () => {
      try {
        const next = await buildData();
        if (alive) {
          setData(next);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '图鉴数据加载失败');
      }
    })();

    return () => {
      alive = false;
    };
  }, [buildData]);

  const tabs = useMemo(() => {
    if (!data) return [];
    return SUBJECT_ORDER.filter((key) => data.cards.some((c) => subjectKeyOf(c.subject) === key)).map(
      (key) => ({ key, label: SUBJECT_LABEL[key] }),
    );
  }, [data]);

  if (error && !data) {
    return <div className={styles.state}>图鉴加载失败：{error}</div>;
  }

  if (!data) {
    return <div className={styles.state}>正在整理卡片…</div>;
  }

  const stateMap = new Map(data.states.map((s) => [s.cardId, s]));
  const activeTab = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;
  const tabMeta = tabs.find((t) => t.key === activeTab);
  const tabPool = activeTab ? data.cards.filter((c) => subjectKeyOf(c.subject) === activeTab) : [];
  const progressPct = data.progress.total > 0 ? data.progress.pct : 0;

  const visible = activeTab
    ? pickPool(data.cards, data.states, { subject: activeTab, rarity, status }).sort(
        (a, b) =>
          RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] ||
          a.name.localeCompare(b.name, 'zh-Hans-CN'),
      )
    : [];

  const zoomCard = zoomId ? data.cards.find((c) => c.cardId === zoomId) : undefined;

  const resetStages = () => {
    setZoomId(null);
  };

  const handleCardClick = (card: Card) => {
    if (!isLit(stateMap, card.cardId)) return;
    setZoomId(card.cardId);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>知识图鉴</h1>
        </div>

        <p className={styles.subtitle}>
          已点亮 {data.progress.lit} / {data.progress.total} 张 · 答对关联题才会点亮
        </p>

        <div
          className={styles.progressBar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPct * 100)}
          aria-label="图鉴点亮进度"
        >
          <div className={styles.progressFill} style={{ width: `${progressPct * 100}%` }} />
        </div>

        <div className={styles.tabs} role="tablist" aria-label="图鉴科目">
          {tabs.map((t) => {
            const pool = data.cards.filter((c) => subjectKeyOf(c.subject) === t.key);
            const lit = pool.filter((c) => isLit(stateMap, c.cardId)).length;
            const active = activeTab === t.key;

            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                onClick={() => {
                  setTab(t.key);
                  resetStages();
                }}
              >
                {t.label}
                <span className={styles.tabCount}>
                  {lit}/{pool.length}
                </span>
              </button>
            );
          })}
        </div>

        <div className={styles.filterRow} role="group" aria-label="按稀有度筛选">
          {RARITY_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.chip} ${rarity === r ? styles.chipActive : ''}`}
              aria-pressed={rarity === r}
              onClick={() => {
                setRarity(r);
                resetStages();
              }}
            >
              {RARITY_LABEL[r]}
            </button>
          ))}
        </div>

        <div className={styles.filterRow} role="group" aria-label="按点亮状态筛选">
          {STATUS_OPTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`${styles.chip} ${status === s.key ? styles.chipActive : ''}`}
              aria-pressed={status === s.key}
              onClick={() => {
                setStatus(s.key);
                resetStages();
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </header>

      {tabPool.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>当前科目还没有卡片</p>
          <p className={styles.emptyHint}>题库扩充后，对应卡片会自动出现在这里</p>
        </div>
      ) : visible.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>当前筛选下没有卡片</p>
          <p className={styles.emptyHint}>换个稀有度或状态试试</p>
        </div>
      ) : (
        <div className={styles.grid}>
          {visible.map((card) => {
            const lit = isLit(stateMap, card.cardId);

            return (
              <button
                key={card.cardId}
                type="button"
                className={styles.scene}
                disabled={!lit}
                aria-label={lit ? `${card.name}，查看大图` : '未点亮的卡片'}
                onClick={() => handleCardClick(card)}
              >
                <CardFront card={card} lit={lit} />
              </button>
            );
          })}
        </div>
      )}

      {zoomCard && (
        <div
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-label={`${zoomCard.name} 放大卡片`}
          onClick={resetStages}
        >
          <div className={styles.zoomCard} onClick={(e) => e.stopPropagation()}>
            <CardFront card={zoomCard} lit />
          </div>
          <p className={styles.overlayTip}>点击空白处关闭</p>
        </div>
      )}

      <p className={styles.footNote}>
        {tabMeta?.label ?? ''}卡片只认关联题：答对 1~2 题、连对 3 题（正确率 80%）、或本章通关
        85% 才点亮
      </p>
    </div>
  );
}
