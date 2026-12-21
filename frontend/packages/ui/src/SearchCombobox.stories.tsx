import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from './Button';
import { SearchCombobox } from './SearchCombobox';
import type { SearchComboboxOption, SearchComboboxProps } from './SearchCombobox';

const TITLES = ['리액트', '리액트 기초', '실전 리액트 프로젝트', '알고리즘 특강', '독일어', '영어 회화', '데이터 분석'];
const ALL: SearchComboboxOption[] = TITLES.map((title, i) => ({ value: String(40 - i), label: `${title} · #${40 - i}` }));

/** 0.4초 뒤 결과를 주는 서버 흉내. 「실패」를 치면 실패한다. */
function Searching({ help, disabled }: Pick<SearchComboboxProps, 'help' | 'disabled'>) {
  const [options, setOptions] = useState<SearchComboboxOption[]>([]);
  const [status, setStatus] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [last, setLast] = useState('');
  const search = (keyword: string) => {
    setLast(keyword);
    setFailed(false);
    if (!keyword) {
      setOptions([]);
      setStatus(undefined);
      return;
    }
    setStatus('검색 중');
    setTimeout(() => {
      if (keyword === '실패') {
        setOptions([]);
        setStatus('검색하지 못했습니다.');
        setFailed(true);
        return;
      }
      const found = ALL.filter((o) => o.label.includes(keyword));
      setOptions(found);
      setStatus(found.length ? undefined : '검색 결과가 없습니다.');
    }, 400);
  };
  return (
    <div style={{ width: 360, minHeight: 360 }}>
      <SearchCombobox
        label='종료 스터디 재활용'
        placeholder='제목 · 한 줄 소개 검색'
        size='sm'
        options={options}
        status={status}
        footer={
          failed ? (
            <Button variant='tertiary' size='sm' onClick={() => search(last)}>
              다시 검색
            </Button>
          ) : undefined
        }
        onSearch={search}
        onPick={setPicked}
        help={help}
        disabled={disabled}
      />
      {picked && <p style={{ marginTop: 8, fontSize: 13 }}>고른 값: {picked}</p>}
    </div>
  );
}

const meta = {
  title: 'UI/SearchCombobox',
  component: SearchCombobox,
  tags: ['autodocs'],
  args: { label: '종료 스터디 재활용', options: [], onSearch: () => {}, onPick: () => {} },
  render: (args) => <Searching help={args.help} disabled={args.disabled} />,
} satisfies Meta<typeof SearchCombobox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 「리액트」를 쳐 보면 결과 창이 뜬다. ↑↓ · Enter · Esc 로 다룬다. 「실패」를 치면 다시 검색 단추가 뜬다. */
export const Default: Story = {};

export const Disabled: Story = { args: { disabled: true } };

export const WithHelp: Story = {
  args: { help: '종료 스터디의 제목, 한 줄 소개, 상세 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.' },
};
