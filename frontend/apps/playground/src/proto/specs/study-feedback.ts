import type { ScreenSpec } from '@/proto/annotate/types';

export const STUDY_FEEDBACK_SPEC: ScreenSpec = {
  screen: '스터디 개선 의견',
  chip: '개선 의견',
  scope: 'study-feedback',
  entries: [
    {
      n: '1',
      title: '개선 의견 남기기',
      display: ['내 스터디룸과 하위 탭에서는 제목 오른쪽에 표시한다. 찜한 스터디에서는 제목 줄의 내 스터디룸 버튼 옆에 둔다. 모집 목록·상세에서는 검색 또는 탐색 줄에 둔다.'],
      behavior: [
        '현재 화면에서 「개선 의견 남기기」 창을 열고 개선 의견을 미리 선택한다. 유형을 바꿀 수 있다. 제목과 본문은 빈칸으로 시작하고 커서는 본문에 놓인다.',
        '전송하면 창을 닫고 원래 화면에 머문다. 접수 내용은 내 문의에서 확인한다.',
      ],
    },
  ],
};
