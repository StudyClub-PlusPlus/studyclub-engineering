package com.studyclub.domain.event.mail;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 운영자 행사 메일 저장소. 받는 사람은 루트를 통해서만 저장된다. */
public interface ClubEventMailRepository
        extends JpaRepository<ClubEventMail, Long>, ClubEventMailPageQuery {

    /** 같은 캡틴이 같은 {@code Idempotency-Key} 로 이미 만든 발송 (M5). */
    Optional<ClubEventMail> findBySenderAccountIdAndIdempotencyKey(
            Long senderAccountId, String idempotencyKey);

    long countByClubEventId(Long clubEventId);

    Optional<ClubEventMail> findByIdAndClubEventId(Long id, Long clubEventId);

    /** 재발송 판정 재료 — 발송 묶음의 행사와 받는 사람별 신청을 한 번에. */
    @Query(
            "select new com.studyclub.domain.event.mail.ClubEventMailRecipientRef("
                    + " m.id, m.clubEventId, r.accountId, r.registrationId)"
                    + " from ClubEventMail m join m.recipients r where m.id in :mailIds")
    List<ClubEventMailRecipientRef> findRecipientRefs(@Param("mailIds") Collection<Long> mailIds);

    /** 웹 알림 원문 — 이 계정이 이 행사 메일의 받는 사람으로 기록돼 있는가. */
    @org.springframework.data.jpa.repository.Query(
            "SELECT COUNT(r) > 0 FROM ClubEventMail m JOIN m.recipients r"
                    + " WHERE m.id = :mailId AND r.accountId = :accountId")
    boolean isRecipient(
            @org.springframework.data.repository.query.Param("mailId") Long mailId,
            @org.springframework.data.repository.query.Param("accountId") Long accountId);

    /** N21 연결 — 이 행사의 취소 안내 메일 중 이 계정이 받은 가장 이른 것의 ID. */
    @org.springframework.data.jpa.repository.Query(
            "SELECT MIN(m.id) FROM ClubEventMail m JOIN m.recipients r"
                    + " WHERE m.clubEventId = :eventId"
                    + " AND m.type = com.studyclub.domain.event.mail.ClubEventMailType.CANCELLATION"
                    + " AND r.accountId = :accountId")
    Optional<Long> findEarliestCancellationMailId(
            @org.springframework.data.repository.query.Param("eventId") Long eventId,
            @org.springframework.data.repository.query.Param("accountId") Long accountId);
}
