import { Button, Modal } from '@studyclub/ui';

/** 반 · 역할을 고친 채 나가려 할 때 — 다른 탭의 나가기 확인 창(StudyConsole)과 같은 제목 · 버튼 */
export function DiscardGroupChangesDialog({
  open,
  onClose,
  onConfirm,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title='저장하지 않은 변경이 있습니다'
      footer={
        <>
          <Button variant='secondary' disabled={busy} onClick={onConfirm}>
            저장하지 않고 나가기
          </Button>
          <Button onClick={onClose}>이 화면에 머물기</Button>
        </>
      }
    >
      <p className='type-body-sm text-fg-secondary'>
        저장을 누르지 않으면 고친 반 · 역할이 사라집니다. 나가기 전에 저장하세요.
      </p>
    </Modal>
  );
}
