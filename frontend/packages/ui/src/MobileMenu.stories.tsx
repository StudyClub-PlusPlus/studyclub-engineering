import type { Meta, StoryObj } from '@storybook/react-vite';

import { MobileMenu } from './MobileMenu';

const items = [
  { href: '#studies', label: '스터디', active: true },
  { href: '#events', label: '행사' },
  { href: '#guide', label: '가이드' },
  { href: '#notices', label: '공지' },
  { href: 'https://example.com', label: '멘토링', external: true },
];

const meta = {
  title: 'UI/MobileMenu',
  component: MobileMenu,
  tags: ['autodocs'],
  args: { items },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof MobileMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 닫힌 상태 — 햄버거 단추 하나. md 이상 폭에서는 숨는다. */
export const Default: Story = {};

/** 목록 아래 덧붙이는 칸 — 언어 전환 · 디스코드 합류처럼 좁은 헤더에서 빠진 것을 둔다. */
export const WithFooter: Story = {
  args: { footer: <a href='#join'>디스코드 합류</a> },
};
