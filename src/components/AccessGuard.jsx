import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import ScreenContainer from './ScreenContainer';
import Button from './Button';
import { useAuth } from '../context/AuthContext';
import { canAccessScreen } from '../utils/access';
import { colors, spacing, typography } from '../theme/theme';

export function NoAccessScreen({ navigation }) {
  const goHome = () => {
    if (navigation?.canGoBack?.()) navigation.goBack();
    else navigation?.navigate?.('Dashboard');
  };

  return (
    <ScreenContainer>
      <View style={styles.center} accessible accessibilityRole="alert">
        <View style={styles.iconCircle}>
          <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
            🔒
          </Text>
        </View>
        <Text style={styles.title}>No access</Text>
        <Text style={styles.blurb}>
          You don't have permission to open this section. Ask your company
          administrator to update your access rights.
        </Text>
      </View>
      <View style={styles.footer}>
        <Button title="Go back" variant="primary" onPress={goHome} />
      </View>
    </ScreenContainer>
  );
}

/**
 * Used as the stack's `screenLayout`: renders the screen only if the
 * current user's access rights allow it, otherwise a "No access" view.
 */
export default function AccessGuard({ route, navigation, children }) {
  const { user } = useAuth();
  if (canAccessScreen(user, route?.name, route?.params)) return children;
  return <NoAccessScreen navigation={navigation} />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  icon: { fontSize: 38 },
  title: {
    ...typography.h2,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  blurb: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
  footer: {
    padding: spacing.lg,
  },
});
