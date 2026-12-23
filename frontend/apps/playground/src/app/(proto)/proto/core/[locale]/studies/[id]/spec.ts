import type { ScreenSpec } from '@/proto/annotate';
import { APPLY_COMPLETE_SPEC, APPLY_SPEC, DISCORD_GATE_SPEC } from '@/proto/specs/study-apply';

/**
 * 스터디 상세 — Story 별 번호 명세.
 *
 * 한 지면에 Story 가 둘 산다 — 상세를 보는 것과 신청 폼을 제출하는 것. **번호는 Story 마다 1 부터
 * 다시 매긴다.** 요소에는 `data-anno="<scope>:<n>"` 으로 단다.
 *
 * Story ID 는 `stories.md` 발번 대장에서 실제로 발급받기 전에는 적지 않는다.
 */

/** 스터디 상세보기 — 신청 버튼을 누르기 전, 상세 페이지 자체. */
export const VIEW_SPEC: ScreenSpec = {
  screen: '스터디 상세',
  notes: [
    '시간대 공통 규칙: 01-planning/stories/timezone-expansion/PRD.md.','진행 일정은 운영자가 직접 입력한 문구를 그대로 표시한다. 회원 시간대로 자동 변환하지 않는다', '진행 시간대는 일정 문구와 별개로 표시한다', '모집 마감 일시는 회원 시간대로 변환하고 약칭을 붙인다. 현재 시각이 저장된 UTC 마감 이상이면 D-day와 관계없이 마감이다'],
  chip: '스터디 상세보기',
  scope: 'view',
  entries: [
    {
      n: '1',
      title: '모집 마감 배지',
      display: ['버튼이 아니라 "모집 마감" 고정 문구만 있는 pill'],
      policy: [
        'recruitState() 가 closed 일 때: 스터디 상태가 recruiting 이 아니거나, 모집 마감일이 지났거나, 운영자가 모집을 닫았을 때',
      ],
      when: '모집 상태가 마감일 때',
    },
    {
      n: '2',
      title: '신청하기 버튼',
      display: [
        '모집 상태 문구가 라벨인 pill 버튼',
        '이미 신청한 스터디면 라벨이 「신청 완료」이고 누를 수 없다',
        '클럽 기수: 같은 클럽의 진행 중인 기수에 참여 중이면(참여 중단 아님 · 캡틴이 빼지 않음) 다음 기수로 이어지므로 「신청 완료」이고 누를 수 없다 (POL-0012)',
      ],
      behavior: [
        '누르면 로그인 여부를 확인한다',
        '로그인하지 않았으면 로그인 화면으로 이동한다. 선택한 스터디와 신청 흐름을 유지한다',
        '가입 미완료 회원은 온보딩을 거친다. 디스코드 연결에 성공하면 신청 폼을 열고, 나중에 연결하면 해당 상세로 돌아간다',
        '로그인했으면 디스코드 연동 여부를 확인한다',
        '연동되어 있으면 신청 폼이 열린다',
        '연동되어 있지 않으면 디스코드 연동 안내 팝업이 열린다',
        '이미 신청한 스터디면 폼이 열리지 않는다',
      ],
      policy: [
        '모집 마감일은 필수다. 상시 모집은 없다. 마감일이 지나면 이 버튼 대신 「모집 마감」이 선다',
        '제출한 신청서는 수정할 수 없다',
      ],
      when: '모집 상태가 모집중일 때',
    },
    {
      n: '3',
      title: '참여 인원 · 모집 마감',
      display: ['「참여 현재/정원명」 뒤에 「· 날짜까지 모집」. 정원이 없으면 「참여 N명 · 정원 제한 없음」'],
      policy: ['목록 카드와 같은 값이다', '모집 정원은 모집 회차 단위다'],
      data: ['study.recruitment.capacity · deadline', '신청 명부의 참여자 수'],
    },
    {
      n: '4',
      title: '참여 신청 안내',
      display: ['한 줄 안내: 종류에 따라 문구가 다르다'],
      policy: [
        '**클럽**: 같은 프로그램의 새 기수 공고에서 이전 기수 참여자의 참여가 자동 유지된다. 다시 신청하지 않는다',
        '**스터디**: 참여 신청이 필요하다',
        '상시 모집은 없다. 이어지는 참여는 클럽의 기수 이월로 표현한다',
        '자동 유지가 실제로 어떻게 동작하는지(이월 명단 표시 등)는 이 프로토에서 보여주지 않는다',
      ],
      data: ['study.kind (club / study)'],
    },
    {
      n: '5',
      title: '담당 캡틴',
      display: ['「담당 캡틴」 · 닉네임'],
      policy: [
        '그 기수의 담당 캡틴(STUDY.OWNER_CAPTAIN_ID) 한 명만 보인다',
        '닉네임만 공개한다. 사진 · 실명 · 직군 · 지역은 보이지 않는다 (2026-12-23 결정)',
      ],
      data: ['study.host → 실서비스는 상세 응답의 ownerCaptain { nickname }'],
      when: '담당 캡틴이 있을 때. 없으면 이 자리를 비운다',
    },
    {
      n: '6',
      title: '조회 수',
      display: ['「조회 N명」: 통틀어 본 사람 수'],
      policy: [
        '로그인하지 않은 사람을 포함해 누구에게나 보인다. 0 도 보인다',
        '같은 사람은 하루 1회 기록한다. 화면 값은 전체 기간의 중복 없는 사람 수이고 다른 날 다시 와도 늘지 않는다',
        '캡틴의 조회는 기록하지도 세지도 않는다',
        '프로토의 값은 예시다. 방문해도 늘지 않는다',
      ],
      data: ['TODO(api): viewCount'],
    },
    {
      n: '7',
      title: '스터디 소개',
      display: ['상세 소개 마크다운. 본문 색은 기본 글자색'],
      behavior: ['링크를 누르면 새 탭으로 연다'],
      policy: [
        '[글](주소) 와 주소만 적은 http(s) URL 을 링크로 만든다. 그 밖의 스킴은 글자로만 보인다',
        '문장 끝 부호와 주소에 붙여 쓴 한글은 링크에 넣지 않는다',
      ],
      data: ['study.description'],
      when: '상세 소개가 있을 때',
    },
    {
      n: '8',
      title: '진행 시간대',
      display: ['「한국 미국 동시 진행」 · 「한국 단독 진행」 · 「미국 단독 진행」 · 「미정」'],
      policy: [
        '동시(all) 이거나 한국 · 미국 지역이 함께 있으면 동시 진행',
        '한 나라 지역만 있으면 단독 진행',
        '그 밖의 나라가 저장된 옛 데이터는 지역 이름을 그대로 보인다',
        '목록 카드 · 신청 폼도 같은 문구. 목록 카드는 미정이면 적지 않는다',
      ],
      data: ['study.recruitmentTimeZones'],
    },
  ],
};

export { APPLY_COMPLETE_SPEC, APPLY_SPEC, DISCORD_GATE_SPEC };

export const SPECS = [VIEW_SPEC, APPLY_SPEC, DISCORD_GATE_SPEC, APPLY_COMPLETE_SPEC];
