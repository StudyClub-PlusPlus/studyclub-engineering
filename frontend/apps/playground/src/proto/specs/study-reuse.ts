import type { ScreenSpec } from '@/proto/annotate';

export const REUSE_SPEC: ScreenSpec = {
  prd: 'captain-reuse-ended-study',
  chip: '스터디 복제',
  scope: 'reuse',
  screen: '스터디 상세 및 등록 창',
  entries: [
    { n: '1', title: '스터디 복제', when: '캡틴 · 일반 스터디 · ENDED 또는 CLOSED', behavior: ['원본이 선택된 새 프로그램 등록 창을 연다. 클럽은 다음 기수 만들기를 사용한다.'] },
    { n: '2', title: '종료 스터디 재활용', when: '스터디 등록 › 새 프로그램 › 스터디', display: ['종료된 원본을 제목·한 줄 소개로 찾는 검색 칸'], behavior: ['검색어를 넣고 Enter 를 누르거나 칸 밖을 누르면 찾는다. 검색어가 비어 있으면 찾지 않는다.', '검색어가 직전 검색과 같으면 칸 밖을 눌러도 다시 찾지 않는다.'], policy: ['원본은 일반 스터디 중 지금 상태가 ENDED·CLOSED 인 것이다.', '결과는 최대 20건이다. 제목이 검색어와 같은 스터디를 먼저 두고, 나머지는 스터디 ID 내림차순이다.'], data: ['GET /api/admin/studies/copy-sources?keyword=&limit=20 — items[].studyId·title, total'] },
    { n: '2-1', title: '검색 결과', when: '검색 결과가 있거나 원본을 가져왔을 때', display: ['제목과 스터디 ID', '가져온 원본에는 「가져온 원본」'], behavior: ['줄을 누르거나, 방향키로 옮긴 뒤 Enter 를 치면 원본을 가져온다. 방향키는 표시만 옮긴다.', '가져오면 제목·한 줄 소개·상세 설명·카테고리·썸네일과 신청 질문을 채운다. 썸네일은 원본을 기본으로 채우고 복제본에서 교체·제거할 수 있다.', '입력한 내용이 있으면 덮어쓰기 확인을 거친다.'], policy: ['가져온 원본은 검색 결과에 없어도 목록 맨 위에 남는다.'], data: ['GET /api/admin/studies/{studyId} — 고른 원본의 내용'] },
    { n: '2-2', title: '선택 해제', when: '원본을 가져왔을 때', behavior: ['가져온 원본을 풀고 폼을 비운다. 입력한 내용이 있으면 덮어쓰기 확인을 거친다.'] },
    { n: '3', title: '등록', behavior: ['마감일은 필수이며 미래 시각으로 정한다. 성공하면 창을 닫고 「등록되었습니다」 토스트를 표시한 뒤 새 ID의 상세로 이동한다. X·Esc로 닫으면 생성하지 않는다.'] },
  ],
};
