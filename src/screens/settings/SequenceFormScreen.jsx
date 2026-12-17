// code start by jamshed ali - Odoo-style Sequence Form Screen under Settings -> Sequences
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import ScreenContainer from '../../components/ScreenContainer';
import Button from '../../components/Button';
import PickerModal from '../../components/PickerModal';
import { ErrorBanner, LoadingOverlay } from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import {
  buildDefaultDateRanges,
  formatSequencePreview,
  getModelLabel,
  getResetLabel,
  MAX_SEQUENCE_LENGTH,
  SEQUENCE_IMPLEMENTATIONS,
  SEQUENCE_MODELS,
  SEQUENCE_PLACEHOLDERS,
  SEQUENCE_RESET_MODES,
  sequencesApi,
} from '../../api/sequences';
import { useAuth } from '../../context/AuthContext';
import { isAdminUser, isManagementUser } from '../../utils/access';
import { formatDate } from '../../utils/dateUtils';
import { colors, radius, shadows, spacing, typography } from '../../theme/theme';

function toISODate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function fromISODate(str) {
  if (!str) return new Date();
  const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export default function SequenceFormScreen({ route, navigation }) {
  const sequenceId = route?.params?.sequenceId || null;
  const isEdit = Boolean(sequenceId);

  const { user } = useAuth();
  const canEdit =
    isAdminUser(user) || isManagementUser(user) || user?.role === 'accountant';
  const canDelete = isAdminUser(user) && isEdit;

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  const [name, setName] = useState('');
  const [model, setModel] = useState('sales_order');
  const [code, setCode] = useState('sale.order');
  const [prefix, setPrefix] = useState('SO/%(year)s/');
  const [suffix, setSuffix] = useState('');
  const [sequenceSize, setSequenceSize] = useState('5');
  const [step, setStep] = useState('1');
  const [nextNumber, setNextNumber] = useState('1');
  const [implementation, setImplementation] = useState('no_gap');
  const [reset, setReset] = useState('none');
  const [useDateRange, setUseDateRange] = useState(false);
  const [dateRanges, setDateRanges] = useState([]);

  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [resetPickerOpen, setResetPickerOpen] = useState(false);
  const [datePickerTarget, setDatePickerTarget] = useState(null); // { index, field: 'fromDate' | 'toDate' }

  const loadSequence = useCallback(async () => {
    if (!sequenceId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await sequencesApi.get(sequenceId);
      setName(data.name || '');
      setModel(data.model || 'sales_order');
      setCode(data.code || '');
      setPrefix(data.prefix ?? '');
      setSuffix(data.suffix ?? '');
      setSequenceSize(String(data.sequenceSize ?? 5));
      setStep(String(data.step ?? 1));
      setNextNumber(String(data.nextNumber ?? 1));
      setImplementation(data.implementation || 'no_gap');
      setReset(data.reset || 'none');
      setUseDateRange(Boolean(data.useDateRange));
      setDateRanges(
        Array.isArray(data.dateRanges)
          ? data.dateRanges.map(r => ({
              fromDate: r.fromDate,
              toDate: r.toDate,
              nextNumber: String(r.nextNumber ?? 1),
            }))
          : [],
      );
      navigation.setOptions({ title: data.name || 'Edit Sequence' });
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [sequenceId, navigation]);

  useEffect(() => {
    if (isEdit) {
      loadSequence();
    } else {
      navigation.setOptions({ title: 'New Sequence' });
    }
  }, [isEdit, loadSequence, navigation]);

  const handleSelectModel = selectedModel => {
    setModel(selectedModel);
    if (!isEdit) {
      const spec = SEQUENCE_MODELS.find(m => m.value === selectedModel);
      if (spec) {
        if (!name.trim()) setName(`${spec.label} Sequence`);
        setCode(spec.defaultCode);
        setPrefix(spec.defaultPrefix);
      }
    }
  };

  const livePreview = useMemo(
    () =>
      formatSequencePreview({
        prefix,
        suffix,
        sequenceSize: Number(sequenceSize) || 5,
        nextNumber: Number(nextNumber) || 1,
      }),
    [prefix, suffix, sequenceSize, nextNumber],
  );

  const activeRangePreview = useMemo(() => {
    if (!useDateRange || !dateRanges.length) return null;
    const today = toISODate(new Date());
    const matched =
      dateRanges.find(r => r.fromDate <= today && r.toDate >= today) ||
      dateRanges[0];
    return formatSequencePreview(
      {
        prefix,
        suffix,
        sequenceSize: Number(sequenceSize) || 5,
        nextNumber: Number(matched.nextNumber) || 1,
      },
      'CO',
      fromISODate(matched.fromDate),
    );
  }, [useDateRange, dateRanges, prefix, suffix, sequenceSize]);

  const handleAddRange = () => {
    const base = buildDefaultDateRanges(reset)[0];
    setUseDateRange(true);
    setDateRanges(prev => [
      ...prev,
      {
        fromDate: base.fromDate,
        toDate: base.toDate,
        nextNumber: String(base.nextNumber),
      },
    ]);
  };

  const handlePopulateRanges = () => {
    const applyPopulate = () => {
      const generated = buildDefaultDateRanges(reset).map(r => ({
        fromDate: r.fromDate,
        toDate: r.toDate,
        nextNumber: String(r.nextNumber),
      }));
      setUseDateRange(true);
      setDateRanges(generated);
    };

    if (dateRanges.length > 0) {
      Alert.alert(
        'Populate Date Ranges',
        `Replace existing ${dateRanges.length} date range(s) using "${getResetLabel(reset)}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: applyPopulate },
        ],
      );
    } else {
      applyPopulate();
    }
  };

  const updateRangeField = (index, field, val) => {
    setDateRanges(prev =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: val } : row)),
    );
  };

  const removeRange = index => {
    setDateRanges(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setError(null);

    if (!name.trim()) {
      setError('Sequence Name is required.');
      return;
    }
    if (!model) {
      setError('Model is required.');
      return;
    }

    const sizeNum = parseInt(sequenceSize, 10);
    const stepNum = parseInt(step, 10);
    const nextNum = parseInt(nextNumber, 10);

    if (Number.isNaN(sizeNum) || sizeNum < 1 || sizeNum > 12) {
      setError('Sequence Size must be between 1 and 12.');
      return;
    }
    if (Number.isNaN(stepNum) || stepNum < 1) {
      setError('Step must be 1 or greater.');
      return;
    }
    if (Number.isNaN(nextNum) || nextNum < 1) {
      setError('Next Number must be 1 or greater.');
      return;
    }

    const mainSample = formatSequencePreview({
      prefix,
      suffix,
      sequenceSize: sizeNum,
      nextNumber: nextNum,
    });
    if (mainSample.length > MAX_SEQUENCE_LENGTH) {
      setError(
        `Generated number "${mainSample}" is ${mainSample.length} characters. Tally allows maximum ${MAX_SEQUENCE_LENGTH} characters — please shorten Prefix, Suffix, or Sequence Size.`,
      );
      return;
    }

    const cleanRanges = [];
    for (let i = 0; i < dateRanges.length; i += 1) {
      const r = dateRanges[i];
      if (!r.fromDate || !r.toDate) {
        setError(`Date Range #${i + 1} needs both From Date and To Date.`);
        return;
      }
      if (r.fromDate > r.toDate) {
        setError(
          `Date Range #${i + 1}: From Date (${formatDate(r.fromDate)}) must be before To Date (${formatDate(r.toDate)}).`,
        );
        return;
      }
      const rNext = parseInt(r.nextNumber, 10);
      if (Number.isNaN(rNext) || rNext < 1) {
        setError(`Date Range #${i + 1}: Next Number must be 1 or greater.`);
        return;
      }
      const rangeSample = formatSequencePreview(
        {
          prefix,
          suffix,
          sequenceSize: sizeNum,
          nextNumber: rNext,
        },
        'CO',
        fromISODate(r.fromDate),
      );
      if (rangeSample.length > MAX_SEQUENCE_LENGTH) {
        setError(
          `Date Range #${i + 1} generated number "${rangeSample}" is ${rangeSample.length} characters (max ${MAX_SEQUENCE_LENGTH} allowed for Tally).`,
        );
        return;
      }
      cleanRanges.push({
        fromDate: r.fromDate,
        toDate: r.toDate,
        nextNumber: rNext,
      });
    }

    const payload = {
      name: name.trim(),
      model,
      code: code.trim() || null,
      prefix: prefix ?? '',
      suffix: suffix ?? '',
      sequenceSize: sizeNum,
      step: stepNum,
      nextNumber: nextNum,
      implementation,
      reset,
      useDateRange,
      dateRanges: cleanRanges,
    };

    setSaving(true);
    try {
      if (isEdit) {
        await sequencesApi.update(sequenceId, payload);
        Alert.alert('Saved', 'Sequence updated successfully.');
      } else {
        await sequencesApi.create(payload);
        Alert.alert('Created', 'Sequence created successfully.');
      }
      navigation.goBack();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!canDelete) return;
    Alert.alert(
      'Delete Sequence',
      `Are you sure you want to delete "${name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await sequencesApi.remove(sequenceId);
              navigation.goBack();
            } catch (e) {
              setError(getErrorMessage(e));
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <ScreenContainer>
        <LoadingOverlay label="Loading sequence..." full />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        <ErrorBanner message={error} onRetry={isEdit ? loadSequence : undefined} />

        {/* Live Sample Preview Card */}
        <View
          style={[
            styles.previewCard,
            shadows.sm,
            livePreview.length > MAX_SEQUENCE_LENGTH && styles.previewCardError,
          ]}>
          <View style={styles.previewRow}>
            <View style={styles.flex1}>
              <Text style={styles.previewTitle}>LIVE NUMBER PREVIEW</Text>
              <Text style={styles.previewNumber}>{livePreview}</Text>
            </View>
            <View style={styles.rangePreviewBox}>
              <View
                style={[
                  styles.charCountPill,
                  livePreview.length > MAX_SEQUENCE_LENGTH &&
                    styles.charCountPillError,
                ]}>
                <Text
                  style={[
                    styles.charCountText,
                    livePreview.length > MAX_SEQUENCE_LENGTH &&
                      styles.charCountTextError,
                  ]}>
                  {livePreview.length} / {MAX_SEQUENCE_LENGTH} chars
                </Text>
              </View>
              {activeRangePreview ? (
                <Text style={styles.rangePreviewNumber}>
                  Range: {activeRangePreview}
                </Text>
              ) : null}
            </View>
          </View>
          {livePreview.length > MAX_SEQUENCE_LENGTH ? (
            <Text style={styles.limitWarningText}>
              Exceeds {MAX_SEQUENCE_LENGTH}-character Tally limit. Shorten Prefix,
              Suffix, or Sequence Size.
            </Text>
          ) : null}
        </View>

        {/* Identity Section */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.sectionHeader}>SEQUENCE IDENTITY</Text>

          <Text style={styles.label}>
            Name <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={[styles.input, !canEdit && styles.inputReadOnly]}
            value={name}
            onChangeText={setName}
            editable={canEdit}
            placeholder="e.g. Customer Invoice"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>
            Model (Document) <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            style={[styles.selectBtn, !canEdit && styles.inputReadOnly]}
            disabled={!canEdit}
            onPress={() => setModelPickerOpen(true)}>
            <Text style={styles.selectBtnText}>{getModelLabel(model)}</Text>
            <Text style={styles.selectChevron}>▾</Text>
          </TouchableOpacity>

          <Text style={styles.label}>Sequence Code</Text>
          <TextInput
            style={[styles.input, !canEdit && styles.inputReadOnly]}
            value={code}
            onChangeText={setCode}
            editable={canEdit}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="e.g. customer.invoice, crm.lead"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>Implementation</Text>
          <View style={styles.segmentRow}>
            {SEQUENCE_IMPLEMENTATIONS.map(opt => {
              const active = implementation === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  disabled={!canEdit}
                  onPress={() => setImplementation(opt.value)}
                  style={[
                    styles.segmentBtn,
                    active && styles.segmentBtnActive,
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Prefix / Suffix & Numbering Section */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.sectionHeader}>FORMAT & NUMBERING</Text>

          <Text style={styles.label}>Prefix</Text>
          <TextInput
            style={[styles.input, !canEdit && styles.inputReadOnly]}
            value={prefix}
            onChangeText={setPrefix}
            editable={canEdit}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="e.g. INV/%(year)s/"
            placeholderTextColor={colors.textMuted}
          />
          {canEdit ? (
            <View style={styles.chipWrap}>
              {['%(year)s', '%(finyear)s', '%(month)s', '%(ccode)s'].map(tok => (
                <TouchableOpacity
                  key={tok}
                  style={styles.tokenChip}
                  onPress={() => setPrefix(p => `${p}${tok}/`)}>
                  <Text style={styles.tokenChipText}>+ {tok}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          <Text style={styles.label}>Suffix</Text>
          <TextInput
            style={[styles.input, !canEdit && styles.inputReadOnly]}
            value={suffix}
            onChangeText={setSuffix}
            editable={canEdit}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Optional suffix (e.g. /%(y)s)"
            placeholderTextColor={colors.textMuted}
          />

          <View style={styles.threeColRow}>
            <View style={styles.col}>
              <Text style={styles.label}>Sequence Size</Text>
              <TextInput
                style={[styles.input, !canEdit && styles.inputReadOnly]}
                value={sequenceSize}
                onChangeText={setSequenceSize}
                editable={canEdit}
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.label}>Step</Text>
              <TextInput
                style={[styles.input, !canEdit && styles.inputReadOnly]}
                value={step}
                onChangeText={setStep}
                editable={canEdit}
                keyboardType="number-pad"
                maxLength={4}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.label}>Next Number</Text>
              <TextInput
                style={[styles.input, !canEdit && styles.inputReadOnly]}
                value={nextNumber}
                onChangeText={setNextNumber}
                editable={canEdit}
                keyboardType="number-pad"
                maxLength={9}
              />
            </View>
          </View>
        </View>

        {/* Subsequences / Date Ranges Section
        <View style={[styles.card, shadows.sm]}>
          <View style={styles.switchRow}>
            <View style={styles.switchLabelWrap}>
              <Text style={styles.sectionHeader}>
                DATE RANGES (SUBSEQUENCES)
              </Text>
              <Text style={styles.helperText}>
                Reset numbering separately by Financial Year, Year, or Month.
              </Text>
            </View>
            <Switch
              value={useDateRange}
              onValueChange={setUseDateRange}
              disabled={!canEdit}
              trackColor={{ false: colors.disabled, true: colors.primaryLight }}
              thumbColor={useDateRange ? colors.primary : '#FFFFFF'}
            />
          </View>

          <Text style={styles.label}>Reset Mode</Text>
          <TouchableOpacity
            style={[styles.selectBtn, !canEdit && styles.inputReadOnly]}
            disabled={!canEdit}
            onPress={() => setResetPickerOpen(true)}>
            <Text style={styles.selectBtnText}>{getResetLabel(reset)}</Text>
            <Text style={styles.selectChevron}>▾</Text>
          </TouchableOpacity>

          {canEdit ? (
            <View style={styles.rangeActionsRow}>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={handlePopulateRanges}>
                <Text style={styles.outlineBtnText}>⚡ Populate Ranges</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={handleAddRange}>
                <Text style={styles.outlineBtnText}>+ Add Range</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {dateRanges.length === 0 ? (
            <View style={styles.emptyRangeBox}>
              <Text style={styles.emptyRangeText}>
                No date ranges configured. Tap &quot;Populate Ranges&quot; or
                &quot;+ Add Range&quot; to create periods.
              </Text>
            </View>
          ) : (
            <View style={styles.rangesList}>
              {dateRanges.map((range, index) => (
                <View key={`${index}-${range.fromDate}`} style={styles.rangeCard}>
                  <View style={styles.rangeCardHeader}>
                    <Text style={styles.rangeIndex}>Period #{index + 1}</Text>
                    {canEdit ? (
                      <TouchableOpacity
                        onPress={() => removeRange(index)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={styles.removeRangeText}>✕ Remove</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <View style={styles.rangeFieldsRow}>
                    <View style={styles.rangeDateCol}>
                      <Text style={styles.miniLabel}>From Date</Text>
                      <TouchableOpacity
                        disabled={!canEdit}
                        style={styles.dateBtn}
                        onPress={() =>
                          setDatePickerTarget({ index, field: 'fromDate' })
                        }>
                        <Text style={styles.dateBtnText}>
                          {formatDate(range.fromDate) || 'Select'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.rangeDateCol}>
                      <Text style={styles.miniLabel}>To Date</Text>
                      <TouchableOpacity
                        disabled={!canEdit}
                        style={styles.dateBtn}
                        onPress={() =>
                          setDatePickerTarget({ index, field: 'toDate' })
                        }>
                        <Text style={styles.dateBtnText}>
                          {formatDate(range.toDate) || 'Select'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.rangeNextCol}>
                      <Text style={styles.miniLabel}>Next #</Text>
                      <TextInput
                        style={[
                          styles.rangeNextInput,
                          !canEdit && styles.inputReadOnly,
                        ]}
                        value={String(range.nextNumber ?? 1)}
                        onChangeText={val =>
                          updateRangeField(index, 'nextNumber', val)
                        }
                        editable={canEdit}
                        keyboardType="number-pad"
                        maxLength={9}
                      />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View> */}

        {/* Legend Card */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.sectionHeader}>PLACEHOLDER LEGEND</Text>
          {SEQUENCE_PLACEHOLDERS.map(p => (
            <View key={p.token} style={styles.legendRow}>
              <Text style={styles.legendToken}>{p.token}</Text>
              <Text style={styles.legendMeaning}>{p.meaning}</Text>
            </View>
          ))}
        </View>

        {/* Save / Delete Buttons */}
        {canEdit ? (
          <View style={styles.footerActions}>
            <Button
              title={isEdit ? 'Save Changes' : 'Create Sequence'}
              onPress={handleSave}
              loading={saving}
              disabled={saving || deleting}
            />
            {canDelete ? (
              <Button
                title="Delete Sequence"
                variant="danger"
                onPress={handleDelete}
                loading={deleting}
                disabled={saving || deleting}
                style={styles.deleteBtn}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* Model Picker Modal */}
      <PickerModal
        visible={modelPickerOpen}
        onClose={() => setModelPickerOpen(false)}
        selectedValue={model}
        title="Select Document Model"
        hideClear
        options={SEQUENCE_MODELS.map(m => ({ value: m.value, label: m.label }))}
        onSelect={opt => {
          if (opt?.value) handleSelectModel(opt.value);
          setModelPickerOpen(false);
        }}
      />

      {/* Reset Mode Picker Modal */}
      <PickerModal
        visible={resetPickerOpen}
        onClose={() => setResetPickerOpen(false)}
        selectedValue={reset}
        title="Select Reset Frequency"
        hideClear
        options={SEQUENCE_RESET_MODES}
        onSelect={opt => {
          if (opt?.value) setReset(opt.value);
          setResetPickerOpen(false);
        }}
      />

      {/* Date Picker Modal for Date Ranges */}
      <DateTimePickerModal
        isVisible={Boolean(datePickerTarget)}
        mode="date"
        date={
          datePickerTarget
            ? fromISODate(
                dateRanges[datePickerTarget.index]?.[datePickerTarget.field],
              )
            : new Date()
        }
        onConfirm={d => {
          if (datePickerTarget) {
            updateRangeField(
              datePickerTarget.index,
              datePickerTarget.field,
              toISODate(d),
            );
          }
          setDatePickerTarget(null);
        }}
        onCancel={() => setDatePickerTarget(null)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  previewCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  previewCardError: {
    borderWidth: 1.5,
    borderColor: colors.danger,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  previewTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onInkMuted,
    letterSpacing: 0.7,
  },
  previewNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.onInk,
    marginTop: 4,
  },
  rangePreviewBox: {
    alignItems: 'flex-end',
  },
  rangePreviewNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.amber,
    marginTop: 6,
  },
  charCountPill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  charCountPillError: {
    backgroundColor: colors.dangerSoft,
  },
  charCountText: {
    ...typography.tiny,
    color: colors.onInk,
  },
  charCountTextError: {
    color: colors.danger,
  },
  limitWarningText: {
    ...typography.captionBold,
    color: '#FCA5A5',
    marginTop: spacing.xs + 2,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionHeader: {
    ...typography.tiny,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  helperText: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  label: {
    ...typography.captionBold,
    color: colors.text,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  required: {
    color: colors.danger,
  },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 10,
    color: colors.text,
    ...typography.body,
  },
  inputReadOnly: {
    opacity: 0.7,
  },
  selectBtn: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectBtnText: {
    ...typography.body,
    color: colors.text,
    fontWeight: '600',
  },
  selectChevron: {
    color: colors.textMuted,
    fontSize: 14,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
  },
  segmentBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  segmentText: {
    ...typography.captionBold,
    color: colors.textMuted,
  },
  segmentTextActive: {
    color: colors.primaryDark,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.xs + 2,
  },
  tokenChip: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  tokenChipText: {
    ...typography.tiny,
    color: colors.primaryDark,
  },
  threeColRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  col: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rangeActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm + 2,
  },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
  },
  outlineBtnText: {
    ...typography.captionBold,
    color: colors.primaryDark,
  },
  emptyRangeBox: {
    marginTop: spacing.sm + 2,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  emptyRangeText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  rangesList: {
    marginTop: spacing.sm + 2,
    gap: spacing.sm,
  },
  rangeCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rangeCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs + 2,
  },
  rangeIndex: {
    ...typography.captionBold,
    color: colors.text,
  },
  removeRangeText: {
    ...typography.captionBold,
    color: colors.danger,
  },
  rangeFieldsRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  rangeDateCol: {
    flex: 1.3,
  },
  rangeNextCol: {
    flex: 0.7,
  },
  miniLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 3,
  },
  dateBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  dateBtnText: {
    ...typography.captionBold,
    color: colors.text,
  },
  rangeNextInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    color: colors.text,
    ...typography.captionBold,
    textAlign: 'center',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceSubtle,
  },
  legendToken: {
    ...typography.captionBold,
    color: colors.primaryDark,
  },
  legendMeaning: {
    ...typography.caption,
    color: colors.textMuted,
  },
  footerActions: {
    marginTop: spacing.xs,
  },
  flex1: {
    flex: 1,
  },
  switchLabelWrap: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  deleteBtn: {
    marginTop: spacing.sm,
  },
});
// code end by jamshed ali
