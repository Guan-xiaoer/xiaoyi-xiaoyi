/* ============================================================
 * lib/route.ts —— 路由参数编解码（纯函数，避免 router.tsx 与页面互相 import）
 * chapterId 形如 `ch:病理生理学:第2章 疾病概论`，含中文与冒号，必须编码
 * ============================================================ */

/** 生成答题页路径：/quiz/<encodeURIComponent(chapterId)> */
export function quizPath(chapterId: string): string {
  return `/quiz/${encodeURIComponent(chapterId)}`;
}

/** 编码单个章节参数 */
export function encodeChapterParam(chapterId: string): string {
  return encodeURIComponent(chapterId);
}

/**
 * 解码章节参数（容错）。
 * 已经解码过的字符串再解一次是安全的；含非法 % 序列时回退原值，不让页面崩。
 */
export function decodeChapterParam(raw?: string | null): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
