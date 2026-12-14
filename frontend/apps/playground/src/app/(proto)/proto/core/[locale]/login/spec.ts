import type { ScreenSpec } from '@/proto/annotate';

export const SPEC: ScreenSpec = {
  prd: 'crew-google-login-onboarding',
  scope: 'login',
  screen: '소셜 로그인',
  notes: [
    '미리보기에서는 실제 소셜 인증이나 회원 생성을 하지 않는다.',
    '상단에서 신규·가입 미완료·기존 회원 보충 입력·기존 회원·인증 취소·실패 상태를 선택한다.',
  ],
  entries: [
    {
      n: '1',
      title: '로그인 안내',
      display: ['서비스명과 로그인 목적'],
      policy: ['한국어·영어 UI. 실서비스는 소셜 로그인(Google·Apple)을 지원하며, 미리보기에서는 Google 버튼으로 흐름을 확인한다'],
    },
    {
      n: '2',
      title: '소셜 로그인',
      display: ['로그인 버튼(Google·Apple, 미리보기는 Google 예시). 이 화면의 주액션이다'],
      behavior: ['처리 중 버튼 잠금. 신규·가입 미완료는 온보딩, 기존 회원은 필수 프로필이 비어 있으면 보충 입력으로 이동한다. 기존 행사 내역·입장·취소 및 내 스터디룸 일정 조회 등 예외 경로는 바로 연다. 모두 완료한 회원은 원래 화면 또는 홈으로 이동한다'],
      data: [
        '실서비스 POST /auth/social-login. account.onboardingCompletedAt과 이름·직군·국가·도시 입력 여부로 분기한다. suggestedNickname은 신규 가입 시 닉네임 제안값으로 사용한다',
      ],
    },
    {
      n: '3',
      title: '인증 실패',
      when: '취소 또는 실패 예시',
      display: ['오류와 다시 시도 안내'],
      behavior: ['다시 누르면 로그인 흐름 재개'],
    },
  ],
};
