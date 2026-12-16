import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { DayAttendanceBoard, type DayBoardMember, type DayBoardSubmit } from './DayAttendanceBoard';
import type { DayAttendanceBook, DayAttendanceStatus } from './day-attendance';
import { MonthStepper } from './MonthStepper';

const MONTH = '2026-12';
const TODAY = '2026-12-16';
const NAMES = ['새벽세시', '모닝커피', '코딩하는곰', '꾸준함', '하루한걸음', '오늘도출근'];
const GOALS = ['오전 5시', '오전 6시', '오전 6시', '오전 5시', '오전 7시', '오전 6시'];
const CYCLE: DayAttendanceStatus[] = ['present', 'present', 'excused', 'present', 'late', 'absent', 'present'];

const MEMBERS: DayBoardMember[] = NAMES.map((name, i) => ({
  id: String(i + 1),
  name,
  extras: [GOALS[i]],
  ...(i === NAMES.length - 1 && { leftOn: '2026-12-10' }),
}));

function sampleBook(): DayAttendanceBook {
  const book: DayAttendanceBook = {};
  MEMBERS.forEach((m, i) => {
    book[m.id] = {};
    for (let d = 1; d <= 13; d += 1) {
      const day = `${MONTH}-${String(d).padStart(2, '0')}`;
      if (m.leftOn && day > m.leftOn) break;
      book[m.id][day] = CYCLE[(d + i) % CYCLE.length];
    }
  });
  // 오늘 뒤 — 미리 낸 휴가
  book['2']['2026-12-20'] = 'excused';
  return book;
}

const meta = {
  title: 'UI/DayAttendanceBoard',
  component: DayAttendanceBoard,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    month: MONTH,
    today: TODAY,
    members: MEMBERS,
    book: sampleBook(),
    extraLabels: ['목표 시간'],
    note: '출석은 캡틴이 디스코드 인증을 보고 입력합니다.',
  },
} satisfies Meta<typeof DayAttendanceBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 크루 — 보기만. 내 줄이 맨 위에 「나」. */
export const ReadOnly: Story = { args: { meId: '3' } };

/** 캡틴 — 칸 누르기 · 고르기 · 일괄 변경 · 참여 중단 · 저장. 고친 칸은 테두리. */
export const Editing: Story = {
  render: (args) => {
    const [book, setBook] = useState(args.book);
    const [members, setMembers] = useState(args.members);
    const [month, setMonth] = useState(MONTH);
    function submit(s: DayBoardSubmit) {
      setBook(s.book);
      setMembers((cur) =>
        cur.map((m) =>
          s.withdraw.includes(m.id)
            ? { ...m, leftOn: TODAY }
            : s.reinstate.includes(m.id)
              ? { ...m, leftOn: undefined }
              : m,
        ),
      );
    }
    return (
      <DayAttendanceBoard
        {...args}
        book={book}
        members={members}
        current={month === MONTH}
        note='칸을 누를 때마다 출석 → 지각 → 결석 → 휴가 → 기록 없음 순서로 바뀝니다. 오늘 뒤 날짜는 휴가만 미리 넣을 수 있습니다. 「저장」을 눌러야 반영됩니다.'
        titleExtra={(dirty) => (
          <MonthStepper months={['2026-11', MONTH]} value={month} onChange={setMonth} locked={dirty} />
        )}
        onSubmit={submit}
      />
    );
  },
};

/** 지난 기수 — 기록은 고치지만 참여 중단 · 취소는 없다. */
export const PastCohort: Story = {
  args: { today: '2026-12-31', current: false, onSubmit: () => {} },
};

/** 신청 답 질문이 없는 클럽 — 그 열이 없다. */
export const WithoutExtra: Story = { args: { extraLabels: [] } };

/** 「출석부 표시」 질문 2개 — 질문마다 한 열. 답이 없는 자리는 「-」. */
export const TwoAnswers: Story = {
  args: {
    extraLabels: ['목표 시간', '인증 채널'],
    members: MEMBERS.map((m, i) => ({ ...m, extras: [GOALS[i], i % 3 === 0 ? null : '#얼리버드-인증'] })),
  },
};

/** 멤버 하나 · 짧은 닉네임 · 신청 답 없음 — 날짜 열이 많아도 닉네임 열과 맨 아래 「출석 · 지각」이 꺾이지 않는다. */
export const SingleShortName: Story = {
  args: {
    month: '2026-11',
    today: '2026-11-23',
    members: [{ id: '1', name: '밍밍' }],
    book: { '1': { '2026-11-21': 'present' } },
    extraLabels: [],
    current: true,
    onSubmit: () => {},
  },
};
