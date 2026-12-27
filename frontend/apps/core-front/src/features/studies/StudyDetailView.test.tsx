import type { Study } from '@studyclub/types';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StudyDetailView } from './StudyDetailView';

const study = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  error: null as Error | null,
  recorded: undefined as { viewCount: number } | undefined,
}));
vi.mock('@/features/studies/queries', () => ({
  useStudyDetail: () => ({ data: study.current as unknown as Study, error: study.error, isPending: false }),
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

describe('스터디 상세 — 정보 칸', () => {
  it('캡틴이 첫 줄, 조회 수가 마지막 줄이고 시간대 라벨은 「진행 시간대」다', () => {
    study.current = { ...base, captainNickname: '모카', viewCount: 3 };
    study.recorded = undefined;
    const { container } = render(<StudyDetailView id={1} locale='ko' />);

    const labels = [...container.querySelector('dl')!.querySelectorAll('dt')].map((dt) => dt.textContent);
    expect(labels[0]).toBe('캡틴');
    expect(labels.at(-1)).toBe('조회');
    expect(labels).toContain('진행 시간대');
    expect(labels).not.toContain('모집 시간대');
  });
});

describe('스터디 상세 — 신청 버튼 위 정원 · 모집 마감', () => {
  const rows = (label: string) => screen.queryByText(label)?.nextElementSibling?.textContent;

  it('정원이 있으면 현재 인원 / 정원과 마감 일시를 보인다', () => {
    study.current = {
      ...base,
      recruitment: { status: 'open', capacity: 20 },
      seats: { total: 20, taken: 14 },
      deadlineLabel: '2026-12-31 23:59 KST',
    };
    render(<StudyDetailView id={1} locale='ko' />);

    expect(rows('정원')).toBe('14명 / 20명');
    expect(rows('모집 마감')).toBe('2026-12-31 23:59 KST까지');
    expect(screen.getAllByText('모집 마감')).toHaveLength(1);
  });

  it('정원 제한이 없으면 정원 줄 없이 모집 마감만 보인다', () => {
    study.current = base;
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.queryByText('정원')).not.toBeInTheDocument();
    expect(rows('모집 마감')).toBe('미정');
  });

  it('종류 안내 문장을 두지 않는다', () => {
    study.current = { ...base, kind: 'club' };
    render(<StudyDetailView id={1} locale='ko' />);

    expect(screen.queryByText(/참여하려면 신청|자동으로 이어집니다/)).not.toBeInTheDocument();
  });
});

describe('스터디 상세 — 「스터디 목록」 링크', () => {
  afterEach(() => {
    sessionStorage.clear();
    study.error = null;
    vi.restoreAllMocks();
  });

  const href = () => screen.getByRole('link', { name: '스터디 목록' }).getAttribute('href');
  const query = 'q=react&status=recruiting&category=AI_ML&tz=Asia%2FSeoul&page=2';

  it('마지막으로 본 목록 조건으로 간다', () => {
    study.current = base;
    sessionStorage.setItem('sc_study_list', query);
    render(<StudyDetailView id={1} locale='ko' />);

    expect(href()).toBe(`/ko/studies?${query}`);
  });

  it('상세를 못 불러온 화면의 단추도 같다', () => {
    study.current = base;
    study.error = new Error('down');
    sessionStorage.setItem('sc_study_list', query);
    render(<StudyDetailView id={1} locale='ko' />);

    expect(href()).toBe(`/ko/studies?${query}`);
  });

  it('서버 렌더는 저장한 조건을 붙이지 않는다', () => {
    study.current = base;
    sessionStorage.setItem('sc_study_list', query);

    expect(renderToString(<StudyDetailView id={1} locale='ko' />)).toContain('href="/ko/studies"');
  });

  it('저장한 조건이 없으면 처음 상태의 목록으로 간다', () => {
    study.current = base;
    render(<StudyDetailView id={1} locale='ko' />);

    expect(href()).toBe('/ko/studies');
  });

  it('저장소가 막혀 있으면 처음 상태의 목록으로 간다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    study.current = base;
    render(<StudyDetailView id={1} locale='ko' />);

    expect(href()).toBe('/ko/studies');
  });
});
