import { PermissionsAndroid, Platform, Share, TurboModuleRegistry } from 'react-native';

/**
 * Download and share XML exports as real .xml files, with react-native-blob-util.
 *
 * The library is loaded only when its native module is in the app build, so a
 * build made before it was installed keeps working: share then falls back to
 * sharing the XML as text, and download explains that a rebuild is needed.
 */

const XML_MIME = 'text/xml';
const DOWNLOAD_FOLDER = 'Tally'; // Android: Downloads/Tally

function loadBlobUtil() {
  if (!TurboModuleRegistry.get('ReactNativeBlobUtil')) return null;
  try {
    const mod = require('react-native-blob-util');
    return mod.default ?? mod;
  } catch (_) {
    return null;
  }
}

/** True when the app build includes react-native-blob-util. */
export const canUseXmlFiles = () => loadBlobUtil() !== null;

const safeFileName = name => String(name || 'export.xml').replace(/[^A-Za-z0-9._-]+/g, '-');

/** Writes the XML to the app cache and returns the file path. */
async function writeTempFile(blob, fileName, xml) {
  const path = `${blob.fs.dirs.CacheDir}/${fileName}`;
  await blob.fs.writeFile(path, xml, 'utf8');
  return path;
}

/**
 * Saves the XML where the user can find it:
 *  - Android 10+: Downloads/Tally (MediaStore, no permission needed)
 *  - Android 7–9: Downloads (asks for the storage permission)
 *  - iOS: opens the options menu, so the user can "Save to Files"
 * Resolves { location } describing where it went.
 */
export async function downloadXmlFile(fileName, xml) {
  const blob = loadBlobUtil();
  if (!blob) {
    throw new Error('Downloading files needs the rebuilt app (react-native-blob-util). Use Share for now.');
  }
  const name = safeFileName(fileName);
  const temp = await writeTempFile(blob, name, xml);

  if (Platform.OS === 'android') {
    if (Platform.Version >= 29) {
      await blob.media.copyToMediaStore(
        { name, parentFolder: DOWNLOAD_FOLDER, mime: XML_MIME },
        'Download',
        temp,
      );
      return { location: `Downloads/${DOWNLOAD_FOLDER}/${name}` };
    }
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE, {
      title: 'Save to Downloads',
      message: 'Allow saving the Tally XML file to your Downloads folder.',
      buttonPositive: 'Allow',
    });
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Storage permission was not given, so the file was not saved.');
    }
    const dest = `${blob.fs.dirs.LegacyDownloadDir}/${name}`;
    await blob.fs.cp(temp, dest);
    try {
      // Shows it in the Downloads app; the file is saved even if this fails.
      await blob.android.addCompleteDownload({
        title: name,
        description: 'Tally import file',
        mime: XML_MIME,
        path: dest,
        showNotification: true,
      });
    } catch (_) {}
    return { location: `Downloads/${name}` };
  }

  // iOS has no shared Downloads folder: let the user pick "Save to Files".
  await blob.open.optionsMenu(temp);
  return { location: null };
}

/**
 * Hands the .xml file to another app:
 *  - iOS: the share / options menu (AirDrop, Mail, Save to Files, ...)
 *  - Android: an app chooser for opening XML (Drive, file managers, editors)
 * Without the native module the XML is shared as text instead.
 * Resolves 'file' or 'text'.
 */
export async function shareXmlFile(fileName, xml) {
  const blob = loadBlobUtil();
  if (!blob) {
    await Share.share({ title: safeFileName(fileName), message: xml });
    return 'text';
  }
  const name = safeFileName(fileName);
  const temp = await writeTempFile(blob, name, xml);
  if (Platform.OS === 'ios') {
    await blob.open.optionsMenu(temp);
  } else {
    await blob.open.chooser(temp, { mime: XML_MIME, title: `Share ${name}` });
  }
  return 'file';
}
