package com.studyclub.api.upload;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.api.auth.AccountDeletionService;
import com.studyclub.api.storage.ObjectStorage;
import com.studyclub.api.study.StudyCreateRequest;
import com.studyclub.api.study.StudyDateInput;
import com.studyclub.api.study.StudyService;
import com.studyclub.api.study.StudyUpdateRequest;
import com.studyclub.common.error.BusinessException;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.LeaveReason;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.storage.StorageObjectRepository;
import com.studyclub.domain.storage.StorageObjectStatus;
import com.studyclub.domain.storage.StoragePurpose;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** 스터디 썸네일 — 등록 · 교체(다른 운영자) · 지우기 · 스터디 삭제 · 올린 운영자 탈퇴 (docs/flows/image-upload.md). */
@SpringBootTest(
        properties = {
            "spring.datasource.url=jdbc:h2:mem:studythumbnail;MODE=MySQL;DB_CLOSE_DELAY=-1"
        })
class StudyThumbnailIntegrationTest {

    private static final String SEOUL = "Asia/Seoul";

    @Autowired StudyService studyService;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
    com.studyclub.api.application.StudyApplicationFormService formService;

    @Autowired UploadService uploadService;
    @Autowired StudyRepository studyRepository;
    @Autowired StorageObjectRepository storageObjectRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired AccountDeletionService accountDeletionService;
    @MockitoBean ObjectStorage storage;

    Map<String, byte[]> stored;

    @BeforeEach
    void setUp() {
        stored = UploadTestSupport.stubInMemory(storage);
    }

    private Long admin() {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        Account account =
                accountRepository.save(
                        new Account(
                                "st-" + suffix + "@example.com",
                                "account_" + suffix,
                                null,
                                SystemRole.ADMIN));
        account.completeOnboarding(
                "홍길동", "a" + suffix, "BE", "KR", "Seoul", "Asia/Seoul", Instant.now());
        return accountRepository.save(account).getId();
    }

    private Long upload(Long accountId, StoragePurpose purpose) {
        return uploadService.upload(accountId, purpose, UploadTestSupport.jpegWithGps()).fileId();
    }

    private Long createStudy(Long accountId, Long thumbnailFileId) {
        return studyService.create(
                accountId,
                new StudyCreateRequest(
                        null,
                        StudyKind.STUDY,
                        "썸네일 스터디",
                        "소개",
                        null,
                        StudyCategory.ALGORITHM,
                        thumbnailFileId,
                        StudyDateInput.of(Instant.now().plus(7, ChronoUnit.DAYS)),
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        Instant.now().plus(10, ChronoUnit.DAYS)),
                SEOUL);
    }

    private String thumbnailOf(Long studyId) {
        return studyRepository.findById(studyId).orElseThrow().getThumbnailUrl();
    }

    private StudyUpdateRequest thumbnail(Long fileId) {
        StudyUpdateRequest request = new StudyUpdateRequest();
        request.setThumbnailFileId(fileId);
        return request;
    }

    @Test
    void copiedThumbnailHasIndependentKeyAndIsRemovedOnRollback() {
        Long owner = admin();
        Long copier = admin();
        Long sourceId = createStudy(owner, upload(owner, StoragePurpose.STUDY_THUMBNAIL));
        jdbc.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", sourceId);
        String sourceUrl = thumbnailOf(sourceId);
        var sourceKeys = java.util.Set.copyOf(stored.keySet());
        long studyCount = studyRepository.count();
        var request =
                new StudyCreateRequest(
                        null,
                        null,
                        "복제본",
                        "소개",
                        null,
                        StudyCategory.ALGORITHM,
                        null,
                        StudyDateInput.of(Instant.now().plus(7, ChronoUnit.DAYS)),
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        Instant.now().plus(10, ChronoUnit.DAYS),
                        sourceId,
                        true,
                        null,
                        null);

        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            assertThat(
                                            org.springframework.transaction.support
                                                    .TransactionSynchronizationManager
                                                    .isActualTransactionActive())
                                    .isFalse();
                            return new java.io.ByteArrayInputStream(
                                    stored.get(invocation.getArgument(0, String.class)));
                        })
                .when(storage)
                .open(org.mockito.ArgumentMatchers.anyString());
        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            assertThat(
                                            org.springframework.transaction.support
                                                    .TransactionSynchronizationManager
                                                    .isActualTransactionActive())
                                    .isFalse();
                            stored.put(
                                    invocation.getArgument(0, String.class),
                                    invocation.getArgument(1, byte[].class));
                            return null;
                        })
                .when(storage)
                .put(
                        org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.anyString());
        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            String copyKey =
                                    stored.keySet().stream()
                                            .filter(key -> !sourceKeys.contains(key))
                                            .findFirst()
                                            .orElseThrow();
                            org.mockito.Mockito.doThrow(
                                            new IllegalStateException("storage unavailable"))
                                    .doAnswer(
                                            delete -> {
                                                stored.remove(copyKey);
                                                return null;
                                            })
                                    .when(storage)
                                    .delete(copyKey);
                            throw new IllegalStateException("force rollback");
                        })
                .doCallRealMethod()
                .when(formService)
                .copyQuestions(
                        org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());

        assertThatThrownBy(() -> studyService.create(copier, request, SEOUL))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("force rollback");
        assertThat(studyRepository.count()).isEqualTo(studyCount);
        assertThat(stored.keySet()).hasSize(2);
        String pendingCopyKey =
                stored.keySet().stream()
                        .filter(key -> !sourceKeys.contains(key))
                        .findFirst()
                        .orElseThrow();
        assertThat(
                        storageObjectRepository
                                .findByObjectKey(pendingCopyKey)
                                .orElseThrow()
                                .getStatus())
                .isEqualTo(StorageObjectStatus.PENDING);
        uploadService.cleanUp(Instant.now().plus(2, ChronoUnit.DAYS));
        assertThat(storageObjectRepository.findByObjectKey(pendingCopyKey)).isEmpty();
        assertThat(stored.keySet()).containsExactlyElementsOf(sourceKeys);

        Long copyId = studyService.create(copier, request, SEOUL);
        assertThat(thumbnailOf(copyId)).isNotEqualTo(sourceUrl);
        assertThat(stored.keySet()).hasSize(2);
        studyService.updateFromBackOffice(copier, copyId, thumbnail(null), SEOUL);
        assertThat(stored.keySet()).containsExactlyElementsOf(sourceKeys);
        assertThat(thumbnailOf(sourceId)).isEqualTo(sourceUrl);
    }

    @Test
    void restoresCleanupRecordIfItWasDeletedDuringUpload() {
        Long captain = admin();
        Long source = createStudy(captain, upload(captain, StoragePurpose.STUDY_THUMBNAIL));
        jdbc.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", source);
        var originalKeys = java.util.Set.copyOf(stored.keySet());
        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            String key = invocation.getArgument(0);
                            storageObjectRepository.deleteById(
                                    storageObjectRepository
                                            .findByObjectKey(key)
                                            .orElseThrow()
                                            .getId());
                            stored.put(key, invocation.getArgument(1));
                            org.mockito.Mockito.doThrow(
                                            new IllegalStateException("first delete fails"))
                                    .doAnswer(
                                            delete -> {
                                                stored.remove(key);
                                                return null;
                                            })
                                    .when(storage)
                                    .delete(key);
                            return null;
                        })
                .when(storage)
                .put(
                        org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.anyString());

        long count = studyRepository.count();
        assertThatThrownBy(
                        () ->
                                studyService.create(
                                        captain,
                                        copyRequest(source, Instant.now().plusSeconds(600)),
                                        SEOUL))
                .isInstanceOf(com.studyclub.common.error.BusinessException.class);
        assertThat(studyRepository.count()).isEqualTo(count);
        String copyKey =
                stored.keySet().stream()
                        .filter(key -> !originalKeys.contains(key))
                        .findFirst()
                        .orElseThrow();
        assertThat(storageObjectRepository.findByObjectKey(copyKey)).isPresent();
        uploadService.cleanUp(Instant.now().plus(2, ChronoUnit.DAYS));
        assertThat(stored.keySet()).containsExactlyElementsOf(originalKeys);
        assertThat(storageObjectRepository.findByObjectKey(copyKey)).isEmpty();
    }

    @Test
    void rejectsDeadlineThatExpiresWhileThumbnailIsBeingCopied() {
        Long captain = admin();
        Long source = createStudy(captain, upload(captain, StoragePurpose.STUDY_THUMBNAIL));
        jdbc.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", source);
        var originalKeys = java.util.Set.copyOf(stored.keySet());
        Instant deadline = Instant.now().plusSeconds(2);
        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            Thread.sleep(
                                    Math.max(
                                                    0,
                                                    java.time.Duration.between(
                                                                    Instant.now(), deadline)
                                                            .toMillis())
                                            + 10);
                            stored.put(invocation.getArgument(0), invocation.getArgument(1));
                            return null;
                        })
                .when(storage)
                .put(
                        org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.anyString());

        long count = studyRepository.count();
        assertThatThrownBy(() -> studyService.create(captain, copyRequest(source, deadline), SEOUL))
                .isInstanceOf(com.studyclub.common.error.BusinessException.class)
                .hasMessageContaining("모집 마감일은 미래");
        org.mockito.Mockito.verify(storage, org.mockito.Mockito.times(2))
                .put(
                        org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.anyString());
        assertThat(studyRepository.count()).isEqualTo(count);
        assertThat(stored.keySet()).containsExactlyElementsOf(originalKeys);
    }

    private StudyCreateRequest copyRequest(Long sourceId, Instant deadline) {
        return new StudyCreateRequest(
                null,
                null,
                "복제",
                "소개",
                null,
                StudyCategory.ALGORITHM,
                null,
                StudyDateInput.of(deadline),
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                Instant.now().plus(10, ChronoUnit.DAYS),
                sourceId,
                true,
                null,
                null);
    }

    @Test
    void reportsChangedThumbnailWhenOriginalDisappearsDuringRead() {
        Long captain = admin();
        Long sourceId = createStudy(captain, upload(captain, StoragePurpose.STUDY_THUMBNAIL));
        jdbc.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", sourceId);
        org.mockito.Mockito.doAnswer(
                        invocation -> {
                            jdbc.update(
                                    "UPDATE STUDY SET THUMBNAIL_URL = NULL WHERE ID = ?", sourceId);
                            throw new com.studyclub.common.error.BusinessException(
                                    com.studyclub.common.error.ErrorCode.NOT_FOUND);
                        })
                .when(storage)
                .open(org.mockito.ArgumentMatchers.anyString());
        assertCopyError(
                captain,
                sourceId,
                com.studyclub.common.error.ErrorCode.STUDY_COPY_THUMBNAIL_CHANGED);
    }

    @Test
    void distinguishesMissingStudyFromMissingThumbnail() {
        Long captain = admin();
        Long sourceId = createStudy(captain, upload(captain, StoragePurpose.STUDY_THUMBNAIL));
        jdbc.update("UPDATE STUDY SET STATUS = 'ENDED' WHERE ID = ?", sourceId);
        stored.clear();
        assertCopyError(
                captain,
                sourceId,
                com.studyclub.common.error.ErrorCode.STUDY_COPY_THUMBNAIL_FAILED);
        assertCopyError(captain, Long.MAX_VALUE, com.studyclub.common.error.ErrorCode.NOT_FOUND);
    }

    private void assertCopyError(
            Long captain, Long sourceId, com.studyclub.common.error.ErrorCode code) {
        var request =
                new StudyCreateRequest(
                        null,
                        null,
                        "복제",
                        "소개",
                        null,
                        StudyCategory.ALGORITHM,
                        null,
                        StudyDateInput.of(Instant.now().plus(7, ChronoUnit.DAYS)),
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        Instant.now().plus(10, ChronoUnit.DAYS),
                        sourceId,
                        true,
                        null,
                        null);
        assertThatThrownBy(() -> studyService.create(captain, request, SEOUL))
                .isInstanceOfSatisfying(
                        com.studyclub.common.error.BusinessException.class,
                        error -> assertThat(error.errorCode()).isEqualTo(code));
    }

    @Test
    @DisplayName("등록 - 번호로 연결되고 주소가 들어간다")
    void createsWithThumbnail() {
        Long admin = admin();
        Long fileId = upload(admin, StoragePurpose.STUDY_THUMBNAIL);

        Long studyId = createStudy(admin, fileId);

        var row = storageObjectRepository.findById(fileId).orElseThrow();
        assertThat(row.getStatus()).isEqualTo(StorageObjectStatus.ATTACHED);
        assertThat(thumbnailOf(studyId))
                .isEqualTo(UploadTestSupport.BASE_URL + "/" + row.getObjectKey());
    }

    @Test
    @DisplayName("등록 - 프로필용으로 올린 번호는 썸네일에 못 쓴다")
    void rejectsProfileFile() {
        Long admin = admin();
        Long profileFile = upload(admin, StoragePurpose.PROFILE);

        assertThatThrownBy(() -> createStudy(admin, profileFile))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("교체 - 다른 운영자가 바꿔도 옛 파일이 지워진다")
    void replacesAcrossAdmins() {
        Long a = admin();
        Long b = admin();
        Long first = upload(a, StoragePurpose.STUDY_THUMBNAIL);
        Long studyId = createStudy(a, first);
        String firstKey = storageObjectRepository.findById(first).orElseThrow().getObjectKey();
        Long second = upload(b, StoragePurpose.STUDY_THUMBNAIL);

        studyService.updateFromBackOffice(b, studyId, thumbnail(second), SEOUL);

        assertThat(storageObjectRepository.findById(first)).isEmpty();
        assertThat(stored).doesNotContainKey(firstKey);
        assertThat(thumbnailOf(studyId))
                .endsWith(storageObjectRepository.findById(second).orElseThrow().getObjectKey());
    }

    @Test
    @DisplayName("지우기 - null 을 보내면 썸네일이 비고 파일이 지워진다")
    void removesThumbnail() {
        Long admin = admin();
        Long fileId = upload(admin, StoragePurpose.STUDY_THUMBNAIL);
        Long studyId = createStudy(admin, fileId);

        studyService.updateFromBackOffice(admin, studyId, thumbnail(null), SEOUL);

        assertThat(thumbnailOf(studyId)).isNull();
        assertThat(storageObjectRepository.findById(fileId)).isEmpty();
    }

    @Test
    @DisplayName("스터디 삭제 - 썸네일 파일도 지워진다")
    void deletesWithStudy() {
        Long admin = admin();
        Long fileId = upload(admin, StoragePurpose.STUDY_THUMBNAIL);
        Long studyId = createStudy(admin, fileId);

        studyService.delete(studyId);

        assertThat(storageObjectRepository.findById(fileId)).isEmpty();
    }

    @Test
    @DisplayName("탈퇴 - 올린 운영자가 탈퇴해도 스터디에 붙은 썸네일은 남는다")
    void keepsThumbnailWhenUploaderLeaves() {
        Long admin = admin();
        Long fileId = upload(admin, StoragePurpose.STUDY_THUMBNAIL);
        Long studyId = createStudy(admin, fileId);
        Long pending = upload(admin, StoragePurpose.STUDY_THUMBNAIL);

        accountDeletionService.deleteAccount(admin, LeaveReason.OTHER);

        assertThat(storageObjectRepository.findById(fileId).orElseThrow().getStatus())
                .isEqualTo(StorageObjectStatus.ATTACHED);
        assertThat(thumbnailOf(studyId)).isNotNull();
        assertThat(storageObjectRepository.findById(pending)).isEmpty();
    }
}
