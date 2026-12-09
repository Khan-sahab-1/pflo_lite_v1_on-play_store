import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { getAuthHeaders } from '../api/client';
import { productImageUri } from '../api/products';
import { colors } from '../theme/theme';

/**
 * Product picture with a built-in default.
 * - localUri: an image just picked on the device (shown before it is uploaded)
 * - otherwise the product's uploaded image, loaded with the session's auth headers
 * - falls back to the default placeholder when there is no image or it fails to load
 */
export default function ProductImage({ product, localUri, size = 40, borderRadius = 10, style }) {
  const remoteUri = localUri ? null : productImageUri(product);
  const [headers, setHeaders] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [localUri, remoteUri]);

  useEffect(() => {
    if (!remoteUri) return;
    let mounted = true;
    getAuthHeaders()
      .then(h => mounted && setHeaders(h))
      .catch(() => mounted && setFailed(true));
    return () => {
      mounted = false;
    };
  }, [remoteUri]);

  const boxStyle = [styles.box, { width: size, height: size, borderRadius }, style];

  const source = localUri
    ? { uri: localUri }
    : remoteUri && headers
    ? { uri: remoteUri, headers }
    : null;

  if (!source || failed) {
    // Still fetching auth headers for a real image: keep the box empty briefly.
    if (remoteUri && !headers && !failed) return <View style={boxStyle} />;
    return (
      <View style={boxStyle} accessibilityLabel="Default product image">
        <Text style={{ fontSize: Math.round(size * 0.45) }}>📦</Text>
      </View>
    );
  }

  return (
    <View style={boxStyle}>
      <Image
        source={source}
        style={[StyleSheet.absoluteFill, { borderRadius }]}
        resizeMode="cover"
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setFailed(true);
        }}
        accessibilityLabel={product?.name ? `${product.name} image` : 'Product image'}
      />
      {loading && size >= 64 ? <ActivityIndicator color={colors.primary} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
