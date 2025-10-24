import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Text, View, Linking, FlatList } from 'react-native';
import RNFS from 'react-native-fs';
import FileViewer from 'react-native-file-viewer';
import { faFilePdf } from '@fortawesome/free-regular-svg-icons';
import { useQueries } from '@tanstack/react-query';

import { ActivityIndicator } from '@lib/ui/components/ActivityIndicator';
import { ListItem } from '@lib/ui/components/ListItem';
import { Icon } from '@lib/ui/components/Icon';
import { IndentedDivider } from '@lib/ui/components/IndentedDivider';
import { OverviewList } from '@lib/ui/components/OverviewList';
import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { BottomBarSpacer } from '../../../core/components/BottomBarSpacer';

import { useApiContext } from '../../../core/contexts/ApiContext';
import { useGetCourseLectures } from '../../../core/queries/courseHooks';
import { useCourseContext } from '../contexts/CourseContext';
import { useNavigation } from '@react-navigation/native';

const isPreviewable = (mime?: string | null) => {
  if (!mime) return false;
  const m = mime.toLowerCase();
  return m.includes('pdf');
};

export const CourseLecturesScreen = () => {
  const { t } = useTranslation();
  const courseId = useCourseContext();
  const { token } = useApiContext();
  const navigation = useNavigation<any>();

  // Загружаем лекции
  const lecturesQuery = useGetCourseLectures(courseId);
  const lectureData = Array.isArray(lecturesQuery.data) ? lecturesQuery.data : [];

  // Собираем все lectureId
  const allLectureIds = useMemo(() => {
    const ids: string[] = [];
    lectureData.forEach((section: any) => {
      //Alert.alert(JSON.stringify(section?.courseId));
        ids.push(section.id);
    });
    return ids;
  }, [lectureData]);

  // Получаем файлы для каждой лекции
  const fileQueries = useQueries({
    queries:
      allLectureIds.length === 0
        ? []
        : allLectureIds.map((lectureId) => ({
            queryKey: ['lecture-files-flat', lectureId],
            queryFn: async () => {
              const url = `https://edu-api.qalb.uz/api/v1/lecture-files/${lectureId}/files/flat`;
              const res = await fetch(url, {
                headers: { Authorization: `Bearer ${token}` },
              });
              if (!res.ok) {
                throw new Error(`Failed to fetch files for lecture ${lectureId}`);
              }
              const payload = await res.json();
              let list: any[] = [];
              if (Array.isArray(payload)) {
                list = payload;
              } else if (Array.isArray(payload?.files)) {
                list = payload.files;
              } else if (Array.isArray(payload?.data)) {
                list = payload.data;
              } else if (Array.isArray(payload?.items)) {
                list = payload.items;
              } else if (Array.isArray(payload?.list)) {
                list = payload.list;
              } else if (Array.isArray(payload?.result?.files)) {
                list = payload.result.files;
              } else if (Array.isArray(payload?.result?.data)) {
                list = payload.result.data;
              } else if (payload?.file && typeof payload.file === 'object') {
                list = [payload.file];
              } else if (payload?.item && typeof payload.item === 'object') {
                list = [payload.item];
              } else if (payload && typeof payload === 'object') {
                // Fallback: if payload itself looks like a file object
                const keys = Object.keys(payload);
                if (keys.some((k) => ['filename', 'original_filename', 'name', 'mime', 'mime_type', 'size'].includes(k))) {
                  list = [payload];
                }
              }
              return Array.isArray(list) ? list : [];
            },
            enabled: !!token && !!lectureId,
            staleTime: 0,
            cacheTime: 0,
            retry: false,
          })),
  });

  // Объединяем все файлы
  const allFiles = useMemo(() => {
    const combined: any[] = [];
    fileQueries.forEach((query, idx) => {
      const list = query.data;
      if (!Array.isArray(list)) return;
      const lectureId = allLectureIds[idx];
      const normalized = list.map((file: any, i: number) => {
        const id =
          file?.id ||
          file?.file_id ||
          file?.fileId ||
          file?._id ||
          file?.uuid ||
          file?.key ||
          `${file?.original_filename || file?.filename || file?.name || 'file'}-${file?.size || ''}-${i}`;
        return { id, lectureId, ...file };
      });
      combined.push(...normalized);
    });
    return combined;
  }, [fileQueries, allLectureIds]);

  const isLoadingAny = fileQueries.some((q) => q.isLoading);

  // Скачивание и открытие файла
  const downloadAndOpen = useCallback(
    async (fileId: string, filename: string, mime?: string | null, preview = false) => {
      try {
        const url = `https://edu-api.qalb.uz/api/v1/lecture-files/download-direct/${fileId}?inline=${preview ? 'true' : 'false'}`;

        const safeName = sanitizeFileName(filename || `file-${fileId}`);
        const ext = guessExtensionFromName(safeName) || '';
        const filePath = `${RNFS.DocumentDirectoryPath}/${safeName}${
          ext ? (safeName.endsWith(ext) ? '' : '.' + ext) : ''
        }`;

        const result = await RNFS.downloadFile({
          fromUrl: url,
          toFile: filePath,
          headers: { Authorization: `Bearer ${token}`, Accept: '*/*' },
        }).promise;

        if (result.statusCode && result.statusCode >= 400) {
          throw new Error(`Download failed (HTTP ${result.statusCode})`);
        }

        const fileExists = await RNFS.exists(filePath);
        if (!fileExists) throw new Error('File not found after download');

        const fileInfo = await RNFS.stat(filePath);
        if (fileInfo.size === 0) throw new Error('File is empty (0 bytes)');

        try {
          await FileViewer.open(filePath);
        } catch (viewerError: any) {
          if (
            viewerError?.message?.toLowerCase().includes('unsupported') ||
            viewerError?.message?.toLowerCase().includes('no app')
          ) {
            const browserUrl = `https://edu-api.qalb.uz/api/v1/lecture-files/download-direct/${fileId}?inline=${preview ? 'true' : 'false'}`;
            Alert.alert(
              t('Unsupported File Type'),
              `${t('Cannot open this file type. You can try opening it in your browser.')}`,
              [
                {
                  text: t('Open in Browser'),
                  onPress: async () => {
                    const supported = await Linking.canOpenURL(browserUrl);
                    if (supported) await Linking.openURL(browserUrl);
                  },
                },
                { text: t('OK'), style: 'cancel' },
              ]
            );
          
          return;
          }
          throw viewerError;
        }
      } catch (e: any) {
        Alert.alert(t('Download Error'), e?.message || t('Unknown error occurred.'));
      } finally {
      }
    },
    [token, t]
  );


  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      initialNumToRender={15}
      refreshControl={<RefreshControl queries={fileQueries} manual />}
      data={allFiles}
      keyExtractor={(item, index) => String(item.id || index)}
      renderItem={({ item: f, index }) => {
        const displayName = f.original_filename || f.filename || f.name || `File ${index + 1}`;
        return (
          <ListItem
            leadingItem={<Icon icon={faFilePdf} />}
            title={displayName}
            onPress={() => {
              if (!f.id) {
                Alert.alert(t('Error'), t('Cannot download this file because its ID is missing.'));
                return;
              }
              // If PDF -> navigate to CourseVirtualClassroom, else download
              if (isPreviewable(f.mime_type)) {
                const parentNav = navigation.getParent?.();
                const params = {
                  courseId,
                  lectureId: f.lectureId,
                  fileId: f.id,
                  teacherId: 0,
                  file_type: f.mime_type || 'application/pdf',
                };
                if (parentNav) parentNav.navigate('CourseVirtualClassroom', params);
                else navigation.navigate('CourseVirtualClassroom' as never, params as never);
              } else {
                downloadAndOpen(f.id, displayName, f.mime_type, false);
              }
            }}
          />
        );
      }}
      ItemSeparatorComponent={() => <IndentedDivider indent={16} />}
      ListEmptyComponent={() => (
        lecturesQuery.isLoading || isLoadingAny ? (
          <View style={{ padding: 16, alignItems: 'center' }}>
            <ActivityIndicator size="large" />
            <Text style={{ color: '#6b7280', marginTop: 8 }}>{t('Loading files...')}</Text>
          </View>
        ) : (
          <OverviewList emptyStateText={t('No files found')} />
        )
      )}
      ListFooterComponent={<BottomBarSpacer />}
    />
  );
};

function sanitizeFileName(name: string) {
  return name.replace(/[^a-z0-9_\-\.]+/gi, '_');
}

function guessExtensionFromName(name: string) {
  const m = name.match(/\.([a-z0-9]+)$/i);
  return m ? m[1] : '';
}
