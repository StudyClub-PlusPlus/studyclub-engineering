import type { Meta, StoryObj } from '@storybook/react-vite';

import { TableCard } from './TableCard';

const meta = {
  title: 'UI/TableCard',
  component: TableCard,
  tags: ['autodocs'],
  args: { children: null },
} satisfies Meta<typeof TableCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const COLUMNS = ['닉네임', '반', '역할', '참여 가능 요일', '시간대', '디스코드 닉네임'];

function Rows({ count }: { count: number }) {
  return (
    <>
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th key={c} className='whitespace-nowrap'>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: count }, (_, i) => (
          <tr key={i}>
            <td className='whitespace-nowrap font-semibold'>크루{i + 1}</td>
            <td className='whitespace-nowrap'>{i % 2 ? 'B반' : 'A반'}</td>
            <td className='whitespace-nowrap'>{i === 0 ? '네비게이터' : '크루'}</td>
            <td className='whitespace-nowrap'>월 · 수 · 금</td>
            <td className='whitespace-nowrap'>한국 · 서울</td>
            <td className='whitespace-nowrap'>크루{i + 1}/BE/서울</td>
          </tr>
        ))}
      </tbody>
    </>
  );
}

/** 칸이 다 들어가면 그늘이 없다. */
export const Default: Story = {
  render: () => (
    <TableCard>
      <Rows count={4} />
    </TableCard>
  ),
};

/** 좁은 자리 — 오른쪽 끝에 그늘. 밀면 왼쪽에도 생기고, 끝에 닿으면 그 쪽은 사라진다. */
export const Overflowing: Story = {
  render: () => (
    <div className='max-w-md'>
      <TableCard tableClassName='min-w-[48rem]'>
        <Rows count={4} />
      </TableCard>
    </div>
  ),
};

/** 긴 명단 — 높이를 화면에 맞추고 칸 제목 줄이 위에 붙는다. */
export const FitScreen: Story = {
  render: () => (
    <div className='max-w-md'>
      <TableCard fitScreen tableClassName='min-w-[48rem]'>
        <Rows count={60} />
      </TableCard>
    </div>
  ),
};

/** 첫 칸을 붙인다 — 가로로 밀어도 닉네임이 왼쪽에 남는다. 붙은 칸 오른쪽에 선, 왼쪽 그늘은 없다. */
export const StickyFirstColumn: Story = {
  render: () => (
    <div className='max-w-md'>
      <TableCard stickyFirstColumn tableClassName='min-w-[48rem]'>
        <Rows count={4} />
      </TableCard>
    </div>
  ),
};
