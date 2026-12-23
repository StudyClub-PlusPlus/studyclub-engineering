'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, HelpPopover, Modal } from '@studyclub/ui';
import { formattedTimeLabel } from '@studyclub/utils';
import { useQueryClient } from '@tanstack/react-query';

import { detailToForm, formToPayload, serverErrorToField, type StudyFormValues } from '@/features/studies/form-schema';
import { studiesListHref } from '@/features/studies/list-return';
import { studyKeys, useDeleteStudy, useUpdateStudy } from '@/features/studies/queries';
import { StudyDiscordLinkDialog } from '@/features/studies/StudyDiscordLinkDialog';
import { StudyForm, useStudyForm } from '@/features/studies/StudyForm';
import type { ApiStudyDetail } from '@/features/studies/types';
import { useDisplayTimeZone, useLockDisplayTimeZone } from '@/lib/use-display-timezone';

/**
 * 정보 탭.
 *
 * **등록 팝업과 같은 폼을 그대로 편다.** 읽기 화면을 따로 두고 "수정" 버튼으로 팝업을 띄우면,
 * 운영자는 같은 정보를 두 가지 모양으로 보게 되고 어디를 눌러야 뭐가 바뀌는지 매번 확인해야 한다.
 * 여기서는 보이는 칸이 곧 고치는 칸이다.
 */
export function StudyInfoTab({
  detail,
  detailRefreshFailed = false,
  onSavingChange,
  onDirtyChange,
}: {
  detail: ApiStudyDetail;
  detailRefreshFailed?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const displayTz = useDisplayTimeZone();
  const [submitted, setSubmitted] = useState<StudyFormValues | null>(null);
  const serverValues = useMemo(() => detailToForm(detail, displayTz), [detail, displayTz]);
  const initial = detailRefreshFailed && submitted ? submitted : serverValues;
  useEffect(() => {
    if (!detailRefreshFailed) setSubmitted(null);
  }, [detailRefreshFailed]);
  const {
    formState: { dirtyFields },
    value: form,
    errors,
    isDirty: dirty,
    change: setForm,
    reset,
    handleSubmit: submitForm,
    setServerErrors,
  } = useStudyForm(initial);
  const hasDirtyFields = Object.keys(dirtyFields).length > 0;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showDiscordLink, setShowDiscordLink] = useState(false);
  const [uploading, setUploading] = useState(false);

  useLockDisplayTimeZone(dirty);
  const update = useUpdateStudy(detail.id);
  const remove = useDeleteStudy(detail.id);
  const busy = uploading || update.isPending || remove.isPending;

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    onSavingChange?.(busy);
    return () => onSavingChange?.(false);
  }, [busy, onSavingChange]);

  // 직접 연결 성공과 다른 운영자의 선행 연결 모두, 확인된 연결 상태를 기준으로 창을 닫는다.
  useEffect(() => {
    if (detail.discordLinked) setShowDiscordLink(false);
  }, [detail.discordLinked]);

  // 편집 중 재조회에서는 입력한 칸을 보존하고 나머지 칸은 최신 원본과 동기화한다.
  const previousSync = useRef({ initial, saved });
  useEffect(() => {
    const previous = previousSync.current;
    previousSync.current = { initial, saved };
    if (initial !== previous.initial || (saved && !previous.saved)) {
      reset(initial, { keepDirtyValues: !saved && hasDirtyFields });
    }
  }, [initial, saved, reset, hasDirtyFields]);

  function change(next: StudyFormValues) {
    setForm(next);
    setSaved(false);
    setSaveError(null);
  }

  const save = submitForm((form) => {
    if (busy || !dirty) return;
    setSaveError(null);

    update.mutate(
      { patch: formToPayload(form, initial, displayTz), thumbnailUrl: form.thumbnailUrl || null },
      {
        onSuccess: () => {
          const query = queryClient.getQueryState([...studyKeys.detail(detail.id), displayTz]);
          setSubmitted(query?.status === 'error' ? { ...form, thumbnailFileId: null } : null);
          setSaved(true);
          // 상세는 React Query, 목록은 서버 컴포넌트이므로 양쪽 캐시를 갱신한다.
          router.refresh();
        },
        onError: (err) => {
          const fieldError = serverErrorToField(err.message);
          if (fieldError) setServerErrors(fieldError);
          else setSaveError(err.message);
        },
      },
    );
  });

  function confirmRemove() {
    if (busy) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        // 걸어 둔 필터 · 페이지로 돌아간다
        router.replace(studiesListHref());
        router.refresh();
      },
    });
  }

  return (
    <div className='card px-6 py-5'>
      <dl className='mb-4 flex flex-wrap gap-x-6 gap-y-1 type-body-sm'>
        <div className='flex gap-2'>
          <dt className='text-fg-muted'>생성자</dt>
          <dd>{detail.creatorNickname ?? '-'}</dd>
        </div>
        <div className='flex gap-2'>
          <dt className='text-fg-muted'>생성일시</dt>
          <dd className='tnum'>{detail.createdAtFormatted ? formattedTimeLabel(detail.createdAtFormatted) : '-'}</dd>
        </div>
      </dl>
      <section
        aria-label='디스코드 연결'
        className='mb-6 flex flex-wrap items-center gap-3 border-b border-border pb-4'
      >
        <div className='flex items-center gap-1.5'>
          <span className='type-label-lg'>디스코드 연결</span>
          <HelpPopover label='디스코드 연결 설명'>
            디스코드에 이 스터디의 카테고리 · 채널 · 역할을 만들고 참여 중인 크루에게 역할을 줍니다. 디스코드 채널
            주소가 있으면 지우고 저장한 뒤 만듭니다.
          </HelpPopover>
        </div>
        <span role='status' className='type-body-sm text-fg-muted'>
          {detail.discordLinked ? '연결됨' : '미연결'}
        </span>
        {!detail.discordLinked && (
          <Button
            variant='secondary'
            disabled={busy || dirty || !detail.canLinkDiscord}
            onClick={() => setShowDiscordLink(true)}
          >
            디스코드 채널 만들기
          </Button>
        )}
        {!detail.discordLinked && !detail.canLinkDiscord && (
          <p className='type-body-sm text-fg-muted'>채널 주소를 지우고 저장하면 만들 수 있습니다.</p>
        )}
        {detail.canLinkDiscord && dirty && <p className='type-body-sm text-fg-muted'>저장 후 만들 수 있습니다.</p>}
      </section>
      <fieldset disabled={busy} className='min-w-0' aria-label='스터디 정보'>
        <StudyForm
          mode='edit'
          value={form}
          errors={errors}
          onChange={change}
          onUploadingChange={setUploading}
          endAtLocked={!detail.canChangeEndAt}
        />
      </fieldset>

      <div className='mt-6 flex items-center gap-3 border-t border-border pt-4'>
        {/* 삭제는 저장 버튼과 멀리 떨어뜨린다 — 잘못 누르면 되돌릴 수 없다 */}
        <Button type='button' variant='danger' onClick={() => setConfirmDelete(true)} disabled={busy}>
          스터디 삭제
        </Button>
        <div className='ml-auto flex items-center gap-3'>
          {uploading && (
            <span role='status' className='type-body-sm text-fg-muted'>
              썸네일 업로드 중입니다.
            </span>
          )}
          {saveError && <span className='type-label-lg text-error-600'>{saveError}</span>}
          {saved && !dirty && <span className='type-label-lg text-success-700'>저장되었습니다.</span>}
          <Button onClick={save} loading={update.isPending} disabled={!dirty || busy}>
            저장
          </Button>
        </div>
      </div>

      {showDiscordLink && (
        <StudyDiscordLinkDialog studyId={detail.id} title={detail.title} onClose={() => setShowDiscordLink(false)} />
      )}
      <Modal
        open={confirmDelete}
        onClose={() => {
          if (remove.isPending) return;
          setConfirmDelete(false);
          remove.reset();
        }}
        title='스터디 삭제'
        footer={
          <>
            <Button
              variant='secondary'
              data-autofocus
              disabled={remove.isPending}
              onClick={() => {
                setConfirmDelete(false);
                remove.reset();
              }}
            >
              취소
            </Button>
            <Button variant='destructive' loading={remove.isPending} onClick={confirmRemove}>
              삭제
            </Button>
          </>
        }
      >
        <div className='py-6 text-center'>
          <p className='type-label-lg text-fg'>‘{detail.title}’ 스터디를 삭제합니다.</p>
          <p className='mt-1.5 type-body-sm text-balance text-fg-muted'>
            크루 명단 · 신청서 · 반 · 일정 · 출석 기록 · 보낸 공지도 함께 사라지며 되돌릴 수 없습니다.
          </p>
          {remove.error && <p className='mt-3 type-label-lg text-error-600'>{remove.error.message}</p>}
        </div>
      </Modal>
    </div>
  );
}
