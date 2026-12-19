import type { QuizSession, SubmitResult } from './types';
import type { CurveEntry, CurveItemState } from './sessionCurve';

/**
 * 刷题进度本地快照：当前没有保留练习进度的功能——刷新页面或重启应用后，
 * 进行到一半的练习会丢失，只能从头开始。这里把当前会话的最小必要状态存进
 * localStorage，下次打开刷题页时自动续上，不影响服务端已提交的答题记录。
 */

export interface SavedAnsweredState {
  selected: string[];
  textAnswer: string;
  result: SubmitResult;
}

export interface QuizProgressSnapshot {
  bankId?: number;
  questionIds?: number[];
  session: QuizSession;
  curveQueue: CurveEntry[];
  curveStates: Record<number, CurveItemState>;
  index: number;
  answeredIds: number[];
  answerStates: Record<number, SavedAnsweredState>;
  savedAt: number;
}

const LS_QUIZ_PROGRESS = 'quiz.progress.v1';

function isSnapshot(value: unknown): value is QuizProgressSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.session === 'object' && record.session !== null
    && Array.isArray(record.curveQueue)
    && typeof record.index === 'number';
}

/** 读取上次未完成的练习快照；没有或已损坏则返回 null。 */
export function readQuizProgress(): QuizProgressSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_QUIZ_PROGRESS);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSnapshot(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** 练习进行中持续写入，供下次打开续上。 */
export function writeQuizProgress(snapshot: QuizProgressSnapshot): void {
  try {
    localStorage.setItem(LS_QUIZ_PROGRESS, JSON.stringify(snapshot));
  } catch {
    /* ignore quota / private mode */
  }
}

/** 本轮练习完成或用户主动重新选题时清空，避免恢复一个已结束的会话。 */
export function clearQuizProgress(): void {
  try {
    localStorage.removeItem(LS_QUIZ_PROGRESS);
  } catch {
    /* ignore */
  }
}
