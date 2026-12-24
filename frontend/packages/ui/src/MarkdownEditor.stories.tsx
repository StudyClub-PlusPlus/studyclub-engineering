import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { MarkdownEditor } from './MarkdownEditor';

function Demo({ initial = '', disabled }: { initial?: string; disabled?: boolean }) {
  const [value, setValue] = useState(initial);
  return <MarkdownEditor label='상세 설명' value={value} onChange={setValue} disabled={disabled} />;
}

const meta = {
  title: 'UI/MarkdownEditor',
  component: MarkdownEditor,
  tags: ['autodocs'],
  args: { label: '상세 설명', value: '', onChange: () => {} },
  decorators: [
    (Story) => (
      <div className='w-[480px]'>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MarkdownEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: '빈 칸', render: () => <Demo /> };

export const Filled: Story = {
  name: '내용 있음',
  render: () => <Demo initial={'## 목표\n**매일** 참여해요.\n\n- 인증\n- 회고'} />,
};

export const Disabled: Story = { name: '비활성', render: () => <Demo initial='## 목표' disabled /> };
