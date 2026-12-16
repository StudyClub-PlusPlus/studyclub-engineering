'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Button, HelpPopover, Modal, Select, toast } from '@studyclub/ui';

import { copySources, studyDetail } from './repository';
import {
  EMPTY_FORM,
  copyStudyForm,
  formToCreatePayload,
  serverErrorToField,
  type FormMode,
  type StudyFormValues,
} from '@/features/studies/form-schema';
import { useCreateStudy } from '@/features/studies/queries';
import { StudyForm, useStudyForm } from '@/features/studies/StudyForm';
import { ApiError } from '@/lib/http';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

/**
 * 스터디 등록 팝업.
 *
 * 폼 본체는 `StudyForm` 이며 **정보 탭이 같은 것을 쓴다.** 등록과 수정에서 보이는 칸이 달라지면
 * 운영자가 화면마다 다른 것을 외워야 한다. 다른 점은 프로그램 칸뿐이다 — 등록에서만 고를 수 있어
 * `mode` 로 가른다.
 */
export function StudyCreateDialog({
  open,
  onClose,
  onConfirmed,
  initial = EMPTY_FORM,
  mode = 'create',
  title = '스터디 등록',
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed?: () => void;
  /** 열 때 채워 둘 값 — 클럽의 「다음 기수 만들기」는 그 클럽 · 최신 기수 값으로 연다 */
  initial?: StudyFormValues;
  /** next 면 프로그램 칸이 읽기 전용이다 */
  mode?: Extract<FormMode, 'create' | 'next'>;
  title?: string;
}) {
  const {
    value: form,
    errors,
    change: setForm,
    reset,
    handleSubmit: submitForm,
    setServerErrors,
  } = useStudyForm(initial, EMPTY_FORM);
  const [failure, setFailure] = useState<string | { thumbnailChanged: string } | null>(null);
  const router = useRouter();
  const zone = useDisplayTimeZone();
  const [sources, setSources] = useState<Awaited<ReturnType<typeof copySources>>['items']>([]);
  const [total, setTotal] = useState(0);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const cancelConfirmation = useRef<HTMLButtonElement>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (pending) cancelConfirmation.current?.focus();
    else if (confirmationTrigger.current) {
      confirmationTrigger.current.focus();
      confirmationTrigger.current = null;
    }
  }, [pending]);
  const canChooseSource = open && mode === 'create' && form.programMode === 'new' && form.kind === 'STUDY';
  useEffect(() => {
    if (!canChooseSource) return;
    let active = true;
    setSources([]);
    setTotal(0);
    setSourceError(false);
    copySources(0)
      .then((page) => {
        if (active) {
          setSources(page.items);
          setTotal(page.total);
        }
      })
      .catch(() => {
        if (active) setSourceError(true);
      });
    return () => {
      active = false;
    };
  }, [canChooseSource]);

  async function loadMore() {
    setSourceLoading(true);
    setSourceError(false);
    try {
      const page = await copySources(sources.length);
      setSources([...sources, ...page.items]);
      setTotal(page.total);
    } catch {
      setSourceError(true);
    } finally {
      setSourceLoading(false);
    }
  }

  function confirmReplace(action: () => void) {
    const empty = JSON.stringify({ ...EMPTY_FORM, programMode: form.programMode, kind: form.kind });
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
    const switchMode =
      next.programMode !== form.programMode || next.kind !== form.kind || next.programId !== form.programId;
    if (switchMode && form.sourceStudyId !== undefined) {
      confirmReplace(() => {
        setFailure(null);
        reset({ ...EMPTY_FORM, programMode: next.programMode, kind: next.kind, programId: next.programId });
      });
    } else {
      if (
        switchMode ||
        next.thumbnailUrl !== form.thumbnailUrl ||
        next.keepSourceThumbnail !== form.keepSourceThumbnail
      )
        setFailure(null);
      setForm(next);
    }
  }
  const [uploading, setUploading] = useState(false);
  const create = useCreateStudy();
  const saving = create.isPending;
  const busy = saving || uploading || sourceLoading;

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
      const message = err instanceof Error ? err.message : '등록하지 못했습니다. 잠시 후 다시 시도해 주세요.';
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
        <div hidden={pending !== null} inert={pending !== null}>
          {canChooseSource && (
            <div className='mb-4 flex flex-col gap-2'>
              <div className='flex items-center gap-3'>
                <span className='flex shrink-0 items-center gap-1'>
                  <label htmlFor='sourceStudy' className='type-label-lg text-neutral-800'>
                    종료 스터디 재활용
                  </label>
                  <HelpPopover label='종료 스터디 재활용 설명'>
                    끝난 스터디의 제목, 소개, 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.
                  </HelpPopover>
                </span>
                <div className='min-w-0 flex-1'>
                  <Select
                    id='sourceStudy'
                    size='sm'
                    value={form.sourceStudyId ?? ''}
                    disabled={busy}
                    onChange={(event) => {
                      const id = event.target.value;
                      confirmReplace(() => void selectSource(id));
                    }}
                  >
                    <option value=''>지난 스터디 선택하기</option>
                    {form.sourceStudyId !== undefined &&
                      !sources.some((item) => item.studyId === form.sourceStudyId) && (
                        <option value={form.sourceStudyId}>
                          {form.sourceTitle ?? initial.title} · #{form.sourceStudyId}
                        </option>
                      )}
                    {sources.map((item) => (
                      <option key={item.studyId} value={item.studyId}>
                        {item.title} · #{item.studyId}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              {(sourceError || sources.length < total) && (
                <Button variant='secondary' disabled={busy} onClick={() => void loadMore()}>
                  {sourceError ? '원본 목록 다시 불러오기' : '원본 더 보기'}
                </Button>
              )}
            </div>
          )}
          {failure && (
            <div role='alert' className='mb-3 rounded-control bg-error-50 px-3 py-2 type-body-sm text-error-700'>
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
            <StudyForm mode={mode} value={form} errors={errors} onChange={change} onUploadingChange={setUploading} />
          </fieldset>
        </div>
      </Modal>
    </>
  );
}
