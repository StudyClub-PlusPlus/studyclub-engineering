import type { ScreenSpec } from '@/proto/annotate';

export const REUSE_SPEC: ScreenSpec = {
  prd: 'captain-reuse-ended-study',
  chip: '스터디 복제',
  scope: 'reuse',
  screen: '스터디 상세 및 등록 창',
  entries: [
    { n: '1', title: '스터디 복제', when: '캡틴 · 일반 스터디 · ENDED 또는 CLOSED', behavior: ['원본이 선택된 새 프로그램 등록 창을 연다. 클럽은 다음 기수 만들기를 사용한다.'] },
    { n: '2', title: '지난 스터디 불러오기', when: '스터디 등록 › 새 프로그램 › 스터디', behavior: ['등록 창 맨 위, 종류 바로 아래에 라벨 「지난 스터디 불러오기」 선택 칸으로 둔다 (2026-12-12). 칸을 채운 뒤에 불러오면 쓴 것을 덮어쓰므로 먼저 고르게 한다.', '종료된 원본을 제목과 ID로 선택한다. 제목·한 줄 소개·상세 설명·카테고리·썸네일과 신청 질문을 가져온다. 썸네일은 원본을 기본으로 채우고 복제본에서 교체·제거할 수 있다.'] },
    { n: '3', title: '등록', behavior: ['마감일은 필수이며 미래 시각으로 정한다. 성공하면 창을 닫고 「등록되었습니다」 토스트를 표시한 뒤 새 스터디 상세의 신청 폼 탭(`?tab=form`)으로 이동한다. 등록 직후는 미공개다. X·Esc로 닫으면 생성하지 않는다.'] },
  ],
};
