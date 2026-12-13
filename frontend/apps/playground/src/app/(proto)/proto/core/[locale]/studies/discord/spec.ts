import { DISCORD_NICKNAME_NOTICE } from '@core/lib/i18n';

import type { ScreenSpec } from '@/proto/annotate';

export const SPEC: ScreenSpec = {
  prd: 'crew-submit-application',
  screen: '스터디 신청',
  chip: '디스코드 연동',
  scope: 'discord',
  notes: [
    '상세의 신청하기를 누르면 로그인 여부, 그다음 디스코드 연동 여부를 본다 — 이 팝업은 로그인한 뒤에만 뜬다',
    '이미 연동돼 있으면 이 팝업을 건너뛰고 신청 폼이 열린다',
    '미리보기에서는 실제 계정 연결 없이 성공·실패·인증 취소 상태를 확인한다',
    '마이페이지에서 연결을 해제하면 이 게이트를 다시 볼 수 있다',
  ],
  entries: [
    {
      n: '1',
      title: '연동 필수 안내',
      display: [
        '"스터디 신청 전 디스코드 연동은 필수입니다."',
        '스터디가 디스코드에서 진행된다는 설명',
        DISCORD_NICKNAME_NOTICE.ko,
      ],
      policy: ['연동이 끝나기 전에는 신청 폼을 열지 않는다'],
      when: '디스코드가 연동되지 않은 채로 신청하기를 눌렀을 때',
    },
    {
      n: '2',
      title: '디스코드 연동하기 버튼',
      behavior: ['연결 성공 후 선택했던 스터디의 신청 폼을 연다', '실패·인증 취소 시 안내를 표시하고 재시도할 수 있다'],
      data: ['setDiscord() — 프로토는 고정 핸들 jiwon_dev'],
      when: '디스코드 연동 팝업이 열려 있을 때',
    },
    {
      n: '3',
      title: '취소 버튼',
      behavior: ['누르면 연동하지 않고 팝업을 닫는다. 신청 폼은 열리지 않는다'],
      when: '디스코드 연동 팝업이 열려 있을 때',
    },
    {
      n: '4', title: '연결 실패·취소 안내', when: '연결 실패 또는 인증 취소 시',
      display: ['디스코드에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', '디스코드 연결을 취소했어요. 다시 연결할 수 있어요.'],
      policy: ['연결 상태를 유지하고 신청 폼을 열지 않는다'],
    },
  ],
};
