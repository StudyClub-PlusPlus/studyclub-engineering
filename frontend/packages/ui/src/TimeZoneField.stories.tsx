import { useState, type ComponentProps } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { TimeZoneField } from './TimeZoneField';

function Example(props: ComponentProps<typeof TimeZoneField>) {
  const [zone, setZone] = useState(props.value);
  return <TimeZoneField {...props} value={zone} onChange={setZone} />;
}

const meta = {
  title: 'UI/TimeZoneField',
  component: TimeZoneField,
  args: { value: 'Asia/Seoul', locale: 'ko', onChange: () => {} },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof TimeZoneField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Worldwide: Story = {};
export const MemberRegions: Story = {
  args: { allowedZones: ['Asia/Seoul', 'America/Toronto'], allowWorldwide: true },
};
