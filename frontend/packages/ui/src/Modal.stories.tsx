import type { StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';

const meta = {
  title: 'UI/Modal',
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: { story: { height: '500px' } },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

function ModalDemo({ size }: { size?: 'md' | 'lg' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>모달 열기</Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title='스터디 신청'
        description='아래 내용을 확인하고 신청을 완료해 주세요.'
        size={size}
        footer={
          <>
            <Button variant='secondary' onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button onClick={() => setOpen(false)}>신청 완료</Button>
          </>
        }
      >
        <div className='flex flex-col gap-4 type-body-sm text-neutral-700'>
          <p>스터디명: 알고리즘 마스터 클래스</p>
          <p>일정: 매주 화요일 20:00</p>
          <p>정원: 8/10명</p>
        </div>
      </Modal>
    </>
  );
}

export const Default: Story = {
  render: () => <ModalDemo />,
};

export const Large: Story = {
  render: () => <ModalDemo size='lg' />,
};

function NoFooterDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>푸터 없는 모달</Button>
      <Modal open={open} onClose={() => setOpen(false)} title='안내' description='확인 후 닫아 주세요.'>
        <p className='type-body-sm text-neutral-700'>Esc 키 또는 오버레이 클릭으로 닫을 수 있습니다.</p>
      </Modal>
    </>
  );
}

export const NoFooter: Story = {
  render: () => <NoFooterDemo />,
};

/** 처리 중 — 닫기(X)가 잠기고 Esc 로 닫히지 않는다. 누른 버튼이 잠기면 포커스는 창 제목으로 옮겨 가고 Tab 도 창에 머문다. 결과가 오면 `busy` 를 내린다 */
function BusyDemo() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>처리 중 모달</Button>
      <Modal
        open={open}
        busy={busy}
        onClose={() => setOpen(false)}
        title='반 편성안 적용'
        footer={
          <Button
            loading={busy}
            onClick={() => {
              setBusy(true);
              window.setTimeout(() => {
                setBusy(false);
                setOpen(false);
              }, 1500);
            }}
          >
            {busy ? '적용하는 중…' : '적용'}
          </Button>
        }
      >
        <p className='type-body-sm text-neutral-700'>
          적용을 누르면 1.5초 동안 닫기가 잠깁니다. 그동안 Tab 을 눌러도 포커스가 창 밖으로 나가지 않습니다.
        </p>
      </Modal>
    </>
  );
}

export const Busy: Story = {
  render: () => <BusyDemo />,
};
