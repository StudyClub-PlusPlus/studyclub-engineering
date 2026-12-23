import { studies } from '@studyclub/mock';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StudyInfoCard } from './StudyInfoCard';
import { setUser } from '@/features/auth/auth';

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

describe('StudyInfoCard 규칙 — 보충 전 회원 (리뷰 10)', () => {
  const assign = vi.fn();
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });
  function open(profileCompleted: boolean) {
    assign.mockClear();
    vi.stubGlobal('location', { ...window.location, pathname: '/ko/my/joined/20/schedule', search: '', hash: '', assign });
    setUser({ id: 1, nickname: '테스트', email: 'a@b.c', picture: null, role: 'MEMBER', onboardingCompletedAt: '2026-01-01T00:00:00Z', profileCompleted });
    render(
      <StudyInfoCard study={{ ...studies[0], id: '20' }} group={group} groupId={10} canEdit onDirty={vi.fn()} initialRules='' />,
    );
  }

  it('규칙 칸에 쓰기 시작하면 보충 입력으로 안내한다', () => {
    open(false);
    fireEvent.focus(screen.getByLabelText('스터디 규칙', { selector: 'textarea' }));

    expect(assign).toHaveBeenCalledWith(`/ko/onboarding?step=profile&next=${encodeURIComponent('/ko/my/joined/20/schedule')}`);
  });

  it('프로필이 완성된 회원에게는 안내하지 않는다', () => {
    open(true);
    fireEvent.focus(screen.getByLabelText('스터디 규칙', { selector: 'textarea' }));

    expect(assign).not.toHaveBeenCalled();
  });
});
