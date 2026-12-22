/** 프로토 예시 값. TODO(api): GET /api/studies/{id} 응답의 viewCount */
export function mockViewCount(studyId: number): number {
  return 40 + ((studyId * 37) % 200);
}
