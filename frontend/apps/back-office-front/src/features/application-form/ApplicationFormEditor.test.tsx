import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { ApplicationFormEditor } from './ApplicationFormEditor';

afterEach(cleanup);
it.each(['질문 1 수정', '질문 1 아래로', '질문 2 위로', '설문지 제목·설명 수정'])(
  '%s 클릭은 저장하지 않는다',
  async (name) => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <ApplicationFormEditor
        initialValues={{
          title: '제목',
          description: '',
          questions: [
            { id: 'a', label: '첫 질문', type: 'text', required: false },
            { id: 'b', label: '둘째 질문', type: 'text', required: false },
          ],
        }}
        title='제목'
        summary=''
        readOnly={false}
        saving={false}
        saved={false}
        onSave={onSave}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name }));
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  },
);

it('선택지와 기타 삭제는 저장을 누를 때까지 서버에 반영하지 않는다', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <ApplicationFormEditor
      initialValues={{
        title: '제목',
        description: '',
        questions: [
          { id: 'a', label: '선호 시간', type: 'radio', required: false, options: ['오전', '오후'], allowOther: true },
        ],
      }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      onSave={onSave}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  await userEvent.click(screen.getByRole('button', { name: '오전 삭제' }));
  await userEvent.click(screen.getByRole('button', { name: '기타 삭제' }));
  expect(onSave).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  expect(onSave.mock.calls[0][0].questions[0]).toMatchObject({ options: ['오후'], allowOther: false });
});

it('지원자 폼에 붙는 기본 문항인 참여 가능한 요일을 고칠 수 없게 보여 준다', () => {
  render(
    <ApplicationFormEditor
      initialValues={{ title: '제목', description: '', questions: [] }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      onSave={vi.fn()}
    />,
  );
  expect(screen.getByText('참여 가능한 요일')).toBeTruthy();
  for (const day of ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']) {
    expect(screen.getByRole('checkbox', { name: day })).toHaveProperty('disabled', true);
  }
});

it('저장된 단답 질문을 객관식으로 바꿔 저장하면 새 질문 id 로 보내고, 다음 저장은 그 id 를 기준으로 본다', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <ApplicationFormEditor
      initialValues={{
        title: '제목',
        description: '',
        questions: [
          { id: 'a', label: '첫 질문', type: 'text', required: false },
          { id: 'b', label: '둘째 질문', type: 'text', required: false },
        ],
      }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      onSave={onSave}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '질문 타입' }), 'radio');
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  const [first, second] = onSave.mock.calls[0][0].questions;
  expect(first).toMatchObject({ type: 'radio' });
  expect(first.id).not.toBe('a');
  expect(second.id).toBe('b');

  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
  expect(onSave.mock.calls[1][0].questions[0].id).toBe(first.id);
});

function renderRosterEditor(club: boolean, onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <ApplicationFormEditor
      initialValues={{
        title: '제목',
        description: '',
        questions: [
          { id: 'a', label: '목표 시간', type: 'text', required: true, showInRoster: true },
          { id: 'b', label: '목표 활동', type: 'text', required: true },
          { id: 'c', label: '하고 싶은 말', type: 'text', required: false },
        ],
      }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      club={club}
      onSave={onSave}
    />,
  );
  return onSave;
}

it('클럽 기수는 출석부 표시를 질문 2개까지 고른다 — 2개를 고르면 나머지 체크박스는 막힌다', async () => {
  const onSave = renderRosterEditor(true);
  expect(screen.getByText('출석부에 표시')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: '질문 2 수정' }));
  await userEvent.click(screen.getByRole('checkbox', { name: '출석부 표시' }));
  await userEvent.click(screen.getByRole('button', { name: '질문 3 수정' }));
  expect((screen.getByRole('checkbox', { name: '출석부 표시' }) as HTMLInputElement).disabled).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  const [first, second, third] = onSave.mock.calls[0][0].questions;
  expect(first.showInRoster).toBe(true);
  expect(second.showInRoster).toBe(true);
  expect(third.showInRoster).toBeUndefined();
});

it('클럽이 아니면 출석부 표시 체크박스를 두지 않는다', async () => {
  renderRosterEditor(false);
  await userEvent.click(screen.getByRole('button', { name: '질문 2 수정' }));
  expect(screen.queryByRole('checkbox', { name: '출석부 표시' })).toBeNull();
});

it('질문 추가는 질문 목록 아래에 있어 새 질문이 버튼 바로 위에 생긴다', async () => {
  render(
    <ApplicationFormEditor
      initialValues={{
        title: '제목',
        description: '',
        questions: [{ id: 'a', label: '첫 질문', type: 'text', required: false }],
      }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      club
      onSave={vi.fn()}
    />,
  );
  const add = screen.getByRole('button', { name: '질문 추가' });
  const last = screen.getByRole('region', { name: '질문 1' });
  expect(last.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await userEvent.click(add);
  const added = screen.getByRole('region', { name: '질문 2' });
  expect(added.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

function renderEditor(
  props: Partial<Parameters<typeof ApplicationFormEditor>[0]> = {},
  questions: Parameters<typeof ApplicationFormEditor>[0]['initialValues']['questions'] = [],
) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <ApplicationFormEditor
      initialValues={{ title: '제목', description: '', questions }}
      title='제목'
      summary=''
      readOnly={false}
      saving={false}
      saved={false}
      onSave={onSave}
      {...props}
    />,
  );
  return onSave;
}

it('선택지 순서를 바꿔 저장한다', async () => {
  const onSave = renderEditor({}, [
    { id: 'a', label: '선호 시간', type: 'radio', required: false, options: ['오전', '오후', '저녁'] },
  ]);
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  expect(screen.getByRole('button', { name: '선택지 1 위로' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '선택지 3 아래로' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: '선택지 3 위로' }));
  await userEvent.click(screen.getByRole('button', { name: '선택지 1 아래로' }));
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  expect(onSave.mock.calls[0][0].questions[0].options).toEqual(['저녁', '오전', '오후']);
});

it('시각 질문을 만들어 저장한다', async () => {
  const onSave = renderEditor({}, [{ id: 'a', label: '목표 시각', type: 'text', required: true }]);
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '질문 타입' }), 'time');
  expect(screen.getByRole('textbox', { name: '시각 답 미리보기' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  expect(onSave.mock.calls[0][0].questions[0]).toMatchObject({ type: 'time', id: 'a' });
});

it('진행 일정이 있으면 저절로 붙는 참여 확인 문항을 미리 보여 준다', () => {
  renderEditor({ schedule: '매주 목 20:00' });
  expect(screen.getByRole('checkbox', { name: '매주 목 20:00 참여 가능합니다' })).toBeDisabled();
});

it('진행 일정이 없으면 참여 확인 문항이 없다', () => {
  renderEditor({ schedule: null });
  expect(screen.queryByRole('checkbox', { name: /참여 가능합니다/ })).toBeNull();
});

it('디스코드 서버 별명 문항에 예시를 보여 준다', () => {
  renderEditor();
  expect(screen.getByText('예) 홍길동/SWE/산호세/시스템디자인')).toBeInTheDocument();
});

it('마크다운 안내는 입력칸 자리 표시에만 둔다', async () => {
  renderEditor({}, [{ id: 'a', label: '첫 질문', type: 'text', required: false }]);
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  expect(screen.getByRole('textbox', { name: '질문 설명' })).toHaveAttribute(
    'placeholder',
    expect.stringContaining('마크다운'),
  );
  expect(screen.queryByText(/마크다운/)).toBeNull();
});

it('편집 중에 질문을 추가하면 새 질문이 열리고 아래쪽으로 스크롤한다', async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  renderEditor({}, [{ id: 'a', label: '첫 질문', type: 'text', required: false }]);
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  await userEvent.click(screen.getByRole('button', { name: '질문 추가' }));
  expect(screen.getByRole('textbox', { name: '질문 제목' })).toHaveAttribute('placeholder', '질문 2');
  expect(scroll).toHaveBeenCalledWith({ block: 'end', behavior: 'smooth' });
});

it('클럽 기수는 진행 일정 글이 있어도 참여 확인 문항이 없다', () => {
  renderEditor({ club: true, schedule: '매일 아침' });
  expect(screen.queryByRole('checkbox', { name: /참여 가능합니다/ })).toBeNull();
});

it('참여 가능한 요일 문항은 지우지 않고 「요일 묻기」를 끄고 켠다', async () => {
  const onSave = renderEditor({}, []);
  const toggle = screen.getByRole('switch', { name: '요일 묻기' });
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  await userEvent.click(toggle);
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ askAvailableDays: false })));
  expect(screen.getByText('참여 가능한 요일')).toBeTruthy();
});

it('장문형 질문은 출석부 표시를 고를 수 없고, 장문형으로 바꾸면 선택이 풀린다', async () => {
  const onSave = renderEditor({ club: true }, [
    { id: 'a', label: '목표', type: 'text', required: true, showInRoster: true },
  ]);
  await userEvent.click(screen.getByRole('button', { name: '질문 1 수정' }));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '질문 타입' }), 'textarea');
  expect(screen.queryByRole('checkbox', { name: '출석부 표시' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(onSave.mock.calls[0][0].questions[0].showInRoster).toBeFalsy();
});

it('예시 지원자 이름과 이메일을 보여 주지 않는다', () => {
  renderEditor();
  expect(screen.queryByText('홍길동')).toBeNull();
  expect(screen.queryByText(/applicant@example\.com/)).toBeNull();
});

it('클럽 기수는 참여 가능한 요일 문항과 「요일 묻기」를 두지 않는다 (POL-0012)', () => {
  renderEditor({ club: true });
  expect(screen.queryByText('참여 가능한 요일')).toBeNull();
  expect(screen.queryByRole('switch', { name: '요일 묻기' })).toBeNull();
});
