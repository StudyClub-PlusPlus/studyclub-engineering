package com.studyclub.common.profile;

import java.util.Arrays;
import java.util.Optional;

/** 직군 프리셋. 저장값은 언제나 {@link #code()} 이고 화면 언어와 상관없다. */
public enum JobPreset {
    SWE("SWE", "소프트웨어 엔지니어", "Software Engineer"),
    BE("BE", "백엔드 엔지니어", "Backend Engineer"),
    FE("FE", "프론트엔드 엔지니어", "Frontend Engineer"),
    MLE("MLE", "AI · 머신러닝 엔지니어", "AI / ML Engineer"),
    DS("DS", "데이터 사이언티스트", "Data Scientist"),
    DE("DE", "데이터 엔지니어", "Data Engineer"),
    DA("DA", "데이터 분석가", "Data Analyst"),
    DEV_OPS("DevOps", "클라우드 · 인프라 엔지니어", "Cloud / Infra Engineer"),
    HWE("HWE", "하드웨어 · 펌웨어 엔지니어", "Hardware / Firmware Engineer"),
    PM("PM", "프로덕트 매니저 · 기획", "Product Manager"),
    UX("UX", "UX · UI 디자이너", "UX / UI Designer"),
    QA("QA", "QA 엔지니어", "QA Engineer"),
    STUDENT("학생", "학생", "Student"),
    JOB_SEEKER("취준", "취업준비", "Job Seeker");

    private final String code;
    private final String ko;
    private final String en;

    JobPreset(String code, String ko, String en) {
        this.code = code;
        this.ko = ko;
        this.en = en;
    }

    public String code() {
        return code;
    }

    public String ko() {
        return ko;
    }

    public String en() {
        return en;
    }

    /** 코드와 정확히 일치하는 프리셋. 대소문자를 바꿔 주지 않는다. */
    public static Optional<JobPreset> ofCode(String code) {
        return Arrays.stream(values()).filter(preset -> preset.code.equals(code)).findFirst();
    }
}
