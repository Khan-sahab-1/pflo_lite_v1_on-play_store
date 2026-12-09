import { Alert } from 'react-native';

/**
 * Odoo "GSTIN Warning": the server answers 409 GSTIN_WARNING when the customer
 * has no GSTIN. Ask the user; on "Proceed" call again with gstinWarningProceed.
 * `call(proceed)` must return the API promise. Resolves null when the user stops.
 */
export async function withGstinWarning(call) {
  try {
    return await call(false);
  } catch (err) {
    const data = err?.response?.data;
    if (err?.response?.status !== 409 || data?.code !== 'GSTIN_WARNING') throw err;
    const proceed = await new Promise(resolve =>
      Alert.alert('GSTIN Warning', data.message || 'The Customer does not have GSTIN number. Do you want to proceed?', [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Proceed', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) }),
    );
    if (!proceed) return null;
    return call(true);
  }
}
