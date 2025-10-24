import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  SafeAreaView,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
  Dimensions,
} from 'react-native';

import Pdf from 'react-native-pdf';
import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { BottomBarSpacer } from '../../../core/components/BottomBarSpacer';
import { useGetCourseVirtualClassrooms } from '../../../core/queries/courseHooks';
import { useGetPerson } from '../../../core/queries/peopleHooks';
import { GlobalStyles } from '../../../core/styles/GlobalStyles';
import { TeachingStackParamList } from '../../teaching/components/TeachingNavigator';
import { useApiContext } from '~/core/contexts/ApiContext';
import FileViewer from 'react-native-file-viewer';
import RNFS from 'react-native-fs';

type Props = NativeStackScreenProps<TeachingStackParamList, 'CourseVirtualClassroom'>;

export const CourseVirtualClassroomScreen = ({ route }: Props) => {
  const { courseId, lectureId, teacherId, file_type, fileId } = route.params as any;
  const { t } = useTranslation();
  const { token } = useApiContext();

  const virtualClassroomQuery = useGetCourseVirtualClassrooms(courseId);
  const teacherQuery = useGetPerson(teacherId);

  const lecture = useMemo(
    () => virtualClassroomQuery.data?.find(l => l.id === lectureId),
    [lectureId, virtualClassroomQuery.data]
  );

  const [isDownloading, setIsDownloading] = useState(false);
  const [pdfSource, setPdfSource] = useState<string | null>(null);
  const [showPdf, setShowPdf] = useState(false);

  const isPdf = String(file_type ?? '').toLowerCase().includes('pdf');
  const fileUrl = fileId
    ? `https://edu-api.qalb.uz/api/v1/lecture-files/download-direct/${fileId}?inline=${isPdf ? 'true' : 'false'}`
    : `https://edu-api.qalb.uz/api/v1/lecture-files/download/${lectureId}`;
  const localFilePath = isPdf
    ? `${RNFS.DocumentDirectoryPath}/${lectureId}.pdf`
    : `${RNFS.DocumentDirectoryPath}/${lectureId}`;

  function arrayBufferToBase64(arrayBuffer: ArrayBuffer) {
    let binary = '';
    const bytes = new Uint8Array(arrayBuffer);
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...chunk);
    }
    return global.btoa(binary);
  }

  async function handleFileDownload() {
    try {
      setIsDownloading(true);

      const response = await fetch(fileUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          accept: isPdf ? 'application/pdf' : 'application/octet-stream',
        },
      });

      if (!response.ok) {
        throw new Error(`Download failed with status ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const base64 = arrayBufferToBase64(arrayBuffer);
      await RNFS.writeFile(localFilePath, base64, 'base64');

      if (!isPdf) {
        await FileViewer.open(localFilePath);
      }

      return localFilePath;
    } catch (error: any) {
      Alert.alert('Download Error', error.message || 'Unable to download file');
      throw error;
    } finally {
      setIsDownloading(false);
    }
  }

  async function handlePdfOpen() {
    try {
      setIsDownloading(true);
      const exists = await RNFS.exists(localFilePath);

      if (!exists) {
        await handleFileDownload();
      }

      setPdfSource(localFilePath);
      setShowPdf(true);
    } catch (error: any) {
      Alert.alert('PDF Error', error.message || 'Unable to load PDF');
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleFileAction() {
    if (isPdf) {
      await handlePdfOpen();
    } else {
      try {
        await handleFileDownload();
      } catch (err) {
        console.error('File open error:', err);
      }
    }
  }

  useEffect(() => {
    handleFileAction();
  }, []);

  if (showPdf && pdfSource) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: '#f8fafc',
            borderBottomWidth: 1,
            borderBottomColor: '#e5e7eb',
          }}
        >
          <TouchableOpacity
            onPress={async () => {
              try {
                await handleFileDownload();
                await FileViewer.open(localFilePath);
              } catch (e) {
                // errors already alerted in handleFileDownload
              }
            }}
            disabled={isDownloading}
            style={{
              backgroundColor: isDownloading ? '#9ca3af' : '#007AFF',
              paddingVertical: 10,
              paddingHorizontal: 16,
              borderRadius: 10,
              shadowColor: '#007AFF',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.2,
              shadowRadius: 4,
              elevation: 2,
            }}
          >
            {isDownloading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={{ color: '#ffffff', fontWeight: '700' }}>{t('Download')}</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* PDF Viewer */}
        <Pdf
          source={{ uri: 'file://' + pdfSource }}
          style={{ flex: 1, width: Dimensions.get('window').width }}
          fitPolicy={0} // 0 = fit width, 1 = fit height
          onLoadComplete={(numberOfPages) => {
            console.log(`PDF loaded with ${numberOfPages} pages`);
          }}
          onError={(error) => {
            console.error('PDF Error:', error);
            Alert.alert('PDF Error', 'Unable to display PDF');
            setShowPdf(false);
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl queries={[virtualClassroomQuery, teacherQuery]} manual />}
      contentContainerStyle={[GlobalStyles.fillHeight, { flexGrow: 1, backgroundColor: '#ffffff' }]}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <View
          style={{
            width: '100%',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingTop: 48,
            paddingBottom: 24,
          }}
        >
          <TouchableOpacity
            onPress={handleFileAction}
            disabled={isDownloading}
            style={{
              backgroundColor: isDownloading ? '#9ca3af' : '#007AFF',
              paddingVertical: 16,
              paddingHorizontal: 28,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#007AFF',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.25,
              shadowRadius: 6,
              elevation: 3,
            }}
          >
            {isDownloading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>
                {isPdf ? t('Open PDF') : t('Download Lecture File')}
              </Text>
            )}
          </TouchableOpacity>

          {lecture && (
            <View style={{ marginTop: 24, alignItems: 'center' }}>
              <Text style={{ fontSize: 20, fontWeight: '700', marginBottom: 6, color: '#111827' }}>{lecture.title}</Text>
            </View>
          )}
        </View>

        <BottomBarSpacer />
      </SafeAreaView>
    </ScrollView>
  );
};
