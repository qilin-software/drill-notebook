/**
 * 刷题进度本地快照（QPG-*）：当前没有保留练习进度的功能——刷新/重启后进行到一半的
 * 练习会从头开始，这里验证本地快照的读写/清空在各种边界下都是安全的。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { clearQuizProgress, readQuizProgress, writeQuizProgress, type QuizProgressSnapshot } from './quizProgress';
import type { QuizSession } from './types';

const session: QuizSession = {
  sessionId: 'sess-1',
  questions: [{ id: 1, bankId: 9, type: 'true_false', stem: '题干', options: [] }]
};

function makeSnapshot(overrides: Partial<QuizProgressSnapshot> = {}): QuizProgressSnapshot {
  return {
    bankId: 9,
    questionIds: [1, 2],
    session,
    curveQueue: [{ entryId: 'e-1-0-1', resourceId: 1, attempt: 0, round: 0 }],
    curveStates: {},
    index: 0,
    answeredIds: [],
    answerStates: {},
    savedAt: Date.now(),
    ...overrides
  };
}

describe('刷题进度本地快照', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('QPG-1: 没有保存过快照时返回 null', () => {
    expect(readQuizProgress()).toBeNull();
  });

  it('QPG-2: 写入后能原样读回', () => {
    const snapshot = makeSnapshot({ index: 1, answeredIds: [1] });
    writeQuizProgress(snapshot);
    expect(readQuizProgress()).toEqual(snapshot);
  });

  it('QPG-3: 清空后读不到任何快照', () => {
    writeQuizProgress(makeSnapshot());
    clearQuizProgress();
    expect(readQuizProgress()).toBeNull();
  });

  it('QPG-4: localStorage 里是非法 JSON 时安全返回 null，不抛错', () => {
    localStorage.setItem('quiz.progress.v1', '{not json');
    expect(readQuizProgress()).toBeNull();
  });

  it('QPG-5: 缺少关键字段（如没有 session）时视为无效快照', () => {
    localStorage.setItem('quiz.progress.v1', JSON.stringify({ index: 0, curveQueue: [] }));
    expect(readQuizProgress()).toBeNull();
  });

  it('QPG-6: 后写入的快照会覆盖前一份，而不是合并', () => {
    writeQuizProgress(makeSnapshot({ index: 0 }));
    writeQuizProgress(makeSnapshot({ index: 3, answeredIds: [1, 2, 3] }));
    expect(readQuizProgress()?.index).toBe(3);
    expect(readQuizProgress()?.answeredIds).toEqual([1, 2, 3]);
  });
});
