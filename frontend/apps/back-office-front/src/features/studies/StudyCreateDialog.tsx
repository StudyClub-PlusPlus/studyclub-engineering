'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Button, Modal, toast } from '@studyclub/ui';

import { COPYABLE_STUDY_SEARCH_ID, CopyableStudyPicker } from './CopyableStudyPicker';
import { studyDetail } from './repository';
import {
  EMPTY_FORM,
  copyStudyForm,
  formToCreatePayload,
  serverErrorToField,
  type StudyFormValues,
} from '@/features/studies/form-schema';
import { useClubPeriod, useCreateStudy } from '@/features/studies/queries';
import { StudyForm, useStudyForm } from '@/features/studies/StudyForm';
import { ApiError } from '@/lib/http';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

const CREATE_FAILED = '등록하지 못했습니다. 잠시 후 다시 시도해 주세요.';

/**
 * 스터디 등록 팝업.
 *
 * 폼 본체는 `StudyForm` 이며 **정보 탭이 같은 것을 쓴다.** 등록과 수정에서 보이는 칸이 달라지면
 * 운영자가 화면마다 다른 것을 외워야 한다. 다른 점은 프로그램 칸뿐이다 — 종류는 등록에서만 고른다.
 * 등록은 늘 새 프로그램이다. 클럽의 다음 기수는 상세의 「다음 달 기수 만들기」가 만든다 (POL-0012).
 */
export function StudyCreateDialog({
  open,
  onClose,
  onConfirmed,
  initial = EMPTY_FORM,
  title = '스터디 등록',
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed?: () => void;
  /** 열 때 채워 둘 값 — 종료 스터디 복제는 원본 값으로 연다 */
  initial?: StudyFormValues;
  title?: string;
}) {
  const {
    value: form,
    errors,
    change: setForm,
    reset,
    handleSubmit: submitForm,
    setServerErrors,
    formState: { submitCount },
  } = useStudyForm(initial, EMPTY_FORM);
  const [failure, setFailure] = useState<string | { thumbnailChanged: string } | null>(null);
  const router = useRouter();
  const zone = useDisplayTimeZone();
  const [sourceLoading, setSourceLoading] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const cancelConfirmation = useRef<HTMLButtonElement>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (pending) cancelConfirmation.current?.focus();
  }, [pending]);
  const clubPeriod = useClubPeriod(open && form.kind === 'CLUB').data;
  // 비어 있을 때만 채운다 — 캡틴이 고치거나 지운 값은 다시 덮지 않는다
  useEffect(() => {
    if (!clubPeriod || form.kind !== 'CLUB' || form.startAt || form.endAt) return;
    setForm({ ...form, startAt: clubPeriod.startDate, endAt: clubPeriod.endDate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubPeriod, form.kind]);
  const canChooseSource = open && form.kind === 'STUDY';
  function confirmReplace(action: () => void) {
    const empty = JSON.stringify({ ...EMPTY_FORM, kind: form.kind });
    if (JSON.stringify(form) === empty) action();
    else {
      confirmationTrigger.current = document.activeElement as HTMLElement | null;
      setPending(() => action);
    }
  }

  async function selectSource(id: string) {
    setFailure(null);
    if (!id) {
      reset(EMPTY_FORM);
      return;
    }
    setSourceLoading(true);
    try {
      reset(copyStudyForm(await studyDetail(Number(id))));
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.status === 404
          ? '원본 스터디를 찾을 수 없습니다. 다른 스터디를 선택해 주세요.'
          : '원본 스터디를 불러오지 못했습니다.',
      );
    } finally {
      setSourceLoading(false);
    }
  }

  async function refreshThumbnail() {
    if (form.sourceStudyId === undefined) return;
    setSourceLoading(true);
    try {
      const source = await studyDetail(form.sourceStudyId);
      setForm({ ...form, thumbnailUrl: source.thumbnailUrl ?? '', thumbnailFileId: null, keepSourceThumbnail: true });
      setFailure(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setFailure('원본 스터디를 찾을 수 없습니다. 다른 스터디를 선택해 주세요.');
      } else {
        setFailure({ thumbnailChanged: '원본 썸네일을 불러오지 못했습니다. 다시 시도해 주세요.' });
      }
    } finally {
      setSourceLoading(false);
    }
  }

  function change(next: StudyFormValues) {
    const switchMode = next.kind !== form.kind;
    if (switchMode && form.sourceStudyId !== undefined) {
      confirmReplace(() => {
        setFailure(null);
        reset({ ...EMPTY_FORM, kind: next.kind });
      });
    } else {
      if (
        switchMode ||
        next.thumbnailUrl !== form.thumbnailUrl ||
        next.keepSourceThumbnail !== form.keepSourceThumbnail
      )
        setFailure(null);
      const autoFilled =
        switchMode &&
        next.kind === 'STUDY' &&
        next.startAt === clubPeriod?.startDate &&
        next.endAt === clubPeriod?.endDate;
      setForm(autoFilled ? { ...next, startAt: '', endAt: '' } : next);
    }
  }
  const revealedSubmit = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);
  const create = useCreateStudy();
  const saving = create.isPending;
  const busy = saving || uploading || sourceLoading;
  // 확인 창을 닫으면 누른 자리로 돌아간다. 원본을 받는 동안은 칸이 잠겨 포커스가 들어가지 않으니 다 받은 뒤에 보내고,
  // 그 자리가 사라졌으면(「선택 해제」) 검색 칸으로 보낸다
  useEffect(() => {
    if (pending || busy || !confirmationTrigger.current) return;
    const target = confirmationTrigger.current;
    confirmationTrigger.current = null;
    (target.isConnected ? target : document.getElementById(COPYABLE_STUDY_SEARCH_ID))?.focus();
  }, [pending, busy]);

  // 「등록」은 폼 맨 아래라 위의 오류가 화면 밖에 남는다. 처리 중에는 칸이 잠겨 있으니 풀린 뒤에 옮긴다
  useEffect(() => {
    if (busy || submitCount === revealedSubmit.current) return;
    revealedSubmit.current = submitCount;
    if (!submitCount) return;
    const target = body.current?.querySelector<HTMLElement>(
      '[data-failure], [aria-invalid="true"], [data-invalid="true"]',
    );
    if (!target) return;
    target.scrollIntoView({ block: 'center' });
    const control = target.matches('input, textarea, button')
      ? target
      : target.querySelector<HTMLElement>('input, textarea, button');
    if (!target.matches('[data-failure]')) control?.focus({ preventScroll: true });
  }, [submitCount, busy]);

  useEffect(() => {
    if (!open) return;
    reset(initial);
    setFailure(null);
    setPending(null);
  }, [open, initial, reset]);

  function close() {
    if (busy) return;
    reset(EMPTY_FORM);
    setFailure(null);
    setPending(null);
    onClose();
  }

  const handleSubmit = submitForm(async (form) => {
    if (busy) return;

    setFailure(null);
    try {
      const id = await create.mutateAsync(formToCreatePayload(form, zone));
      onClose();
      toast.success('등록되었습니다');
      if (id) router.push(`/studies/${id}?tab=form`);
      else {
        router.push('/studies');
        onConfirmed?.();
      }
    } catch (err) {
      // 서버가 `필드: 사유` 로 주면 그 칸에 붙이고, 아니면 입력값을 그대로 둔 채 위에 알린다
      if (form.sourceStudyId !== undefined && err instanceof ApiError && err.status === 404) {
        setFailure('원본 스터디를 찾을 수 없습니다. 다른 스터디를 선택해 주세요.');
        return;
      }
      if (err instanceof ApiError && err.code === 'STUDY_COPY_THUMBNAIL_CHANGED') {
        setFailure({ thumbnailChanged: err.message });
        return;
      }
      if (err instanceof ApiError && err.code === 'STUDY_COPY_THUMBNAIL_FAILED') {
        setFailure(err.message);
        return;
      }
      // 4xx 의 서버 문구는 무엇을 고칠지 알려 주므로 그대로 보인다
      const message = err instanceof ApiError && err.status < 500 ? err.message : CREATE_FAILED;
      const fieldError = serverErrorToField(message);
      if (fieldError) setServerErrors(fieldError);
      else setFailure(message);
    }
  });

  return (
    <>
      <Modal
        open={open}
        onClose={pending ? () => setPending(null) : close}
        title={pending ? '입력한 내용을 바꿀까요?' : title}
        size='lg'
        footer={
          pending ? (
            <>
              <Button ref={cancelConfirmation} variant='secondary' onClick={() => setPending(null)}>
                취소
              </Button>
              <Button
                onClick={() => {
                  pending();
                  setPending(null);
                }}
              >
                바꾸기
              </Button>
            </>
          ) : (
            <Button onClick={handleSubmit} loading={saving} disabled={busy}>
              등록
            </Button>
          )
        }
      >
        {pending && <p>선택을 바꾸면 작성한 내용이 바뀝니다.</p>}
        <div ref={body} hidden={pending !== null} inert={pending !== null}>
          {failure && (
            <div
              role='alert'
              data-failure
              className='mb-3 rounded-control bg-error-50 px-3 py-2 type-body-sm text-error-700'
            >
              {typeof failure === 'string' ? (
                failure
              ) : (
                <>
                  <p>{failure.thumbnailChanged}</p>
                  <Button variant='secondary' disabled={busy} onClick={() => void refreshThumbnail()}>
                    원본 썸네일 다시 선택
                  </Button>
                </>
              )}
            </div>
          )}
          {uploading && (
            <p role='status' className='mb-3 type-body-sm text-fg-muted'>
              썸네일 업로드 중입니다.
            </p>
          )}
          <fieldset disabled={busy} className='min-w-0'>
            <StudyForm
              value={form}
              errors={errors}
              onChange={change}
              onUploadingChange={setUploading}
              afterKind={
                canChooseSource && (
                  <CopyableStudyPicker
                    selected={
                      form.sourceStudyId === undefined
                        ? undefined
                        : { studyId: form.sourceStudyId, title: form.sourceTitle ?? initial.title }
                    }
                    disabled={busy}
                    onPick={(studyId) => {
                      // 빈 폼이면 확인 창 없이 바로 받는다 — 그동안 칸이 잠겨 빠진 포커스를 다 받은 뒤 돌려준다
                      confirmationTrigger.current = document.activeElement as HTMLElement | null;
                      confirmReplace(() => void selectSource(String(studyId)));
                    }}
                    onClear={() => confirmReplace(() => void selectSource(''))}
                  />
                )
              }
            />
          </fieldset>
        </div>
      </Modal>
    </>
  );
}
