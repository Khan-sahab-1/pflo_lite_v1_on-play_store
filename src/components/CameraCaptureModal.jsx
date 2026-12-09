import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../theme/theme';

// VisionCamera is a native (Nitro) module. If the app was not rebuilt after
// installing it, requiring it throws; show a message instead of crashing.
let VisionCameraLib = null;
try {
  VisionCameraLib = require('react-native-vision-camera');
} catch (_) {
  VisionCameraLib = null;
}

/**
 * Full-screen camera for taking a product photo with react-native-vision-camera.
 * onCapture receives an upload-ready asset: { uri, type, fileName, width, height }.
 */
export default function CameraCaptureModal({ visible, onClose, onCapture }) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <StatusBar barStyle="light-content" />
      {/* A Modal is a separate native window: it needs its own provider for safe-area insets. */}
      <SafeAreaProvider>
        <View style={styles.root}>
          {visible ? (
            VisionCameraLib ? (
              <CameraScreen onClose={onClose} onCapture={onCapture} />
            ) : (
              <Message
                title="Camera not available"
                text="The camera module is not built into this app yet. Rebuild the app (pod install / gradle) after installing react-native-vision-camera."
                onClose={onClose}
              />
            )
          ) : null}
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

function CameraScreen({ onClose, onCapture }) {
  const {
    Camera,
    useCameraDevice,
    useCameraPermission,
    usePhotoOutput,
    CommonResolutions,
  } = VisionCameraLib;

  const [position, setPosition] = useState('back');
  const [capturing, setCapturing] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [appActive, setAppActive] = useState(
    AppState.currentState === 'active',
  );

  const { hasPermission, canRequestPermission, requestPermission } =
    useCameraPermission();
  const device = useCameraDevice(position);
  // 768x1024 JPEG is plenty for a product image and stays far below the 5 MB upload limit.
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.HD_4_3,
    containerFormat: 'jpeg',
    quality: 0.8,
    qualityPrioritization: 'balanced',
  });

  // Ask for permission the first time the camera opens.
  useEffect(() => {
    if (!hasPermission && canRequestPermission) requestPermission();
  }, [hasPermission, canRequestPermission, requestPermission]);

  // Release the camera while the app is in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s =>
      setAppActive(s === 'active'),
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setReady(false);
  }, [position]);

  const takePhoto = async () => {
    if (capturing || !ready) return;
    setCapturing(true);
    setError(null);
    try {
      const file = await photoOutput.capturePhotoToFile(
        { flashMode: 'off' },
        {},
      );
      const path = file.filePath;
      const uri = path.startsWith('file://') ? path : `file://${path}`;
      onCapture({
        uri,
        type: 'image/jpeg',
        fileName: `product-${Date.now()}.jpg`,
        width: file.width,
        height: file.height,
      });
    } catch (e) {
      setError(e?.message || 'Could not take the photo. Please try again.');
    } finally {
      setCapturing(false);
    }
  };

  if (!hasPermission) {
    if (canRequestPermission) {
      return (
        <Message
          title="Camera permission"
          text="Waiting for camera permission…"
          onClose={onClose}
          loading
        />
      );
    }
    return (
      <Message
        title="Camera access is off"
        text="Allow camera access for this app in Settings to take product photos."
        actionLabel="Open Settings"
        onAction={() => Linking.openSettings()}
        onClose={onClose}
      />
    );
  }

  if (!device) {
    return (
      <Message
        title="No camera found"
        text="This device has no usable camera."
        onClose={onClose}
      />
    );
  }

  return (
    <>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={appActive}
        outputs={[photoOutput]}
        resizeMode="cover"
        enableNativeTapToFocusGesture
        enableNativeZoomGesture
        onStarted={() => setReady(true)}
        onStopped={() => setReady(false)}
        onError={e => setError(e?.message || 'Camera error')}
      />

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.topBtn}
            accessibilityRole="button"
          >
            <Text style={styles.topBtnText}>✕ Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Product Photo</Text>
          <View style={styles.topBtnSpacer} />
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.bottomBar}>
          <View style={styles.sideSlot} />
          <TouchableOpacity
            style={[
              styles.shutter,
              (!ready || capturing) && styles.shutterDisabled,
            ]}
            onPress={takePhoto}
            disabled={!ready || capturing}
            accessibilityRole="button"
            accessibilityLabel="Take photo"
          >
            {capturing || !ready ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <View style={styles.shutterInner} />
            )}
          </TouchableOpacity>
          <View style={styles.sideSlot}>
            <TouchableOpacity
              style={styles.flipBtn}
              onPress={() =>
                setPosition(p => (p === 'back' ? 'front' : 'back'))
              }
              disabled={capturing}
              accessibilityRole="button"
              accessibilityLabel="Switch camera"
            >
              <Text style={styles.flipText}>🔄</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    </>
  );
}

function Message({ title, text, onClose, actionLabel, onAction, loading }) {
  return (
    <SafeAreaView style={styles.messageWrap}>
      {loading ? (
        <ActivityIndicator color={colors.onInk} style={styles.messageSpinner} />
      ) : null}
      <Text style={styles.messageTitle}>{title}</Text>
      <Text style={styles.messageText}>{text}</Text>
      {actionLabel ? (
        <TouchableOpacity style={styles.messageAction} onPress={onAction}>
          <Text style={styles.messageActionText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity style={styles.messageClose} onPress={onClose}>
        <Text style={styles.messageCloseText}>Close</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  topBtn: {
    paddingVertical: spacing.xs,
    minWidth: 80,
  },
  topBtnSpacer: {
    minWidth: 80,
  },
  topBtnText: {
    ...typography.bodyBold,
    color: colors.onInk,
  },
  title: {
    ...typography.bodyBold,
    color: colors.onInk,
  },
  errorBox: {
    marginHorizontal: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerSoft,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    textAlign: 'center',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sideSlot: {
    width: 56,
    alignItems: 'center',
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: colors.onInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterDisabled: {
    opacity: 0.6,
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.onInk,
  },
  flipBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipText: {
    fontSize: 22,
  },
  messageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  messageSpinner: {
    marginBottom: spacing.md,
  },
  messageTitle: {
    ...typography.h3,
    color: colors.onInk,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  messageText: {
    ...typography.body,
    color: colors.onInkMuted,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  messageAction: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.sm,
  },
  messageActionText: {
    ...typography.bodyBold,
    color: colors.onInk,
  },
  messageClose: {
    paddingVertical: spacing.sm,
  },
  messageCloseText: {
    ...typography.bodyBold,
    color: colors.onInkMuted,
  },
});
