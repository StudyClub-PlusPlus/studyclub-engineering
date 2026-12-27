import type { ScreenSpec } from '@/proto/annotate';

/** 회차 상세 (ST-052) 1차: 목표(회차 제목) · 출석. 2차 항목은 자리와 이동만 둔다. */
export const SPEC: ScreenSpec = {
  screen: '회차 상세',
  story: 'ST-052',
  prd: 'navigator-lead-meeting',
  chip: '회차 상세',
  scope: 'lead',
  notes: [
    '클럽(날마다 회차)은 대상이 아니다',
    '프로토는 서버를 부르지 않아 목표와 출석이 브라우저(localStorage)에만 남는다. 분반은 내 반 하나다',
  ],
  entries: [
    {
      n: '1',
      title: '회차 머리',
      display: ['스터디 이름 · 반 이름 · 회차 번호(킥오프) · 내 시간대의 일시', '네비게이터·캡틴이면 역할 표시'],
      behavior: ['위의 「일정」을 누르면 그 스터디의 일정 탭으로 간다'],
      data: ['GET /api/studies/{studyId}/meetings 의 회차 · studyGroup · me'],
    },
    {
      n: '2',
      title: '이번 회차 목표',
      display: ['그 회차의 목표. 없으면 「목표 없음」', '50자까지 잘리지 않고 여러 줄로 모두 보인다'],
      behavior: [
        '네비게이터·담당 캡틴은 시작 전 회차에서 고치고 「저장」한다. 입력 안내 「예: 3장 읽고 발표」',
        '50자를 넘으면 「목표는 50자까지 쓸 수 있습니다.」를 보이고 저장을 잠근다',
      ],
      policy: [
        '목표는 새 항목이 아니라 회차 제목이다. 일정 표의 「제목」과 같은 값이라 어느 쪽에서 고쳐도 함께 바뀐다',
        '크루 · 시작한 회차 · 끝난 스터디 · 킥오프는 보기만 한다',
      ],
      data: ['STUDY_MEETING.TITLE VARCHAR(50)', '저장: PUT /api/studies/{studyId}/meetings/{meetingId}'],
    },
    {
      n: '3',
      title: '반 출석',
      when: '네비게이터 · 담당 캡틴',
      display: ['체크한 인원/대상 인원', '반 참여자 이름과 그 회차 출석 상태(출석 · 지각 · 결석 · 휴가 · 미체크)'],
      behavior: ['상태를 고르고 「저장」하면 함께 반영된다', '저장하지 않고 화면 안 링크를 누르면 한 번 묻는다'],
      policy: [
        '모임 중이나 직후에 네비게이터가 반 전체를 체크한다. 디스코드 출석 체크는 그대로 두고 같은 기록을 보인다',
        '이 회차 시작 전에 참여를 중단한 사람은 대상에서 뺀다',
        '참여 중단 처리는 출석 탭에서 한다',
      ],
      data: ['GET · POST /api/me/studies/{studyId}/attendances', 'STUDY_ATTENDANCE.STATUS'],
    },
    {
      n: '3-1',
      title: '남은 인원 출석',
      when: '네비게이터 · 담당 캡틴',
      behavior: ['미체크인 사람만 「출석」으로 채운다. 저장해야 반영된다'],
    },
    {
      n: '3-2',
      title: '참여자 줄',
      when: '네비게이터 · 담당 캡틴',
      display: ['이름과 출석 상태'],
    },
    {
      n: '4',
      title: '2차 항목',
      display: ['공지(네비게이터 · 캡틴만) · 발표자 · 발표 자료 · 회고의 자리'],
      behavior: [
        '공지 · 발표자 · 회고는 「보기」를 누르면 지금 있는 화면으로 간다. 회고는 이 회차를 고른 채로 연다',
        '발표 자료는 화면이 없어 「준비 중」',
      ],
      policy: ['1차는 자리와 이동만 둔다. 상세 동작은 2차에서 정한다', '크루 화면에는 입력 칸이 없다'],
    },
    {
      n: '5',
      title: '내 출석',
      when: '크루',
      display: ['이 회차의 내 출석 상태. 기록이 없으면 「미체크」'],
      behavior: ['「출석부 보기」를 누르면 출석 탭으로 간다'],
      data: ['GET /api/me/studies/{studyId}/attendances 의 내 줄'],
    },
    {
      n: '6',
      title: '내 스터디 카드의 다음 회차',
      when: '내 스터디 목록, 다음 회차가 있는 스터디 카드(클럽 제외)',
      display: ['다음 회차 번호 · 일시'],
      behavior: ['누르면 그 회차 상세로 간다. 카드의 다른 곳은 지금처럼 일정 탭으로 간다'],
    },
    {
      n: '7',
      title: '일정 탭의 회차 번호',
      when: '스터디 일정 탭, 내 반',
      display: ['회차 번호(킥오프)'],
      behavior: ['누르면 그 회차 상세로 간다. 지난 회차도 같다'],
    },
  ],
};
