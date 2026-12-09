import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  buildOrder,
  chapterQuestions,
  filterByQuestionMode,
  findQuestion,
  getLoadedQuestionBank,
  loadQuestionBank,
  normalizeQuestionMode,
  REVIEW_CHAPTER_ID,
  type QuestionBank,
} from '../../lib/questions';
import { decodeChapterParam } from '../../lib/route';
import { gearBonusCapped } from '../../lib/gear';
import {
  ensureProgress,
  getDailyStat,
  getProgress,
  getSettings,
  listGearStates,
  listProgress,
  listWrong,
  patchViewed,
  resetProgressCursor,
  restartProgress,
  saveProgress,
  unlockCards,
} from '../../lib/storage';
import {
  commitOneAnswer,
  createSession,
  finishSession,
  pushViewed,
  type SessionDigest,
  type SessionRuntime,
} from '../../lib/session';
import { chapterStats, toDateKey } from '../../lib/stats';
import { collectChapterCleared, evaluateUnlockAll, loadCardBank } from '../../lib/cards';
import ResumeDialog, { type ResumeInfo } from '../../components/ResumeDialog/ResumeDialog';
import ExitSheet from '../../components/ExitSheet/ExitSheet';
import AnswerSheet, { type AnswerSheetItem } from '../../components/AnswerSheet/AnswerSheet';
import type { AnsweredEntry, ProgressRecord, Question, QuizAnswerMode } from '../../types';
import type { TouchEvent as ReactTouchEvent } from 'react';
import styles from './QuizPage.module.css';

type Phase = 'idle' | 'submitted';

function sameSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x) => b.includes(x));
}

/** 两个 id 序列是否为同一集合（顺序无关）——复习章节判断「错题集变了没」 */
function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

/**
 * 答题页（第 23 批：复习模式独立通道 / 自由前后翻页 / 答题卡）
 *
 * 数据流不变式：
 *   逐题入账 → commitOneAnswer（写 progress/profile/dailyStat/wrong）
 *   退出汇总 → finishSession（写 session，并在此处领章节通关奖励）
 *   背题闸门 → commitOneAnswer 内的 mode 判断，UI 不重复实现经验逻辑
 *   复习章节 → order 每次由 listWrong() 现算现建，绝不依赖 chapterQuestions
 */
export default function QuizPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const chapterId = decodeChapterParam(params.chapterId);
  const isReview = chapterId === REVIEW_CHAPTER_ID;
  const questionMode = normalizeQuestionMode(searchParams.get('mode'));
  const modeLabel =
    questionMode === 'single'
      ? '仅单选'
      : questionMode === 'multiple'
        ? '仅多选'
        : questionMode === 'judge'
          ? '仅判断'
          : '';
  const navigate = useNavigate();

  /* ---------- 数据 ---------- */
  const [loading, setLoading] = useState(true);
  const [emptyText, setEmptyText] = useState<string | null>(null);
  const [chapterTitle, setChapterTitle] = useState('');
  const [progress, setProgress] = useState<ProgressRecord | null>(null);

  /* ---------- 会话态 ---------- */
  const [index, setIndex] = useState(0);
  const [answerMode, setAnswerMode] = useState<QuizAnswerMode>('practice');
  const [quickMode, setQuickMode] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [showExplain, setShowExplain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  /* ---------- 断点 / 刷完 / 结算 / 答题卡 ---------- */
  const [resumeInfo, setResumeInfo] = useState<ResumeInfo | null>(null);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [answerSheetOpen, setAnswerSheetOpen] = useState(false);
  const [settling, setSettling] = useState(false);
  const [digest, setDigest] = useState<SessionDigest | null>(null);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [newCardNames, setNewCardNames] = useState<string[]>([]);

  /* ---------- 引用 ---------- */
  const rtRef = useRef<SessionRuntime | null>(null);
  /** progress 的同步副本：翻页写 cursor 时用它取基线，避免闭包读到旧值 */
  const progressRef = useRef<ProgressRecord | null>(null);
  const todayAnsweredRef = useRef(0);
  const gearBonusRef = useRef(0);
  const viewedRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);
  /** 本轮章节的规范顺序（重新开始时用它重洗 cursor） */
  const baseOrderRef = useRef<string[]>([]);
  /** finishSession 是否已落库（关闭面板后置回 false，允许再次结算） */
  const settledRef = useRef(false);
  /** 已确认退出，popstate 守卫不再拦截 */
  const leavingRef = useRef(false);
  const exitRef = useRef<() => void>(() => {});
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const bankRef = useRef<QuestionBank | null>(null);

  const todayKey = toDateKey();

  /* ---------- 进度：本地先行，落库异步 ---------- */

  const applyProgress = useCallback((rec: ProgressRecord | null) => {
    progressRef.current = rec;
    setProgress(rec);
  }, []);

  /**
   * 写 cursor（翻页时调用）。
   * 本地状态先改：答题卡高亮与顶栏题号立刻响应；
   * 落库失败不阻断作答——下一次提交答案时 commitAnswer 会重写 cursor。
   */
  const saveCursor = useCallback((nextIndex: number) => {
    const base = progressRef.current;
    if (!base) return;
    const cursor = nextIndex + 1;
    if (base.cursor === cursor) return;
    const next: ProgressRecord = { ...base, cursor };
    progressRef.current = next;
    setProgress(next);
    void saveProgress(next).catch(() => {
      // 游标写库失败不影响作答
    });
  }, []);

  /* ---------- 初始化加载 ---------- */
  useEffect(() => {
    let alive = true;

    const run = async () => {
      setLoading(true);
      setEmptyText(null);
      setErrorText(null);
      setFinished(false);
      setResumeInfo(null);
      setResumeOpen(false);
      setAnswerSheetOpen(false);
      setDigest(null);
      setNewCardNames([]);
      setSettleError(null);
      settledRef.current = false;

      try {
        const bank = await loadQuestionBank();
        bankRef.current = bank;
        const settings = await getSettings();
        const gear = gearBonusCapped(await listGearStates());

        let order: string[] = [];
        let title = '';
        let record: ProgressRecord | undefined;

        if (isReview) {
          /*
           * 复习章节是「虚拟章节」，题库里没有 ch:__review__ 这个桶，
           * 所以绝不能走 chapterQuestions（那样必然拿到空数组）。
           * 顺序每次都由当前未解决错题现推，题库里已不存在的 id 直接丢弃，
           * 这样换过题库、错题被删、上次没刷完，都不会把页面卡死。
           */
          const wrongs = await listWrong();
          const wrongIds = wrongs.filter((w) => !w.resolved).map((w) => w.questionId);

          const seen = new Set<string>();
          const reviewQuestions: Question[] = [];
          for (const id of wrongIds) {
            if (seen.has(id)) continue;
            seen.add(id);
            const q = bank.byId.get(id);
            if (q) reviewQuestions.push(q);
          }

          title = '错题复习';

          if (reviewQuestions.length === 0) {
            if (alive) {
              setEmptyText('暂无错题，继续保持！');
              setLoading(false);
            }
            return;
          }

          const freshOrder = buildOrder(
            reviewQuestions.map((q) => q.id),
            'sequential',
          );
          const existing = await getProgress(chapterId);

          if (!existing) {
            record = await ensureProgress(chapterId, 'sequential', freshOrder);
          } else if (sameIdSet(existing.order, freshOrder)) {
            // 错题集没变：沿用旧顺序与 cursor，接着上次刷
            record = existing;
          } else {
            // 错题集变了（新增/已解决）或旧 order 里有题库中已不存在的题：重建
            record = await resetProgressCursor(chapterId, 'sequential', freshOrder);
          }

          order = record.order;
          baseOrderRef.current = order;
        } else {
          const all = chapterQuestions(bank, chapterId);
          if (all.length === 0) {
            if (alive) {
              setEmptyText('题目不存在');
              setLoading(false);
            }
            return;
          }

          const questions = filterByQuestionMode(all, questionMode);
          if (questions.length === 0) {
            if (alive) {
              setEmptyText(modeLabel ? `本章暂无「${modeLabel}」题目` : '题目不存在');
              setLoading(false);
            }
            return;
          }

          title = modeLabel ? `${all[0].chapter} · ${modeLabel}` : all[0].chapter;
          order = buildOrder(
            questions.map((q) => q.id),
            'sequential',
          );
          baseOrderRef.current = order;

          const existing = await getProgress(chapterId);
          const ensured =
            existing && existing.order.length > 0
              ? existing
              : await ensureProgress(chapterId, 'sequential', order);
          if (!ensured) {
            if (alive) {
              setEmptyText('题目不存在');
              setLoading(false);
            }
            return;
          }

          /*
           * 切换题型后旧 order 是整章混排，直接沿用会让当前题不属于该题型。
           * 这里只在题集不同且不是「全部题型」时重置顺序；已答记录保留，
           * 章节统计仍按全章 answered 计数，不会把刷题进度抹掉。
           */
          let rec = ensured;
          if (questionMode !== 'all' && rec.order.length > 0) {
            const same =
              rec.order.length === order.length &&
              order.every((id) => rec.order.includes(id));
            if (!same) {
              rec = await resetProgressCursor(chapterId, 'sequential', order);
            }
          }
          record = rec;
          order = rec.order;
        }

        const daily = await getDailyStat(todayKey);

        if (!record || record.order.length === 0) {
          if (alive) {
            setEmptyText(isReview ? '暂无错题，继续保持！' : '题目不存在');
            setLoading(false);
          }
          return;
        }

        if (!alive) return;

        todayAnsweredRef.current = daily.answered;
        gearBonusRef.current = gear;
        rtRef.current = createSession(chapterId, 'practice');
        viewedRef.current = new Set(record.viewed);

        const total = order.length;
        const cursor = Math.min(Math.max(record.cursor, 0), total);

        // 只统计「本章 order 内」的作答，避免旧顺序残留的题影响弹窗数字
        let doneCount = 0;
        let doneCorrect = 0;
        for (const id of order) {
          const e = record.answered[id];
          if (e && e.attempts > 0) {
            doneCount += 1;
            if (e.firstCorrect) doneCorrect += 1;
          }
        }

        setChapterTitle(title);
        applyProgress(record);
        setIndex(Math.min(cursor, total - 1));
        setQuickMode(settings.quickModeDefault);
        setAnswerMode('practice');
        setSelected([]);
        setPhase('idle');
        setLastCorrect(null);
        setShowExplain(false);
        setLoading(false);

        // 只有「全部做完」才算刷完：cursor 现在也会随自由跳题前进，
        // 单看 cursor >= total 会把「跳到最后一题」误判成刷完
        if (cursor >= total && doneCount >= total) {
          setFinished(true);
        } else if (cursor > 0 && doneCount > 0) {
          setResumeInfo({ cursor, total, answered: doneCount, correct: doneCorrect });
        }
      } catch (e) {
        if (alive) {
          setErrorText(e instanceof Error ? e.message : '加载失败');
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      alive = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // todayKey 变化（跨天）时重算软上限基准，顺带刷新一次页面数据
  }, [chapterId, isReview, todayKey, questionMode, modeLabel, applyProgress]);

  /* ---------- 断点弹窗的出现动画（先挂载再展开） ---------- */
  useEffect(() => {
    if (!resumeInfo) {
      setResumeOpen(false);
      return;
    }
    const t = window.setTimeout(() => setResumeOpen(true), 40);
    return () => window.clearTimeout(t);
  }, [resumeInfo]);

  /* ---------- 派生 ---------- */
  const order = progress?.order ?? [];
  const total = order.length;
  const atLast = total > 0 && index >= total - 1;
  const locked = resumeInfo !== null;

  const question = useMemo(() => {
    if (!progress || total === 0) return null;
    const id = order[Math.min(index, total - 1)];
    const bank = bankRef.current ?? getLoadedQuestionBank();
    return bank ? (findQuestion(bank, id) ?? null) : null;
  }, [progress, order, index, total]);

  const answeredCount = useMemo(() => {
    if (!progress) return { answered: 0, correct: 0 };
    let n = 0;
    let c = 0;
    for (const id of order) {
      const e = progress.answered[id];
      if (e && e.attempts > 0) {
        n += 1;
        if (e.firstCorrect) c += 1;
      }
    }
    return { answered: n, correct: c };
  }, [progress, order]);

  const chapterStat = useMemo(() => {
    if (!progress) return null;
    const bank = bankRef.current ?? getLoadedQuestionBank();
    if (!bank) return null;
    const list: Question[] = isReview
      ? order
          .map((id) => bank.byId.get(id))
          .filter((q): q is Question => q !== undefined)
      : chapterQuestions(bank, chapterId);
    return chapterStats(chapterId, progress, list);
  }, [progress, chapterId, isReview, order]);

  /** 答题卡题号表：状态按最近一次作答现算，progress 一变就重算 */
  const sheetItems = useMemo<AnswerSheetItem[]>(() => {
    if (!progress) return [];
    return order.map((id, i) => {
      const e = progress.answered[id];
      const status = !e || e.attempts <= 0 ? 'todo' : e.lastCorrect ? 'correct' : 'wrong';
      return { no: i + 1, questionId: id, status };
    });
  }, [order, progress]);

  /* ---------- 背题浏览记录（只在浏览时记一次，日统计在退出时统一落库） ---------- */
  useEffect(() => {
    if (!question || answerMode !== 'study' || locked) return;
    if (viewedRef.current.has(question.id)) return;

    viewedRef.current.add(question.id);

    void (async () => {
      try {
        await patchViewed(chapterId, question.id);
        if (rtRef.current) pushViewed(rtRef.current, question);
        const fresh = await getProgress(chapterId);
        if (fresh) applyProgress(fresh);
      } catch {
        // 浏览记录写入失败不影响阅读，静默
      }
    })();
  }, [question, answerMode, chapterId, locked, applyProgress]);

  /* ---------- 基础交互 ---------- */

  const resetAnswerState = () => {
    setSelected([]);
    setPhase('idle');
    setLastCorrect(null);
    setShowExplain(false);
  };

  /** 跳题唯一入口：重置作答态 → 换 index → 落库 cursor */
  const goTo = useCallback(
    (target: number) => {
      if (total === 0) return;
      const next = Math.min(Math.max(target, 0), total - 1);
      resetAnswerState();
      setIndex(next);
      saveCursor(next);
    },
    [total, saveCursor],
  );

  const goNext = useCallback(() => {
    if (total === 0 || busy) return;
    if (index + 1 >= total) {
      // 最后一题再点「下一题」= 收尾，进刷完态（背题不触发）
      if (answerMode === 'practice') setFinished(true);
      return;
    }
    goTo(index + 1);
  }, [total, busy, index, answerMode, goTo]);

  const goPrev = useCallback(() => {
    if (total === 0 || busy || index <= 0) return;
    goTo(index - 1);
  }, [total, busy, index, goTo]);

  /** 答题卡点题号：先关面板，再跳（避免面板盖住新题） */
  const jumpTo = useCallback(
    (target: number) => {
      if (busy || total === 0) return;
      setAnswerSheetOpen(false);
      const next = Math.min(Math.max(target, 0), total - 1);
      if (next === index) return;
      goTo(next);
    },
    [busy, total, index, goTo],
  );

  const submitWith = useCallback(
    async (choice: number[]) => {
      if (!question || !progress || busy) return;
      if (answerMode !== 'practice' || locked) return;
      if (choice.length === 0) return;

      setBusy(true);
      setErrorText(null);

      try {
        const correct = sameSet(choice, question.answer);
        const prev = progress.answered[question.id];
        const rt = rtRef.current;

        if (rt) {
          await commitOneAnswer(
            rt,
            question,
            correct,
            prev,
            gearBonusRef.current,
            todayAnsweredRef.current,
          );
          todayAnsweredRef.current += 1;
        }

        const fresh = await getProgress(chapterId);
        if (fresh) applyProgress(fresh);

        setPhase('submitted');
        setLastCorrect(correct);
        setShowExplain(!correct);

        if (quickMode && correct && index + 1 < total) {
          if (timerRef.current !== null) window.clearTimeout(timerRef.current);
          const nextIndex = index + 1;
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            resetAnswerState();
            setIndex(nextIndex);
            saveCursor(nextIndex);
          }, 300);
        }
      } catch (e) {
        setErrorText(e instanceof Error ? e.message : '提交失败');
      } finally {
        setBusy(false);
      }
    },
    [
      question,
      progress,
      busy,
      answerMode,
      chapterId,
      quickMode,
      index,
      total,
      locked,
      applyProgress,
      saveCursor,
    ],
  );

  const onPickOption = useCallback(
    (i: number) => {
      if (!question) return;
      if (answerMode === 'study' || phase === 'submitted' || busy || locked) return;

      const single = question.type === 'judge' || question.answer.length <= 1;

      if (single) {
        setSelected([i]);
        if (quickMode) void submitWith([i]);
        return;
      }

      setSelected((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
    },
    [question, answerMode, phase, busy, locked, quickMode, submitWith],
  );

  const switchMode = (mode: QuizAnswerMode) => {
    if (mode === answerMode) return;
    resetAnswerState();
    setAnswerMode(mode);
  };

  /* ---------- 结算 ---------- */

  const runSettle = useCallback(async () => {
    const rt = rtRef.current;
    if (!rt || settledRef.current) return;

    settledRef.current = true;
    setSettling(true);
    setSettleError(null);

    try {
      // 通关判定/章节奖励全在 finishSession 内部按 progress 现算，UI 不传布尔值，避免两处口径漂移
      const d = await finishSession(rt);

      // 浏览量已在 finishSession 落库，清零防止「关闭面板后再退出」重复累加日统计
      rt.viewedCount = 0;

      // 卡片点亮：结算顺带跑一次全库判定（Codex 批次改为独立入口）
      let names: string[] = [];
      try {
        const cards = loadCardBank();
        const progresses = await listProgress();
        const bank = bankRef.current ?? (await loadQuestionBank());
        const cleared = collectChapterCleared(progresses, bank);

        const answersMap = new Map<string, AnsweredEntry>();
        for (const p of progresses) {
          for (const [qid, entry] of Object.entries(p.answered)) {
            if (entry.attempts > 0) answersMap.set(qid, entry);
          }
        }

        const candidates = evaluateUnlockAll(cards, answersMap, cleared);
        const newly = await unlockCards(candidates);
        d.newCardIds = newly;
        names = newly.map((id) => cards.find((c) => c.cardId === id)?.name ?? id);
      } catch {
        // 卡片判定失败不阻断结算
      }

      setDigest(d);
      setNewCardNames(names);
    } catch (e) {
      setSettleError(e instanceof Error ? e.message : '结算失败');
      settledRef.current = false; // 允许重试
    } finally {
      setSettling(false);
    }
  }, []);

  const leave = useCallback(() => {
    leavingRef.current = true;
    navigate('/quiz', { replace: true });
  }, [navigate]);

  const handleBack = useCallback(() => {
    const rt = rtRef.current;

    // 正在提交时先不结算，避免会话计数与库内进度错位
    if (busy) return;

    if (!rt) {
      leave();
      return;
    }

    // 纯浏览（背题且没做题）：不弹面板，静默把浏览量/会话落库后退出
    if (rt.answeredCount === 0) {
      if (rt.viewedCount === 0) {
        leave();
        return;
      }
      void (async () => {
        try {
          if (!settledRef.current) {
            settledRef.current = true;
            await finishSession(rt);
          }
        } catch {
          // 浏览量落库失败不影响退出
        }
        leave();
      })();
      return;
    }

    setSheetOpen(true);
    void runSettle();
  }, [leave, runSettle, busy]);

  /** 关闭结算面板，继续答题（下次退出重新结算，同 id 覆盖写不产生重复行） */
  const closeSheet = () => {
    setSheetOpen(false);
    settledRef.current = false;
    setDigest(null);
    setNewCardNames([]);
    setSettleError(null);
  };

  const confirmExit = () => {
    setSheetOpen(false);
    leave();
  };

  /* ---------- 重新开始 ---------- */

  const doRestart = useCallback(async () => {
    try {
      const fresh = await restartProgress(chapterId, 'sequential', baseOrderRef.current);
      const daily = await getDailyStat(toDateKey());

      rtRef.current = createSession(chapterId, 'practice');
      settledRef.current = false;
      todayAnsweredRef.current = daily.answered;

      applyProgress(fresh);
      setIndex(0);
      setFinished(false);
      setResumeInfo(null);
      setResumeOpen(false);
      setAnswerSheetOpen(false);
      setAnswerMode('practice');
      resetAnswerState();
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : '重置失败');
    }
  }, [chapterId, applyProgress]);

  /* ---------- 键盘快捷键（仅 pointer: fine 桌面端） ---------- */
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const onKey = (e: KeyboardEvent) => {
      if (resumeInfo || finished || sheetOpen || answerSheetOpen || loading || emptyText) return;

      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      ) {
        return;
      }
      if (!question || total === 0) return;

      const key = e.key;

      if (key >= '1' && key <= '5') {
        const i = Number(key) - 1;
        if (i >= question.options.length) return;
        e.preventDefault();
        onPickOption(i);
        return;
      }

      if (key === 'Enter') {
        if (answerMode === 'practice' && phase === 'idle' && selected.length > 0) {
          e.preventDefault();
          void submitWith(selected);
        }
        return;
      }

      // 左右翻页：做题 / 背题都可用，提交与否都能翻
      if (key === 'ArrowRight') {
        if (!atLast) {
          e.preventDefault();
          goNext();
        }
        return;
      }

      if (key === 'ArrowLeft') {
        if (index > 0) {
          e.preventDefault();
          goPrev();
        }
        return;
      }

      if (key === ' ' || key === 'Spacebar') {
        if (answerMode === 'study' || phase === 'submitted') {
          e.preventDefault();
          goNext();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    resumeInfo,
    finished,
    sheetOpen,
    answerSheetOpen,
    loading,
    emptyText,
    question,
    total,
    answerMode,
    phase,
    selected,
    atLast,
    index,
    onPickOption,
    submitWith,
    goNext,
    goPrev,
  ]);

  /* ---------- 浏览器/硬件返回键拦截 ---------- */
  useEffect(() => {
    const mark = { __quizGuard: true, at: Date.now() };
    const pushGuard = () => {
      window.history.pushState({ ...(window.history.state ?? {}), ...mark }, '', window.location.href);
    };

    // 压一条哨兵记录：用户按返回键时先回到这条，由我们接管
    pushGuard();

    const onPop = () => {
      if (leavingRef.current) return;
      pushGuard(); // 立刻把哨兵补回去，页面不跳走
      exitRef.current();
    };

    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    exitRef.current = handleBack;
  }, [handleBack]);

  /* ---------- 兜底：从 TabBar 等入口直接离开时，静默补一次会话落库 ---------- */
  useEffect(
    () => () => {
      const rt = rtRef.current;
      if (!rt || settledRef.current) return;
      if (rt.answeredCount === 0 && rt.viewedCount === 0) return;
      settledRef.current = true;
      void finishSession(rt).catch(() => {
        // 卸载时的兜底写入失败不报错：逐题入账的数据已落库
      });
    },
    [],
  );

  /* ---------- 移动端左右滑动（背题模式翻页） ---------- */
  const onTouchStart = (e: ReactTouchEvent) => {
    if (answerMode !== 'study' || finished || locked) return;
    const t = e.touches[0];
    touchRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };

  const onTouchEnd = (e: ReactTouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || answerMode !== 'study' || finished || locked) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dy) > 50) return;
    if (dx < 0) goNext();
    else goPrev();
  };

  /* ---------- 渲染 ---------- */

  if (loading) return <div className={styles.state}>加载题目中...</div>;
  if (emptyText)
    return (
      <div className={styles.state}>
        <div>{emptyText}</div>
        <button type="button" className={styles.stateBack} onClick={() => navigate('/quiz', { replace: true })}>
          返回章节列表
        </button>
      </div>
    );
  if (errorText && !question) return <div className={styles.state}>出错了：{errorText}</div>;
  if (!progress || !question) return <div className={styles.state}>题目不存在</div>;

  const typeLabel = question.type === 'judge' ? '判断题' : '选择题';
  const accuracy =
    answeredCount.answered > 0
      ? Math.round((answeredCount.correct / answeredCount.answered) * 100)
      : 0;

  const optionClass = (i: number): string => {
    const isCorrect = question.answer.includes(i);
    const isSelected = selected.includes(i);

    if (answerMode === 'study') {
      return [styles.option, isCorrect ? styles.optionCorrect : styles.optionDim]
        .filter(Boolean)
        .join(' ');
    }
    if (phase === 'submitted') {
      if (isCorrect) return `${styles.option} ${styles.optionCorrect}`;
      if (isSelected) return `${styles.option} ${styles.optionWrong}`;
      return `${styles.option} ${styles.optionDim}`;
    }
    if (isSelected) return `${styles.option} ${styles.optionSelected}`;
    return styles.option;
  };

  const disabledOption = answerMode === 'study' || phase === 'submitted' || busy || locked;

  const finishAccuracy = chapterStat
    ? Math.round(chapterStat.accuracy * 100)
    : 0;

  return (
    <div className={styles.page} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* 顶栏 */}
      <header className={styles.topbar}>
        <button
          type="button"
          className={styles.backBtn}
          onClick={handleBack}
          disabled={busy}
          aria-label="返回章节列表"
        >
          ←
        </button>

        <div className={styles.titleBox}>
          <div className={styles.chapterTitle} title={chapterTitle}>
            {chapterTitle}
          </div>
          <div className={styles.progressText}>
            {finished
              ? `已做 ${chapterStat?.answered ?? 0}/${chapterStat?.total ?? total} · 正确率 ${finishAccuracy}%`
              : `第 ${Math.min(index + 1, total)}/${total} 题 · 已做 ${answeredCount.answered}/${total} · 正确率 ${accuracy}%`}
          </div>
        </div>

        {!finished && (
          <div className={styles.segment} role="group" aria-label="答题模式">
            <button
              type="button"
              className={`${styles.segBtn} ${answerMode === 'practice' ? styles.segActive : ''}`}
              onClick={() => switchMode('practice')}
            >
              做题
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${answerMode === 'study' ? styles.segActive : ''}`}
              onClick={() => switchMode('study')}
            >
              背题
            </button>
          </div>
        )}
      </header>

      {finished ? (
        /* ---------- 刷完态 ---------- */
        <div className={styles.finishedCard}>
          <div className={styles.finishedEmoji}>🎉</div>
          <h2 className={styles.finishedTitle}>{isReview ? '错题复习完成' : '本章已刷完'}</h2>
          <p className={styles.finishedSub}>
            {isReview
              ? '这一轮错题已经过完了，明天再来一轮会更牢'
              : chapterStat?.cleared
                ? '已达成通关（正确率 ≥ 80%）'
                : `正确率需达到 80% 才算通关，再刷一遍可以刷新正确率`}
          </p>

          <div className={styles.finishedStats}>
            <div className={styles.finishedCell}>
              <span className={styles.finishedCellValue}>{finishAccuracy}%</span>
              <span className={styles.finishedCellLabel}>正确率</span>
            </div>
            <div className={styles.finishedCell}>
              <span className={styles.finishedCellValue}>
                {chapterStat?.answered ?? 0}/{chapterStat?.total ?? total}
              </span>
              <span className={styles.finishedCellLabel}>已做 / 总数</span>
            </div>
          </div>

          {chapterStat?.cleared && <div className={styles.finishedBadge}>🏅 通关</div>}

          <div className={styles.actions}>
            <button type="button" className={styles.primaryBtn} onClick={handleBack}>
              返回列表
            </button>
            <button type="button" className={styles.ghostBtnWide} onClick={() => void doRestart()}>
              重新刷一遍（清零本章记录）
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 快速开关（背题模式隐藏） */}
          {answerMode === 'practice' && (
            <div className={styles.toolRow}>
              <label className={styles.quickToggle}>
                <input
                  type="checkbox"
                  checked={quickMode}
                  onChange={(e) => setQuickMode(e.target.checked)}
                  disabled={phase === 'submitted'}
                />
                <span>⚡ 快速模式</span>
              </label>
              {quickMode && <span className={styles.quickHint}>点选项即判定，答对自动下一题</span>}
            </div>
          )}

          {answerMode === 'study' && (
            <div className={styles.studyNote}>背题模式不计经验，适合考前快速过一遍</div>
          )}

          {/* 题面 */}
          <main className={styles.body}>
            <div className={styles.typeBadge}>【{typeLabel}】</div>
            <h2 className={styles.stem}>{question.stem}</h2>

            <ul className={styles.options}>
              {question.options.map((text, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className={optionClass(i)}
                    onClick={() => onPickOption(i)}
                    disabled={disabledOption}
                    aria-pressed={selected.includes(i)}
                  >
                    <span className={styles.optionKey}>{String.fromCharCode(65 + i)}</span>
                    <span className={styles.optionText}>{text}</span>
                  </button>
                </li>
              ))}
            </ul>

            {answerMode === 'practice' && phase === 'submitted' && (
              <div className={lastCorrect ? styles.resultOk : styles.resultBad}>
                {lastCorrect ? '✓ 回答正确' : '✗ 回答错误'}
                {lastCorrect && (
                  <button
                    type="button"
                    className={styles.explainToggle}
                    onClick={() => setShowExplain((v) => !v)}
                  >
                    {showExplain ? '收起解析' : '查看解析'}
                  </button>
                )}
              </div>
            )}

            {(answerMode === 'study' || showExplain) && (
              <div className={styles.explain}>
                <div className={styles.explainHead}>解析</div>
                <div className={styles.explainBody}>
                  {question.explain?.trim() ? question.explain : '暂无解析'}
                </div>
              </div>
            )}

            {errorText && <div className={styles.inlineError}>{errorText}</div>}
          </main>

          {/* 底部操作区：主按钮 + 上一题 / 答题卡 / 下一题 */}
          <footer className={styles.footer}>
            {answerMode === 'practice' && phase === 'idle' && (
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => void submitWith(selected)}
                disabled={selected.length === 0 || busy || locked}
              >
                {busy ? '提交中...' : '提交'}
              </button>
            )}

            {answerMode === 'practice' && phase === 'submitted' && atLast && (
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => setFinished(true)}
                disabled={busy || locked}
              >
                完成本章 →
              </button>
            )}

            <div className={styles.navRow}>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={goPrev}
                disabled={index <= 0 || busy || locked}
              >
                ← 上一题
              </button>

              <button
                type="button"
                className={styles.sheetBtn}
                onClick={() => setAnswerSheetOpen(true)}
                disabled={busy || locked}
                aria-label={`答题卡，已做 ${answeredCount.answered} 题，共 ${total} 题`}
              >
                答题卡
                <span className={styles.sheetBtnBadge}>
                  {answeredCount.answered}/{total}
                </span>
              </button>

              <button
                type="button"
                className={styles.ghostBtn}
                onClick={goNext}
                disabled={atLast || busy || locked}
              >
                下一题 →
              </button>
            </div>
          </footer>
        </>
      )}

      {/* 答题卡 */}
      <AnswerSheet
        open={answerSheetOpen}
        onClose={() => setAnswerSheetOpen(false)}
        items={sheetItems}
        current={index}
        onJump={jumpTo}
        total={total}
        answered={answeredCount.answered}
        accuracy={answeredCount.answered > 0 ? answeredCount.correct / answeredCount.answered : 0}
      />

      {/* 断点续刷 */}
      <ResumeDialog
        open={resumeOpen}
        info={resumeInfo}
        onContinue={() => {
          // 先播滑出动画，再撤掉弹窗状态（否则面板会直接消失）
          setResumeOpen(false);
          window.setTimeout(() => setResumeInfo(null), 240);
        }}
        onRestart={() => void doRestart()}
      />

      {/* 退出结算 */}
      <ExitSheet
        open={sheetOpen}
        settling={settling}
        error={settleError}
        digest={digest}
        newCardNames={newCardNames}
        onConfirm={confirmExit}
        onClose={closeSheet}
      />
    </div>
  );
}