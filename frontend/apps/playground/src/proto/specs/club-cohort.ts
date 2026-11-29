import type { ScreenSpec } from '@/proto/annotate';

/**
 * 클럽 기수(R1 = 얼리버드) 화면명세 — **구글 시트를 대신하는 만큼만** (POL-0012).
 * 클럽 기수는 「출석 탭이 날짜 판인 스터디」다. 따로 된 클럽 메뉴 · 자동 초안 · 크루 기록 화면은 없다.
 */

const CLUB_ONLY = '클럽 기수(STUDY_PROGRAM.KIND = CLUB)';

/** 다음 달 기수 만들기 — 스터디 상세 머리의 버튼 하나 (ST-021) */
export const COHORT_SPEC: ScreenSpec = {
  screen: '스터디 상세 › 다음 달 기수 만들기 (운영 콘솔)',
  story: 'ST-021',
  prd: 'captain-reregister-cohort',
  chip: '다음 달 기수',
  scope: 'cohort',
  notes: [
    '지금 캡틴이 매달 하는 일 — 다음 달 시트를 복사하고 모집 글을 다시 여는 일 — 을 버튼 하나로 옮긴다',
    '자동으로 만들거나 자동으로 공개하지 않는다. 캡틴이 누를 때 만들고, 공개는 스터디와 같은 「사이트 공개」로 한다',
  ],
  entries: [
    {
      n: '0',
      title: '다음 달 기수 만들기',
      when: CLUB_ONLY,
      behavior: ['누르면 다음 달 기수 창이 열린다', '다음 달 기수를 이미 만들었으면 「다음 달 기수 만듦」으로 닫힌다'],
      policy: ['같은 프로그램에 다음 달 기수가 있으면 또 만들 수 없다'],
    },
    {
      n: '1',
      title: '만들어질 기수',
      when: '창을 열었을 때',
      display: ['제목 · 진행 기간(다음 달 1일~말일) · 모집 마감(이번 달 말일) · 이번 기수에서 복사하는 것'],
      policy: [
        '기수는 달 하나다 — 1일 시작, 말일 종료. 캡틴이 날짜를 고르지 않는다',
        '제목은 프로그램 이름 그대로다 (달은 기간으로 가른다)',
        '소개 · 신청 폼 · 디스코드 · 자료실은 이번 기수에서 그대로 복사한다',
      ],
    },
    {
      n: '2',
      title: '정원',
      when: '창을 열었을 때',
      display: ['이번 기수 정원이 기본값. 비우면 제한 없음'],
      policy: ['1 이상의 정수', '이어서 참여하는 사람 수보다 작을 수 없다'],
    },
    {
      n: '3',
      title: '이어서 참여',
      when: '창을 열었을 때',
      display: ['이번 기수에서 참여 중인 멤버 — 모두 체크된 채로 열린다'],
      behavior: ['체크를 풀면 그 사람은 다음 달 명단에 넣지 않는다'],
      policy: [
        '체크한 멤버는 다시 신청하지 않아도 다음 달 명단에 들어간다 (지금 시트의 이름 줄을 복사하는 일)',
        '참여 중단한 사람은 목록에 없다',
        '정원 안에 센다',
      ],
    },
    {
      n: '4',
      title: '미공개로 만들기',
      when: '창을 열었을 때',
      behavior: ['누르면 다음 달 기수를 미공개로 만들고 창을 닫는다. 이어서 참여한 인원을 알린다'],
      data: [
        '`POST /api/admin/studies/{studyId}/next-cohort` — `capacity` · `carryParticipantIds[]` → 201, 미공개 스터디 · 모집 · 날마다 회차 · 이어서 참여한 `STUDY_PARTICIPANT`',
      ],
    },
  ],
};

/** 클럽 출석부 — 스터디 상세의 출석 탭이 날짜 판이 된다 (ST-043) */
export const CLUBBOOK_SPEC: ScreenSpec = {
  screen: '스터디 상세 › 출석 (운영 콘솔 · 클럽 기수)',
  story: 'ST-043',
  prd: 'captain-club-monthly-attendance',
  chip: '클럽 출석부',
  scope: 'clubbook',
  notes: [
    '**구글 시트와 같은 모양**이다 — 줄은 멤버(디스코드 별명), 열은 그 달 1일~말일',
    '출석은 캡틴이 디스코드 인증을 보고 입력한다. 크루가 직접 남기거나 자동으로 들어오는 기록은 없다',
    '사용자 사이트 출석 판(ST-044)과 같은 판 · 같은 기록이다',
  ],
  entries: [
    {
      n: '1',
      title: '출석부 머리',
      when: CLUB_ONLY,
      display: ['「{달}월 출석부」 · 전체 인원'],
    },
    {
      n: '1-1',
      title: '시트에서 붙여넣기',
      when: CLUB_ONLY,
      behavior: ['누르면 붙여넣기 창(6)이 열린다'],
      policy: ['R1 동안 시트와 함께 쓴다 — 시트에 적은 것을 한 번에 옮긴다'],
    },
    {
      n: '2',
      title: '값 안내',
      when: CLUB_ONLY,
      display: ['출석 · 지각(0.5일) · 결석 · 휴가 · 기록 없음'],
      policy: ['값은 스터디와 같은 네 가지다'],
    },
    {
      n: '3',
      title: '출석부 표',
      when: CLUB_ONLY,
      display: ['줄은 멤버, 열은 그 달의 날짜'],
      policy: ['참여 중단한 사람은 맨 아래'],
      data: [
        '`GET /api/admin/studies/{studyId}/attendances` — 기존 출석 명부. 클럽 기수는 회차가 날마다 하나라 열이 곧 날짜다. 줄마다 `rosterAnswer`',
      ],
    },
    { n: '3-1', title: '디스코드 별명', when: CLUB_ONLY, display: ['멤버 이름 — 시트의 이름 열과 같다'] },
    {
      n: '3-2',
      title: '신청 답 열',
      when: '신청 폼에 「명단에 보이기」 질문이 있을 때',
      display: ['그 질문의 답 — 얼리버드는 목표 시간. 인증 시각을 확인할 때 대조한다'],
    },
    {
      n: '3-3',
      title: '날짜 머리',
      when: CLUB_ONLY,
      display: ['날짜 · 요일. 오늘은 「오늘」'],
    },
    {
      n: '3-4',
      title: '출석 칸',
      when: CLUB_ONLY,
      display: ['값의 첫 글자(출 · 지 · 결 · 휴). 저장 전에 고친 칸은 테두리'],
      behavior: ['누를 때마다 출석 → 지각 → 결석 → 휴가 → 기록 없음 순서로 돈다. 저장 전이다'],
      policy: ['오늘 뒤 · 참여 중단한 날 뒤는 입력할 수 없다', '색만으로 가르지 않는다 — 칸에 글자를 적는다'],
    },
    {
      n: '3-5',
      title: '출석률',
      when: CLUB_ONLY,
      display: ['사람별 출석률 · 출석 일수'],
      policy: [
        '출석률 = (출석 + 지각 × 0.5) ÷ 센 날 — 센 날은 기록이 있는 날에서 휴가를 뺀 날',
        '저장 전 고친 값으로 다시 계산한다',
      ],
    },
    { n: '3-6', title: '날마다 출석 수', when: CLUB_ONLY, display: ['그 날 출석 · 지각한 사람 수 — 시트 맨 아래 줄'] },
    {
      n: '3-7',
      title: '참여 중단 취소',
      when: '참여 중단한 사람이 있을 때',
      behavior: ['누르면 확인 창(5-1)을 거쳐 다시 참여 중으로 돌린다'],
    },
    {
      n: '4',
      title: '선택 · 저장 줄',
      when: CLUB_ONLY,
      display: ['고른 사람 수 / 참여 중 인원'],
    },
    { n: '4-1', title: '바꿀 날짜', when: CLUB_ONLY, display: ['1일부터 오늘까지. 오늘이 기본'] },
    {
      n: '4-2',
      title: '기록 일괄 변경',
      when: CLUB_ONLY,
      behavior: ['값을 고르는 순간 고른 사람의 그 날짜 칸이 바뀐다. 「기록 지우기」는 칸을 비운다. 저장 전이다'],
    },
    {
      n: '4-3',
      title: '참여 중단',
      when: CLUB_ONLY,
      behavior: ['고른 사람을 확인 창(5)을 거쳐 오늘 날짜로 참여 중단한다'],
    },
    {
      n: '4-4',
      title: '저장',
      when: CLUB_ONLY,
      display: ['저장 안 한 칸 수'],
      behavior: ['저장하면 고친 칸을 한 번에 반영한다', '변경 취소는 마지막 저장 상태로 되돌린다'],
      data: [
        '`POST /api/admin/studies/{studyId}/attendances` — 기존 출석 저장 — `updates[]`(참여자 · 그 날 회차 · 값). 새 테이블 없음',
      ],
    },
    {
      n: '5',
      title: '참여 중단 확인',
      when: '「참여 중단」을 눌렀을 때',
      display: ['고른 사람 · 오늘 날짜로 끝난다는 것 · 다음 달 기수의 이어서 참여에서 빠진다는 것'],
      data: ['같은 API 의 `withdrawals[]` — 스터디와 같은 참여 중단'],
    },
    {
      n: '5-1',
      title: '참여 중단 취소 확인',
      when: '「참여 중단 취소」를 눌렀을 때',
      display: ['그 사람 · 다시 입력할 수 있다는 것'],
      data: ['같은 API 의 `reinstatements[]` (새로) — 진행 중인 기수만'],
    },
    {
      n: '6-1',
      title: '붙여넣기 칸',
      when: '붙여넣기 창',
      display: ['시트에서 복사한 줄 — 첫 칸은 디스코드 별명, 그 뒤는 1일부터 차례로'],
      policy: ['O · 1 · V → 출석, △ · 0.5 → 지각, X · 0 → 결석, 휴 → 휴가. 빈 칸은 그대로 둔다'],
    },
    {
      n: '6-2',
      title: '반영할 것',
      when: '붙여넣기 칸에 글이 있을 때',
      display: ['반영할 사람 · 칸 수. 명단에 없는 이름 · 읽을 수 없는 값'],
    },
    {
      n: '6-3',
      title: '반영',
      when: '붙여넣기 창',
      behavior: ['출석부에 반영하고 창을 닫는다. 저장 전이다'],
      policy: ['입력할 수 없는 칸(오늘 뒤 · 참여 중단 뒤)은 건너뛴다'],
    },
  ],
};

/** 크루 출석 판 — 사용자 사이트 스터디 일정(클럽)의 첫 탭 (ST-044) */
export const CLUB_BOARD_SPEC: ScreenSpec = {
  screen: '스터디 일정(클럽) › 출석 (사용자 사이트)',
  story: 'ST-044',
  prd: 'crew-my-club',
  chip: '클럽 출석 판',
  scope: 'clubboard',
  notes: [
    '지금 멤버에게 열어 두는 구글 시트를 옮긴 것이다 — 운영 콘솔 출석부(ST-043)와 같은 판 · 같은 기록, **보기만** 한다',
    '탭은 「출석 · 공지(캡틴 · 네비게이터만)」. 일정 · 회고 탭은 없다',
  ],
  entries: [
    { n: '1', title: '머리', display: ['「{달}월 출석」 · 멤버 수 · 입력은 캡틴이 한다는 안내'] },
    { n: '2', title: '값 안내', display: ['출석 · 지각(0.5일) · 결석 · 휴가 · 기록 없음'] },
    {
      n: '3',
      title: '출석 판',
      display: ['그 기수 멤버 전원 × 그 달의 날짜. 내 줄이 맨 위'],
      policy: ['그 기수 멤버에게만 보인다', '이름은 디스코드 별명이다'],
      data: ['`GET /api/me/studies/{studyId}/attendances` — 캡틴 출석부와 같은 기록'],
    },
    { n: '3-1', title: '디스코드 별명', display: ['멤버 이름. 내 이름 옆에 「나」'] },
    {
      n: '3-2',
      title: '신청 답 열',
      when: '신청 폼에 「명단에 보이기」 질문이 있을 때',
      display: ['얼리버드 목표 시간'],
    },
    { n: '3-3', title: '날짜 머리', display: ['날짜 · 요일. 오늘은 「오늘」'] },
    { n: '3-4', title: '출석 칸', display: ['값의 첫 글자'], policy: ['누를 수 없다 — 고치려면 캡틴에게 말한다'] },
    { n: '3-5', title: '출석률', display: ['사람별 출석률 · 출석 일수 — 캡틴 출석부와 같은 계산'] },
    { n: '3-6', title: '날마다 출석 수', display: ['그 날 출석 · 지각한 사람 수'] },
  ],
};
