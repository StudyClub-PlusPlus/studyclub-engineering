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
} satisfies Meta<typeof MarkdownEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { render: () => <Demo initial={'## 목표\n- 매주 **한 편** 읽기'} /> };
export const Empty: Story = { render: () => <Demo /> };
export const Disabled: Story = { render: () => <Demo initial='수정할 수 없는 글' disabled /> };
