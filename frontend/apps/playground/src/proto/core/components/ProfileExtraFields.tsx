'use client';

import { useMemo, useState } from 'react';

import {
  allCountries,
  citiesForCountry,
  cityDisplayLabel,
  CUSTOM_JOB_VALUE,
  JOB_CUSTOM_MAX,
  JOB_PRESETS,
  REAL_NAME_MAX,
  suggestedTimeZoneForLocation,
} from '@core/lib/profile-fields';
import type { Locale } from '@studyclub/types';
import { FieldShell, Input, TimeZonePicker, type TimeZoneOption } from '@studyclub/ui';

export function RealNameField({
  id = 'profile-real-name',
  value,
  onChange,
  onBlur,
  locale,
  disabled,
  error,
  hideLabel = false,
  size = 'lg',
  annotation,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  locale: Locale;
  disabled?: boolean;
  error?: string;
  hideLabel?: boolean;
  size?: 'md' | 'lg';
  annotation?: string;
}) {
  const ko = locale === 'ko';
  return (
    <div data-anno={annotation}>
      <Input
        id={id}
        name='realName'
        label={hideLabel ? undefined : ko ? '이름' : 'Name'}
        aria-label={hideLabel ? (ko ? '이름' : 'Name') : undefined}
        required
        disabled={disabled}
        autoComplete='name'
        placeholder={ko ? '실명을 입력해 주세요' : 'Enter your name'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        labelHint={hideLabel ? undefined : `${value.trim().length}/${REAL_NAME_MAX}`}
        error={error}
        size={size}
        className={size === 'md' ? 'type-label-lg' : undefined}
      />
    </div>
  );
}

export function JobField({
  id = 'profile-job',
  selection,
  custom,
  onSelectionChange,
  onCustomChange,
  locale,
  disabled,
  error,
  hideLabel = false,
  size = 'lg',
  annotation,
}: {
  id?: string;
  selection: string;
  custom: string;
  onSelectionChange: (selection: string) => void;
  onCustomChange: (custom: string) => void;
  locale: Locale;
  disabled?: boolean;
  error?: string;
  hideLabel?: boolean;
  size?: 'md' | 'lg';
  annotation?: string;
}) {
  const ko = locale === 'ko';
  const options = useMemo<TimeZoneOption[]>(() => {
    const presetOptions: TimeZoneOption[] = JOB_PRESETS.map((preset) => ({
      value: preset.code,
      label: ko ? preset.ko : preset.en,
      keywords: `${preset.ko} ${preset.en} ${preset.code} ${preset.keywords}`,
    }));
    return [
      ...presetOptions,
      {
        value: CUSTOM_JOB_VALUE,
        label: ko ? '직접 입력' : 'Other (enter manually)',
        keywords: '직접 입력 기타 custom other',
      },
    ];
  }, [ko]);

  const [customTouched, setCustomTouched] = useState(false);
  const isCustom = selection === CUSTOM_JOB_VALUE;
  const customId = `${id}-custom`;

  return (
    <div data-anno={annotation} className='space-y-2'>
      <TimeZonePicker
        id={id}
        value={selection}
        onChange={(next) => {
          setCustomTouched(false);
          onSelectionChange(next);
          if (next === CUSTOM_JOB_VALUE) {
            // 선택 직후 드롭다운이 버튼으로 돌려놓은 포커스를 새 입력칸으로 옮긴다.
            requestAnimationFrame(() => document.getElementById(customId)?.focus());
          } else if (custom) {
            onCustomChange('');
          }
        }}
        options={options}
        label={ko ? '직군' : 'Role'}
        hideLabel={hideLabel}
        required
        disabled={disabled}
        size={size}
        searchable
        locale={locale}
        placeholder={ko ? '직군을 선택해 주세요' : 'Select your role'}
        searchPlaceholder={ko ? '직군 검색' : 'Search role'}
        searchAriaLabel={ko ? '직군 검색' : 'Search role'}
        emptyText={ko ? '검색 결과가 없습니다.' : 'No matching roles.'}
        error={!isCustom ? error : undefined}
      />
      {isCustom && (
        <Input
          id={customId}
          name='jobCustom'
          aria-label={ko ? '직군 직접 입력' : 'Custom role'}
          aria-describedby={`${customId}-count`}
          required
          disabled={disabled}
          placeholder={ko ? '직군을 입력해 주세요' : 'Enter your role'}
          value={custom}
          onChange={(event) => onCustomChange(event.target.value)}
          onBlur={() => setCustomTouched(true)}
          suffix={
            <span id={`${customId}-count`} className='type-label-sm tabular-nums'>
              {custom.trim().length}/{JOB_CUSTOM_MAX}
            </span>
          }
          error={customTouched || custom ? error : undefined}
          size={size}
          className={size === 'md' ? 'pr-16 type-label-lg' : 'pr-16'}
        />
      )}
    </div>
  );
}

export function RegionField({
  id = 'profile-region',
  countryCode,
  city,
  onCountryChange,
  onCityChange,
  onSuggestedTimeZone,
  locale,
  disabled,
  error,
  hideLabel = false,
  size = 'lg',
  annotation,
}: {
  id?: string;
  countryCode: string;
  city: string;
  onCountryChange: (countryCode: string) => void;
  onCityChange: (city: string) => void;
  onSuggestedTimeZone?: (timeZone: string) => void;
  locale: Locale;
  disabled?: boolean;
  error?: string;
  hideLabel?: boolean;
  size?: 'md' | 'lg';
  annotation?: string;
}) {
  const ko = locale === 'ko';
  const countryOptions = useMemo<TimeZoneOption[]>(
    () =>
      allCountries().map((country) => ({
        value: country.code,
        label: ko ? country.ko : country.en,
        keywords: country.keywords,
      })),
    [ko],
  );

  const cityOptions = useMemo<TimeZoneOption[]>(
    () =>
      citiesForCountry(countryCode).map((item) => ({
        value: item.value,
        label: cityDisplayLabel(item, locale),
        keywords: item.keywords,
      })),
    [countryCode, locale],
  );

  return (
    <div data-anno={annotation}>
      <FieldShell
        label={hideLabel ? undefined : ko ? '거주 지역' : 'Location'}
        required={!hideLabel}
        error={error}
        htmlFor={`${id}-country-trigger`}
      >
        <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-2'>
          <TimeZonePicker
            id={`${id}-country`}
            value={countryCode}
            onChange={(nextCountry) => {
              onCountryChange(nextCountry);
              if (nextCountry !== countryCode) onCityChange('');
              const suggested = suggestedTimeZoneForLocation(nextCountry);
              if (suggested) onSuggestedTimeZone?.(suggested);
            }}
            options={countryOptions}
            label={ko ? '국가' : 'Country'}
            hideLabel
            required
            disabled={disabled}
            size={size}
            searchable
            locale={locale}
            placeholder={ko ? '국가 선택' : 'Select country'}
            searchPlaceholder={ko ? '국가 검색' : 'Search country'}
            searchAriaLabel={ko ? '국가 검색' : 'Search country'}
            emptyText={ko ? '검색 결과가 없습니다.' : 'No matching countries.'}
            error={error && !countryCode ? ' ' : undefined}
          />
          <TimeZonePicker
            id={`${id}-city`}
            value={city}
            onChange={(nextCity) => {
              onCityChange(nextCity);
              const suggested = suggestedTimeZoneForLocation(countryCode, nextCity);
              if (suggested) onSuggestedTimeZone?.(suggested);
            }}
            options={cityOptions}
            label={ko ? '도시' : 'City'}
            hideLabel
            required
            disabled={disabled || !countryCode}
            size={size}
            searchable
            locale={locale}
            placeholder={ko ? '도시 선택' : 'Select city'}
            searchPlaceholder={ko ? '도시 검색' : 'Search city'}
            searchAriaLabel={ko ? '도시 검색' : 'Search city'}
            emptyText={
              ko
                ? '검색 결과가 없습니다. 목록에 없으면 가까운 주요 도시를 선택해 주세요.'
                : 'No matching cities. Select the nearest major city.'
            }
            error={error && Boolean(countryCode) && !city ? ' ' : undefined}
          />
        </div>
      </FieldShell>
    </div>
  );
}
