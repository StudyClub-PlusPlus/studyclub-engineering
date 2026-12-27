import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EMPTY_FORM, type StudyFormValues } from '@/features/studies/form-schema';
import { StudyForm, useStudyForm } from '@/features/studies/StudyForm';

function Harness({ initial }: { initial: Partial<StudyFormValues> }) {
  const { value, errors, change } = useStudyForm({ ...EMPTY_FORM, ...initial });
  return <StudyForm value={value} errors={errors} onChange={change} afterKind={<p>복제할 스터디</p>} />;
}

function expectInOrder(labels: string[]) {
  const text = document.body.textContent ?? '';
  let from = 0;
  for (const label of labels) {
    const at = text.indexOf(label, from);
    expect(at, label).toBeGreaterThanOrEqual(0);
    from = at + label.length;
  }
}

const AFTER_ZONE = ['모집 정원', '모집 마감일', '진행 시작일', '진행 종료일', '상세 설명', '썸네일', '디스코드', '드라이브'];

describe('스터디 입력 폼', () => {
  it('스터디는 확정한 순서로 칸을 놓는다', () => {
    render(<Harness initial={{ kind: 'STUDY' }} />);

    expectInOrder([
      '스터디 종류',
      '복제할 스터디',
      '카테고리',
      '스터디 제목',
      '한 줄 소개',
      '진행 일정',
      '모집 시간대',
      '기준 시간대: ',
      '킥오프 일자',
      '킥오프 시각',
      ...AFTER_ZONE,
    ]);
    expect(screen.queryByText('프로그램 제목')).not.toBeInTheDocument();
  });

  it('클럽은 카테고리와 스터디 제목 사이에 프로그램 제목을 받고 킥오프가 없다', () => {
    render(<Harness initial={{ kind: 'CLUB' }} />);

    expectInOrder(['카테고리', '프로그램 제목', '스터디 제목', '진행 일정', '모집 시간대', '기준 시간대: ', ...AFTER_ZONE]);
    expect(screen.queryByText('킥오프 일자')).not.toBeInTheDocument();
  });

  it('시간대는 문장 없이 한 줄로 밝힌다', () => {
    render(<Harness initial={{}} />);

    expect(screen.getByText('기준 시간대: 한국 · 서울')).toBeInTheDocument();
    expect(screen.queryByText(/헤더 시간대 기준/)).not.toBeInTheDocument();
  });

  it('진행 시작일 달력은 킥오프 전날을 막고 당일은 고를 수 있다', () => {
    render(<Harness initial={{ kickoffAt: '2027-01-14' }} />);

    fireEvent.click(screen.getByRole('button', { name: '진행 시작일 달력 열기' }));

    expect(screen.getByRole('button', { name: /2027년 1월 13일/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /2027년 1월 14일/ })).toBeEnabled();
  });
});
