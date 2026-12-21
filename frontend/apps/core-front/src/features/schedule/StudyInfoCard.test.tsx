import { studies } from '@studyclub/mock';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StudyInfoCard } from './StudyInfoCard';

vi.mock('@/features/schedule/queries', () => ({ useStudyMeetings: () => ({ data: undefined }) }));

const group = { id: '10', name: '수요일반', timeZone: 'Asia/Seoul', startAt: '20:30' };
function setup(discordChannelUrl: string | null, driveUrlOverride: string | null) {
  return render(
    <StudyInfoCard
      study={{ ...studies[0], id: '20' }}
      group={group}
      groupId={10}
      canEdit={false}
      onDirty={vi.fn()}
      discordChannelUrl={discordChannelUrl}
      driveUrlOverride={driveUrlOverride}
    />,
  );
}
afterEach(cleanup);

describe('StudyInfoCard links', () => {
  it('says links are coming instead of hiding the row when none are set', () => {
    setup('', '');
    expect(screen.queryByRole('link', { name: /디스코드|자료실/ })).toBeNull();
    expect(screen.getByText('디스코드 · 자료실 링크는 아직 준비 중입니다')).toBeInTheDocument();
  });

  it('names only the missing link', () => {
    setup('https://discord.com/channels/1/2', '');
    expect(screen.getByRole('link', { name: /디스코드/ })).toBeInTheDocument();
    expect(screen.getByText('자료실 링크는 아직 준비 중입니다')).toBeInTheDocument();
  });

  it('shows no notice when both links exist', () => {
    setup('https://discord.com/channels/1/2', 'https://drive.google.com/x');
    expect(screen.queryByText(/준비 중입니다/)).toBeNull();
  });
});

describe('StudyInfoCard 규칙', () => {
  function editable(captainName?: string | null) {
    return render(
      <StudyInfoCard
        study={{ ...studies[0], id: '20' }}
        group={group}
        groupId={10}
        canEdit
        onDirty={vi.fn()}
        initialRules=''
        captainName={captainName}
      />,
    );
  }

  it('비어 있는 규칙 칸에는 예시를 자리표시로만 보인다', () => {
    editable();
    const box = screen.getByRole('textbox', { name: '스터디 규칙' });
    expect(box).toHaveValue('');
    expect(box.getAttribute('placeholder')).toMatch(/^예: .*발표/);
  });

  it('클럽의 규칙 칸에는 발표 규칙 예시를 두지 않는다', () => {
    editable('호스트');
    const box = screen.getByRole('textbox', { name: '스터디 규칙' });
    expect(box.getAttribute('placeholder')).toMatch(/^예: /);
    expect(box.getAttribute('placeholder')).not.toMatch(/발표/);
  });
});

describe('StudyInfoCard 휴대폰', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('휴대폰 폭에서는 접은 채 시작한다', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query }));
    setup('', '');
    expect(screen.getByRole('button', { name: '스터디 규칙' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('넓은 화면에서는 펼친 채 시작한다', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    setup('', '');
    expect(screen.getByRole('button', { name: '스터디 규칙' })).toHaveAttribute('aria-expanded', 'true');
  });
});
