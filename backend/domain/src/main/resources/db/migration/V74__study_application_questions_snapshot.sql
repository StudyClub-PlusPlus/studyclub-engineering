-- V74 — 신청 당시 질문 사본 (specs/study-application/spec.md 「신청 질문의 보존」, docs/erd/STUDY_APPLICATION.md)
-- 기존 행은 채우지 않는다. 그 기수 폼을 처음 저장할 때 서버가 저장 전 질문으로 채운다.

ALTER TABLE STUDY_APPLICATION ADD COLUMN QUESTIONS_SNAPSHOT JSON NULL AFTER FORM_ANSWER;
