plugins {
    // Boot & dependency-management are declared here but applied only in the modules
    // that need them (the :api Spring Boot app). Declaring with `apply false` keeps
    // the plugin versions on the root classpath so submodules can apply them.
    id("org.springframework.boot") version "4.1.1" apply false
    id("io.spring.dependency-management") version "1.1.7" apply false
    id("com.diffplug.spotless") version "7.0.2"
}

// 루트에도 저장소를 둔다 — Spotless 는 루트(spotlessInternalRegisterDependencies)에서도 포맷터를 찾고,
// 저장소가 subprojects 에만 있으면 CI 에서 「You need to add a repository containing … google-java-format」으로 멈췄다
repositories {
    mavenCentral()
}

subprojects {
    apply(plugin = "java")
    apply(plugin = "com.diffplug.spotless")

    // AOSP 스타일 = google-java-format + 4-space indent. 기존 코드가 4-space 라 그대로 간다.
    extensions.configure<com.diffplug.gradle.spotless.SpotlessExtension> {
        java {
            googleJavaFormat("1.28.0").aosp()
            removeUnusedImports()
            formatAnnotations()
        }
    }

    group = "com.studyclub"
    version = "0.0.1-SNAPSHOT"

    extensions.configure<JavaPluginExtension> {
        toolchain {
            languageVersion.set(JavaLanguageVersion.of(25))
        }
    }

    repositories {
        mavenCentral()
    }

    // Windows 기본 인코딩(cp949)에 휘둘리지 않도록 컴파일 · 테스트 JVM 을 UTF-8 로 고정한다.
    tasks.withType<JavaCompile> {
        options.encoding = "UTF-8"
    }

    tasks.withType<Test> {
        useJUnitPlatform()
        jvmArgs("-Dfile.encoding=UTF-8", "-Dsun.jnu.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8")
    }
}
