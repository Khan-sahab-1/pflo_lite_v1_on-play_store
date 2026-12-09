import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import PickerModal from './PickerModal';
import { geoApi } from '../api/geo';
import { colors, radius, spacing, typography } from '../theme/theme';

const TITLES = { country: 'Country', state: 'State', city: 'City', currency: 'Currency' };

/**
 * Dependent address dropdown.
 *  kind="country"                      → all countries
 *  kind="state"  country="India"       → states of that country
 *  kind="city"   country, state        → cities of that state
 * Values are plain names (what the API stores). If a place isn't in the list,
 * the user can type it in the search box and pick "Use …".
 */
export default function GeoSelect({
  kind,
  value,
  onChange,
  country,
  state,
  placeholder,
  style,
  textStyle,
  placeholderStyle,
}) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const dependency =
    kind === 'state' ? country : kind === 'city' ? country && state : true;
  const disabled = !dependency;

  useEffect(() => {
    if (disabled) {
      setOptions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    const request =
      kind === 'currency'
        ? geoApi.currencies()
        : kind === 'country'
        ? geoApi.countries()
        : kind === 'state'
          ? geoApi.states(country)
          : geoApi.cities(country, state);
    request
      .then(list => {
        if (cancelled) return;
        // Currencies are stored by code ("INR"); places by name.
        setOptions(
          kind === 'currency'
            ? list.map(o => ({ value: o.code, label: `${o.code} - ${o.name}` }))
            : list.map(o => ({ value: o.name, label: o.name })),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setOptions([]);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, country, state, disabled]);

  const title = TITLES[kind];
  const hint = disabled
    ? kind === 'state'
      ? 'Select country first'
      : 'Select state first'
    : placeholder || `Select ${title.toLowerCase()}`;

  return (
    <>
      <TouchableOpacity
        style={[styles.trigger, disabled && styles.triggerDisabled, style]}
        onPress={() => setOpen(true)}
        disabled={disabled}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={value ? `${title}: ${value}. Tap to change` : `${title}. ${hint}`}>
        <Text
          style={value ? [styles.value, textStyle] : [styles.placeholder, placeholderStyle]}
          numberOfLines={1}>
          {value || hint}
        </Text>
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.chevron}>›</Text>
        )}
      </TouchableOpacity>
      {loadError ? (
        <Text style={styles.errorText}>Couldn't load list. You can still type a name.</Text>
      ) : null}
      <PickerModal
        visible={open}
        onClose={() => setOpen(false)}
        title={`Select ${title}`}
        options={options}
        selectedValue={value}
        allowCustom
        onSelect={item => onChange(item?.value || null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 46,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  triggerDisabled: {
    opacity: 0.55,
  },
  value: {
    ...typography.bodyBold,
    color: colors.text,
    flex: 1,
  },
  placeholder: {
    ...typography.body,
    color: colors.textMuted,
    flex: 1,
  },
  chevron: {
    color: colors.textMuted,
    fontSize: 20,
    fontWeight: '300',
    marginLeft: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    marginTop: 4,
  },
});
