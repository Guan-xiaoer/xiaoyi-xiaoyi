import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ProgressRing from '../../components/ProgressRing/ProgressRing';
import Sheet from '../../components/Sheet/Sheet';
import {
  chapterIdOf,
  chapterQuestions,
  loadQuestionBank,
  REVIEW_CHAPTER_ID,
  searchQuestions,
  type QuestionBank,
} from '../../lib/questions';
import { quizPath } from '../../lib/route';
import { chapterStats, formatChapterLine } from '../../lib/stats';
import { listProgress, listWrong, recordWrong } from '../../lib/storage';
import type { ChapterStat, Question, QuizQuestionMode } from '../../types';
import styles from './ChapterList.module.css';

interface ChapterRow {
  chapterId: string;
  chapter: string;
  total: number;
  stat: ChapterStat;
}

interface SubjectGroup {
  subject: string;
  total: number;
  cleared: number;
  chapters: ChapterRow[];
}

interface Overview {
  groups: SubjectGroup[];
  chapterCount: number;
  clearedCount: number;
  wrongCount: number;
}

const MODE_OPTIONS: Array<{
  key: QuizQuestionMode;
  title: string;
  desc: string;
}> = [
  { key: 'all', title: '全部题型', desc: '单选 + 多选 + 判断，按题库原序' },
  { key: 'single', title: '仅单选题', desc: '只有一个正确选项的选择题' },
  { key: 'multiple', title: '仅多选题', desc: '多个正确选项，勾选后提交' },
  { key: 'judge', title: '仅判断题', desc: '正确 / 错误二选一' },
];

function toQuizPath(chapterId: string, mode: QuizQuestionMode): string {
  return mode === 'all' ? quizPath(chapterId) : `${quizPath(chapterId)}?mode=${mode}`;
}

export default function ChapterList() {
  const [data, setData] = useState<Overview | null>(null);
  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* ---------- 题型选择 Sheet ---------- */
  const [modeRow, setModeRow] = useState<ChapterRow | null>(null);

  /* ---------- 全库搜索 ---------- */
  const [keyword, setKeyword] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Question[]>([]);
  const [searched, setSearched] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    const run = async () => {
      try {
        const loaded = await loadQuestionBank();
        const [progresses, wrongs] = await Promise.all([listProgress(), listWrong()]);
        const progressMap = new Map(progresses.map((p) => [p.chapterId, p]));

        const groups: SubjectGroup[] = [];
        let clearedCount = 0;

        for (const meta of loaded.chapters) {
          let group = groups.find((g) => g.subject === meta.subject);
          if (!group) {
            group = { subject: meta.subject, total: 0, cleared: 0, chapters: [] };
            groups.push(group);
          }

          const questions = chapterQuestions(loaded, meta.chapterId);
          const stat = chapterStats(meta.chapterId, progressMap.get(meta.chapterId), questions);

          group.total += stat.total;
          if (stat.cleared) {
            group.cleared += 1;
            clearedCount += 1;
          }
          group.chapters.push({
            chapterId: meta.chapterId,
            chapter: meta.chapter,
            total: stat.total,
            stat,
          });
        }

        const wrongCount = wrongs.filter((w) => !w.resolved).length;

        if (alive) {
          setBank(loaded);
          setData({
            groups,
            chapterCount: loaded.chapters.length,
            clearedCount,
            wrongCount,
          });
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '加载失败');
      }
    };

    void run();
    return () => {
      alive = false;
    };
  }, []);

  const runSearch = useCallback(() => {
    if (!bank) return;
    const kw = keyword.trim();
    if (!kw) {
      setResults([]);
      setSearched('');
      return;
    }
    setSearching(true);
    // 1 万条包含匹配本身够快，放到下一帧避免输入框卡顿
    window.setTimeout(() => {
      setResults(searchQuestions(bank, kw, 50));
      setSearched(kw);
      setOpenId(null);
      setSearching(false);
    }, 0);
  }, [bank, keyword]);

  const addWrong = useCallback(async (q: Question) => {
    try {
      await recordWrong(q.id, chapterIdOf(q.subject, q.chapter));
      setToast('已加入错题本');
      window.setTimeout(() => setToast(null), 1800);
    } catch {
      setToast('加入失败，请重试');
      window.setTimeout(() => setToast(null), 1800);
    }
  }, []);

  const summary = useMemo(() => {
    if (!searched) return null;
    return `“${searched}” 命中 ${results.length} 题${results.length >= 50 ? '（只显示前 50 条）' : ''}`;
  }, [searched, results.length]);

  if (error) {
    return <div className={styles.state}>题库加载失败：{error}</div>;
  }

  if (!data) {
    return (
      <div className={styles.page} aria-busy="true">
        <div className={`${styles.skHead} ${styles.shimmer}`} />
        <div className={`${styles.skRow} ${styles.shimmer}`} />
        <div className={`${styles.skRow} ${styles.shimmer}`} />
        <div className={`${styles.skRow} ${styles.shimmer}`} />
      </div>
    );
  }

  const { groups, chapterCount, clearedCount, wrongCount } = data;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>题库练习</h1>
        <p className={styles.subtitle}>
          共 {chapterCount} 章 · 已通关 {clearedCount} 章 · 待复习 {wrongCount} 题
        </p>

        {/* 全库题干搜索 */}
        <div className={styles.searchBox}>
          <span className={styles.searchIcon} aria-hidden="true">
            ⌕
          </span>
          <input
            className={styles.searchInput}
            type="search"
            value={keyword}
            placeholder="搜索全库题干，回车查找"
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                runSearch();
              }
            }}
          />
          <button type="button" className={styles.searchBtn} onClick={runSearch} disabled={!bank}>
            {searching ? '查…' : '搜索'}
          </button>
        </div>

        {summary && (
          <div className={styles.searchResultBox}>
            <div className={styles.searchSummary}>{summary}</div>
            {results.length === 0 ? (
              <div className={styles.searchEmpty}>没有匹配的题干，换个关键词试试</div>
            ) : (
              <div className={styles.searchList}>
                {results.map((q) => {
                  const cid = chapterIdOf(q.subject, q.chapter);
                  const expanded = openId === q.id;
                  return (
                    <div key={q.id} className={styles.searchItem}>
                      <button
                        type="button"
                        className={styles.searchItemHead}
                        onClick={() => setOpenId(expanded ? null : q.id)}
                        aria-expanded={expanded}
                      >
                        <span className={styles.searchType}>
                          {q.type === 'judge' ? '判' : q.answer.length > 1 ? '多' : '单'}
                        </span>
                        <span className={styles.searchStem}>{q.stem}</span>
                        <span className={styles.searchCaret}>{expanded ? '▴' : '▾'}</span>
                      </button>
                      <div className={styles.searchMeta}>
                        {q.subject} · {q.chapter}
                      </div>

                      {expanded && (
                        <div className={styles.searchDetail}>
                          {q.options.length > 0 && (
                            <ul className={styles.searchOptions}>
                              {q.options.map((opt, i) => (
                                <li
                                  key={i}
                                  className={q.answer.includes(i) ? styles.optRight : ''}
                                >
                                  {String.fromCharCode(65 + i)}. {opt}
                                </li>
                              ))}
                            </ul>
                          )}
                          <p className={styles.searchExplain}>
                            答案：{q.answer.map((i) => String.fromCharCode(65 + i)).join('、') || '—'}
                          </p>
                          <p className={styles.searchExplain}>
                            解析：{q.explain?.trim() || '暂无解析'}
                          </p>
                          <div className={styles.searchActions}>
                            <Link to={toQuizPath(cid, 'all')} className={styles.searchGo}>
                              去本章刷
                            </Link>
                            <button
                              type="button"
                              className={styles.searchWrong}
                              onClick={() => void addWrong(q)}
                            >
                              加入错题本
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 今日复习：错题 > 0 才可点，否则灰态不可点 */}
        {wrongCount > 0 ? (
          <Link
            to={quizPath(REVIEW_CHAPTER_ID)}
            className={styles.review}
            aria-label={`今日复习，${wrongCount} 道错题`}
          >
            <span className={styles.reviewIcon} aria-hidden="true">
              📌
            </span>
            <span className={styles.reviewBody}>
              <span className={styles.reviewTitle}>今日复习</span>
              <span className={styles.reviewMeta}>错题 {wrongCount} 道待复习</span>
            </span>
            <span className={styles.reviewBadge}>{wrongCount > 99 ? '99+' : wrongCount}</span>
          </Link>
        ) : (
          <div className={`${styles.review} ${styles.reviewDisabled}`} aria-disabled="true">
            <span className={styles.reviewIcon} aria-hidden="true">
              🎉
            </span>
            <span className={styles.reviewBody}>
              <span className={styles.reviewTitle}>今日复习</span>
              <span className={styles.reviewMeta}>暂无错题</span>
            </span>
            <span className={`${styles.reviewBadge} ${styles.reviewBadgeEmpty}`}>0</span>
          </div>
        )}
      </header>

      {groups.length === 0 ? (
        <div className={styles.state}>暂无题目</div>
      ) : (
        groups.map((group) => (
          <section key={group.subject} className={styles.group}>
            <div className={styles.subjectRow}>
              <h2 className={styles.subject}>{group.subject}</h2>
              <span className={styles.subjectMeta}>
                {group.chapters.length} 章 · {group.total} 题
                {group.cleared > 0 ? ` · 通关 ${group.cleared}` : ''}
              </span>
            </div>

            <div className={styles.list}>
              {group.chapters.map((row) => {
                const progress = row.total > 0 ? row.stat.answered / row.total : 0;

                return (
                  <button
                    key={row.chapterId}
                    type="button"
                    className={styles.chapter}
                    onClick={() => setModeRow(row)}
                  >
                    <ProgressRing
                      size={52}
                      strokeWidth={6}
                      progress={progress}
                      accuracy={row.stat.accuracy}
                    />

                    <div className={styles.chapterMain}>
                      <div className={styles.chapterName}>{row.chapter}</div>
                      <div className={styles.chapterMeta}>{formatChapterLine(row.stat)}</div>
                    </div>

                    {row.stat.cleared && (
                      <span className={styles.cleared}>
                        <span aria-hidden="true">★</span>通关
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}

      <p className={styles.footerNote}>点击章节选择题型 · 进度实时保存</p>

      {/* 题型选择 */}
      <Sheet open={modeRow !== null} onClose={() => setModeRow(null)} label="选择题型">
        <div className={styles.modeSheet}>
          <h2 className={styles.modeTitle}>{modeRow?.chapter ?? ''}</h2>
          <p className={styles.modeSub}>共 {modeRow?.total ?? 0} 题 · 选择题型后开始</p>

          <div className={styles.modeList}>
            {MODE_OPTIONS.map((opt) => (
              <Link
                key={opt.key}
                to={modeRow ? toQuizPath(modeRow.chapterId, opt.key) : '/quiz'}
                className={styles.modeItem}
                onClick={() => setModeRow(null)}
              >
                <span className={styles.modeName}>{opt.title}</span>
                <span className={styles.modeDesc}>{opt.desc}</span>
              </Link>
            ))}
          </div>

          <button
            type="button"
            className={styles.modeCancel}
            onClick={() => setModeRow(null)}
          >
            取消
          </button>
        </div>
      </Sheet>

      {toast && <div className={styles.toast}>{toast}</div>}
    </div>
  );
}

