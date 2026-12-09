import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  achievementProgressList,
  type AchievementCtx,
  type AchievementProgress,
} from '../../lib/achievement';
import { levelFromExp } from '../../lib/level';
import { useAppUpdate } from '../../lib/appUpdate';
import { loadQuestionBank } from '../../lib/questions';
import { chapterStats, streakOf, subjectStats, toDateKey } from '../../lib/stats';
import {
  clearAll,
  exportAll,
  getProfile,
  importAll,
  listAchievements,
  listCardStates,
  listDailyStats,
  listProgress,
  updateSettings,
} from '../../lib/storage';
import type { BackupPayload, Profile, SubjectStat } from '../../types';
import styles from './Me.module.css';

interface MeAchievement extends AchievementProgress {
  unlockedAt?: number;
}

interface MeData {
  profile: Profile;
  subjects: SubjectStat[];
  achievements: MeAchievement[];
}

type Notice = { kind: 'success' | 'error'; text: string } | null;
type ImportMode = 'merge' | 'replace';

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export default function Me() {
  const location = useLocation();
  const fileRef = useRef<HTMLInputElement>(null);

  const [data, setData] = useState<MeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<'export' | 'import' | 'clear' | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [resetConfirm, setResetConfirm] = useState(false);
  const [selectedAch, setSelectedAch] = useState<MeAchievement | null>(null);
  const [petBusy, setPetBusy] = useState(false);
  const [petNotice, setPetNotice] = useState<Notice>(null);

  // 版本与更新：检查状态、结果提示都由 lib/appUpdate 统一持有（弹窗也挂在它上面）
  const {
    currentVersion,
    checking: updateChecking,
    notice: updateNotice,
    checkNow: checkUpdateNow,
  } = useAppUpdate();

  const buildData = useCallback(async (): Promise<MeData> => {
    const bank = await loadQuestionBank();
    const [profile, progresses, achievementStates, cardStates, dailyStats] = await Promise.all([
      getProfile(),
      listProgress(),
      listAchievements(),
      listCardStates(),
      listDailyStats(),
    ]);

    const subjects = subjectStats(bank.questions, progresses);
    const progressMap = new Map(progresses.map((p) => [p.chapterId, p]));
    const subjectChapters: AchievementCtx['subjectChapters'] = {};

    for (const meta of bank.chapters) {
      const stat = chapterStats(
        meta.chapterId,
        progressMap.get(meta.chapterId),
        bank.byChapter.get(meta.chapterId) ?? [],
      );
      const current = subjectChapters[meta.subject] ?? { total: 0, cleared: 0 };
      current.total += 1;
      if (stat.cleared) current.cleared += 1;
      subjectChapters[meta.subject] = current;
    }

    const subjectAnswered: Record<string, number> = {};
    const subjectAccuracy: Record<string, number> = {};
    for (const subject of subjects) {
      subjectAnswered[subject.subject] = subject.answered;
      subjectAccuracy[subject.subject] = subject.accuracy;
    }

    const ctx: AchievementCtx = {
      totalAnswered: subjects.reduce((sum, s) => sum + s.answered, 0),
      subjectAnswered,
      subjectAccuracy,
      subjectChapters,
      streak: streakOf(dailyStats).current,
      litCards: cardStates.filter((s) => s.unlocked).length,
      coins: profile.coins,
      level: levelFromExp(profile.exp).level,
    };

    const unlockedMap = new Map(
      achievementStates.map((s) => [s.achievementId, s.unlockedAt] as const),
    );

    return {
      profile,
      subjects,
      achievements: achievementProgressList(achievementStates, ctx).map((item) => ({
        ...item,
        unlockedAt: unlockedMap.get(item.def.achievementId),
      })),
    };
  }, []);

  const reload = useCallback(async () => {
    const next = await buildData();
    setData(next);
    setError(null);
  }, [buildData]);

  useEffect(() => {
    let alive = true;

    void buildData()
      .then((next) => {
        if (!alive) return;
        setData(next);
        setError(null);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : '个人数据加载失败');
      });

    return () => {
      alive = false;
    };
  }, [buildData, location.key]);

  const handleExport = async () => {
    if (busy) return;
    setBusy('export');
    setNotice(null);

    try {
      const payload = await exportAll();
      const content = JSON.stringify(payload, null, 2);
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const count = Object.values(payload.tables).reduce((sum, rows) => sum + rows.length, 0);

      anchor.href = url;
      anchor.download = `medpet-backup-${toDateKey()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);

      setNotice({ kind: 'success', text: `备份已导出，共 ${count} 条本地记录` });
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : '导出失败，请稍后重试' });
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy('import');
    setNotice(null);

    try {
      const text = await file.text();
      const payload = JSON.parse(text) as BackupPayload;
      const summary = await importAll(payload, importMode);
      const count = Object.values(summary.imported).reduce((sum, n) => sum + n, 0);

      await reload();
      setNotice({
        kind: 'success',
        text: `${importMode === 'replace' ? '覆盖' : '合并'}导入完成，共处理 ${count} 条记录`,
      });
    } catch (e) {
      const message =
        e instanceof SyntaxError
          ? 'JSON 解析失败，请选择本应用导出的备份文件'
          : e instanceof Error
            ? e.message
            : '导入失败，请检查备份文件';
      setNotice({ kind: 'error', text: message });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy('clear');
    setNotice(null);

    try {
      await clearAll();
      await reload();
      setResetConfirm(false);
      setNotice({ kind: 'success', text: '本地数据已清空，可以重新开始或导入备份' });
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : '清空失败，请稍后重试' });
    } finally {
      setBusy(null);
    }
  };

  const handleResetPetPosition = async () => {
    if (petBusy) return;
    setPetBusy(true);
    setPetNotice(null);

    try {
      await updateSettings({ petPosition: null, petVisible: true, petCollapsed: false });
      // 通知正在运行的悬浮层立即回到右下角，不必等下次冷启动
      window.dispatchEvent(new Event('medpet:reset-pet-position'));
      setPetNotice({ kind: 'success', text: '已重置，悬浮小人会回到屏幕右下角' });
    } catch (e) {
      setPetNotice({
        kind: 'error',
        text: e instanceof Error ? e.message : '重置失败，请稍后重试',
      });
    } finally {
      setPetBusy(false);
    }
  };

  if (error && !data) {
    return <div className={styles.state}>个人数据加载失败：{error}</div>;
  }

  if (!data) {
    return <div className={styles.state}>正在汇总学习记录…</div>;
  }

  const level = levelFromExp(data.profile.exp);
  const totalAnswered = data.subjects.reduce((sum, s) => sum + s.answered, 0);
  const totalCorrect = data.subjects.reduce((sum, s) => sum + s.correct, 0);
  const overallAccuracy = totalAnswered > 0 ? totalCorrect / totalAnswered : 0;
  const achievementDone = data.achievements.filter((a) => a.done).length;
  // 未完成排前（同状态按进度高→低），完成排最后
  const sortedAchievements = [...data.achievements].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return b.ratio - a.ratio;
  });

  return (
    <div className={styles.page}>
      <header className={styles.profileCard}>
        <div className={styles.avatar} aria-hidden="true">医</div>
        <div className={styles.profileInfo}>
          <h1>我的学习档案</h1>
          <p>Lv.{level.level} · {level.title}</p>
        </div>
        <div className={styles.profileNumbers}>
          <div>
            <strong>{Math.floor(data.profile.exp).toLocaleString('zh-CN')}</strong>
            <span>总经验</span>
          </div>
          <div>
            <strong>{Math.floor(data.profile.coins).toLocaleString('zh-CN')}</strong>
            <span>金币</span>
          </div>
        </div>
      </header>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2>各科正确率</h2>
            <p>统一按首次作答是否正确统计</p>
          </div>
          <span className={styles.overall}>全科 {percent(overallAccuracy)}</span>
        </div>

        <div className={styles.subjectGrid}>
          {data.subjects.length === 0 ? (
            <div className={styles.empty}>题库暂无可统计科目</div>
          ) : (
            data.subjects.map((subject) => (
              <article key={subject.subject} className={styles.subjectCard}>
                <div className={styles.subjectTop}>
                  <h3>{subject.subject}</h3>
                  <strong>{subject.answered > 0 ? percent(subject.accuracy) : '—'}</strong>
                </div>
                <div
                  className={styles.statTrack}
                  role="progressbar"
                  aria-label={`${subject.subject}正确率`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(subject.accuracy * 100)}
                >
                  <div className={styles.statFill} style={{ width: `${subject.accuracy * 100}%` }} />
                </div>
                <p>
                  首次答对 {subject.correct} 题 · 已做 {subject.answered}/{subject.total} 题
                </p>
              </article>
            ))
          )}
        </div>

        <p className={styles.totalLine}>累计覆盖 {totalAnswered} 道已作答题，首次答对 {totalCorrect} 道</p>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2>荣誉勋章墙</h2>
            <p>点开任意勋章查看条件与进度</p>
          </div>
          <span className={styles.overall}>{achievementDone}/{data.achievements.length}</span>
        </div>

        <div className={styles.badgeGrid}>
          {sortedAchievements.map((item) => (
            <button
              key={item.def.achievementId}
              type="button"
              className={`${styles.badgeCard} ${item.done ? styles.badgeDone : styles.badgeLocked}`}
              onClick={() => setSelectedAch(item)}
              aria-label={`${item.def.name}，${item.done ? '已达成' : `进度 ${Math.round(item.ratio * 100)}%`}`}
            >
              <span className={styles.badgeIcon} aria-hidden="true">
                {item.done ? '🏅' : '🔒'}
              </span>
              <span className={styles.badgeName}>{item.def.name}</span>
              {item.done ? (
                <span className={styles.badgeTag}>已达成</span>
              ) : (
                <span className={styles.badgeProgress}>
                  <span className={styles.badgeTrack}>
                    <span
                      className={styles.badgeFill}
                      style={{ width: `${Math.max(4, item.ratio * 100)}%` }}
                    />
                  </span>
                  <span className={styles.badgePct}>{Math.round(item.ratio * 100)}%</span>
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2>悬浮小人</h2>
            <p>坐标异常或看不到时，重置会清除旧位置并恢复显示</p>
          </div>
        </div>

        <div className={styles.backupBox}>
          <button
            type="button"
            className={styles.petResetBtn}
            disabled={petBusy}
            onClick={() => void handleResetPetPosition()}
          >
            {petBusy ? '重置中…' : '重置小人位置'}
          </button>
          <p className={styles.backupHint}>
            清除 IndexedDB 中保存的 petPosition，下次启动固定回到屏幕右下角。
          </p>
          {petNotice && (
            <p
              className={`${styles.notice} ${petNotice.kind === 'error' ? styles.noticeError : ''}`}
              role="status"
            >
              {petNotice.text}
            </p>
          )}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2>本地数据备份</h2>
            <p>数据只保存在当前设备，建议定期导出 JSON</p>
          </div>
        </div>

        <div className={styles.backupBox}>
          <div className={styles.backupActions}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy !== null}
              onClick={() => void handleExport()}
            >
              {busy === 'export' ? '导出中…' : '导出 JSON'}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={busy !== null}
              onClick={() => fileRef.current?.click()}
            >
              {busy === 'import' ? '导入中…' : '选择文件并导入'}
            </button>
          </div>

          <label className={styles.modeLabel}>
            <span>导入方式</span>
            <select
              value={importMode}
              disabled={busy !== null}
              onChange={(e) => setImportMode(e.target.value as ImportMode)}
            >
              <option value="merge">合并：保留现有记录，同主键覆盖</option>
              <option value="replace">覆盖：清空现有数据后恢复</option>
            </select>
          </label>

          <input
            ref={fileRef}
            className={styles.fileInput}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e.target.files?.[0])}
          />

          <p className={styles.backupHint}>默认使用合并导入；选择“覆盖”前请先导出当前备份。</p>
          {notice && (
            <p className={`${styles.notice} ${notice.kind === 'error' ? styles.noticeError : ''}`} role="status">
              {notice.text}
            </p>
          )}

          <div className={styles.resetZone}>
            {resetConfirm ? (
              <div className={styles.resetConfirm}>
                <p>确定清空全部本地数据吗？此操作不可撤销，建议先导出备份。</p>
                <div>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    disabled={busy !== null}
                    onClick={() => setResetConfirm(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    disabled={busy !== null}
                    onClick={() => void handleClear()}
                  >
                    {busy === 'clear' ? '清空中…' : '确认清空'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className={styles.resetBtn}
                disabled={busy !== null}
                onClick={() => {
                  setNotice(null);
                  setResetConfirm(true);
                }}
              >
                清空本地数据
              </button>
            )}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2>版本与更新</h2>
            <p>安卓安装包不会自动热更新，这里手动向服务器确认一次</p>
          </div>
        </div>

        <div className={styles.backupBox}>
          <p className={styles.backupHint}>
            当前版本 <strong className={styles.versionText}>v{currentVersion}</strong>
          </p>

          <div className={styles.backupActions}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={updateChecking}
              onClick={checkUpdateNow}
            >
              {updateChecking ? '检查中…' : '检查更新'}
            </button>
          </div>

          {updateNotice && (
            <p
              className={`${styles.notice} ${
                updateNotice.kind === 'error' ? styles.noticeError : ''
              }`}
              role="status"
            >
              {updateNotice.text}
            </p>
          )}

          <p className={styles.backupHint}>
            启动时会静默检查一次（每天最多一次），有新版本会弹窗提示。
          </p>
        </div>
      </section>

      {selectedAch && (
        <div
          className={styles.badgeOverlay}
          role="dialog"
          aria-modal="true"
          aria-label={selectedAch.def.name}
          onClick={() => setSelectedAch(null)}
        >
          <div className={styles.badgeModal} onClick={(e) => e.stopPropagation()}>
            <div
              className={`${styles.badgeModalIcon} ${
                selectedAch.done ? styles.badgeModalGold : ''
              }`}
              aria-hidden="true"
            >
              {selectedAch.done ? '🏅' : '🔒'}
            </div>
            <h2 className={styles.badgeModalTitle}>{selectedAch.def.name}</h2>
            <p className={styles.badgeModalDesc}>{selectedAch.def.desc}</p>

            {selectedAch.done ? (
              <>
                <div className={styles.badgeModalDone}>已达成</div>
                <p className={styles.badgeModalTime}>
                  {selectedAch.unlockedAt
                    ? `获得时间 ${new Date(selectedAch.unlockedAt).toLocaleDateString('zh-CN')} ${new Date(
                        selectedAch.unlockedAt,
                      ).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
                    : '获得时间未记录'}
                </p>
              </>
            ) : (
              <>
                <div className={styles.badgeModalProgress}>
                  当前进度 {percent(selectedAch.current)} / {percent(selectedAch.target)}
                </div>
                <div className={styles.badgeModalTrack}>
                  <div
                    className={styles.badgeModalFill}
                    style={{ width: `${Math.min(100, selectedAch.ratio * 100)}%` }}
                  />
                </div>
              </>
            )}

            <button
              type="button"
              className={styles.badgeModalClose}
              onClick={() => setSelectedAch(null)}
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
