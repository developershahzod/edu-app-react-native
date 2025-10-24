import { useMemo, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import RNFS from 'react-native-fs';
import FileViewer from 'react-native-file-viewer';

import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { FileListItem } from '@lib/ui/components/FileListItem';
import { ActivityIndicator } from '@lib/ui/components/ActivityIndicator';

import { useApiContext } from '~/core/contexts/ApiContext';
import { BottomBarSpacer } from '~/core/components/BottomBarSpacer';
import { useGetLectureFilesFlat } from '~/core/queries/courseHooks';
import { formatFileSize } from '~/utils/files';

type StackParamList = {
  LectureFiles: { lectureId: string; lectureTitle?: string };
};

type Props = NativeStackScreenProps<StackParamList, 'LectureFiles'>;

const isPreviewable = (mime?: string | null) => {
  if (!mime) return false;
  const m = mime.toLowerCase();
  return m.includes('pdf') || m.startsWith('image/');
};

export default function LectureFilesScreen({ route }: Props) {
  const { lectureId, lectureTitle } = route.params;
  const { token } = useApiContext();
  const { t } = useTranslation();

  const filesQuery = useGetLectureFilesFlat(lectureId);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const files = useMemo(() => filesQuery.data ?? [], [filesQuery.data]);

  const downloadAndOpen = async (fileId: string, filename: string, mime?: string | null, preview = false) => {
    try {
      setDownloadingId(fileId);
      const url = `https://edu-api.qalb.uz/api/v1/lecture-files/download-direct/${fileId}?inline=${preview ? 'true' : 'false'}`;
      
      const safeName = sanitizeFileName(filename || `file-${fileId}`);
      const ext = getExtensionFromMime(mime) || guessExtensionFromName(safeName) || '';
      const filePath = `${RNFS.DocumentDirectoryPath}/${safeName}${ext ? (safeName.endsWith(ext) ? '' : '.' + ext) : ''}`;
      
      const result = await RNFS.downloadFile({
        fromUrl: url,
        toFile: filePath,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: '*/*',
        },
      }).promise;
      
      if (result.statusCode && result.statusCode >= 400) {
        throw new Error(`Download failed: ${result.statusCode}`);
      }

      await FileViewer.open(filePath);
    } catch (e: any) {
      console.error('Download error', e);
      Alert.alert(t('Error'), e?.message || 'Unable to open file');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" refreshControl={<RefreshControl queries={[filesQuery]} manual />}
      contentContainerStyle={{ flexGrow: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
          <Text style={{ fontSize: 18, fontWeight: '700' }}>{lectureTitle || t('Lecture files')}</Text>
          <Text style={{ color: '#6b7280', marginTop: 2 }}>{t('Total')}: {files.length}</Text>
        </View>

        {filesQuery.isLoading ? (
          <ActivityIndicator size="large" style={{ marginTop: 24 }} />
        ) : (
          <View style={{ paddingHorizontal: 8 }}>
            {files
              .filter(f => !f.is_folder)
              .map(f => {
              const displayName = f.original_filename || f.filename;
              const sizeKb = typeof f.file_size === 'number' ? f.file_size / 1024 : parseInt(String(f.file_size || '0'), 10) / 1024;
              const subtitle = `${formatFileSize(isFinite(sizeKb) ? sizeKb : 0)}${f.mime_type ? ` · ${f.mime_type}` : ''}`;
              return (
                <FileListItem
                  key={f.id}
                  title={displayName}
                  subtitle={subtitle}
                  mimeType={f.mime_type || undefined}
                  onPress={() => downloadAndOpen(f.id, displayName, f.mime_type, isPreviewable(f.mime_type))}
                  trailingItem={
                    <TouchableOpacity
                      onPress={() => downloadAndOpen(f.id, displayName, f.mime_type, false)}
                      disabled={downloadingId === f.id}
                      style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#0ea5e9', borderRadius: 8 }}
                      accessibilityLabel={`Download ${displayName}`}
                    >
                      {downloadingId === f.id ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <Text style={{ color: '#fff', fontWeight: '700' }}>{t('Download')}</Text>
                      )}
                    </TouchableOpacity>
                  }
                />
              );
            })}
          </View>
        )}

        <BottomBarSpacer />
      </SafeAreaView>
    </ScrollView>
  );
}

function arrayBufferToBase64(arrayBuffer: ArrayBuffer) {
  let binary = '';
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  // @ts-ignore
  return global.btoa(binary);
}

function sanitizeFileName(name: string) {
  return name.replace(/[^a-z0-9_\-\.]+/gi, '_');
}

function getExtensionFromMime(mime?: string | null) {
  if (!mime) return '';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.startsWith('image/')) return mime.split('/')[1];
  if (mime.includes('zip')) return 'zip';
  return '';
}

function guessExtensionFromName(name: string) {
  const m = name.match(/\.([a-z0-9]+)$/i);
  return m ? m[1] : '';
}
