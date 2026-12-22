package com.studyclub.domain.discord;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * 프로그램 하나가 쓰는 디스코드 카테고리·역할 ID. 봇이 아는 식별자는 {@code discordStudyId} 뿐이라 그걸 프로그램으로 바꾸는 자리다.
 *
 * <p>기수(STUDY)가 아니라 프로그램에 건다 — 클럽은 달이 바뀌어도 같은 카테고리·역할을 쓰고, 기수 하나를 지워도 클럽의 연결은 남아야 한다. 어느 기수의 일인지는
 * 읽는 쪽이 정한다 (specs/discord-study-link/spec.md 「프로그램 단위 연결」).
 *
 * <p>snowflake 는 문자열로 둔다 — {@code BIGINT} 로 받으면 프론트·봇의 JS 정밀도에서 깨진다.
 */
@Entity
@Table(
        name = "STUDY_DISCORD_LINK",
        uniqueConstraints = {
            @UniqueConstraint(name = "uk_study_discord_link_program", columnNames = "PROGRAM_ID"),
            @UniqueConstraint(
                    name = "uk_study_discord_link_discord",
                    columnNames = "DISCORD_STUDY_ID")
        })
public class StudyDiscordLink extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "PROGRAM_ID", nullable = false)
    private Long programId;

    @Column(name = "DISCORD_STUDY_ID", nullable = false, length = 20)
    private String discordStudyId;

    @Column(name = "DISCORD_ROLE_ID", nullable = false, length = 20)
    private String discordRoleId;

    protected StudyDiscordLink() {}

    public StudyDiscordLink(Long programId, String discordStudyId, String discordRoleId) {
        this.programId = programId;
        this.discordStudyId = discordStudyId;
        this.discordRoleId = discordRoleId;
    }

    public Long getId() {
        return id;
    }

    public Long getProgramId() {
        return programId;
    }

    public String getDiscordStudyId() {
        return discordStudyId;
    }

    public String getDiscordRoleId() {
        return discordRoleId;
    }
}
