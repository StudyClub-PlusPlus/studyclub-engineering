'use client';

import { type ReactNode, useEffect, useRef } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Checkbox,
  DatePicker,
  FilterChip,
  HelpPopover,
  Input,
  MarkdownEditor,
  Segmented,
  TimePicker,
  useImageUpload,
} from '@studyclub/ui';
import { zoneLabel } from '@studyclub/utils';
import { useForm } from 'react-hook-form';

import { RecruitmentTimeZoneField } from './RecruitmentTimeZoneField';
import { ZoneValue } from '@/components/ZoneValue';
import { MarkdownLite } from '@/features/application-form/ApplicationFormUi';
import {
  FormMode,
  KIND_LABEL,
  SUMMARY_RECOMMENDED,
  TITLE_MAX_LENGTH,
  StudyFormErrors,
  StudyFormValues,
  StudyKind,
  endAtMin,
  studyFormSchemaFor,
} from '@/features/studies/form-schema';
import { CATEGORY_OPTIONS } from '@/features/studies/types';
import { ApiError } from '@/lib/http';
import { uploadImage } from '@/lib/upload';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';

/**
 * 스터디 입력 폼 — **등록 팝업과 정보 탭이 나눠 쓴다.**
 *
 * 폼을 두 벌 만들면 항목이 갈라져 "등록에는 있는데 수정에는 없는 칸"이 생기고, 운영자는 화면마다
 * 다른 것을 외워야 한다. 여기 하나만 고치면 두 화면이 같이 바뀐다.
 *
 * 항목 구성은 playground 프로토(`proto/console/components/StudyForm.tsx`)를 따른다.
 * 제외 항목과 근거:
 * - 진행 형식(온/오프라인): 전 스터디 온라인 운영이라 선택지가 무의미
 * - 모집 시작일: 마감일만 관리 (모집 상태 판정 축이 마감일 하나) — 진행 시작일과는 다른 값이다
 * - 상시 모집·공개일: 없다. 마감일은 필수이고, 공개는 운영자가 직접 켠다
 *
 * **프로그램은 따로 등록하지 않고 이 폼에서 함께 다룬다.** 프로그램은 제목·종류뿐이고 기수 없는 프로그램은
 * 의미가 없다(docs/erd/STUDY_PROGRAM.md). 등록 모드에서는 늘 새 프로그램을 첫 기수와 함께 만들고 종류만 고른다.
 * 수정 모드에서는 프로그램과 종류를 읽기 전용으로 보인다 — **종류는 한 번 정하면 바꾸지 못한다.**
 */

/** 공유 입력 컴포넌트의 일괄 변경(프로그램 기본값·업로드)도 RHF 상태에 반영한다. */
export function useStudyForm(initial: StudyFormValues, baseline: StudyFormValues = initial) {
  // 날짜 순서는 baseline(저장된 값, 등록은 빈 폼)과 비교한다 — 상세가 새로 오면 바뀌므로 렌더마다 최신 값을 본다
  const baselineRef = useRef(baseline);
  baselineRef.current = baseline;
  const methods = useForm<StudyFormValues>({
    resolver: (values, context, options) =>
      zodResolver(studyFormSchemaFor(baselineRef.current))(values, context, options),
    defaultValues: initial,
    reValidateMode: 'onSubmit',
  });
  const value = methods.watch();
  const { errors: fieldErrors, isDirty } = methods.formState;
  const errors: StudyFormErrors = Object.fromEntries(
    Object.entries(fieldErrors).map(([key, error]) => [key, error?.message]),
  );
  function change(next: StudyFormValues) {
    for (const key of Object.keys(next) as (keyof StudyFormValues)[]) {
      if (methods.getValues(key) !== next[key]) methods.setValue(key, next[key], { shouldDirty: true });
    }
  }
  function setServerErrors(next: StudyFormErrors) {
    methods.clearErrors();
    for (const key of Object.keys(next) as (keyof StudyFormValues)[]) {
      methods.setError(key, { type: 'server', message: next[key] });
    }
  }
  return { ...methods, value, errors, isDirty, change, setServerErrors };
}

/** 권장 길이 대비 현재 글자수. 넘으면 주황 — 경고일 뿐 저장을 막지 않는다. */
function CharCount({ len, max }: { len: number; max: number }) {
  return (
    <span className={`tnum ${len > max ? 'text-warning-700' : 'text-fg-placeholder'}`}>
      {len}/{max}
    </span>
  );
}

/** 소유자가 이름을 확정하지 않았다. */
const ZONE_LINE_LABEL = '기준 시간대';

/** 날짜 · 시각 칸의 기준 시간대 (POL-0006). */
function ZoneLine() {
  const zone = useDisplayTimeZone();
  return (
    <p className='type-label-sm text-fg-muted'>
      <ZoneValue>{`${ZONE_LINE_LABEL}: ${zoneLabel(zone, 'ko')}`}</ZoneValue>
    </p>
  );
}

/**
 * 프로그램 — 등록이면 종류(스터디 · 클럽)를 고르고, 수정이면 읽기 전용.
 *
 * 등록은 늘 새 프로그램이다 — 프로그램과 첫 기수를 함께 만든다. 기존 클럽에 기수를 붙이는 길은 없다:
 * 클럽의 다음 기수는 상세 머리의 「다음 달 기수 만들기」만 만든다 (POL-0012 · study-create PRD 명세 11).
 * 종류는 기수마다 다른 값이 아니라 프로그램의 속성이고, **한 번 정하면 바꾸지 못한다.**
 */
function ProgramField({
  mode,
  value,
  onChange,
}: {
  mode: FormMode;
  value: StudyFormValues;
  onChange: (next: StudyFormValues) => void;
}) {
  if (mode === 'edit') {
    return (
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control border border-border bg-surface-2 px-3 py-2.5 type-body-sm'>
        <span className='font-semibold text-neutral-800'>프로그램</span>
        <span className='min-w-0 truncate text-fg-secondary'>{value.programTitle}</span>
        {/* 종류는 정하면 바꾸지 못한다 — 읽기 전용 */}
        <span className='ml-auto type-label-sm text-fg-muted'>{KIND_LABEL[value.kind]} · 변경할 수 없음</span>
      </div>
    );
  }

  return (
    <div className='flex flex-col gap-2'>
      <span className='flex items-center gap-1'>
        <span className='type-label-lg text-neutral-800'>
          스터디 종류
          <span className='ml-0.5 text-error-600'>*</span>
        </span>
        <HelpPopover label='스터디 종류 설명' className='-my-0.5'>
          <span className='block'>
            스터디: 정해진 미팅 시각에 모여 진행합니다. 반별 네비게이터가 크루의 출석을 기록합니다.
          </span>
          <span className='mt-1 block'>
            클럽: 크루가 매일 참여를 인증하며 한 달씩 이어 갑니다. 네비게이터 없이 캡틴이 운영합니다.
          </span>
          <span className='mt-1 block'>매달 한 기수씩 반복한다면 클럽으로 선택해 주세요.</span>
          <span className='mt-1 block'>종류는 바꿀 수 없습니다.</span>
        </HelpPopover>
      </span>
      <Segmented
        aria-label='스터디 종류'
        selectionRole='radio'
        size='sm'
        fullWidth
        options={(['STUDY', 'CLUB'] as StudyKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        value={value.kind}
        onChange={(kind) => onChange({ ...value, kind })}
      />
    </div>
  );
}

/**
 * 썸네일 — 고르면 바로 올리고(번호 받기) 미리보기를 띄운다. 스터디에 붙는 건 「저장」 때다.
 * 올리기만 하고 저장하지 않으면 서버가 하루 뒤 지운다 (docs/flows/image-upload.md).
 */
function ThumbnailField({
  value,
  error,
  onChange,
  onUploadingChange,
}: {
  value: StudyFormValues;
  error?: string;
  onChange: (next: StudyFormValues) => void;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  // 올리는 동안 다른 칸을 고쳐도 덮어쓰지 않게 — 올리기가 끝난 시점의 폼 값에 썸네일만 얹는다
  const latest = useRef(value);
  latest.current = value;
  const thumb = useImageUpload({
    purpose: 'STUDY_THUMBNAIL',
    upload: uploadImage,
    onUploaded: ({ fileId, url }) =>
      onChange({ ...latest.current, thumbnailFileId: fileId, thumbnailUrl: url ?? '', keepSourceThumbnail: false }),
    onError: (err) =>
      err instanceof ApiError ? err.message : '썸네일을 올리지 못했습니다. 잠시 후 다시 시도해 주세요',
  });
  const shown = thumb.error ?? error;

  useEffect(() => {
    onUploadingChange?.(thumb.isUploading);
    return () => onUploadingChange?.(false);
  }, [thumb.isUploading, onUploadingChange]);

  return (
    <div className='flex flex-col gap-1.5'>
      <span className='flex items-center gap-1'>
        <span className='type-label-lg text-fg'>썸네일</span>
        <HelpPopover label='썸네일 설명' className='-my-0.5'>
          <span className='block'>비우면 카테고리에 맞는 기본 이미지가 쓰입니다.</span>
          <span className='mt-1 block'>JPG · PNG · WEBP, 5MB 이하.</span>
          <span className='mt-1 block'>카드에서는 가운데를 잘라 보여 주므로 정사각형을 권장합니다.</span>
        </HelpPopover>
      </span>
      <div className='flex items-center gap-3'>
        {value.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- 업로드 직후 URL 미리보기
          <img
            src={value.thumbnailUrl}
            alt=''
            className='h-16 w-16 shrink-0 rounded-control border border-border object-cover'
          />
        ) : (
          <div className='flex h-16 w-16 shrink-0 items-center justify-center rounded-control border border-dashed border-border-strong text-center type-label-sm text-fg-muted'>
            {/* flex 상자 안이라 글과 <br /> 이 따로 놓이지 않게 한 덩이로 감싼다 */}
            <span>
              카테고리
              <br />
              기본값
            </span>
          </div>
        )}
        <div className='flex flex-col gap-1'>
          <div className='flex gap-1.5'>
            <Button type='button' variant='secondary' size='sm' onClick={thumb.pick} disabled={thumb.isUploading}>
              {thumb.isUploading ? '올리는 중' : value.thumbnailUrl ? '다른 이미지로 바꾸기' : '이미지 업로드'}
            </Button>
            {value.thumbnailUrl && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                onClick={() =>
                  onChange({ ...value, thumbnailUrl: '', thumbnailFileId: null, keepSourceThumbnail: false })
                }
                disabled={thumb.isUploading}
              >
                제거
              </Button>
            )}
          </div>
        </div>
        <input
          /* ui-native: 숨긴 파일 선택 칸 — 이미지 업로드 버튼이 연다 */ {...thumb.inputProps}
          className='hidden'
          aria-label='썸네일 파일'
        />
      </div>
      {shown && (
        <p role='alert' className='type-label-sm text-error-700'>
          {shown}
        </p>
      )}
    </div>
  );
}

const MARKDOWN_HINT =
  '마크다운을 쓸 수 있습니다: # 제목, **굵게**, *기울임*, ~~취소선~~, `코드`, [링크](url), 1. 순서 목록, - 목록';

/**
 * 카테고리 — **한 개만** 고른다(`STUDY.CATEGORY` 는 단일 값). playground 프로토와 같이 칩으로 펼쳐 둔다 —
 * 열한 개뿐이라 드롭다운을 열어 확인하는 것보다 고른 것이 그 자리에서 보이는 편이 빠르다.
 */
function CategoryField({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='type-label-lg text-neutral-800'>
        카테고리
        <span className='ml-0.5 text-error-600'>*</span>
      </span>
      <div role='radiogroup' aria-label='카테고리' className='flex flex-wrap gap-1.5'>
        {CATEGORY_OPTIONS.map((c) => {
          const on = value === c.value;
          return (
            <FilterChip
              key={c.value}
              role='radio'
              selected={on}
              selectMode='single'
              // 이미 고른 것을 다시 누르면 풀리지 않는다 — 카테고리는 필수다
              onClick={() => onChange(c.value)}
            >
              {c.label}
            </FilterChip>
          );
        })}
      </div>
      {error && <p className='type-label-sm text-error-600'>{error}</p>}
    </div>
  );
}

export function StudyForm({
  value,
  errors,
  onChange,
  onUploadingChange,
  mode = 'create',
  endAtLocked = false,
  afterKind,
}: {
  value: StudyFormValues;
  errors: StudyFormErrors;
  onChange: (next: StudyFormValues) => void;
  onUploadingChange?: (uploading: boolean) => void;
  /** 등록이면 종류를 고르고, 수정이면 프로그램을 읽기 전용으로 보인다. */
  mode?: FormMode;
  /** 끝난 스터디 — 서버 판정 `canChangeEndAt` 이 false 면 종료일 칸을 잠근다. */
  endAtLocked?: boolean;
  /** 종류 바로 아래에 둘 칸 — 등록 창의 「복제할 스터디」처럼 종류에 따라 생기는 칸. */
  afterKind?: ReactNode;
}) {
  const set = <K extends keyof StudyFormValues>(key: K, v: StudyFormValues[K]) => onChange({ ...value, [key]: v });
  // 클럽의 진행 시작일 · 종료일은 서울 날짜라 표시 시간대를 바꿔도 달라지지 않는다
  const flashDates = mode === 'edit' && value.kind !== 'CLUB';

  return (
    <div className='flex flex-col gap-3'>
      {/* 종류부터 정한다 — 스터디면 아래에 킥오프 칸이 생긴다 */}
      <ProgramField mode={mode} value={value} onChange={onChange} />
      {afterKind}

      <CategoryField value={value.category} error={errors.category} onChange={(next) => set('category', next)} />

      {mode === 'create' && value.kind === 'CLUB' && (
        <Input
          label='프로그램 제목'
          required
          value={value.programTitle}
          onChange={(ev) => set('programTitle', ev.target.value)}
          error={errors.programTitle}
          help='클럽 이름입니다. 다음 달 기수의 제목이 되므로 연월을 빼고 적어 주세요.'
          labelHint={<CharCount len={value.programTitle.trim().length} max={TITLE_MAX_LENGTH} />}
        />
      )}

      <Input
        label='스터디 제목'
        required
        value={value.title}
        onChange={(ev) => set('title', ev.target.value)}
        error={errors.title}
        labelHint={<CharCount len={value.title.trim().length} max={TITLE_MAX_LENGTH} />}
      />

      <Input
        label='한 줄 소개'
        required
        value={value.summary}
        onChange={(ev) => set('summary', ev.target.value)}
        placeholder='AI 논문을 함께 읽고 토론합니다.'
        error={errors.summary}
        labelHint={<CharCount len={value.summary.trim().length} max={SUMMARY_RECOMMENDED} />}
      />

      <Input
        label='진행 일정'
        value={value.schedule}
        onChange={(ev) => set('schedule', ev.target.value)}
        placeholder='매주 목 20:00 KST · 8주 과정'
        help={value.kind === 'STUDY' ? '입력하면 신청 폼에 일정 참여 확인 문항이 자동으로 추가됩니다.' : undefined}
      />

      <RecruitmentTimeZoneField
        value={value.recruitmentTimeZones}
        error={errors.recruitmentTimeZones}
        onChange={(next) => set('recruitmentTimeZones', next)}
      />

      <ZoneLine />

      {value.kind === 'STUDY' && (
        <div className='grid gap-3 sm:grid-cols-2'>
          <ZoneValue as='div' when={mode === 'edit' && Boolean(value.kickoffAt)}>
            <DatePicker
              id='kickoffAt'
              label='킥오프 일자'
              max={value.startAt || undefined}
              value={value.kickoffAt}
              onChange={(v) => set('kickoffAt', v)}
              error={errors.kickoffAt}
            />
          </ZoneValue>
          <ZoneValue as='div' when={mode === 'edit' && Boolean(value.kickoffTime)}>
            <TimePicker
              id='kickoffTime'
              label='킥오프 시각'
              value={value.kickoffTime}
              onChange={(v) => set('kickoffTime', v)}
              error={errors.kickoffTime}
            />
          </ZoneValue>
        </div>
      )}

      <div className='grid gap-3 sm:grid-cols-2'>
        <Input
          label='모집 정원'
          inputMode='numeric'
          value={value.capacity}
          onChange={(ev) => set('capacity', ev.target.value.replace(/[^\d]/g, ''))}
          disabled={value.unlimited}
          placeholder={value.unlimited ? '제한 없음' : undefined}
          // 「제한 없음」을 풀면 숫자 뒤에 단위를 붙여 둔다
          suffix={value.unlimited ? undefined : '명'}
          error={errors.capacity}
          labelHint={
            <Checkbox
              label='제한 없음'
              checked={value.unlimited}
              // 체크하면 입력값을 비운다 — 막아 둔 칸에 숫자가 남아 있으면 저장되는 값이 헷갈린다
              onChange={(ev) => onChange({ ...value, unlimited: ev.target.checked, capacity: '' })}
            />
          }
        />

        <ZoneValue as='div' when={mode === 'edit' && Boolean(value.deadline)}>
          <DatePicker
            id='deadline'
            label='모집 마감일'
            required
            value={value.deadline}
            onChange={(value) => set('deadline', value)}
            error={errors.deadline}
            help='신청폼 등록 후 스터디를 공개하면 모집이 시작됩니다.'
          />
        </ZoneValue>
      </div>

      <div className='grid gap-3 sm:grid-cols-2'>
        <ZoneValue as='div' when={flashDates && Boolean(value.startAt)}>
          <DatePicker
            id='startAt'
            label='진행 시작일'
            required={value.kind === 'CLUB'}
            min={value.kind === 'STUDY' ? value.kickoffAt || undefined : undefined}
            value={value.startAt}
            onChange={(value) => set('startAt', value)}
            error={errors.startAt}
            help={value.kind === 'CLUB' ? '기본값은 다음 달 첫 월요일입니다. 클럽 날짜는 한국 시간입니다.' : undefined}
          />
        </ZoneValue>

        <ZoneValue as='div' when={flashDates && Boolean(value.endAt)}>
          <DatePicker
            id='endAt'
            label='진행 종료일'
            min={endAtMin(value)}
            value={value.endAt}
            onChange={(value) => set('endAt', value)}
            required={value.kind === 'CLUB'}
            disabled={endAtLocked}
            error={errors.endAt}
            helper={endAtLocked ? '끝난 스터디는 종료일을 바꿀 수 없습니다' : undefined}
            help={
              value.kind === 'CLUB'
                ? '기본값은 그다음 달 첫 월요일 전날입니다. 이날까지 출석 칸이 생깁니다.'
                : '이날까지 진행하고, 다음 날 0시에 참여자가 완료로 바뀝니다. 비우면 끝나지 않습니다'
            }
          />
        </ZoneValue>
      </div>

      <MarkdownEditor
        label='상세 설명'
        rows={8}
        value={value.description}
        onChange={(next) => set('description', next)}
        help={MARKDOWN_HINT}
        renderPreview={(text) => <MarkdownLite text={text} className='whitespace-pre-line type-body-md type-prose' />}
      />

      <ThumbnailField
        value={value}
        error={errors.thumbnailUrl}
        onChange={onChange}
        onUploadingChange={onUploadingChange}
      />

      <Input
        label='디스코드 채널 주소'
        value={value.discordUrl}
        onChange={(ev) => set('discordUrl', ev.target.value)}
        placeholder='https://discord.com/channels/…'
        error={errors.discordUrl}
      />

      <Input
        label='자료 드라이브 주소'
        value={value.driveUrl}
        onChange={(ev) => set('driveUrl', ev.target.value)}
        placeholder='https://drive.google.com/…'
        error={errors.driveUrl}
      />
    </div>
  );
}
