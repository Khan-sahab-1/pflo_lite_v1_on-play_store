import React from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import ListRow from '../../components/ListRow';
import { getEntity, SETTINGS_MENU } from '../../config/entities';
import { useAuth } from '../../context/AuthContext';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import { canAccessEntity } from '../../utils/access';
import { colors, radius, spacing, typography } from '../../theme/theme';

export default function SettingsScreen({ navigation }) {
  const { user } = useAuth();

  // code start by jamshed ali - add Company tab/section in Settings
  const entitySections = (SETTINGS_MENU || [])
    .map(section => {
      // Users & Access only for management; other entities by module access.
      const items = (section.data || [])
        .map(getEntity)
        .filter(Boolean)
        .filter(item => canAccessEntity(user, item.key));
      return {
        ...section,
        data: items,
      };
    })
    .filter(section => section.data.length > 0);

  const sections = [
    {
      title: 'Company',
      data: [
        {
          key: 'company-profile',
          icon: '🏢',
          title: 'Company',
          subtitle: 'Manage company details, address, GSTIN & currency',
          screen: navigationScreen.COMPANY_SETTINGS,
        },
      ],
    },
    ...entitySections,
    // started by jamshed ali - 2026-12-17 place Configuration (Sequences) after Users & Access
    {
      title: 'Configuration',
      data: [
        {
          key: 'sequences-config',
          icon: '🔢',
          title: 'Sequences',
          subtitle: 'Configure prefixes, padding, steps & FY date ranges',
          screen: navigationScreen.SEQUENCES_LIST,
        },
      ],
    },
    // end by jamshed ali - 2026-12-17
  ];
  // code end by jamshed ali

  return (
    <ScreenContainer>
      <SectionList
        sections={sections}
        keyExtractor={item => item?.key || Math.random().toString()}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{section.data.length}</Text>
            </View>
          </View>
        )}
        renderItem={({ item }) => {
          if (!item) return null;
          return (
            <ListRow
              icon={item.icon || '📄'}
              title={item.title || 'Untitled'}
              subtitle={
                item.subtitle ||
                (item.key === 'users'
                  ? 'Manage company users & access rights'
                  : `Manage ${(item.title || '').toLowerCase()}`)
              }
              onPress={() => {
                if (item.screen) {
                  navigation.navigate(item.screen);
                } else if (item.key === 'users') {
                  navigation.navigate('UsersList');
                } else {
                  navigation.navigate('EntityList', { entityKey: item.key });
                }
              }}
            />
          );
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl * 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md + 4,
    // paddingTop: spacing.md,
    // paddingBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.tiny,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  countBadge: {
    marginLeft: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  countBadgeText: {
    ...typography.captionBold,
    color: colors.textMuted,
    fontSize: 10,
  },
});
