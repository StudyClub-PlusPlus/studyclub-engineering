import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DiscordTransferConsentRow, ProfileBackfillConsent } from './ProfileConsent';
import { legalDoc } from '@/features/legal/content';
import { LegalDoc } from '@/features/legal/LegalDoc';

describe('프로필 공개 범위와 별명 동기화 안내', () => {
  it('처리방침에서 소셜 이름의 출처와 현재 별명 반영 범위를 안내하고 조회 수 안내도 유지한다', () => {
    render(<LegalDoc locale='ko' doc={legalDoc('privacy')} />);
    const apple = screen.getByRole('row', { name: /^Apple / });
    expect(apple).toHaveTextContent('이름(최초 인증 시 제공되는 경우)');
    expect(screen.getByText(/현재 디스코드 서버 별명은 자동으로 변경되지 않습니다/)).toBeVisible();
    expect(screen.getByRole('row', { name: /Discord Inc/ })).toHaveTextContent('자동 동기화 기능이 제공되면');
    expect(screen.getByRole('cell', { name: 'sc_visitor' })).toBeVisible();
  });

  it('연결 전에 지금 스터디에 보이는 정보와 추후 서버에 전달될 정보를 구분한다', () => {
    render(<DiscordTransferConsentRow id='link' locale='ko' agreed={false} onChange={vi.fn()} />);
    expect(screen.getByText(/현재 디스코드 서버 별명은 자동으로 바뀌지 않아요/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '보기' }));
    const detail = within(screen.getByRole('dialog'));
    expect(detail.getByRole('row', { name: /이전 국가/ })).toHaveTextContent('자동 동기화 기능이 제공되면');
    expect(detail.getByRole('row', { name: /공개 범위/ })).toHaveTextContent('완주한 스터디');
    expect(detail.getByRole('row', { name: /보유 및 이용 기간/ })).toHaveTextContent('자동으로 삭제되지 않으며');
  });

  it('이미 연결한 회원에게도 두 안내에서 같은 공개 범위를 알린다', () => {
    render(
      <ProfileBackfillConsent
        locale='ko'
        discordLinked
        privacyAgreed={false}
        discordAgreed={false}
        onPrivacyChange={vi.fn()}
        onDiscordChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/현재 디스코드 서버 별명은 자동으로 바뀌지 않아요/)).toBeVisible();
    fireEvent.click(screen.getAllByRole('button', { name: '보기' })[0]!);
    expect(screen.getByRole('dialog')).toHaveTextContent('현재 디스코드 서버 별명은 자동으로 변경되지 않습니다');
  });
});
