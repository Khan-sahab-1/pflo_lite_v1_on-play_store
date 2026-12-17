// started by jamshed ali - 2026-12-17 Odoo-style Product Invoicing tab (Receivables & Payables tax lines from HSN)
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import client from '../api/client';
import { formatDate } from '../utils/dateUtils';
import { colors, radius, spacing, typography } from '../theme/theme';

function formatPercent(val) {
  const n = Number(val ?? 0);
  if (Number.isNaN(n)) return '0%';
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')}%`;
}

function TaxLineRowCard({ row, isSale }) {
  const taxName = row.tax?.name || row.name || '—';
  const taxType =
    row.tax?.taxGroup ||
    (row.taxType ? String(row.taxType).toUpperCase() : 'TAX');
  const percentage = formatPercent(row.percentage ?? row.tax?.amount ?? 0);
  const label = row.label || row.tax?.name || taxName;
  const fromDate = row.fromDate ? formatDate(row.fromDate) : '—';
  const applicableDate =
    row.applicableDate || row.applicableFrom
      ? formatDate(row.applicableDate || row.applicableFrom)
      : fromDate;

  const primaryAccount = isSale
    ? row.incomeAccount || row.tax?.incomeAccount
    : row.expenseAccount || row.incomeAccount || row.tax?.incomeAccount;
  const taxLedger = row.tax?.taxAccount;

  return (
    <View style={styles.taxCard}>
      <View style={styles.taxCardHeader}>
        <Text style={styles.taxName} numberOfLines={1}>
          {taxName}
        </Text>
        <View style={styles.badgeGroup}>
          <View style={styles.typePill}>
            <Text style={styles.typePillText}>{taxType}</Text>
          </View>
          <View style={styles.pctPill}>
            <Text style={styles.pctPillText}>{percentage}</Text>
          </View>
        </View>
      </View>

      <View style={styles.gridRow}>
        <View style={styles.gridCol}>
          <Text style={styles.metaLabel}>Label</Text>
          <Text style={styles.metaValue} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <View style={styles.gridColCompact}>
          <Text style={styles.metaLabel}>From Date</Text>
          <Text style={styles.metaValue}>{fromDate}</Text>
        </View>
        <View style={styles.gridColCompact}>
          <Text style={styles.metaLabel}>Applicable Date</Text>
          <Text style={styles.metaValue}>{applicableDate}</Text>
        </View>
      </View>

      <View style={styles.accountsRow}>
        <View style={styles.accountBox}>
          <Text style={styles.metaLabel}>
            {isSale ? 'Income Account' : 'Incoming / Expense Account'}
          </Text>
          <Text style={styles.accountValue} numberOfLines={1}>
            {primaryAccount?.name || 'From Tax / Category'}
          </Text>
        </View>
        {taxLedger?.name ? (
          <View style={styles.accountBox}>
            <Text style={styles.metaLabel}>Tax Account</Text>
            <Text style={styles.accountValue} numberOfLines={1}>
              {taxLedger.name}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function ProductInvoicingSection({ values }) {
  const canBeSold = Boolean(values?.canBeSold);
  const canBePurchased = Boolean(values?.canBePurchased);
  const hsnId = values?.hsnCodeId?.id || null;
  const cachedHsn = values?.__hsnRecord || null;

  const [fetchedHsn, setFetchedHsn] = useState(null);

  useEffect(() => {
    if (!hsnId) {
      setFetchedHsn(null);
      return;
    }
    if (
      cachedHsn?.id === hsnId &&
      Array.isArray(cachedHsn.taxLines) &&
      cachedHsn.taxLines.length > 0
    ) {
      setFetchedHsn(cachedHsn);
      return;
    }
    let active = true;
    client
      .get(`/hsn-codes/${hsnId}`)
      .then(res => {
        if (active && res?.data) setFetchedHsn(res.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hsnId, cachedHsn]);

  if (!canBeSold && !canBePurchased) {
    return (
      <View style={styles.disabledBanner}>
        <Text style={styles.disabledTitle}>Invoicing Not Applicable</Text>
        <Text style={styles.disabledSub}>
          Enable &quot;Can be Sold&quot; or &quot;Can be Purchased&quot; above to
          view Receivables and Payables tax details.
        </Text>
      </View>
    );
  }

  const hsn =
    fetchedHsn?.id === hsnId
      ? fetchedHsn
      : cachedHsn?.id === hsnId
      ? cachedHsn
      : null;

  const hsnLines = Array.isArray(hsn?.taxLines) ? hsn.taxLines : [];

  const receivableLines = hsnLines.filter(
    l => (l.taxScope || l.tax?.typeTaxUse) === 'sale',
  );
  const payableLines = hsnLines.filter(
    l => (l.taxScope || l.tax?.typeTaxUse) === 'purchase',
  );

  return (
    <View style={styles.wrapper}>
      {hsn ? (
        <View style={styles.hsnBanner}>
          <Text style={styles.hsnBannerText}>
            HSN {hsn.code} Tax Details
            {hsn.createdDate ? ` · Applicable ${formatDate(hsn.createdDate)}` : ''}
          </Text>
        </View>
      ) : (
        <View style={styles.emptyHsnBanner}>
          <Text style={styles.emptyHsnText}>
            Select an HSN / SAC Code in the General tab to auto-load Receivables
            and Payables tax rates &amp; accounts.
          </Text>
        </View>
      )}

      {canBeSold ? (
        <View style={styles.groupBlock}>
          <View style={styles.groupHeaderRow}>
            <Text style={styles.groupTitle}>RECEIVABLES (CUSTOMER TAXES)</Text>
            <Text style={styles.groupCount}>{receivableLines.length} row(s)</Text>
          </View>
          {receivableLines.length > 0 ? (
            receivableLines.map((row, idx) => (
              <TaxLineRowCard
                key={row.id || `sale-${idx}`}
                row={{
                  ...row,
                  applicableDate: row.fromDate || hsn?.createdDate,
                }}
                isSale
              />
            ))
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyBoxText}>
                {hsn
                  ? `No Sale (Output) tax rows configured on HSN ${hsn.code}.`
                  : 'No Receivables tax details loaded yet.'}
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {canBePurchased ? (
        <View style={styles.groupBlock}>
          <View style={styles.groupHeaderRow}>
            <Text style={styles.groupTitle}>PAYABLES (VENDOR TAXES)</Text>
            <Text style={styles.groupCount}>{payableLines.length} row(s)</Text>
          </View>
          {payableLines.length > 0 ? (
            payableLines.map((row, idx) => (
              <TaxLineRowCard
                key={row.id || `purchase-${idx}`}
                row={{
                  ...row,
                  applicableDate: row.fromDate || hsn?.createdDate,
                }}
                isSale={false}
              />
            ))
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyBoxText}>
                {hsn
                  ? `No Purchase (Input) tax rows configured on HSN ${hsn.code}.`
                  : 'No Payables tax details loaded yet.'}
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: spacing.xs,
    gap: spacing.md,
  },
  hsnBanner: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hsnBannerText: {
    ...typography.captionBold,
    color: colors.primaryDark,
  },
  emptyHsnBanner: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  emptyHsnText: {
    ...typography.caption,
    color: colors.amberText,
  },
  disabledBanner: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  disabledTitle: {
    ...typography.bodyBold,
    color: colors.text,
  },
  disabledSub: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  groupBlock: {
    gap: spacing.xs + 2,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  groupTitle: {
    ...typography.tiny,
    color: colors.primary,
  },
  groupCount: {
    ...typography.tiny,
    color: colors.textMuted,
  },
  taxCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs + 2,
  },
  taxCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  taxName: {
    ...typography.captionBold,
    color: colors.text,
    flex: 1,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  typePill: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs + 3,
    paddingVertical: 2,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  pctPill: {
    backgroundColor: colors.secondarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs + 3,
    paddingVertical: 2,
  },
  pctPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
  },
  gridRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  gridCol: {
    flex: 1.4,
  },
  gridColCompact: {
    flex: 1,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
  },
  metaValue: {
    ...typography.caption,
    color: colors.text,
    fontWeight: '600',
    marginTop: 1,
  },
  accountsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  accountBox: {
    flex: 1,
  },
  accountValue: {
    ...typography.captionBold,
    color: colors.primaryDark,
    marginTop: 1,
  },
  emptyBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  emptyBoxText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
// end by jamshed ali - 2026-12-17
