package com.studyclub.common.profile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 거주 지역(국가 · 도시) 표. 정본은 {@code profile-cities.tsv} 이고 화면용 사본은 이 표에서 생성한다. 도시의 키는 {@code
 * (countryCode, cityEn)} 이다 — 영문 이름만으로는 다른 나라의 같은 이름 도시와 구분되지 않는다.
 */
public final class ProfileLocations {

    private static final String CITIES_RESOURCE = "profile-cities.tsv";
    private static final String COUNTRY_ZONES_RESOURCE = "profile-country-zones.tsv";

    private static final Map<String, Map<String, City>> CITIES = loadCities();
    private static final List<CountryZone> COUNTRY_ZONES = loadCountryZones();

    private ProfileLocations() {}

    /**
     * @param nicknameCity 서버 별명에 들어가는 지역 표기. 표에서 비워 두면 {@code cityKo}
     */
    public record City(
            String countryCode,
            String cityEn,
            String cityKo,
            String timeZone,
            String nicknameCity) {}

    /** 도시 선택지에는 없지만 그 국가에 속한 시간대({@code OTHER})와 예전 IANA ID({@code ALIAS}). */
    public record CountryZone(String countryCode, String timeZone, Kind kind) {
        public enum Kind {
            OTHER,
            ALIAS
        }
    }

    public static boolean hasCountry(String countryCode) {
        return countryCode != null && CITIES.containsKey(countryCode);
    }

    public static Optional<City> find(String countryCode, String cityEn) {
        if (countryCode == null || cityEn == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(CITIES.getOrDefault(countryCode, Map.of()).get(cityEn));
    }

    public static List<City> cities() {
        return CITIES.values().stream().flatMap(byEn -> byEn.values().stream()).toList();
    }

    public static List<CountryZone> countryZones() {
        return COUNTRY_ZONES;
    }

    private static Map<String, Map<String, City>> loadCities() {
        Map<String, Map<String, City>> cities = new LinkedHashMap<>();
        for (String[] row : rows(CITIES_RESOURCE)) {
            String nicknameCity = row.length > 4 && !row[4].isBlank() ? row[4] : row[2];
            City city = new City(row[0], row[1], row[2], row[3], nicknameCity);
            cities.computeIfAbsent(city.countryCode(), key -> new LinkedHashMap<>())
                    .put(city.cityEn(), city);
        }
        return cities;
    }

    private static List<CountryZone> loadCountryZones() {
        List<CountryZone> zones = new ArrayList<>();
        for (String[] row : rows(COUNTRY_ZONES_RESOURCE)) {
            zones.add(new CountryZone(row[0], row[1], CountryZone.Kind.valueOf(row[2])));
        }
        return List.copyOf(zones);
    }

    private static List<String[]> rows(String resource) {
        List<String[]> rows = new ArrayList<>();
        try (InputStream in = ProfileLocations.class.getResourceAsStream(resource)) {
            if (in == null) {
                throw new IllegalStateException(resource + " 가 클래스패스에 없습니다.");
            }
            BufferedReader reader =
                    new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank() || line.startsWith("#")) {
                    continue;
                }
                rows.add(line.split("\t", -1));
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return rows;
    }
}
