import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import ProductImage from './ProductImage';
import CameraCaptureModal from './CameraCaptureModal';
import { MAX_PRODUCT_IMAGE_BYTES } from '../api/products';
import { colors, radius, spacing, typography } from '../theme/theme';

// Gallery picking (VisionCamera only handles the camera itself).
const PICKER_OPTIONS = {
  mediaType: 'photo',
  selectionLimit: 1,
  // Resize/compress on the device: faster uploads, well under the 5 MB limit.
  maxWidth: 1024,
  maxHeight: 1024,
  quality: 0.8,
  includeBase64: false,
  // iOS: convert HEIC photos to JPEG, which the server accepts.
  assetRepresentationMode: 'compatible',
};

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

const PICKER_ERRORS = {
  permission: 'Permission denied. Allow photo access for this app in Settings.',
};

/**
 * Lets the user pick a product image. Nothing is uploaded here: the choice is
 * reported through onChange and applied when the product form is saved.
 *
 * pending: null (no change) | { asset } (new picture) | 'remove'
 */
export default function ProductImageField({ product, pending, onChange, disabled }) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const pendingAsset = pending && pending !== 'remove' ? pending.asset : null;
  const showsServerImage = !pending && !!product?.imageUpdatedAt;
  const hasImage = !!pendingAsset || showsServerImage;

  const pickFromGallery = async () => {
    try {
      const res = await launchImageLibrary(PICKER_OPTIONS);
      if (res?.didCancel) return;
      if (res?.errorCode) {
        Alert.alert('Image', PICKER_ERRORS[res.errorCode] || res.errorMessage || 'Could not open the picker.');
        return;
      }
      const asset = res?.assets?.[0];
      if (!asset?.uri) return;
      const type = (asset.type || '').toLowerCase();
      if (type && !ALLOWED_TYPES.includes(type)) {
        Alert.alert('Unsupported image', 'Please choose a JPEG, PNG or WEBP image.');
        return;
      }
      if (asset.fileSize && asset.fileSize > MAX_PRODUCT_IMAGE_BYTES) {
        Alert.alert('Image too large', 'Please choose an image smaller than 5 MB.');
        return;
      }
      onChange({ asset });
    } catch (e) {
      Alert.alert('Image', e?.message || 'Could not open the picker.');
    }
  };

  const remove = () => {
    // A freshly picked (unsaved) image is simply discarded.
    if (pendingAsset && !product?.imageUpdatedAt) {
      onChange(null);
      return;
    }
    onChange('remove');
  };

  let hint = 'No image yet. The default image is shown until you add one.';
  if (pendingAsset) hint = 'New image selected. It will be uploaded when you save.';
  else if (pending === 'remove') hint = 'Image will be removed when you save.';
  else if (showsServerImage) hint = 'Tap Camera or Gallery to replace the image.';

  return (
    <View style={styles.card}>
      <ProductImage
        product={pending === 'remove' ? null : product}
        localUri={pendingAsset?.uri}
        size={112}
        borderRadius={radius.md}
      />
      <View style={styles.right}>
        <Text style={styles.label}>Product Image</Text>
        <Text style={styles.hint}>{hint}</Text>
        <View style={styles.actions}>
          <ActionChip label="📷 Camera" onPress={() => setCameraOpen(true)} disabled={disabled} />
          <ActionChip label="🖼 Gallery" onPress={pickFromGallery} disabled={disabled} />
        </View>
        {hasImage ? (
          <ActionChip label="Remove" danger onPress={remove} disabled={disabled} />
        ) : pending === 'remove' ? (
          <ActionChip label="Undo remove" onPress={() => onChange(null)} disabled={disabled} />
        ) : null}
      </View>

      <CameraCaptureModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={asset => {
          setCameraOpen(false);
          onChange({ asset });
        }}
      />
    </View>
  );
}

function ActionChip({ label, onPress, danger, disabled }) {
  return (
    <TouchableOpacity
      style={[styles.chip, danger && styles.chipDanger, disabled && styles.chipDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityRole="button">
      <Text style={[styles.chipText, danger && styles.chipTextDanger]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  right: {
    flex: 1,
    marginLeft: spacing.md,
  },
  label: {
    ...typography.bodyBold,
    color: colors.text,
  },
  hint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: spacing.xs,
  },
  chip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    marginRight: spacing.sm,
    marginBottom: spacing.xs,
  },
  chipDanger: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipText: {
    ...typography.captionBold,
    color: colors.text,
  },
  chipTextDanger: {
    color: colors.danger,
  },
});
