import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { MonthStepper } from './MonthStepper';

const MONTHS = ['2026-10', '2026-11', '2026-12'];

const meta = {
  title: 'UI/MonthStepper',
  component: MonthStepper,
  tags: ['autodocs'],
  args: { months: MONTHS, value: '2026-12', onChange: () => {} },
} satisfies Meta<typeof MonthStepper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 화살표로 오간다. 처음과 끝 달에서는 그쪽 화살표가 닫힌다. */
export const Default: Story = {
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <MonthStepper {...args} value={value} onChange={setValue} />;
  },
};

/** 참여한 달만 — 11월을 건너뛴다. */
export const SkipsMonths: Story = {
  args: { months: ['2026-09', '2026-12'], value: '2026-12' },
  render: (args) => {
    const [value, setValue] = useState(args.value);
    return <MonthStepper {...args} value={value} onChange={setValue} />;
  },
};

/** 저장 안 한 고침이 있으면 두 화살표가 닫힌다. */
export const Locked: Story = { args: { value: '2026-11', locked: true } };
