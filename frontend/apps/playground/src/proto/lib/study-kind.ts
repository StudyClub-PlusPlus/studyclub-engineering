import type { Study, StudyKind } from '@studyclub/types';

/**
 * 종류마다 다른 것(운영 콘솔 스터디 상세 · 사용자 사이트 신청)을 한 표에 모은다.
 * 화면은 `study.program.kind` 를 직접 보지 않고 이 표만 본다 — 종류가 늘거나 규칙이 바뀌면 여기만 고친다.
 *
 * 클럽마다 다른 것(명단에 보이는 질문 · 정원)은 여기가 아니라 클럽 설정(`ClubConfig`)이다.
 */
export type KindRules = {
  /** 숨기는 탭 — 클럽은 모임 시각 · 킥오프가 없어 일정 탭이 없다 (운영 콘솔 스터디 상세 · 사용자 사이트 스터디 일정 둘 다) */
  hiddenTabs: readonly string[];
  /** 신청자 탭에서 반을 나누는가 — 클럽은 기본 반 하나라 반을 드러내지 않는다 */
  grouping: boolean;
  /** 위 출석률 칸 아래 줄 — 무엇을 셌는지 */
  rateScope: string;
  /** 끝난 뒤 「이 내용으로 새 스터디」를 띄우는가 — 스터디는 기수가 1개라 새 공고가 곧 새 프로그램이다 */
  reusable: boolean;
  /** 신청 때 참여 가능한 요일 · 일정 참여 확인을 묻는가 — 클럽은 모임 시각이 없어 묻지 않는다 */
  asksDays: boolean;
  /** 회차(모임)가 있는가 — 클럽은 없다. 주간 일정 · 다음 회차에 넣지 않는다 */
  meetings: boolean;
  /**
   * 사용자 사이트 「스터디 일정」의 탭 — 껍데기(머리 · 규칙 카드 · 탭 줄)는 같고 탭만 다르다.
   * 첫 탭(주소 끝 없음)의 이름과 그 뒤 탭들. 스터디: 일정 · 출석 · 회고 · 공지 / 클럽: 출석 · 공지
   */
  crewTabs: { first: string; rest: readonly ('attendance' | 'retro' | 'notice')[] };
  /** 기수가 달 하나인가 — 운영 콘솔 스터디 상세 머리에 「다음 달 기수 만들기」를 둔다 (POL-0012) */
  monthlyCohort: boolean;
  /** 스터디 정보 카드에서 이 스터디를 이끄는 사람 — 스터디는 네비게이터, 클럽은 네비게이터가 없어 캡틴 */
  lead: '네비게이터' | '캡틴';
};

export const KIND_RULES: Record<StudyKind, KindRules> = {
  study: {
    hiddenTabs: [],
    grouping: true,
    rateScope: '모든 반 · 지각 포함',
    reusable: true,
    asksDays: true,
    meetings: true,
    crewTabs: { first: '일정', rest: ['attendance', 'retro', 'notice'] },
    monthlyCohort: false,
    lead: '네비게이터',
  },
  club: {
    hiddenTabs: ['schedule'],
    grouping: false,
    rateScope: '이번 기수 · 지각 0.5일',
    reusable: false,
    asksDays: false,
    meetings: false,
    // 첫 탭이 곧 출석 판이다 — 클럽에는 일정 · 회고가 없다
    crewTabs: { first: '출석', rest: ['notice'] },
    monthlyCohort: true,
    lead: '캡틴',
  },
};

export function kindOf(study: Pick<Study, 'program' | 'kind'>): StudyKind {
  return study.program?.kind ?? study.kind ?? 'study';
}

export function kindRules(study: Pick<Study, 'program' | 'kind'>): KindRules {
  return KIND_RULES[kindOf(study)];
}
