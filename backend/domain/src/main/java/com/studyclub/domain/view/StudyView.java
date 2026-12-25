package com.studyclub.domain.view;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 공고 열람 기록 — 브라우저(VISITOR_ID)마다 UTC 하루 한 행. 본 사람 수는 VIEWER_KEY 의 가짓수다 (specs/study/spec.md 공고 열람
 * 기록).
 */
@Entity
@Table(
        name = "STUDY_VIEW",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_study_view_visitor_date",
                        columnNames = {"STUDY_ID", "VISITOR_ID", "VIEW_DATE"}),
        indexes = {
            @Index(name = "idx_study_view_viewer", columnList = "STUDY_ID, VIEWER_KEY"),
            @Index(name = "idx_study_view_account", columnList = "ACCOUNT_ID")
        })
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StudyView extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "STUDY_ID", nullable = false)
    private Long studyId;

    /** 브라우저의 1st-party 무작위 ID. */
    @Column(name = "VISITOR_ID", nullable = false, length = 36)
    private String visitorId;

    /** 사람을 가르는 값. 로그인하면 같은 회원의 기록이 한 값으로 모인다. */
    @Column(name = "VIEWER_KEY", nullable = false, length = 36)
    private String viewerKey;

    /** 비로그인과 탈퇴한 회원은 null. */
    @Column(name = "ACCOUNT_ID")
    private Long accountId;

    @Column(name = "VIEW_DATE", nullable = false)
    private LocalDate viewDate;

    public StudyView(
            Long studyId, String visitorId, String viewerKey, Long accountId, LocalDate viewDate) {
        this.studyId = studyId;
        this.visitorId = visitorId;
        this.viewerKey = viewerKey;
        this.accountId = accountId;
        this.viewDate = viewDate;
    }
}
