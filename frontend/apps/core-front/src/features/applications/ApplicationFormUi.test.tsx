import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { QuestionFillView } from './ApplicationFormUi';

afterEach(cleanup);

it('시각 질문은 4자리 숫자를 HH:mm 답으로 넘긴다', async () => {
  const onChange = vi.fn();
  render(<QuestionFillView q={{ id: 'wake', label: '목표 시각', type: 'time', required: true }} onChange={onChange} />);
  await userEvent.type(screen.getByRole('textbox', { name: '목표 시각' }), '0530');
  expect(onChange).toHaveBeenLastCalledWith('05:30');
});
