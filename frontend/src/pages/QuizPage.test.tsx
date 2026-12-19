/**
 * 刷题页面对错标记（QZP-*）：判断题提交后要按对错着色（而不是一直停留在选中蓝色），
 * 左侧「题号跳转」面板也要把已作答且错误的题标红（而不是跟答对的一样标绿）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { Question, QuizSession, SubmitResult } from '../lib/types';

const { apiGet, apiPost } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));

vi.mock('../lib/api', () => ({
  get: (...args: unknown[]) => apiGet(...args),
  post: (...args: unknown[]) => apiPost(...args),
  put: vi.fn(() => Promise.resolve({}))
}));
vi.mock('../lib/study', () => ({ completeStudy: vi.fn(() => Promise.resolve({})) }));
vi.mock('../components/markdown/MarkdownRenderer', () => ({
  MarkdownContent: ({ value }: { value?: string }) => <>{value}</>
}));
vi.mock('../components/AddToPlanModal', () => ({ AddToPlanModal: () => null }));
vi.mock('../components/CompletePlanButton', () => ({ CompletePlanButton: () => null }));
vi.mock('../components/DayQueueSessionBar', () => ({ DayQueueSessionBar: () => null, finishDayQueueStep: () => false }));
vi.mock('../components/SessionPlanRecommendModal', () => ({ SessionPlanRecommendModal: () => null }));
vi.mock('../components/AdvancedQuestionSelector', () => ({ AdvancedQuestionSelector: () => null }));

// Import after vi.mock so the mocked modules are bound.
import { QuizPage } from './QuizPage';

const questions: Question[] = [
  { id: 1, bankId: 9, type: 'true_false', stem: '第一题', options: [] },
  { id: 2, bankId: 9, type: 'true_false', stem: '第二题', options: [] }
];
const session: QuizSession = { sessionId: 'sess-1', questions };

function primeApi(): void {
  apiGet.mockImplementation(() => Promise.resolve([]));
  apiPost.mockImplementation((path: string) => {
    if (path === '/api/quiz/sessions') return Promise.resolve(session);
    if (path === `/api/quiz/sessions/${session.sessionId}/submit`) {
      const result: SubmitResult = { isCorrect: false, correctAnswer: 'true', analysis: '解析' };
      return Promise.resolve(result);
    }
    return Promise.resolve({});
  });
}

function renderPage(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/quiz?questionIds=1,2&autoStart=1']}>
        <QuizPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function submitWrongAnswer(): Promise<void> {
  await waitFor(() => expect(screen.getByText('第一题')).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: '错误' }));
  fireEvent.click(screen.getByRole('button', { name: '提交答案' }));
  await waitFor(() => expect(screen.getByText('回答错误，正确答案：正确')).toBeInTheDocument());
}

describe('QuizPage 对错标记', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
    primeApi();
  });

  afterEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
  });

  it('QZP-1: 判断题提交后按对错着色，而不是停留在选中时的蓝色', async () => {
    renderPage();
    await submitWrongAnswer();
    const wrongBtn = screen.getByRole('button', { name: '错误' });
    const correctBtn = screen.getByRole('button', { name: '正确' });
    expect(wrongBtn.className).toMatch(/danger/);
    expect(correctBtn.className).toMatch(/success/);
  });

  it('QZP-2: 题号跳转面板把已作答且错误的题标红，而不是跟答对的一样标绿', async () => {
    renderPage();
    await submitWrongAnswer();
    const paletteButtons = Array.from(document.querySelectorAll('.palette-item'));
    const first = paletteButtons.find((el) => el.textContent === '1');
    expect(first?.className).toMatch(/\bwrong\b/);
    expect(first?.className).not.toMatch(/\banswered\b/);
  });

  it('QZP-3: 还没作答的题号既不是 answered 也不是 wrong', async () => {
    renderPage();
    await submitWrongAnswer();
    const paletteButtons = Array.from(document.querySelectorAll('.palette-item'));
    const second = paletteButtons.find((el) => el.textContent === '2');
    expect(second?.className).not.toMatch(/\bwrong\b/);
    expect(second?.className).not.toMatch(/\banswered\b/);
  });
});
