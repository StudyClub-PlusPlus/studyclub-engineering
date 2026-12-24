import { memberTimeZones, recruitmentLocationLabel } from '@studyclub/utils';
import { studyTimes, mockViewerZone } from '../timezone';
import { HttpResponse } from 'msw';

import { studies } from '../../data';
import { apiStudies, findApiStudyDetail, findApiApplicationForm, type ApiPage, type ApiStudy } from '../data';
import { mockClient, type MockResolveContext } from '../utils';

const emptyPage: ApiPage<ApiStudy> = { items: [], total: 0, offset: 0, limit: 100 };

export const studiesHandlers = mockClient.createHandlerGroup('/api/studies', [
  {
    method: 'POST',
    path: '/:id/applications',
    presets: [
      {
        label: '신청 성공',
        status: 201,
        response: () => new HttpResponse(null, { status: 201, headers: { Location: '/api/studies/1/applications/1' } }),
      },
      {
        label: '이미 신청',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '이미 신청한 스터디입니다.' },
      },
      {
        label: '모집 마감',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '모집이 마감되었습니다.' },
      },
      {
        label: '정원 초과',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '정원이 가득 찼습니다.' },
      },
      {
        label: '디스코드 미연동',
        status: 403,
        response: { errorCode: 'FORBIDDEN', errorMessage: '디스코드 연동이 필요합니다.' },
      },
      {
        label: '이미 참여 중',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '이미 참여 중인 스터디입니다.' },
      },
      {
        label: '참여 중단됨',
        status: 409,
        response: { errorCode: 'STUDY_WITHDRAWN', errorMessage: '참여 중단된 스터디는 다시 신청할 수 없어요.' },
      },
      {
        label: '신청 폼 변경됨',
        status: 409,
        response: {
          errorCode: 'APPLICATION_FORM_CHANGED',
          errorMessage: '신청 폼이 변경되었습니다. 변경된 질문을 확인해 주세요.',
        },
      },
      {
        label: '서버 오류',
        status: 500,
        response: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류가 발생했습니다.' },
      },
    ],
  },
  {
    method: 'GET',
    path: '/:id/applications/me',
    presets: [
      {
        label: '신청 안 함',
        status: 200,
        response: { applied: false, applicationId: null, submittedAt: null, withdrawn: false },
      },
      {
        label: '신청함',
        status: 200,
        response: { applied: true, applicationId: 1, submittedAt: '2026-10-01T12:00:00Z', withdrawn: false },
      },
      {
        label: '참여 중단됨',
        status: 200,
        response: { applied: true, applicationId: 1, submittedAt: '2026-10-01T12:00:00Z', withdrawn: true },
      },
      {
        label: '서버 오류',
        status: 500,
        response: { errorCode: 'INTERNAL_ERROR', errorMessage: '서버 오류가 발생했습니다.' },
      },
    ],
  },
  {
    method: 'GET',
    path: '/:id/application-form',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params }: MockResolveContext) => {
          const form = findApiApplicationForm(Number(params.id));
          if (!form) return HttpResponse.json({ errorMessage: '스터디를 찾을 수 없습니다.' }, { status: 404 });
          return form;
        },
      },
      { label: '찾을 수 없음', status: 404, response: { errorMessage: '스터디를 찾을 수 없습니다.' } },
      { label: '서버 오류', status: 500, response: { errorMessage: '서버 오류가 발생했습니다.' } },
    ],
  },
  {
    method: 'GET',
    path: '/',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ request }: MockResolveContext) => {
          const url = new URL(request.url);
          let items = [...apiStudies];

          const keyword = url.searchParams.get('keyword')?.toLowerCase();
          if (keyword)
            items = items.filter(
              (s) => s.title.toLowerCase().includes(keyword) || s.oneLineSummary.toLowerCase().includes(keyword),
            );

          const status = url.searchParams.get('status');
          if (status) items = items.filter((s) => s.phase === status);

          const category = url.searchParams.get('category');
          if (category) items = items.filter((s) => s.category === category);

          const region = url.searchParams.get('recruitmentZone');
          if (region)
            items = items.filter(
              (s) => s.recruitmentTimeZones.mode !== 'selected' || s.recruitmentTimeZones.zones.includes(region),
            );

          const sort = url.searchParams.get('sort');
          if (sort === 'DEADLINE')
            items = items.sort((a, b) => (a.recruitDeadlineAt ?? '').localeCompare(b.recruitDeadlineAt ?? ''));
          else if (sort === 'PARTICIPANTS') items = items.sort((a, b) => b.currentApplicants - a.currentApplicants);

          const zone = mockViewerZone(request);
          return {
            items: items.map((study) => studyTimes(study, zone)),
            total: items.length,
            offset: 0,
            limit: 100,
            displayTimeZone: zone,
          };
        },
      },
      { label: '빈 목록', status: 200, response: emptyPage },
      { label: '서버 오류', status: 500, response: { errorMessage: '서버 오류가 발생했습니다.' } },
    ],
  },
  {
    method: 'GET',
    path: '/recruitment-zones',
    presets: [
      {
        label: '정상',
        status: 200,
        response: () => ({
          items: memberTimeZones(
            '',
            'ko',
            apiStudies.filter((s) => s.status !== 'DRAFT').flatMap((s) => s.recruitmentTimeZones.zones),
          ).map((timeZone) => ({ timeZone, recruitmentZoneShortLabel: recruitmentLocationLabel(timeZone, 'ko') })),
        }),
      },
    ],
  },
  {
    method: 'GET',
    path: '/:id',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const detail = findApiStudyDetail(Number(params.id));
          if (!detail) return HttpResponse.json({ errorMessage: '스터디를 찾을 수 없습니다.' }, { status: 404 });
          return studyTimes(
            detail,
            new URL(request.url).searchParams.get('displayTimeZone') ?? mockViewerZone(request),
          );
        },
      },
      {
        label: '찾을 수 없음',
        status: 404,
        response: { errorMessage: '스터디를 찾을 수 없습니다.' },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '서버 오류가 발생했습니다.' } },
    ],
  },
  {
    method: 'POST',
    path: '/:id/views',
    presets: [{ label: '기록', status: 200, response: { viewCount: 13 } }],
  },
  {
    method: 'PATCH',
    path: '/:id',
    presets: [
      { label: '성공', status: 200, response: null },
      { label: '서버 오류', status: 500, response: { errorMessage: '수정에 실패했습니다.' } },
    ],
  },
  {
    method: 'DELETE',
    path: '/:id',
    presets: [
      { label: '성공', status: 200, response: null },
      { label: '서버 오류', status: 500, response: { errorMessage: '삭제에 실패했습니다.' } },
    ],
  },
]);

export const adminStudiesHandlers = mockClient.createHandlerGroup('/api/admin/studies', [
  {
    method: 'GET',
    path: '/:id/application-form',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const detail = findApiStudyDetail(Number(params.id));
          if (!detail) return HttpResponse.json({ errorMessage: '스터디를 찾을 수 없습니다.' }, { status: 404 });
          // 클럽 기수는 사용자 사이트와 같은 폼 — 출석 판 신청 답 열 머리가 되는 「출석부 표시」 질문이 들어 있다
          const clubForm = findApiApplicationForm(detail.id);
          if (clubForm?.questions.some((q) => q.showInRoster))
            return {
              studyId: detail.id,
              title: detail.title,
              description: detail.oneLineSummary,
              questions: clubForm.questions,
            };
          return {
            studyId: detail.id,
            title: detail.title,
            description: detail.oneLineSummary,
            questions: [
              {
                id: 'motivation',
                label: '이 스터디에 참여하고 싶은 이유를 알려 주세요.',
                type: 'TEXTAREA',
                required: true,
                description: '함께 공부하고 싶은 내용도 적어 주세요.',
              },
            ],
          };
        },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '신청 폼을 불러오지 못했습니다.' } },
    ],
  },
  {
    method: 'PUT',
    path: '/:id/application-form',
    presets: [
      {
        label: '성공',
        status: 200,
        response: async ({ request, params }: MockResolveContext) => ({
          studyId: Number(params.id),
          ...(await request.json()),
        }),
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '신청 폼을 저장하지 못했습니다.' } },
    ],
  },
  // '/:id' 보다 앞에 둔다 — 뒤면 'club-period' 가 id 로 잡힌다
  {
    method: 'GET',
    path: '/club-period',
    presets: [{ label: '성공', status: 200, response: { startDate: '2027-01-04', endDate: '2027-01-31' } }],
  },
  {
    method: 'GET',
    path: '/:id',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const detail = findApiStudyDetail(Number(params.id));
          if (!detail) return HttpResponse.json({ errorMessage: '스터디를 찾을 수 없습니다.' }, { status: 404 });
          return studyTimes(
            detail,
            new URL(request.url).searchParams.get('displayTimeZone') ?? mockViewerZone(request),
          );
        },
      },
      {
        label: '찾을 수 없음',
        status: 404,
        response: { errorMessage: '스터디를 찾을 수 없습니다.' },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '서버 오류가 발생했습니다.' } },
    ],
  },
  // 목록은 백오피스 서버 컴포넌트가 받는다(e2e mock-api). 브라우저는 클럽 출석 판의 달 넘기기(같은 클럽 기수 찾기)만 부른다
  {
    method: 'GET',
    path: '/',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ request }: MockResolveContext) => {
          const url = new URL(request.url);
          const kind = url.searchParams.get('studyKind');
          const keyword = url.searchParams.get('keyword')?.toLowerCase();
          const items = studies
            .filter((s) => !kind || (s.kind === 'club' ? 'CLUB' : 'STUDY') === kind)
            .filter((s) => !keyword || s.title.ko.toLowerCase().includes(keyword))
            .map((s) => ({
              studyId: s.study_id,
              programId: Number(s.program?.id ?? s.study_id),
              title: s.title.ko,
              studyKind: s.kind === 'club' ? 'CLUB' : 'STUDY',
              startAt: s.startAt ? `${s.startAt}T00:00:00+09:00` : null,
            }));
          return { items, total: items.length, offset: 0, limit: 100 };
        },
      },
    ],
  },
  {
    method: 'POST',
    path: '/',
    presets: [
      {
        label: '생성 성공',
        status: 201,
        response: () =>
          new HttpResponse(null, {
            status: 201,
            headers: { Location: '/api/admin/studies/1' },
          }),
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '스터디 등록에 실패했습니다.' } },
    ],
  },
  {
    method: 'PATCH',
    path: '/:id',
    presets: [
      { label: '성공', status: 200, response: null },
      { label: '서버 오류', status: 500, response: { errorMessage: '수정에 실패했습니다.' } },
    ],
  },
  {
    method: 'DELETE',
    path: '/:id',
    presets: [
      { label: '성공', status: 200, response: null },
      { label: '서버 오류', status: 500, response: { errorMessage: '삭제에 실패했습니다.' } },
    ],
  },
  // 공개(= 모집 시작) · 공개 취소 — 실제 서버는 204. mock 은 목록 상태를 바꾸지 않는다
  {
    method: 'POST',
    path: '/:id/publish',
    presets: [
      { label: '성공', status: 204, response: null },
      {
        label: '신청 폼 없음',
        status: 409,
        response: { errorCode: 'APPLICATION_FORM_REQUIRED', errorMessage: '신청 폼을 먼저 연결하세요.' },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '공개하지 못했습니다.' } },
    ],
  },
  {
    method: 'POST',
    path: '/:id/unpublish',
    presets: [
      { label: '성공', status: 204, response: null },
      {
        label: '공개 중 아님',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '공개 중인 스터디만 공개 취소할 수 있습니다.' },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '공개를 취소하지 못했습니다.' } },
    ],
  },
  {
    method: 'GET',
    path: '/:id/next-cohort',
    presets: [
      {
        label: '성공',
        status: 200,
        response: { startDate: '2027-01-04', endDate: '2027-01-31', recruitDeadlineDate: '2027-01-03' },
      },
    ],
  },
  // 다음 달 기수 만들기 (specs/club-cohort) — 실제 서버는 201 + 새 기수 ID · 이어서 참여 인원. mock 은 기수를 만들지 않는다
  {
    method: 'POST',
    path: '/:id/next-cohort',
    presets: [
      { label: '성공', status: 201, response: { studyId: 1, carried: 3 } },
      {
        label: '다음 달 기수 있음',
        status: 409,
        response: { errorCode: 'CONFLICT', errorMessage: '다음 달 기수가 이미 있습니다.' },
      },
      {
        label: '정원 부족',
        status: 400,
        response: {
          errorCode: 'INVALID_INPUT',
          errorMessage: 'capacity: 이어서 참여하는 인원보다 작을 수 없습니다.',
        },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '다음 달 기수를 만들지 못했습니다.' } },
    ],
  },
  // 운영 종료 — 실제 서버는 204. mock 은 상세 상태를 바꾸지 않는다
  {
    method: 'POST',
    path: '/:id/close',
    presets: [
      { label: '성공', status: 204, response: null },
      {
        label: '종료 전',
        status: 409,
        response: { errorCode: 'STUDY_NOT_ENDED', errorMessage: '종료된 스터디만 운영 종료할 수 있습니다.' },
      },
      {
        label: '최신 기수 아님',
        status: 409,
        response: { errorCode: 'STUDY_NOT_LATEST_COHORT', errorMessage: '가장 최신 기수만 운영 종료할 수 있습니다.' },
      },
      {
        label: '이미 운영 종료',
        status: 409,
        response: { errorCode: 'STUDY_ALREADY_CLOSED', errorMessage: '이미 운영 종료한 스터디입니다.' },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '운영 종료하지 못했습니다.' } },
    ],
  },
]);

export const adminStudyProgramsHandlers = mockClient.createHandlerGroup('/api/admin/study-programs', [
  {
    method: 'GET',
    path: '/',
    presets: [
      {
        label: '정상',
        status: 200,
        response: {
          items: [
            { id: 1, name: '웹 프론트엔드 심화 클럽', kind: 'CLUB', latestStudyId: 1 },
            { id: 2, name: '백엔드 아키텍처 클럽', kind: 'CLUB', latestStudyId: 2 },
          ],
        },
      },
      { label: '빈 목록', status: 200, response: { items: [] } },
      { label: '서버 오류', status: 500, response: { errorMessage: '서버 오류가 발생했습니다.' } },
    ],
  },
]);