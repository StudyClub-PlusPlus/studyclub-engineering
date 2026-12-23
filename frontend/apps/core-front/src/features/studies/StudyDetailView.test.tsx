import type { Study } from '@studyclub/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { StudyDetailView } from './StudyDetailView';

const study = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  recorded: undefined as { viewCount: number } | undefined,
}));
vi.mock('@/features/studies/queries', () => ({
  useStudyDetail: () => ({ data: study.current as unknown as Study, error: null, isPending: false }),
  useStudyViewCount: () => ({ data: study.recorded }),
}));
vi.mock('@/features/applications/ApplyButton', () => ({ ApplyButton: () => null }));
vi.mock('@/features/feedback/StudyFeedbackButton', () => ({ StudyFeedbackButton: () => null }));

const base = {
  id: '1',
  study_id: 1,
  title: { ko: '알고리즘 스터디', en: 'Algorithms' },
  summary: { ko: '함께 풉니다', en: 'Solve together' },
  status: 'recruiting',
};

describe('스터디 상세 — 담당 캡틴', () => {
  it('담당 캡틴의 닉네임을 보여 준다', () => {
    study.current = { ...base, captainNickname: '모카' };
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.getByText('캡틴').nextElementSibling?.textContent).toBe('모카');
  });

  it('담당 캡틴이 없으면 칸을 두지 않는다', () => {
    study.current = base;
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.queryByText('캡틴')).not.toBeInTheDocument();
  });
});

describe('스터디 상세 — 조회 수', () => {
  it('방금 기록하고 받은 값을 보여 준다', () => {
    study.current = { ...base, viewCount: 11 };
    study.recorded = { viewCount: 12 };
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.getByText('조회').nextElementSibling?.textContent).toBe('12명');
  });

  it('기록에 실패하면 상세 응답의 값을 보여 준다', () => {
    study.current = { ...base, viewCount: 11 };
    study.recorded = undefined;
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.getByText('조회').nextElementSibling?.textContent).toBe('11명');
  });
});
