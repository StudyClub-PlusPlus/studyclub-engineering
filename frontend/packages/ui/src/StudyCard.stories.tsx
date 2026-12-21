import type { Meta, StoryObj } from '@storybook/react-vite';
import { CalendarClock, Globe, Rocket } from 'lucide-react';

import { StudyCard } from './StudyCard';

const meta = {
  title: 'UI/StudyCard',
  component: StudyCard,
  tags: ['autodocs'],
  args: {
    href: '#',
    category: '소프트웨어 개발',
    badge: { label: '모집중 D-5', dotClassName: 'bg-recruiting-dot' },
    title: 'React 딥다이브 스터디 — 리액트 내부 원리와 최적화',
    summary: '리액트 19의 신규 기능과 Fiber 아키텍처, 렌더링 최적화를 깊이 있게 학습합니다.',
    details: [
      { icon: CalendarClock, label: '매주 목 20:00 · 8주 과정' },
      { icon: Globe, label: '한국 시간 (KST)' },
      { icon: Rocket, label: '시작 예정일 11/03' },
    ],
  },
  argTypes: {
    category: {
      control: 'select',
      options: [
        'AI · ML',
        '알고리즘',
        '데이터',
        '소프트웨어 개발',
        '커리어',
        '북클럽',
        '어학',
        '라이프스타일',
        '기획 · PM',
        '비즈니스',
        '기타',
      ],
    },
    title: { control: 'text' },
  },
  decorators: [
    (Story) => (
      <div className='max-w-sm'>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StudyCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** 좁은 카드에서 날짜 줄은 자르지 않고 줄을 바꾼다 */
export const NarrowDates: Story = {
  args: { details: [{ icon: Rocket, label: '킥오프\u00a012/28\u00a0· 시작\u00a001/04', wrap: true }] },
  decorators: [
    (Story) => (
      <div className='w-40'>
        <Story />
      </div>
    ),
  ],
};

/** 30자 제목은 PC에서 2줄까지 보이고, 모바일에서는 1줄에서 말줄임된다. 썸네일과 겹치지 않는다 */
export const LongTitle: Story = {
  args: { title: '타입스크립트로 배우는 Next.js 완전 정복 기초부터 최신' },
};

/** 업로드한 가로 사진도 가운데를 정사각형으로 잘라 같은 틀에 채운다 */
export const UploadedWideImage: Story = {
  args: {
    image:
      "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360'><rect width='640' height='360' fill='%23fcd34d'/><circle cx='320' cy='180' r='110' fill='%23f97316'/></svg>",
  },
};

export const ClosingSoon: Story = {
  args: { category: 'AI · ML', badge: { label: '마감임박 D-1', dotClassName: 'bg-closingsoon-dot' } },
};

export const InProgress: Story = {
  args: { category: '북클럽', badge: { label: '진행중', dotClassName: 'bg-inprogress-dot' } },
};

export const Closed: Story = {
  args: { category: '어학', badge: { label: '모집 마감', dotClassName: 'bg-closed-dot' } },
};
