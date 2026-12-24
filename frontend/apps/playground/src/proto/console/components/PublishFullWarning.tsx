/**
 * 공개하면 바로 모집 마감되는 스터디의 확인 창 경고 — 목록과 상세의 공개 확인 창이 같이 쓴다. 공개는 막지 않는다.
 *
 * TODO(api): 판정은 서버 값(`closesOnPublish`)을 그린다. 프로토에는 응답이 없어 인원으로 가른다.
 */
export function PublishFullWarning({ count, capacity }: { count: number; capacity?: number }) {
  if (!capacity || count < capacity) return null;
  return (
    <p data-anno='publish:4-1' role='alert' className='mt-3 rounded-control bg-warning-bg p-3 type-body-sm text-warning-fg'>
      정원이 이미 찼습니다. 공개하면 바로 모집 마감됩니다.
    </p>
  );
}
