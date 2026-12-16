import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TextInput, Switch, TouchableOpacity, StyleSheet } from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { colors, radius, spacing, typography } from '../theme/theme';
import PickerModal from './PickerModal';
import ChipsField from './ChipsField';
import ArrayField from './ArrayField';
import GeoSelect from './GeoSelect';
import { createCrudApi } from '../api/crud';
import { getEntity } from '../config/entities';
import { formatDate } from '../utils/dateUtils';

/** Free-text tags: type and press Enter (or a comma) to add; tap ✕ on a chip to remove. */
function TagsInput({ value, onChange, placeholder }) {
  const [draft, setDraft] = useState('');
  const addTags = text => {
    const next = [...value];
    text
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
      .forEach(t => {
        if (!next.includes(t)) next.push(t);
      });
    if (next.length !== value.length) onChange(next);
  };
  return (
    <>
      <FocusedTextInput
        value={draft}
        onChangeText={text => {
          if (text.includes(',')) {
            const parts = text.split(',');
            addTags(parts.slice(0, -1).join(','));
            setDraft(parts[parts.length - 1]);
          } else {
            setDraft(text);
          }
        }}
        onSubmitEditing={() => {
          addTags(draft);
          setDraft('');
        }}
        onBlur={() => {
          addTags(draft);
          setDraft('');
        }}
        blurOnSubmit={false}
        returnKeyType="done"
        placeholder={placeholder || 'Type a tag and press Enter'}
      />
      <ChipsField
        items={value.map(t => ({ id: t, label: t }))}
        onRemove={tag => onChange(value.filter(t => t !== tag))}
      />
    </>
  );
}

function FocusedTextInput({ multiline, style, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...props}
      multiline={multiline}
      selectionColor={colors.primary}
      placeholderTextColor={colors.textMuted}
      onFocus={e => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={e => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[
        styles.input,
        multiline && styles.textarea,
        focused && styles.inputFocused,
        style,
      ]}
    />
  );
}

export default function FormField({ field: rawField, value, onChange, formValues }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  // `params` may depend on the form / row values, e.g. only the chosen attribute's values.
  const dynamicParams =
    typeof rawField.params === 'function' ? rawField.params(formValues || {}) : null;
  const paramsKey = dynamicParams ? JSON.stringify(dynamicParams) : null;
  const field = useMemo(
    () => (paramsKey ? { ...rawField, params: JSON.parse(paramsKey) } : rawField),
    [rawField, paramsKey],
  );

  // code start by jamshed ali - ensure hidden fields never render even when readOnly
  if (field.hidden || field.type === 'hidden') return null;
  // code end by jamshed ali

  if (field.readOnly) {
    let shown = value;
    // code start by jamshed ali - support readOnly display for radio fields
    if (field.type === 'select' || field.type === 'radio') shown = field.options?.find(o => o.value === value)?.label ?? value;
    // code end by jamshed ali
    else if (field.type === 'date') shown = value ? formatDate(value) : null;
    else if (field.type === 'relation') shown = value?.label;
    return (
      <Labeled field={field}>
        <View style={[styles.selectInput, styles.readOnlyInput]}>
          <Text style={shown != null && shown !== '' ? styles.selectValue : styles.selectPlaceholder}>
            {shown != null && shown !== '' ? `${shown}${field.suffix ?? ''}` : field.placeholder ?? '—'}
          </Text>
        </View>
      </Labeled>
    );
  }

  switch (field.type) {
    case 'text':
    case 'password':
      return (
        <Labeled field={field}>
          <FocusedTextInput
            value={value ?? ''}
            onChangeText={onChange}
            placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
            secureTextEntry={field.type === 'password'}
            autoCapitalize={field.type === 'password' ? 'none' : field.autoCapitalize || 'sentences'}
            style={field.large ? styles.largeInput : undefined}
          />
        </Labeled>
      );

    case 'textarea':
      return (
        <Labeled field={field}>
          <FocusedTextInput
            value={value ?? ''}
            onChangeText={onChange}
            placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
            multiline
            numberOfLines={4}
          />
        </Labeled>
      );

    case 'number':
      return (
        <Labeled field={field}>
          <NumberInput field={field} value={value} onChange={onChange} />
        </Labeled>
      );

    case 'date':
      return (
        <Labeled field={field}>
          <TouchableOpacity
            style={styles.selectInput}
            onPress={() => setDatePickerOpen(true)}
            activeOpacity={0.7}>
            <Text style={value ? styles.selectValue : styles.selectPlaceholder}>
              {value ? formatDate(value) : field.placeholder || 'Select date...'}
            </Text>
            <Text style={{ fontSize: 16 }}>📅</Text>
          </TouchableOpacity>
          <DateTimePickerModal
            isVisible={datePickerOpen}
            mode="date"
            date={
              (() => {
                if (value) {
                  const d = new Date(value);
                  if (!isNaN(d.getTime())) return d;
                }
                return new Date();
              })()
            }
            onConfirm={d => {
              const yyyy = d.getFullYear();
              const mm = String(d.getMonth() + 1).padStart(2, '0');
              const dd = String(d.getDate()).padStart(2, '0');
              onChange(`${yyyy}-${mm}-${dd}`);
              setDatePickerOpen(false);
            }}
            onCancel={() => setDatePickerOpen(false)}
          />
        </Labeled>
      );

    case 'boolean':
      return (
        <View style={styles.switchRow}>
          <View style={styles.switchLabelWrap}>
            <Text style={styles.label}>{field.label}</Text>
            {field.description ? (
              <Text style={styles.fieldDescription}>{field.description}</Text>
            ) : null}
          </View>
          <Switch
            value={!!value}
            onValueChange={onChange}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.surface}
          />
        </View>
      );

    case 'radio': {
      const radioContent = (
        <View style={styles.radioGroup}>
          {(field.options || []).map(opt => {
            const selected = value === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.radioPill, selected && styles.radioPillActive]}
                onPress={() => onChange(opt.value)}
                activeOpacity={0.75}
                accessibilityRole="radio"
                accessibilityState={{ selected }}>
                <View style={[styles.radioOuter, selected && styles.radioOuterActive]}>
                  {selected ? <View style={styles.radioInner} /> : null}
                </View>
                <Text style={[styles.radioLabel, selected && styles.radioLabelActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      );
      if (field.hideLabel) {
        return <View style={styles.fieldWrap}>{radioContent}</View>;
      }
      return <Labeled field={field}>{radioContent}</Labeled>;
    }

    case 'select': {
      const selectedOption = field.options?.find(o => o.value === value);
      return (
        <Labeled field={field}>
          <TouchableOpacity
            style={styles.selectInput}
            onPress={() => setPickerOpen(true)}
            activeOpacity={0.7}>
            <Text style={selectedOption ? styles.selectValue : styles.selectPlaceholder}>
              {selectedOption?.label ?? field.placeholder ?? 'Select option...'}
            </Text>
            {field.clearable && selectedOption && !field.required ? (
              <TouchableOpacity
                onPress={() => onChange(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`Clear ${field.label}`}>
                <Text style={styles.chevron}>✕</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.chevron}>›</Text>
            )}
          </TouchableOpacity>
          <PickerModal
            visible={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onSelect={item => onChange(item.value)}
            title={field.label}
            options={field.options}
          />
        </Labeled>
      );
    }

    case 'relation':
      return <RelationField field={field} value={value} onChange={onChange} />;

    // Dependent Country → State → City dropdowns (see `geo` in config/entities).
    case 'geo': {
      const { countryField = 'country', stateField = 'state' } = field;
      return (
        <Labeled field={field}>
          <GeoSelect
            kind={field.geo}
            value={value || null}
            onChange={onChange}
            country={formValues?.[countryField] || null}
            state={formValues?.[stateField] || null}
            placeholder={field.placeholder}
          />
        </Labeled>
      );
    }

    case 'multiselect-relation':
      return (
        <Labeled field={field}>
          <TouchableOpacity
            style={styles.selectInput}
            onPress={() => setPickerOpen(true)}
            activeOpacity={0.7}>
            <Text style={value?.length ? styles.selectValue : styles.selectPlaceholder}>
              {value?.length ? `${value.length} selected` : `Select ${field.label.toLowerCase()}...`}
            </Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
          <ChipsField
            items={value ?? []}
            onRemove={id => onChange((value ?? []).filter(v => v.id !== id))}
          />
          <PickerModal
            visible={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onSelect={item => {
              const exists = (value ?? []).some(v => v.id === item.value);
              if (!exists) onChange([...(value ?? []), { id: item.value, label: item.label }]);
            }}
            title={field.label}
            relation={field.relation}
            params={field.params}
          />
        </Labeled>
      );

    case 'text-array':
      return (
        <Labeled field={field}>
          <TagsInput value={value ?? []} onChange={onChange} placeholder={field.placeholder} />
        </Labeled>
      );

    case 'array':
      return <ArrayField field={field} value={value ?? []} onChange={onChange} />;

    default:
      return null;
  }
}

/**
 * Keeps the typed text locally so partial numbers like "12." or "0.0" are not
 * collapsed while typing; reports a Number (or null when empty / incomplete).
 */
function NumberInput({ field, value, onChange }) {
  const toText = v => (v === undefined || v === null || Number.isNaN(v) ? '' : String(v));
  const [text, setText] = useState(toText(value));

  // Follow outside changes (e.g. record loaded) without fighting the user's typing.
  useEffect(() => {
    const parsed = text.trim() === '' ? null : Number(text);
    if (value !== parsed && !(value == null && parsed == null)) setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <FocusedTextInput
      value={text}
      onChangeText={raw => {
        let cleaned = raw.replace(',', '.').replace(/[^0-9.-]/g, '');
        cleaned = cleaned.replace(/(?!^)-/g, ''); // minus only at the start
        const firstDot = cleaned.indexOf('.');
        if (firstDot !== -1) {
          cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
        }
        setText(cleaned);
        const n = Number(cleaned);
        onChange(cleaned === '' || cleaned === '-' || cleaned === '.' || Number.isNaN(n) ? null : n);
      }}
      keyboardType="decimal-pad"
      placeholder={field.placeholder || '0'}
    />
  );
}

function RelationField({ field, value, onChange }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [resolvedLabel, setResolvedLabel] = useState(value?.label);

  useEffect(() => {
    const isRawId = value?.id && (!value?.label || value.label === value.id);
    if (isRawId && field.relation) {
      const entity = getEntity(field.relation);
      if (entity) {
        const api = createCrudApi(entity.endpoint);
        api.get(value.id).then(record => {
          if (record) {
            const secondary = entity.secondaryField;
            const label =
              record.completeName ||
              record[entity.primaryField] ||
              (secondary ? record[secondary] : null) ||
              record.name ||
              value.id;
            setResolvedLabel(label);
            onChange({ id: value.id, label });
          }
        }).catch(() => {});
      }
    } else {
      setResolvedLabel(value?.label);
    }
  }, [value?.id, value?.label, field.relation]);

  const displayLabel = resolvedLabel || (value?.label !== value?.id ? value?.label : null);

  return (
    <Labeled field={field}>
      <View style={styles.relationRow}>
        <TouchableOpacity
          style={[styles.selectInput, styles.relationInput]}
          onPress={() => setPickerOpen(true)}
          activeOpacity={0.7}>
          <Text style={displayLabel ? styles.selectValue : styles.selectPlaceholder}>
            {displayLabel ?? field.placeholder ?? `Select ${field.label.toLowerCase()}...`}
          </Text>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
        {!field.required && value?.id ? (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={() => {
              setResolvedLabel(null);
              onChange(null);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.clearBtnText}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <PickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={item => {
          if (!item || !item.value) {
            setResolvedLabel(null);
            onChange(null);
          } else {
            setResolvedLabel(item.label);
            // `fill(record)` lets a pick auto-fill sibling fields (passed as a second argument).
            const extra = field.fill && item.record ? field.fill(item.record) : undefined;
            onChange({ id: item.value, label: item.label }, extra);
          }
        }}
        selectedValue={value?.id}
        title={field.label}
        relation={field.relation}
        params={field.params}
      />
    </Labeled>
  );
}

function Labeled({ field, children }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>
        {field.label}
        {field.required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      {children}
      {field.description ? <Text style={styles.fieldDescription}>{field.description}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  readOnlyInput: {
    backgroundColor: colors.background,
  },
  fieldWrap: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.captionBold,
    color: colors.text,
    marginBottom: spacing.xs + 2,
    fontSize: 13,
  },
  required: {
    color: colors.danger,
    fontWeight: '700',
  },
  fieldDescription: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    color: colors.text,
    ...typography.body,
    minHeight: 48,
  },
  inputFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  largeInput: {
    fontSize: 18,
    fontWeight: '700',
    minHeight: 54,
    paddingVertical: spacing.sm + 4,
    color: colors.text,
  },
  radioGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  radioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  radioPillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs + 2,
  },
  radioOuterActive: {
    borderColor: colors.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.primary,
  },
  radioLabel: {
    ...typography.captionBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  radioLabelActive: {
    color: colors.primaryDark,
  },
  textarea: {
    minHeight: 100,
    textAlignVertical: 'top',
    paddingTop: spacing.sm + 4,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  switchLabelWrap: {
    flex: 1,
    marginRight: spacing.md,
  },
  selectInput: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  selectValue: {
    ...typography.bodyBold,
    color: colors.text,
  },
  selectPlaceholder: {
    ...typography.body,
    color: colors.textMuted,
  },
  chevron: {
    color: colors.textMuted,
    fontSize: 20,
    fontWeight: '300',
  },
  relationRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  relationInput: {
    flex: 1,
  },
  clearBtn: {
    marginLeft: spacing.sm,
    padding: spacing.xs,
    backgroundColor: colors.surfaceHover || '#F1F5F9',
    borderRadius: 999,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  clearBtnText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
});
