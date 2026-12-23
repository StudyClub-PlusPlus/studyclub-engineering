package com.studyclub.api.auth.security;

import com.studyclub.api.auth.JwtService;
import com.studyclub.api.storage.LocalObjectStorage;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.autoconfigure.web.server.ConditionalOnManagementPort;
import org.springframework.boot.actuate.autoconfigure.web.server.ManagementPortType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tools.jackson.databind.ObjectMapper;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final JwtService jwtService;
    private final ObjectMapper objectMapper;

    /** 콤마 구분 허용 오리진 (프론트 dev + prod 도메인). */
    @Value("${cors.allowed-origins:http://localhost:4700,http://localhost:4701}")
    private String allowedOrigins;

    /** 쿠키 이름에 넣을 환경 이름 — stage 만 {@code stage}. 운영·로컬은 비워 기존 이름. {@link JwtAuthFilter} 참고. */
    @Value("${auth.cookie-env:}")
    private String cookieEnv;

    /** 백오피스 오리진(콤마 구분). 여기서 온 요청은 백오피스 쿠키만 읽는다. */
    @Value("${auth.back-office-origins:http://localhost:4701}")
    private String backOfficeOrigins;

    /** 디스코드 봇이 보내는 서비스 키. 값은 배포 시 주입한다 (PUBLIC 레포 — 커밋 금지). */
    @Value("${discord.api-key:}")
    private String discordApiKey;

    public SecurityConfig(JwtService jwtService, ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.objectMapper = objectMapper;
    }

    /** 관리 포트 전용 체인. 조건 없이 경로 매처만 쓰면 포트가 합쳐질 때 앱 포트에서도 actuator 가 열린다. */
    @Bean
    @Order(0)
    @ConditionalOnManagementPort(ManagementPortType.DIFFERENT)
    SecurityFilterChain managementChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/actuator/**")
                .authorizeHttpRequests(a -> a.anyRequest().permitAll())
                .csrf(AbstractHttpConfigurer::disable);
        return http.build();
    }

    /**
     * 디스코드 봇 전용 체인. 사용자 JWT 와 서비스 키를 한 체인에 섞으면 "둘 중 아무거나 있으면 통과" 로 흐르기 쉬워, 경로로 갈라 둔다. 아래 기본 체인보다 먼저
     * 매칭되어야 하므로 @Order 가 필요하다.
     */
    @Bean
    @Order(1)
    SecurityFilterChain discordChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/api/discord/**")
                .csrf(AbstractHttpConfigurer::disable)
                .cors(AbstractHttpConfigurer::disable)
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .exceptionHandling(
                        ex ->
                                ex.authenticationEntryPoint(
                                        new JsonAuthenticationEntryPoint(objectMapper)))
                .addFilterBefore(
                        new ApiKeyAuthFilter(discordApiKey),
                        UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http.csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(
                        auth ->
                                auth.requestMatchers(
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/studies"),
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/studies/*"),
                                                // 사이트 공지는 비로그인 방문자도 읽는다. 두 패턴만 — /api/notices/** 를
                                                // 통째로 열지 않는다
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/notices"),
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/notices/*"),
                                                // 웹 푸시 공개키 — 로그인 전에도 「알림 받기」 버튼을 그릴지 정한다
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(
                                                                HttpMethod.GET,
                                                                "/api/web-push/config"),
                                                // 사이트 행사 목록 · 상세도 비로그인이 읽는다. 두 패턴만 — /api/events/**
                                                // 를 열면
                                                // …/registrations/me 까지 열린다
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/events"),
                                                PathPatternRequestMatcher.withDefaults()
                                                        .matcher(HttpMethod.GET, "/api/events/*"))
                                        .permitAll()
                                        .requestMatchers(
                                                "/",
                                                "/error",
                                                "/api/health",
                                                // API 문서 — 스펙(springdoc) + Scalar UI.
                                                // /scalar/** 까지 열어야 한다: UI 페이지가 /scalar/scalar.js 를
                                                // 로드하는데
                                                // 이게 막히면 페이지 자체는 200 이고 브라우저에서 빈 화면으로만 드러난다.
                                                "/v3/api-docs/**",
                                                "/scalar",
                                                "/scalar/**",
                                                "/auth/social-login",
                                                "/auth/refresh",
                                                "/auth/email/**",
                                                "/auth/logout")
                                        .permitAll()
                                        .requestMatchers(
                                                HttpMethod.GET, "/api/studies/*/application-form")
                                        .permitAll()
                                        .requestMatchers(HttpMethod.POST, "/api/studies/*/views")
                                        .permitAll()
                                        // 로컬 저장소가 내주는 사진 — 켜지 않으면 핸들러가 없어 404 다
                                        .requestMatchers(
                                                HttpMethod.GET, LocalObjectStorage.PATH + "/**")
                                        .permitAll()
                                        .anyRequest()
                                        .authenticated())
                // 미인증 → 403(기본) 대신 401 + ErrorResponse 바디. ERROR 디스패치가 막히지 않도록 /error 는 위에서
                // permitAll.
                .exceptionHandling(
                        ex ->
                                ex.authenticationEntryPoint(
                                        new JsonAuthenticationEntryPoint(objectMapper)))
                .addFilterBefore(
                        new JwtAuthFilter(
                                jwtService,
                                cookieEnv,
                                java.util.Arrays.stream(backOfficeOrigins.split(","))
                                        .map(String::trim)
                                        .filter(o -> !o.isEmpty())
                                        .collect(java.util.stream.Collectors.toSet())),
                        UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.addExposedHeader("Location");
        config.setAllowedOrigins(List.of(allowedOrigins.split(",")));
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
