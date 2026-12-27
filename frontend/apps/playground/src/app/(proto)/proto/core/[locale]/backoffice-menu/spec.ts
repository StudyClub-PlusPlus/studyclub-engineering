import type { ScreenSpec } from '@/proto/annotate';

export const SPEC: ScreenSpec = {
  prd: 'captain-open-backoffice',
  story: 'ST-058',
  chip: '백오피스 바로가기',
  scope: 'backoffice',
  screen: '사용자 사이트 헤더 · 프로필 메뉴',
  entries: [
    {
      n: '1',
      title: '백오피스',
      when: '캡틴 · 프로필 메뉴를 열었을 때',
      display: ['백오피스로 가는 항목. 새 탭으로 열린다는 표시'],
      behavior: [
        '누르면 백오피스 첫 화면을 새 탭으로 열고 프로필 메뉴를 닫는다. 보던 화면은 그대로 둔다.',
        '휴대폰에서도 같은 프로필 메뉴 안에 있다.',
      ],
      policy: [
        '로그인할 때 저장한 계정 권한이 캡틴(ADMIN)일 때만 보인다. 그 밖에는 항목이 없다.',
        '메뉴를 열 때 권한을 다시 조회하지 않는다. 로그인한 뒤 캡틴이 된 사람은 다시 로그인해야 보인다.',
        '온보딩을 마치지 않은 계정은 프로필 메뉴가 없어 이 항목도 없다.',
        '접근 확인은 백오피스가 한다. 항목이 보인다고 접근이 허용되는 것은 아니다.',
      ],
      data: [
        '세션 계정의 role (로그인 응답 account.role)',
        '백오피스 주소 NEXT_PUBLIC_BACKOFFICE_URL (프로토는 /proto/console)',
      ],
    },
  ],
};
