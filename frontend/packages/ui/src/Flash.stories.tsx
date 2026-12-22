import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from './Button';
import { Flash } from './Flash';

const meta = {
  title: 'UI/Flash',
  component: Flash,
  tags: ['autodocs'],
  args: { flashKey: null },
} satisfies Meta<typeof Flash>;

export default meta;
type Story = StoryObj<typeof meta>;

function Replay({ block }: { block?: boolean }) {
  const [count, setCount] = useState(0);
  return (
    <div className='flex flex-col items-start gap-3'>
      <Flash as={block ? 'div' : 'span'} flashKey={count || null} className={block ? 'card p-4' : undefined}>
        2026-12-05 19:00 KST
      </Flash>
      <Button size='sm' variant='secondary' onClick={() => setCount((n) => n + 1)}>
        다시 빛내기
      </Button>
    </div>
  );
}

export const Inline: Story = { render: () => <Replay /> };
export const Block: Story = { render: () => <Replay block /> };
export const Idle: Story = { args: { flashKey: null, children: '2026-12-05 19:00 KST' } };
