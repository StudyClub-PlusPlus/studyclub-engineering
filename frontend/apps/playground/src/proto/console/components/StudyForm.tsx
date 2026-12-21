'use client';

import { useState, useRef, type ChangeEvent } from 'react';

import { tx } from '@console/lib/l10n';
import { MARKDOWN_HINT } from '@core/components/ApplicationFormUi';
import { recruitmentTimeZones } from '@core/lib/recruitment-timezones';
import { isValidZone } from '@core/lib/schedule-timezone';
import { programs, studies } from '@studyclub/mock';
import { type Study, type StudyKind, type RecruitmentTimeZones } from '@studyclub/types';
import {
  Button,
  Checkbox,
  DatePicker,
  FilterChip,
  HelpPopover,
  Input,
  Modal,
  Radio,
  Segmented,
  Textarea,
  TimePicker,
} from '@studyclub/ui';
import { STUDY_CATEGORIES, categoriesOf, toISODate } from '@studyclub/utils';
import { Search } from 'lucide-react';

import { RecruitmentTimeZoneField } from './RecruitmentTimeZoneField';
import { canCopyStudy } from '../lib/reused-drafts';
import { recruitmentDeadlineDate } from '@/proto/lib/recruitment-deadline';

/**
 * 스터디 입력 폼 — **등록 팝업과 정보 탭이 나눠 쓴다.**
 *
 * 폼을 두 벌 만들면 항목이 갈라져 "등록에는 있는데 수정에는 없는 칸"이 생기고, 운영자는 화면마다
 * 다른 것을 외워야 한다. 여기 하나만 고치면 두 화면이 같이 바뀐다.
 *
 * 제외 항목과 근거:
 * - 진행 형식(온/오프라인): 전 스터디 온라인 운영이라 선택지가 무의미
 * - 신청 링크: 사이트 자체가 신청 창구. 외부 폼 링크를 받지 않음
 * - 모집 시작일: 마감일만 관리 (모집 상태 판정 축이 마감일 하나) — **진행 시작일과는 다른 값이다.** 진행
 *   시작일(STUDY.START_AT)은 여기서 받는다
 * - 상시 모집: 없다. 마감일은 필수이고, 이어지는 참여는 클럽의 기수 이월로 표현한다
 *
 * **프로그램은 따로 등록하지 않고 이 폼에서 함께 다룬다.** 프로그램은 제목·종류뿐이고 기수 없는 프로그램은
 * 의미가 없다. 등록 모드는 늘 새 프로그램(첫 기수와 함께 만든다)이고 종류만 고른다.
 * 클럽의 다음 기수는 클럽 운영 › 기수가 만든다 (POL-0012).
 * 수정 모드에서는 프로그램과 종류를 읽기 전용으로 보인다 — **종류는 한 번 정하면 바꾸지 못한다.**
 */

export const KIND_LABEL: Record<StudyKind, string> = { study: '스터디', club: '클럽' };

export type FormMode = 'create' | 'edit';

/**
 * 제목 한도 = **카드에서 잘리지 않는 길이**. 글자 수가 아니라 **폭**으로 센다.
 *
 * 한글 한 자는 영문 두 자만큼 넓다. 글자 수로 재면 「한글이면 20자, 영어면 40자」라는 두 규칙이
 * 생기는데, 「최신 LLM Advanced 스터디」처럼 섞인 제목은 어느 쪽으로 셀지 정할 수 없다.
 * 폭 하나로 재면 규칙도 하나고 섞인 제목도 저절로 맞는다 — **한글 20자 = 영문 40자 = 폭 40**.
 *
 * 근거: 카드 제목 영역 315px · 24px extrabold · 2줄 clamp 조건에서 무작위 한글 제목 5,000건을
 * 렌더해 측정 → 25자(폭 50)부터 3줄로 넘어가 말줄임 발생. 폭 40 은 그보다 안쪽이다.
 */
export const TITLE_MAX_WIDTH = 40;

/** 한글·전각은 2, 그 밖은 1. 세는 법은 화면과 서버가 같아야 한다. */
export function titleWidth(s: string): number {
  let w = 0;
  for (const ch of s)
    w += /[\u1100-\u11FF\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch)
      ? 2
      : 1;
  return w;
}
/** 카드 한 줄 소개가 줄바꿈 없이 한 줄로 유지되는 최대 글자수. */
export const SUMMARY_RECOMMENDED = 25;

/**
 * 상세 설명 기본 템플릿 — **등록할 때 미리 채워 둔다.** 마크다운을 쓸 수 있다.
 *
 * 빈 칸에서 시작하면 공고마다 항목과 순서가 달라진다. 킥오프·문의처럼 별도 칸이 없는 내용은
 * 「특이사항」에 적는다.
 */
export const DESCRIPTION_TEMPLATE = `## 목표


## 진행 방식


## 참가 대상


## 특이사항
`;

export type StudyFormValues = {
  sourceId?: string;
  /** 등록에서만 고른다. 수정 모드는 늘 `existing` — 프로그램은 바꾸지 않는다. */
  programMode: 'new' | 'existing';
  /** `existing` 일 때 붙일 프로그램. */
  programId: string;
  /** 프로그램 종류. 새 프로그램을 만들 때만 정하고, 그 뒤로는 바꾸지 못한다. */
  kind: StudyKind;
  title: string;
  summary: string;
  description: string;
  /** 카테고리 — 한 개만 고른다. `STUDY.CATEGORY` 는 단일 값이다(다중 카테고리는 지원하지 않는다). */
  category: string;
  deadline: string;
  /**
   * 모집 정원(명). 「제한 없음」을 체크하면 입력을 막고 비운다.
   * 현재 참여자 수는 입력값이 아니라 신청 명부에서 계산되어 목록에 뜬다.
   */
  capacity: string;
  /** 정원 제한 없음. 체크하면 `capacity` 는 늘 빈 값이다. */
  unlimited: boolean;
  /**
   * 모집 때 알리는 일정 문구. 비워 두면 신청 화면에 일정 미정으로 안내한다.
   *
   * 실제로 회차를 만드는 요일·시간은 여기가 아니라 **반**이 갖는다 (크루 탭에서 정한다).
   */
  schedule: string;
  /** 모집 범위이며 반 일정의 기준 시간대는 바꾸지 않는다. */
  recruitmentTimeZones: RecruitmentTimeZones;
  /**
   * STUDY.THUMBNAIL_URL. 선택 입력 — 비우면 목록·상세가 카테고리 기반 기본 이미지를 쓴다.
   * 업로드한 파일의 미리보기 값(blob: URL)이 프로토타입 한정으로 여기 들어간다 — 실제 업로드
   * 엔드포인트가 없어 별도 스토리지에 올리지 못한다. THUMBNAIL_URL 은 VARCHAR(2048)이라 파일을
   * data URL로 직접 넣을 수 없다 — 실제 연동 시엔 presigned-upload 로 받은 짧은 호스팅 URL이어야 한다.
   */
  thumbnail: string;
  /** 진행 시작일(STUDY.START_AT). 모임이 실제로 시작하는 날 — 모집 마감일·「진행 일정」 문구와는 다른 값이다. 선택 입력. */
  startAt: string;
  /** STUDY.DISCORD_CHANNEL_URL. 선택 입력 — 채널을 아직 안 만들었으면 비워 둔다. */
  discordUrl: string;
  /** STUDY.DRIVE_URL. 선택 입력. */
  driveUrl: string;
  /** STUDY 종류의 킥오프 날짜(`yyyy-mm-dd`). CLUB 에는 없고, STUDY 등록 시 필수. */
  kickoffAt: string;
  /** 킥오프 시각(`HH:mm`). */
  kickoffTime: string;
  /** 진행 종료일 — 이날까지 진행한다. 선택 입력. */
  endAt: string;
};

export const EMPTY_FORM: StudyFormValues = {
  programMode: 'new',
  programId: '',
  kind: 'study',
  title: '',
  summary: '',
  description: DESCRIPTION_TEMPLATE,
  category: '',
  deadline: '',
  capacity: '',
  unlimited: true,
  schedule: '',
  recruitmentTimeZones: { mode: 'unset', zones: [] },
  thumbnail: '',
  startAt: '',
  discordUrl: '',
  driveUrl: '',
  kickoffAt: '',
  kickoffTime: '',
  endAt: '',
};

/** 기존 스터디를 폼 값으로 되돌린다. 화면에 보이는 값과 폼 값이 같아야 편집이 성립한다. */
export function studyToForm(study: Study, zone = 'Asia/Seoul'): StudyFormValues {
  const deadline = recruitmentDeadlineDate(study, zone) ?? '';
  return {
    programMode: 'existing',
    programId: study.program?.id ?? '',
    kind: study.program?.kind ?? 'study',
    kickoffAt: study.kickoffAt?.slice(0, 10) ?? '',
    kickoffTime: study.kickoffAt?.slice(11, 16) ?? '',
    endAt: toISODate(study.endAt) ?? '',
    title: tx(study.title),
    summary: tx(study.summary),
    description: tx(study.description),
    category: categoriesOf(study)[0] ?? '',
    deadline,
    capacity: study.recruitment?.capacity ? String(study.recruitment.capacity) : '',
    unlimited: !study.recruitment?.capacity,
    schedule: tx(study.schedule),
    recruitmentTimeZones: recruitmentTimeZones(study),
    thumbnail: study.image ?? '',
    startAt: toISODate(study.startAt) ?? '',
    discordUrl: study.discord_url ?? '',
    driveUrl: study.driveUrl ?? '',
  };
}

export function copyStudyForm(source: Study): StudyFormValues {
  const { title, summary, description, category, thumbnail } = studyToForm(source);
  return { ...EMPTY_FORM, sourceId: source.id, title, summary, description, category, thumbnail };
}

export type StudyFormErrors = Partial<Record<keyof StudyFormValues, string>>;

export function validateStudyForm(f: StudyFormValues): StudyFormErrors {
  const e: StudyFormErrors = {};
  if (!f.title.trim()) e.title = '제목을 입력하세요.';
  else if (titleWidth(f.title.trim()) > TITLE_MAX_WIDTH) e.title = '한글 20자(영문 40자) 이내로 입력하세요.';
  if (!f.summary.trim()) e.summary = '한 줄 소개를 입력하세요.';
  if (!f.category) e.category = '카테고리를 선택하세요.';
  const kickoffRequired = f.programMode === 'new' && f.kind === 'study';
  if (!f.kickoffAt && (kickoffRequired || f.kickoffTime)) e.kickoffAt = '킥오프 일자를 입력하세요.';
  else if (!f.kickoffTime && (kickoffRequired || f.kickoffAt)) e.kickoffTime = '킥오프 시각을 입력하세요.';
  else if (f.kind === 'study' && f.startAt && f.kickoffAt > f.startAt)
    e.kickoffAt = '킥오프는 진행 시작일보다 늦을 수 없어요.';
  if (f.startAt && f.endAt && f.endAt < f.startAt) e.endAt = '진행 종료일은 진행 시작일보다 빠를 수 없어요.';
  else if (f.deadline && f.endAt && f.endAt <= f.deadline)
    e.endAt = '진행 종료일은 모집 마감일 다음 날부터 고를 수 있어요.';
  if (!f.deadline) e.deadline = '모집 마감일을 입력하세요.';
  if (f.kind === 'club' && !f.startAt) e.startAt = '진행 시작일을 입력하세요.';
  if (!f.unlimited && !/^[1-9]\d*$/.test(f.capacity.trim()))
    e.capacity = '1 이상의 정수로 입력하세요. 제한이 없으면 「제한 없음」을 체크하세요.';
  if (
    f.recruitmentTimeZones.mode === 'selected' &&
    (!f.recruitmentTimeZones.zones.length || !f.recruitmentTimeZones.zones.every(isValidZone))
  )
    e.recruitmentTimeZones = '시간대를 하나 이상 선택하세요.';
  const isUrl = (v: string) => /^https?:\/\/.+/i.test(v.trim());
  if (f.discordUrl.trim() && !isUrl(f.discordUrl)) e.discordUrl = 'http(s):// 로 시작하는 주소를 입력하세요.';
  if (f.driveUrl.trim() && !isUrl(f.driveUrl)) e.driveUrl = 'http(s):// 로 시작하는 주소를 입력하세요.';
  return e;
}

/** 권장 길이 대비 현재 글자수. 넘으면 주황 — 경고일 뿐 저장을 막지 않는다. */
function CharCount({ len, max, anno }: { len: number; max: number; anno?: string }) {
  return (
    <span data-anno={anno} className={`tnum ${len > max ? 'text-warning-700' : 'text-fg-placeholder'}`}>
      {len}/{max}
    </span>
  );
}

const COPY_SOURCE_LIMIT = 20;

/**
 * 「종료 스터디 재활용」 — 검색어를 넣고 Enter 를 누르거나 칸 밖을 누르면 찾고, 결과를 칸 아래에 늘어놓는다.
 * 방향키는 표시만 옮기고, 포인터로 누르거나 Enter 를 쳐야 원본을 가져온다.
 */
function CopySourceSearch({ sourceId, onSelect }: { sourceId?: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const pointerPick = useRef(false);

  // TODO(api): GET /api/admin/studies/copy-sources?keyword=&limit=20
  const matches = searched
    ? studies
        .filter(canCopyStudy)
        .filter((study) =>
          `${tx(study.title)} ${tx(study.summary)}`.toLocaleLowerCase().includes(searched.toLocaleLowerCase()),
        )
        .sort((a, b) => b.study_id - a.study_id)
    : [];
  const shown = matches.slice(0, COPY_SOURCE_LIMIT);
  const exact = shown.filter((study) => tx(study.title).trim().toLocaleLowerCase() === searched?.toLocaleLowerCase());
  const results = [...exact, ...shown.filter((study) => !exact.includes(study))];
  const selected = studies.find((study) => study.id === sourceId);
  const rows = selected && !results.includes(selected) ? [selected, ...results] : results;
  const checked = marked ?? sourceId;

  function search() {
    const keyword = query.trim();
    setSearched(keyword || null);
    if (keyword !== searched) setMarked(null);
  }
  function pick(id: string | undefined) {
    if (id && id !== sourceId) onSelect(id);
  }

  return (
    <div className='flex flex-col gap-2'>
      <Input
        label='종료 스터디 재활용'
        help='종료 스터디의 제목, 한 줄 소개, 상세 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.'
        size='sm'
        leadingIcon={<Search size={14} />}
        placeholder='제목 · 한 줄 소개 검색'
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onBlur={search}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          search();
        }}
      />
      {rows.length > 0 && (
        <div
          data-anno='reuse:2-1'
          role='radiogroup'
          aria-label='검색 결과'
          className='flex max-h-48 flex-col gap-2 overflow-y-auto'
          onPointerDown={() => (pointerPick.current = true)}
          onKeyDown={(event) => {
            pointerPick.current = false;
            if (event.key !== 'Enter') return;
            event.preventDefault();
            pick(checked);
          }}
        >
          {rows.map((study) => (
            <Radio
              key={study.id}
              name='sourceStudy'
              label={`${tx(study.title)} · #${study.study_id}`}
              description={study.id === sourceId ? '가져온 원본' : undefined}
              checked={checked === study.id}
              onChange={() => setMarked(study.id)}
              onClick={() => {
                if (!pointerPick.current) return;
                pointerPick.current = false;
                pick(study.id);
              }}
            />
          ))}
        </div>
      )}
      {selected && (
        <div>
          <Button data-anno='reuse:2-2' variant='tertiary' size='sm' onClick={() => onSelect('')}>
            선택 해제
          </Button>
        </div>
      )}
      {searched && matches.length === 0 && (
        <p role='status' className='type-label-sm text-fg-muted'>
          검색 결과가 없습니다.
        </p>
      )}
      {matches.length > shown.length && (
        <p role='status' className='type-label-sm text-fg-muted'>
          {matches.length}건 중 {shown.length}건 · 검색어를 더 구체적으로 입력하세요.
        </p>
      )}
    </div>
  );
}

export function StudyForm({
  value,
  errors,
  onChange,
  mode = 'create',
}: {
  value: StudyFormValues;
  errors: StudyFormErrors;
  onChange: (next: StudyFormValues) => void;
  mode?: FormMode;
}) {
  const [pending, setPending] = useState<StudyFormValues | null>(null);
  function replace(next: StudyFormValues) {
    const hasInput =
      value.sourceId ||
      value.title ||
      value.summary ||
      value.description !== EMPTY_FORM.description ||
      value.thumbnail ||
      value.deadline ||
      value.schedule ||
      value.capacity ||
      !value.unlimited ||
      value.startAt ||
      value.discordUrl ||
      value.driveUrl ||
      value.recruitmentTimeZones.mode !== EMPTY_FORM.recruitmentTimeZones.mode;
    if (hasInput) setPending(next);
    else onChange(next);
  }
  const set = <K extends keyof StudyFormValues>(key: K, v: StudyFormValues[K]) => onChange({ ...value, [key]: v });

  return (
    <div className='flex flex-col gap-3'>
      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        title='입력한 내용을 바꿀까요?'
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setPending(null)}>
              취소
            </Button>
            <Button
              onClick={() => {
                if (pending) onChange(pending);
                setPending(null);
              }}
            >
              바꾸기
            </Button>
          </>
        }
      >
        작성한 내용이 선택한 스터디의 내용으로 바뀝니다.
      </Modal>
      <div data-anno='11'>
        <ProgramField mode={mode} value={value} onChange={replace} />
      </div>
      {mode === 'create' && value.programMode === 'new' && value.kind === 'study' && (
        <div data-anno='reuse:2'>
          <CopySourceSearch
            sourceId={value.sourceId}
            onSelect={(id) => {
              const source = studies.find((study) => study.id === id);
              replace(source ? copyStudyForm(source) : EMPTY_FORM);
            }}
          />
        </div>
      )}

      <div data-anno='4'>
        <CategoryField value={value.category} error={errors.category} onChange={(next) => set('category', next)} />
      </div>

      <div data-anno='2'>
        <Input
          label='제목'
          required
          value={value.title}
          onChange={(ev) => set('title', ev.target.value)}
          error={errors.title}
          labelHint={<CharCount anno='2-1' len={titleWidth(value.title.trim())} max={TITLE_MAX_WIDTH} />}
        />
      </div>

      <div data-anno='16'>
        <RecruitmentTimeZoneField
          value={value.recruitmentTimeZones}
          onChange={(next) => set('recruitmentTimeZones', next)}
          error={errors.recruitmentTimeZones}
        />
      </div>

      <div data-anno='3'>
        <Input
          label='한 줄 소개'
          required
          value={value.summary}
          onChange={(ev) => set('summary', ev.target.value)}
          placeholder='AI 논문을 함께 읽고 토론합니다.'
          error={errors.summary}
          labelHint={<CharCount anno='3-1' len={value.summary.trim().length} max={SUMMARY_RECOMMENDED} />}
        />
      </div>

      <div data-anno='6'>
        <Input
          label='진행 일정'
          value={value.schedule}
          onChange={(ev) => set('schedule', ev.target.value)}
          placeholder='매주 목 20:00 KST · 8주 과정'
        />
      </div>

      {value.kind === 'study' && (
        <div data-anno='18' className='grid gap-3 sm:grid-cols-2'>
          <DatePicker
            label='킥오프 일자'
            required
            max={value.startAt || undefined}
            value={value.kickoffAt}
            onChange={(v) => set('kickoffAt', v)}
            error={errors.kickoffAt}
          />
          <TimePicker
            label='킥오프 시각'
            required
            value={value.kickoffTime}
            onChange={(v) => set('kickoffTime', v)}
            error={errors.kickoffTime}
          />
        </div>
      )}

      <div className='grid gap-3 sm:grid-cols-2'>
        <div data-anno='10'>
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
              <span data-anno='10-1'>
                <Checkbox
                  label='제한 없음'
                  checked={value.unlimited}
                  // 체크하면 입력값을 비운다 — 막아 둔 칸에 숫자가 남아 있으면 저장되는 값이 헷갈린다
                  onChange={(ev) => onChange({ ...value, unlimited: ev.target.checked, capacity: '' })}
                />
              </span>
            }
          />
        </div>

        <div data-anno='7'>
          <DatePicker
            label='모집 마감일'
            required
            value={value.deadline}
            onChange={(value) => set('deadline', value)}
            error={errors.deadline}
            help='신청폼 등록 후 스터디를 공개하면 모집이 시작됩니다.'
          />
        </div>
      </div>

      <div className='grid gap-3 sm:grid-cols-2'>
        <div data-anno='13'>
          <DatePicker
            label='진행 시작일'
            required={value.kind === 'club'}
            value={value.startAt}
            onChange={(value) => set('startAt', value)}
            error={errors.startAt}
          />
        </div>

        <div data-anno='19'>
          <DatePicker
            label='진행 종료일'
            min={value.startAt || undefined}
            value={value.endAt}
            onChange={(v) => set('endAt', v)}
            error={errors.endAt}
          />
        </div>
      </div>

      <div data-anno='5'>
        <Textarea
          label='상세 설명'
          rows={8}
          value={value.description}
          onChange={(ev) => set('description', ev.target.value)}
          help={MARKDOWN_HINT}
        />
      </div>

      <div data-anno='17'>
        <ThumbnailField value={value.thumbnail} onChange={(next) => set('thumbnail', next)} />
      </div>

      <div data-anno='14'>
        <Input
          label='디스코드 채널 주소'
          value={value.discordUrl}
          onChange={(ev) => set('discordUrl', ev.target.value)}
          placeholder='https://discord.com/channels/…'
          error={errors.discordUrl}
        />
      </div>

      <div data-anno='15'>
        <Input
          label='자료 드라이브 주소'
          value={value.driveUrl}
          onChange={(ev) => set('driveUrl', ev.target.value)}
          placeholder='https://drive.google.com/…'
          error={errors.driveUrl}
        />
      </div>
    </div>
  );
}

/**
 * 썸네일 — **선택 입력.** 목록·상세 카드에 쓸 이미지를 올린다. 비우면 카테고리 기반 기본 이미지를 쓴다
 * (아래 목록 카드가 늘 그렇게 동작해 왔다 — 이 필드는 그 기본값을 덮어쓰는 자리다).
 *
 * 실제 업로드 엔드포인트가 아직 없다 — 고른 파일은 이 화면 안에서만 보이는 미리보기(`blob:` URL)로
 * 남고, 새로고침하면 사라진다. 실제 연동 시엔 여기서 파일을 스토리지에 먼저 올리고, 돌아온 짧은
 * 호스팅 URL을 `STUDY.THUMBNAIL_URL`(VARCHAR(2048))에 넣어야 한다 — data URL은 못 들어간다.
 */
export function ThumbnailField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = ''; // 같은 파일을 다시 골라도 onChange 가 일어나게 비워 둔다
    if (!file) return;
    if (value.startsWith('blob:')) URL.revokeObjectURL(value); // 미리보기 하나만 살아 있으면 된다
    onChange(URL.createObjectURL(file));
  }

  function remove() {
    if (value.startsWith('blob:')) URL.revokeObjectURL(value);
    onChange('');
  }

  return (
    <div className='flex flex-col gap-1.5'>
      <span className='flex items-center gap-1'>
        <span className='type-label-lg text-fg'>썸네일</span>
        <HelpPopover label='썸네일 설명' className='-my-0.5'>
          비우면 카테고리에 맞는 기본 이미지가 쓰입니다
        </HelpPopover>
      </span>
      <div className='flex items-center gap-3'>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob: 미리보기는 next/image 최적화 대상이 아니다
          <img src={value} alt='' className='h-16 w-16 shrink-0 rounded-control border border-border object-cover' />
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
            <Button type='button' variant='secondary' size='sm' onClick={() => inputRef.current?.click()}>
              {value ? '다른 이미지로 바꾸기' : '이미지 업로드'}
            </Button>
            {value && (
              <Button type='button' variant='tertiary' size='sm' onClick={remove}>
                제거
              </Button>
            )}
          </div>
        </div>
        <input ref={inputRef} type='file' accept='image/*' onChange={pick} className='hidden' />
      </div>
    </div>
  );
}

/**
 * 카테고리 — **한 개만** 고른다. `STUDY.CATEGORY` 가 단일 값이라 폼도 단일 선택이다(다중 카테고리 미지원).
 *
 * 드롭다운을 쓰지 않는다. 열한 개뿐이라 펼쳐 놔도 스캔하기 어렵지 않고, 고른 것이 그 자리에서
 * 바로 보이는 편이 드롭다운을 열어 확인하는 것보다 빠르다.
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
        {STUDY_CATEGORIES.map((c) => {
          const on = value === c;
          return (
            <FilterChip
              key={c}
              role='radio'
              selected={on}
              selectMode='single'
              // 이미 고른 것을 다시 누르면 풀리지 않는다 — 카테고리는 필수라 항상 하나는 고른 상태를 유지한다
              onClick={() => onChange(c)}
            >
              {c}
            </FilterChip>
          );
        })}
      </div>

      {error && <p className='type-label-sm text-error-600'>{error}</p>}
    </div>
  );
}

/**
 * 프로그램 — 등록이면 늘 새 프로그램(종류만 고른다), 수정이면 읽기 전용.
 *
 * 기존 클럽에 기수를 붙이는 길은 없다 — 클럽 기수는 클럽 운영 › 기수의 「다음 기수」만 만든다 (POL-0012).
 *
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
  const current = programs.find((p) => p.id === value.programId);

  if (mode === 'edit') {
    return (
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control border border-border bg-surface-2 px-3 py-2.5 type-body-sm'>
        <span className='font-semibold text-neutral-800'>프로그램</span>
        <span className='min-w-0 truncate text-fg-secondary'>{current ? tx(current.title) : ''}</span>
        {/* 종류는 정하면 바꾸지 못한다 — 읽기 전용 */}
        <span data-anno='12' className='ml-auto type-label-sm text-fg-muted'>
          {KIND_LABEL[value.kind]} · 변경할 수 없음
        </span>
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
        <span data-anno='12-1' className='inline-flex'>
          <HelpPopover label='스터디 종류 설명' className='-my-0.5'>
            <span className='block'>
              스터디: 정해진 미팅 시각에 모여 진행합니다. 반별 네비게이터가 크루의 출석을 기록합니다.
            </span>
            <span className='mt-1 block'>
              클럽: 크루가 매일 참여를 인증하며 한 달씩 이어 갑니다. 네비게이터 없이 캡틴이 운영합니다.
            </span>
            <span className='mt-1 block'>종류는 바꿀 수 없습니다.</span>
          </HelpPopover>
        </span>
      </span>
      <div className='flex flex-wrap items-center gap-2 type-body-sm'>
        <Segmented
          aria-label='스터디 종류'
          selectionRole='radio'
          size='sm'
          options={(['study', 'club'] as StudyKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          value={value.kind}
          onChange={(k) => onChange({ ...(value.sourceId && k !== value.kind ? EMPTY_FORM : value), kind: k })}
        />
      </div>
    </div>
  );
}
