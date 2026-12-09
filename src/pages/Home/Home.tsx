import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import PetGearOverlay from '../../components/PetGearOverlay/PetGearOverlay';
import PetStage from '../../components/PetStage/PetStage';
import EquipmentPanel from '../../components/EquipmentPanel/EquipmentPanel';
import { CoinIcon } from '../../components/GearIcon/GearIcon';
import UiIcon from '../../components/UiIcon/UiIcon';
import RadarChart from '../../components/RadarChart/RadarChart';
import petBase from '../../assets/pet/base.png';
import { loadCardBank } from '../../lib/cards';
import { calcGear, formatBonusTag, type GearResult } from '../../lib/gear';
import { levelFromExp, STARS_PER_LEVEL } from '../../lib/level';
import { wornGearOf } from '../../lib/petGear';
import { pickGearVisual } from '../../lib/gearVisuals';
import { loadQuestionBank, REVIEW_CHAPTER_ID } from '../../lib/questions';
import { quizPath } from '../../lib/route';
import { attributesFrom, streakOf, subjectStats, toDateKey } from '../../lib/stats';
import {
  getDailyStat,
  getProfile,
  listCardStates,
  listDailyStats,
  listGearStates,
  listProgress,
  listWrong,
} from '../../lib/storage';
import type {
  Attributes,
  Card,
  DailyStat,
  LevelInfo,
  Profile,
  Rarity,
  SubjectStat,
} from '../../types';
import styles from './Home.module.css';

/* ---------- 立绘 ---------- */

/*
 * 立绘使用 AI 生成的真实插画：src/assets/pet/base.png（透明底、640×1115）。
 * 图片保持原始比例放在 160×278 的舞台里，呼吸 / 摇晃 / 弹跳仍由 PetStage 驱动。
 * 装备不再画进人物内部，而是由 PetGearOverlay 以百分比坐标覆盖在图片之上。
 */

/* ---------- 卡片排序 / 配色 ---------- */

const RARITY_RANK: Record<Rarity, number> = { SSR: 4, SR: 3, R: 2, N: 1 };

const RARITY_TEXT_COLOR: Record<Rarity, string> = {
  SSR: '#a8761f',
  SR: '#7a4fc0',
  R: '#2f6b99',
  N: '#6b7a8d',
};

/** 给 6 位 hex 追加透明度后缀；非法值返回 transparent，避免渲染出坏色块 */
function tint(hex: string, alpha: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : 'transparent';
}

function formatNum(n: number): string {
  return Math.round(n).toLocaleString('zh-CN');
}

/* ---------- 页面数据 ---------- */

interface HomeData {
  profile: Profile;
  today: DailyStat;
  gear: GearResult;
  /** 未复习的错题数（今日复习红点） */
  wrongCount: number;
  streak: { current: number; best: number };
  attributes: Attributes;
  subjects: SubjectStat[];
  /** 精选卡片（已点亮，按稀有度倒序，最多 3 张） */
  showcase: Card[];
  /** 已点亮总数（含成就卡） */
  litCount: number;
}

/**
 * 主页（养成系统门面）
 * - 纸娃娃立绘：本体 + 装备分层（头/面/颈/胸/手/身）
 * - 职称星级 + 经验条 + 装备加成明细浮层
 * - 三轴属性雷达图（subjectStats → attributesFrom）
 * - 金币 / 今日题数 / 连续打卡
 * - 去刷题 / 今日复习（错题角标）/ 精选卡片 / 图鉴商店入口
 */
export default function Home() {
  const location = useLocation();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gearOpen, setGearOpen] = useState(false);
  const [closetOpen, setClosetOpen] = useState(false);
  const [petImgOk, setPetImgOk] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);

  // 依赖 location.key：从答题页切回主页时重新拉取一次最新数据
  useEffect(() => {
    let alive = true;

    const run = async () => {
      try {
        const todayKey = toDateKey();
        const bank = await loadQuestionBank();

        const [profile, today, gearStates, cardStates, wrongs, dailyStats, progresses] =
          await Promise.all([
            getProfile(),
            getDailyStat(todayKey),
            listGearStates(),
            listCardStates(),
            listWrong(),
            listDailyStats(),
            listProgress(),
          ]);

        const gear = calcGear(gearStates);
        const subjects = subjectStats(bank.questions, progresses);
        const attributes = attributesFrom(subjects);
        const streak = streakOf(dailyStats, todayKey);
        const wrongCount = wrongs.filter((w) => !w.resolved).length;

        const stateMap = new Map(cardStates.map((s) => [s.cardId, s]));
        const litPool = loadCardBank().filter((c) => stateMap.get(c.cardId)?.unlocked);
        const showcase = [...litPool]
          .sort(
            (a, b) =>
              RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] ||
              (stateMap.get(b.cardId)?.unlockedAt ?? 0) -
                (stateMap.get(a.cardId)?.unlockedAt ?? 0),
          )
          .slice(0, 3);

        if (!alive) return;
        setData({
          profile,
          today,
          gear,
          wrongCount,
          streak,
          attributes,
          subjects,
          showcase,
          litCount: litPool.length,
        });
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '主页数据加载失败');
      }
    };

    void run();
    return () => {
      alive = false;
    };
  }, [location.key, reloadToken]);

  // 加成浮层：Esc 关闭
  useEffect(() => {
    if (!gearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGearOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gearOpen]);

  if (error) {
    return <div className={styles.state}>加载失败：{error}</div>;
  }

  if (!data) {
    return (
      <div className={styles.page} aria-busy="true" aria-label="正在加载主页">
        <div className={`${styles.skeletonHero} ${styles.shimmer}`} />
        <div className={`${styles.skeletonBlock} ${styles.shimmer}`} />
        <div className={`${styles.skeletonBlock} ${styles.shimmer}`} />
        <div className={`${styles.skeletonRow} ${styles.shimmer}`} />
      </div>
    );
  }

  const { profile, today, gear, wrongCount, streak, attributes, subjects, showcase, litCount } =
    data;
  const level: LevelInfo = levelFromExp(profile.exp);
  const starText = '★'.repeat(level.stars).padEnd(STARS_PER_LEVEL, '☆');
  const expRest = Math.max(0, level.requiredExp - level.expInLevel);
  const gearPct = Math.round(gear.cappedTotal * 100);
  const accuracy = today.answered > 0 ? Math.round((today.correct / today.answered) * 100) : 0;

  // 装备覆盖层：只取每类生效最高件，按部位顺序交给 PetGearOverlay
  const worn = wornGearOf(gear.contributors);
  // 有装备贴图时把底图藏起来，避免底图头发/衣角从贴图边缘漏出来
  const gearSprite = pickGearVisual(worn);

  return (
    <div className={styles.page}>
      {/* ---------- 1. 诊室 + 小人（真实立绘 + 装备覆盖层） ---------- */}
      <section className={styles.hero} aria-label="我的医学小人">
        <div className={styles.frame}>
          <span className={styles.frameLabel}>诊室 · 值班中</span>

          <div className={styles.petStage}>
            <div className={styles.petStack}>
              <PetStage className={styles.petStageInner}>
                <div className={styles.petFigure}>
                  <span className={styles.petShadow} aria-hidden="true" />

                  {petImgOk ? (
                    <img
                      className={styles.petImage}
                      src={petBase}
                      alt="小医小医"
                      loading="eager"
                      decoding="async"
                      draggable={false}
                      style={gearSprite ? { visibility: 'hidden' } : undefined}
                      onError={() => setPetImgOk(false)}
                    />
                  ) : (
                    <div className={styles.petFallback} role="img" aria-label="小医小医">
                      <span>医</span>
                    </div>
                  )}

                  <PetGearOverlay worn={worn} />
                </div>
              </PetStage>
            </div>

            <button
              type="button"
              className={styles.closetBtn}
              onClick={() => setClosetOpen(true)}
              aria-label="打开装备间换装"
            >
              <span className={styles.closetIcon} aria-hidden="true">
                <UiIcon name="shop" size={12} />
              </span>
              装备间
            </button>
          </div>
        </div>

        {/* ---------- 1.5 已穿戴清单 ---------- */}
        {worn.length > 0 ? (
          <div className={styles.wornRow} aria-label="已穿戴装备">
            {worn.map((w) => (
              <span key={w.item.gearId} className={styles.wornChip} title={w.slotLabel}>
                {w.item.name}
              </span>
            ))}
          </div>
        ) : (
          <div className={styles.wornEmpty}>还没穿装备 · 打开装备间挑一件</div>
        )}

        {/* ---------- 2. 职称 / 星级 ---------- */}
        <div className={styles.levelRow}>
          <h1 className={styles.title}>{level.title}</h1>
          <span className={styles.levelNo}>Lv.{level.level}</span>
        </div>

        <div className={styles.stars} aria-label={`${level.stars} 星，共 ${STARS_PER_LEVEL} 星`}>
          {starText}
        </div>

        {/* ---------- 3. 经验条 ---------- */}
        <div className={styles.expWrap}>
          <div
            className={styles.expTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(level.ratio * 100)}
            aria-label="本级经验进度"
          >
            <div className={styles.expFill} style={{ width: `${level.ratio * 100}%` }} />
          </div>
          <div className={styles.expMeta}>
            <span>
              {formatNum(level.expInLevel)} / {formatNum(level.requiredExp)} EXP
            </span>
            <span>距下一级 {formatNum(expRest)}</span>
          </div>
        </div>

        {/* ---------- 4. 装备加成浮层 ---------- */}
        <div className={styles.gearWrap}>
          <button
            type="button"
            className={`${styles.gearChip} ${gearOpen ? styles.gearChipActive : ''}`}
            onClick={() => setGearOpen((v) => !v)}
            aria-expanded={gearOpen}
            aria-label="查看装备经验加成明细"
          >
            <UiIcon name="bolt" size={14} />
            EXP 加成 +{gearPct}%
            <span className={styles.gearCaret} aria-hidden="true">
              {gearOpen ? '▴' : '▾'}
            </span>
          </button>

          {gearOpen && (
            <>
              <button
                type="button"
                className={styles.popMask}
                onClick={() => setGearOpen(false)}
                aria-label="关闭加成明细"
              />
              <div className={styles.gearPop} role="dialog" aria-label="装备经验加成明细">
                <div className={styles.gearPopTitle}>
                  <span>经验加成明细</span>
                  <span className={styles.gearPopCap}>上限 +50%</span>
                </div>

                {gear.byCategory.map((c) => (
                  <div
                    key={c.key}
                    className={`${styles.gearRow} ${c.item ? '' : styles.gearRowEmpty}`}
                  >
                    <span className={styles.gearRowName}>
                      {c.item ? c.item.name : `${c.name} · 未装备`}
                    </span>
                    <span className={c.item ? styles.gearRowBonus : styles.gearRowNone}>
                      {c.item ? formatBonusTag(c.bonus) : '—'}
                    </span>
                  </div>
                ))}

                <div className={styles.gearTotal}>
                  <span>合计（类内取最高，跨类相加）</span>
                  <span className={styles.gearTotalStrong}>+{gearPct}%</span>
                </div>

                {gear.capReached && (
                  <div className={styles.gearNote}>已达 +50% 封顶，再换更好的装备也不再增加经验</div>
                )}
                {gear.contributors.length === 0 && (
                  <div className={styles.gearNote}>还没有装备，去商店逛逛？</div>
                )}
                {gear.contributors.length > 0 && (
                  <div className={styles.gearNote}>
                    只计算「已穿戴」装备；同类取最高，跨类相加
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* ---------- 5. 属性雷达图 ---------- */}
      <section className={styles.section} aria-label="能力属性">
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>能力属性</h2>
          <span className={styles.sectionNote}>{subjects.length} 个科目累计</span>
        </div>

        <div className={`${styles.panel} ${styles.attrPanel}`}>
          <RadarChart values={attributes} size={240} />
          <div className={styles.attrLegend}>
            <div className={styles.attrItem}>
              <span className={styles.attrName}>知识</span>
              <span className={styles.attrValue}>{attributes.knowledge}</span>
            </div>
            <div className={styles.attrItem}>
              <span className={styles.attrName}>临床</span>
              <span className={styles.attrValue}>{attributes.clinical}</span>
            </div>
            <div className={styles.attrItem}>
              <span className={styles.attrName}>科研</span>
              <span className={styles.attrValue}>{attributes.research}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 6. 财务 / 数据看板 ---------- */}
      <section className={styles.section} aria-label="今日数据">
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>今日值班</h2>
          <span className={styles.sectionNote}>正确率 {accuracy}%</span>
        </div>

        <div className={styles.stats}>
          <div className={styles.stat}>
            <div className={styles.statLabel}>
              <CoinIcon size={13} />
              金币
            </div>
            <div className={`${styles.statValue} ${styles.tabular}`}>
              {formatNum(profile.coins)}
            </div>
            <div className={styles.statSub}>今日 +{formatNum(today.coinsGained)}</div>
          </div>

          <div className={styles.stat}>
            <div className={styles.statLabel}>
              <UiIcon name="quiz" size={13} />
              今日刷题
            </div>
            <div className={`${styles.statValue} ${styles.tabular}`}>
              {formatNum(today.answered)}
              <span className={styles.statUnit}>题</span>
            </div>
            <div className={styles.statSub}>
              答对 {formatNum(today.correct)} · 背题 {formatNum(today.viewed)}
            </div>
          </div>

          <div className={styles.stat}>
            <div className={styles.statLabel}>
              <UiIcon name="flame" size={13} />
              连续打卡
            </div>
            <div className={`${styles.statValue} ${styles.tabular}`}>
              {streak.current}
              <span className={styles.statUnit}>天</span>
            </div>
            <div className={styles.statSub}>最长 {streak.best} 天</div>
          </div>
        </div>
      </section>

      {/* ---------- 7. 快捷入口 ---------- */}
      <section className={styles.actions} aria-label="快捷入口">
        <Link to="/quiz" className={`${styles.action} ${styles.actionPrimary}`}>
          <span className={styles.actionTop}>
            <span className={styles.actionIcon} aria-hidden="true">
              <UiIcon name="quiz" size={16} />
            </span>
            去刷题
          </span>
          <span className={styles.actionSub}>按章节练习 · 即时判题</span>
        </Link>

        {wrongCount > 0 ? (
          <Link
            to={quizPath(REVIEW_CHAPTER_ID)}
            className={`${styles.action} ${styles.actionReview}`}
            aria-label={`今日复习，${wrongCount} 道错题`}
          >
            <span className={styles.actionTop}>
              <span className={styles.actionIcon} aria-hidden="true">
                <UiIcon name="pin" size={16} />
              </span>
              今日复习
            </span>
            <span className={styles.actionSub}>错题 {wrongCount} 道待复习</span>
            <span className={styles.badge}>{wrongCount > 99 ? '99+' : wrongCount}</span>
          </Link>
        ) : (
          <div
            className={`${styles.action} ${styles.actionReview} ${styles.actionDisabled}`}
            aria-disabled="true"
          >
            <span className={styles.actionTop}>
              <span className={styles.actionIcon} aria-hidden="true">
                <UiIcon name="check" size={16} />
              </span>
              今日复习
            </span>
            <span className={styles.actionSub}>暂无错题，保持住</span>
          </div>
        )}
      </section>

      {/* ---------- 8. 精选卡片 ---------- */}
      <section className={styles.section} aria-label="精选卡片">
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>精选卡片</h2>
          <span className={styles.sectionNote}>已点亮 {litCount} 张</span>
        </div>

        {showcase.length === 0 ? (
          <div className={styles.emptyCards}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <UiIcon name="codex" size={22} />
            </span>
            <span>暂未收集</span>
            <span className={styles.emptyHint}>去刷题点亮第一张卡片</span>
          </div>
        ) : (
          <div className={styles.cards}>
            {showcase.map((card) => (
              <Link
                key={card.cardId}
                to="/codex"
                className={styles.card}
                aria-label={`${card.rarity} 卡片 ${card.name}`}
              >
                <div
                  className={styles.cardArt}
                  style={{
                    backgroundImage: `linear-gradient(150deg, ${card.accentColor}, ${tint(
                      card.accentColor,
                      'aa',
                    )})`,
                  }}
                >
                  <span
                    className={styles.rarity}
                    style={{ color: RARITY_TEXT_COLOR[card.rarity] }}
                  >
                    {card.rarity}
                  </span>
                  <span className={styles.cardGlyph} aria-hidden="true">
                    {card.name.slice(0, 1)}
                  </span>
                </div>
                <div className={styles.cardName}>{card.name}</div>
                <div className={styles.cardMeta}>{card.chapter}</div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ---------- 9. 底部小入口 ---------- */}
      <div className={styles.miniRow}>
        <Link to="/codex" className={styles.mini}>
          <UiIcon name="codex" size={15} />
          进入图鉴
        </Link>
        <Link to="/shop" className={styles.mini}>
          <UiIcon name="shop" size={15} />
          前往商店
        </Link>
      </div>

      <EquipmentPanel
        open={closetOpen}
        onClose={() => setClosetOpen(false)}
        onChanged={() => setReloadToken((v) => v + 1)}
      />
    </div>
  );
}
