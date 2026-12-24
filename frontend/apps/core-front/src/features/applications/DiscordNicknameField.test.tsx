import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DiscordNicknameField } from './DiscordNicknameField';
import { ApiError } from '@/lib/http';

const discord = vi.hoisted(() => ({ refresh: vi.fn(), request: vi.fn() }));
vi.mock('@/features/auth/auth', () => ({ getUser: () => ({ id: 7 }) }));
vi.mock('@/features/profile/discord', () => ({
  DISCORD_LINK_READY: true,
  DiscordPopupError: class extends Error {
    constructor(readonly reason: string) {
      super(reason);
    }
  },
  requestDiscordCode: discord.request,
  refreshDiscordNickname: discord.refresh,
}));

function mount() {
  const onChange = vi.fn();
  render(<DiscordNicknameField locale='ko' value='적어 둔 별명' onChange={onChange} />);
  return onChange;
}

describe('디스코드 서버 별명 칸', () => {
  beforeEach(() => {
    discord.refresh.mockReset();
    discord.request.mockReset().mockResolvedValue('code');
  });

  it('「새로고침」 은 서버가 다시 받은 별명으로 칸을 채운다', async () => {
    discord.refresh.mockResolvedValue('새 별명');
    const onChange = mount();

    await userEvent.click(screen.getByRole('button', { name: '새로고침' }));

    expect(discord.refresh).toHaveBeenCalledWith(7, expect.any(Promise));
    expect(onChange).toHaveBeenCalledWith('새 별명');
  });

  it('직접 입력할 수 있다', async () => {
    const onChange = mount();

    await userEvent.type(screen.getByRole('textbox', { name: /디스코드 서버 별명/ }), '!');

    expect(onChange).toHaveBeenCalledWith('적어 둔 별명!');
  });

  it('안내 문구는 늘 펼치지 않고 「?」 를 키보드로 열어 본다', async () => {
    mount();
    expect(screen.queryByText(/새로고침」으로 불러옵니다/)).not.toBeInTheDocument();

    screen.getByRole('button', { name: /디스코드 서버 별명 설명/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveTextContent('예) 홍길동/SWE/산호세/시스템디자인');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('다른 디스코드 계정이면 이유를 알리고 적어 둔 값은 그대로 둔다', async () => {
    discord.refresh.mockRejectedValue(new ApiError(409, 'conflict'));
    const onChange = mount();

    await userEvent.click(screen.getByRole('button', { name: '새로고침' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('연결한 디스코드 계정');
    expect(onChange).not.toHaveBeenCalled();
  });
});
