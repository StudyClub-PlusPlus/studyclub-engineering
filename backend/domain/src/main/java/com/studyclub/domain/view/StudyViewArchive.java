package com.studyclub.domain.view;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 보관 기간이 지나 지운 열람 기록의 사람 수. 누구였는지는 남기지 않는다. */
@Entity
@Table(name = "STUDY_VIEW_ARCHIVE")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StudyViewArchive extends BaseEntity {

    @Id
    @Column(name = "STUDY_ID")
    private Long studyId;

    @Column(name = "VIEWER_COUNT", nullable = false)
    private long viewerCount;

    public StudyViewArchive(Long studyId) {
        this.studyId = studyId;
    }

    public void add(long viewers) {
        this.viewerCount += viewers;
    }
}
