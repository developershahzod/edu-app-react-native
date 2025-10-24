import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Modal,
} from 'react-native';
import RNFS from 'react-native-fs';
import FileViewer from 'react-native-file-viewer';

import { CtaButton } from '@lib/ui/components/CtaButton';
import { List } from '@lib/ui/components/List';
import { ListItem } from '@lib/ui/components/ListItem';
import { IndentedDivider } from '@lib/ui/components/IndentedDivider';
import { OverviewList } from '@lib/ui/components/OverviewList';
import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { pick, types } from '@react-native-documents/picker';
import { MaterialTopTabScreenProps } from '@react-navigation/material-top-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiContext } from '~/core/contexts/ApiContext';

import { BottomBarSpacer } from '../../../core/components/BottomBarSpacer';
import { useAccessibility } from '../../../core/hooks/useAccessibilty';
import { useOfflineDisabled } from '../../../core/hooks/useOfflineDisabled';
import { useGetCourseAssignments } from '../../../core/queries/courseHooks';
import { CourseAssignmentListItem } from '../components/CourseAssignmentListItem';
import { useCourseContext } from '../contexts/CourseContext';
import { CourseTabsParamList } from '../navigation/CourseNavigator';

type Props = MaterialTopTabScreenProps<
  CourseTabsParamList,
  'CourseAssignmentsScreen'
>;

interface SelectedFile {
  uri: string;
  id?: string;
  name: string;
  type: string;
  size: number;
}

interface SubmissionData {
  content: string;
  files: SelectedFile[];
}

interface AssignmentSubmission {
  content: string;
  file_url: string;
  file_id?: string;
  id: string;
  assignment_id: string;
  student_id: string;
  submitted_at: string;
  status: string;
  original_filenames?: string | null;
  feedback?: string | null;
  student: {
    login: string;
    email: string;
    phone_number: string;
    role_type: string;
    name: string;
    surname: string;
    id: string;
    is_active: boolean;
  };
}

export const CourseAssignmentsScreen = ({ navigation }: Props) => {
  const { t } = useTranslation();
  const courseId = useCourseContext();
  const assignmentsQuery = useGetCourseAssignments(courseId);
  const { accessibilityListLabel } = useAccessibility();
  const isDisabled = useOfflineDisabled();
  const isCacheMissing = useOfflineDisabled(
    () => assignmentsQuery.data === undefined,
  );
  const queryClient = useQueryClient();
  const { token } = useApiContext();

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<
    string | null
  >(null);
  const [content, setContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const submissionQuery = useQuery({
    queryKey: ['assignmentSubmission', selectedAssignmentId],
    queryFn: async (): Promise<AssignmentSubmission | null> => {
      if (!selectedAssignmentId) return null;

      const response = await fetch(
        `https://edu-api.qalb.uz/api/v1/assignments/${selectedAssignmentId}/my-submission`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      console.log('=== MY-SUBMISSION RESPONSE ===');
      console.log('Assignment ID:', selectedAssignmentId);
      console.log('Submission data:', JSON.stringify(data, null, 2));
      console.log('ID (used as File ID):', data?.id);
      console.log('File URL:', data?.file_url);
      console.log('File URL type:', typeof data?.file_url);
      console.log('Original filenames:', data?.original_filenames);
      console.log('Status:', data?.status);
      console.log('All keys:', Object.keys(data || {}));
      
      if (data?.file_url) {
        console.log('✅ file_url is present:', data.file_url);
      } else {
        console.log('⚠️ file_url is missing or null');
      }
      
      if (data?.id) {
        console.log('✅ ID present (will be used as file_id):', data.id);
      } else {
        console.log('⚠️ No ID found in response');
      }
      
      return data;
    },
    enabled: !!selectedAssignmentId && showUploadModal,
    staleTime: 0,
  });

  const deleteSubmissionMutation = useMutation({
    mutationFn: async (submissionId: string) => {
      const response = await fetch(
        `https://edu-api.qalb.uz/api/v1/assignments/${submissionId}/submissions`,
        {
          method: 'DELETE',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `HTTP error! status: ${response.status}, message: ${errorText}`,
        );
      }

      return true;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['courseAssignments', courseId],
      });
      queryClient.invalidateQueries({
        queryKey: ['assignmentSubmission', selectedAssignmentId],
      });

      Alert.alert('Success', 'Submission deleted successfully!', [
        { text: 'OK' },
      ]);
    },
    onError: error => {
      console.error('Delete error:', error);
      Alert.alert('Error', `Failed to delete submission: ${error.message}`, [
        { text: 'OK' },
      ]);
    },
  });

  const submitAssignmentMutation = useMutation({
    mutationFn: async (data: SubmissionData & { assignmentId: string }) => {
      const formData = new FormData();
      formData.append('content', data.content);

      data.files.forEach(file => {
        formData.append('files', {
          uri: file.uri,
          name: file.name,
          type: file.type,
        } as any);
      });

      const response = await fetch(
        `https://edu-api.qalb.uz/api/v1/assignments/${data.assignmentId}/submissions/with-files`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `HTTP error! status: ${response.status}, message: ${errorText}`,
        );
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['courseAssignments', courseId],
      });
      queryClient.invalidateQueries({
        queryKey: ['assignmentSubmission', selectedAssignmentId],
      });

      Alert.alert('Success', 'Assignment submitted successfully!', [
        {
          text: 'OK',
          onPress: () => {
            setShowUploadModal(false);
            resetUploadForm();
          },
        },
      ]);
    },
    onError: error => {
      console.error('Submission error:', error);
      Alert.alert('Error', `Failed to submit assignment: ${error.message}`, [
        { text: 'OK' },
      ]);
    },
  });

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return { backgroundColor: '#d4edda', borderColor: '#28a745' };
      case 'REJECTED':
        return { backgroundColor: '#f8d7da', borderColor: '#dc3545' };
      case 'PENDING':
        return { backgroundColor: '#fff3cd', borderColor: '#ffc107' };
      case 'SUBMITTED':
        return { backgroundColor: '#e7f1ff', borderColor: '#007AFF' };
      case 'IN_REVIEW':
        return { backgroundColor: '#e7f1ff', borderColor: '#1976d2' };
      case 'RESUBMITTED':
        return { backgroundColor: '#f0f8ff', borderColor: '#0ea5e9' };
      default:
        return { backgroundColor: '#e2e3e5', borderColor: '#6c757d' };
    }
  };

  const handleDownloadFile = async (
    fileUrl: string,
    submissionId: string,
    fileId?: string,
    displayName?: string,
    mimeType?: string | null,
  ) => {
    if (isDownloading) return;
    
    setIsDownloading(true);
    try {
      console.log('=== ASSIGNMENT FILE DOWNLOAD ===');
      console.log('Parameters:', {
        fileUrl,
        submissionId,
        fileId,
        displayName,
        mimeType,
      });
      console.log('Token:', token ? `${token.substring(0, 20)}...` : 'MISSING');
      
      // Validate inputs
      if (!fileUrl && !fileId) {
        throw new Error('Either file_url or file_id must be provided');
      }

      let downloadUrl = fileUrl;
      if (fileId && submissionId) {
        downloadUrl = `https://edu-api.qalb.uz/api/v1/submissions/${submissionId}/files/${fileId}/download-direct?inline=false`;
        console.log('✅ Using direct endpoint with file_id');
      } else if (fileUrl) {
        console.log('✅ Using file_url from my-submission response');
        console.log('File URL value:', fileUrl);
        console.log('File URL type:', typeof fileUrl);
        
        // Check if file_url is a full URL or needs to be constructed
        if (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
          console.log('⚠️ File URL is not a full URL, may need to construct it');
          // If it's a relative path or ID, try to construct the URL
          if (fileUrl.includes('/') || fileUrl.startsWith('submissions/') || fileUrl.startsWith('api/')) {
            const normalized = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
            downloadUrl = `https://edu-api.qalb.uz${normalized}`;
            console.log('Constructed URL:', downloadUrl);
          }
        }
      } else {
        throw new Error('No file_url or file_id available');
      }

      console.log('Final download URL:', downloadUrl);

      let resolvedName = displayName || getFileNameFromUrl(downloadUrl);
      let resolvedMime = mimeType || undefined;

      const safeNameBase = sanitizeFileName(resolvedName || `submission-${submissionId}`);
      const extFromName = guessExtensionFromName(safeNameBase);
      const extFinal = extFromName || getExtensionFromMime(resolvedMime) || '';
      const finalName = extFinal && !safeNameBase.toLowerCase().endsWith('.' + extFinal.toLowerCase())
        ? `${safeNameBase}.${extFinal}`
        : safeNameBase;
      const targetPath = `${RNFS.DocumentDirectoryPath}/${finalName}`;

      console.log('Downloading to:', targetPath);

      console.log('Starting RNFS download...');
      console.log('Target path:', targetPath);
      console.log('Request headers:', {
        Authorization: token ? 'Bearer [REDACTED]' : 'MISSING',
        Accept: '*/*',
      });
      
      let result;
      try {
        result = await RNFS.downloadFile({
          fromUrl: downloadUrl,
          toFile: targetPath,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: '*/*',
          },
        }).promise;
      } catch (rnfsError) {
        console.error('RNFS download threw, attempting fetch fallback:', rnfsError);
      }

      if (result) {
        console.log('Download complete:', {
          statusCode: result.statusCode,
          bytesWritten: result.bytesWritten,
          jobId: result.jobId,
        });
      }

      if (result?.statusCode && result.statusCode >= 400) {
        console.error(`❌ Download failed with status ${result.statusCode}`);
      }
      
      if (result && result.bytesWritten === 0) {
        console.error('❌ Warning: Downloaded 0 bytes');
      }
      
      if (result && result.bytesWritten > 0) {
        console.log(`✅ Successfully downloaded ${result.bytesWritten} bytes`);
      }
      
      let fileExists = await RNFS.exists(targetPath);
      console.log('File exists after download:', fileExists);

      if (!fileExists) {
        console.log('Attempting authenticated fetch fallback...');
        try {
          const fetchResp = await fetch(downloadUrl, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: '*/*',
            },
          });
          if (!fetchResp.ok) {
            const txt = await fetchResp.text();
            throw new Error(`Fetch fallback failed: ${fetchResp.status} ${txt}`);
          }
          const arrayBuffer = await fetchResp.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);
          const base64Data = toBase64(bytes);
          await RNFS.writeFile(targetPath, base64Data, 'base64');
          fileExists = await RNFS.exists(targetPath);
          console.log('File exists after fetch fallback:', fileExists);
          if (!fileExists) {
            throw new Error('File was not saved successfully after fallback');
          }
        } catch (fbErr) {
          console.error('Fetch fallback error:', fbErr);
          throw fbErr;
        }
      }
      
      const fileInfo = await RNFS.stat(targetPath);
      console.log('File info:', {
        size: fileInfo.size,
        path: fileInfo.path,
      });

      console.log('Opening file with FileViewer:', targetPath);
      console.log('File extension:', extFinal);
      console.log('MIME type:', resolvedMime);
      
      try {
        await FileViewer.open(targetPath);
        console.log('✅ File opened successfully!');
      } catch (viewerError: any) {
        console.error('FileViewer error:', viewerError);
        console.error('FileViewer error message:', viewerError?.message);
        console.error('FileViewer error code:', viewerError?.code);
        
        // Check if it's an unsupported file type error
        if (viewerError?.message?.toLowerCase().includes('unsupported') || 
            viewerError?.message?.toLowerCase().includes('no app') ||
            viewerError?.code === 'VIEWER_ERROR') {
          Alert.alert(
            'Unsupported File Type',
            `Cannot open ${extFinal || 'this file type'} files.\n\nFile has been downloaded to:\n${targetPath}\n\nPlease install an app that can open ${extFinal || 'this file type'} files.`,
            [
              { text: 'OK', style: 'default' }
            ]
          );
          setIsDownloading(false);
          return; // Exit without throwing
        }
        
        // Ignore user cancellation errors (when user closes the file viewer)
        if (viewerError?.message?.toLowerCase().includes('user') ||
            viewerError?.message?.toLowerCase().includes('cancel') ||
            viewerError?.code === 'CANCELLED') {
          console.log('File viewer closed by user');
          setIsDownloading(false);
          return;
        }
        
        throw viewerError; // Re-throw if it's a different error
      }
      
      setIsDownloading(false);
    } catch (error: any) {
      console.error('=== DOWNLOAD ERROR ===');
      console.error('Error:', error);
      console.error('Error message:', error?.message);
      console.error('Error stack:', error?.stack);
      
      setIsDownloading(false);
      
      Alert.alert(
        'Download Error',
        `Failed to download file: ${error?.message || 'Unknown error'}`
      );
    }
  };

  const sanitizeFileName = (name: string) => name.replace(/[^a-z0-9_\-\.]+/gi, '_');
  const getExtensionFromMime = (mime?: string | null) => {
    if (!mime) return '';
    const m = mime.toLowerCase();
    if (m.includes('pdf')) return 'pdf';
    if (m.startsWith('image/')) return m.split('/')[1];
    if (m.includes('zip')) return 'zip';
    return '';
  };
  const guessExtensionFromName = (name: string) => {
    const m = name.match(/\.([a-z0-9]+)$/i);
    return m ? m[1] : '';
  };

  // Minimal base64 encoder for Uint8Array (React Native safe)
  const toBase64 = (bytes: Uint8Array) => {
    const encTable = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let output = '';
    let i = 0;
    while (i < bytes.length) {
      const chr1 = bytes[i++];
      const chr2 = i < bytes.length ? bytes[i++] : NaN;
      const chr3 = i < bytes.length ? bytes[i++] : NaN;

      const enc1 = chr1 >> 2;
      const enc2 = ((chr1 & 3) << 4) | ((chr2 || 0) >> 4);
      let enc3 = ((chr2 || 0) & 15) << 2 | ((chr3 || 0) >> 6);
      let enc4 = (chr3 || 0) & 63;

      if (isNaN(chr2)) {
        enc3 = 64;
        enc4 = 64;
      } else if (isNaN(chr3)) {
        enc4 = 64;
      }

      output += encTable.charAt(enc1) + encTable.charAt(enc2) + encTable.charAt(enc3) + encTable.charAt(enc4);
    }
    return output;
  };

  const resetUploadForm = () => {
    setContent('');
    setSelectedFiles([]);
    setSelectedAssignmentId(null);
  };
  

  const openAssignmentDetail = (assignment: any) => {
    console.log('Opening assignment detail:', assignment.id, 'courseId:', courseId);
    console.log('Assignment data:', assignment);
    // Access the parent stack navigator
    const parent = navigation.getParent();
    if (parent) {
      parent.navigate('CourseAssignmentDetail', {
        courseId,
        assignmentId: assignment.id,
        fileUrl: assignment.file_url,
        fileId: assignment.file_id,
        assignment: assignment, // Pass the full assignment object
      });
    } else {
      console.error('Parent navigator not found');
      Alert.alert('Navigation Error', 'Unable to open assignment');
    }
  };

  const pickFiles = async () => {
    try {
      setIsPickingFiles(true);
      const results = await pick({
        type: [
          types.pdf,
          types.images,
          types.video,
          types.zip,
          types.doc,
          types.docx,
          types.xlsx,
          types.xls,
        ],
        allowMultiSelection: true,
      });

      const newFiles: SelectedFile[] = [];
      for (const result of results) {
        if (!result.name || !result.size || !result.type) continue;
        if (result.size > 32 * 1000000) {
          Alert.alert(
            'File Size Error',
            `File "${result.name}" exceeds 32MB limit and will be skipped.`,
          );
          continue;
        }
        newFiles.push({
          uri: result.uri,
          name: result.name,
          id: result.id,
          type: result.type,
          size: result.size,
        });
      }

      if (newFiles.length) {
        setSelectedFiles(prev => [...prev, ...newFiles]);
      }
    } catch (error: any) {
      console.error('File picker error:', error);
      Alert.alert(
        'File Selection Error',
        `Could not select files: ${error.message}`,
      );
    } finally {
      setIsPickingFiles(false);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = () => {
    if (!selectedAssignmentId) {
      Alert.alert('Error', 'Assignment ID is missing. Please try again.');
      return;
    }

    if (!content.trim() && selectedFiles.length === 0) {
      Alert.alert(
        'Validation Error',
        'Please provide either content or attach files.',
      );
      return;
    }

    const existingSubmission = submissionQuery.data;
    if (existingSubmission) {
      Alert.alert(
        'Resubmission Confirmation',
        'You have already submitted this assignment. Do you want to resubmit?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Resubmit',
            style: 'destructive',
            onPress: () => {
              submitAssignmentMutation.mutate({
                assignmentId: selectedAssignmentId,
                content: content.trim(),
                files: selectedFiles,
              });
            },
          },
        ],
      );
    } else {
      submitAssignmentMutation.mutate({
        assignmentId: selectedAssignmentId,
        content: content.trim(),
        files: selectedFiles,
      });
    }
  };

  const handleDeleteSubmission = () => {
    const existingSubmission = submissionQuery.data;
    if (!existingSubmission) return;

    Alert.alert(
      'Delete Submission',
      'Are you sure you want to delete this submission? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteSubmissionMutation.mutate(existingSubmission.assignment_id);
          },
        },
      ],
    );
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const getFileNameFromUrl = (url: string) => {
    return url.split('/').pop() || 'Unknown file';
  };

  const isSubmitting = submitAssignmentMutation.isPending;
  const isDeleting = deleteSubmissionMutation.isPending;
  const isLoadingSubmission = submissionQuery.isLoading;
  const existingSubmission = submissionQuery.data;

  const currentAssignment = (assignmentsQuery.data as any[] | undefined)?.find(
    (assignment: any) => assignment.id === selectedAssignmentId,
  );

  return (
    <>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        initialNumToRender={15}
        refreshControl={<RefreshControl manual queries={[assignmentsQuery]} />}
        data={(assignmentsQuery.data as any[]) || []}
        keyExtractor={(item: any) => String(item.id)}
        renderItem={({ item: assignment, index }) => (
          <ListItem
            title={assignment.title || assignment.description || 'Assignment'}
            subtitle={assignment.due_date ? `Due: ${formatDate(assignment.due_date)}` : undefined}
            accessibilityLabel={accessibilityListLabel(
              index,
              (assignmentsQuery.data as any[])?.length || 0,
            )}
            disabled={isDisabled}
            onPress={() => openAssignmentDetail(assignment)}
          />
        )}
        ItemSeparatorComponent={() => <IndentedDivider indent={16} />}
        ListEmptyComponent={() => (
          !assignmentsQuery.isLoading ? (
            isCacheMissing ? (
              <OverviewList emptyStateText={t('common.cacheMiss')} />
            ) : (
              <OverviewList emptyStateText={t('courseAssignmentsTab.emptyState')} />
            )
          ) : null
        )}
        ListFooterComponent={<BottomBarSpacer />}
      />

      <Modal
        visible={showUploadModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowUploadModal(false);
          resetUploadForm();
        }}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => {
                setShowUploadModal(false);
                resetUploadForm();
              }}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {currentAssignment?.title || 'Assignment Submission'}
            </Text>
            <View style={styles.placeholder} />
          </View>

          <ScrollView style={styles.modalContent}>
            {isLoadingSubmission ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>Loading submission...</Text>
              </View>
            ) : existingSubmission ? (
              <>
                <View style={styles.detailsSection}>
                  <View style={styles.sectionHeaderContainer}>
                    <Text style={styles.sectionHeaderTitle}>ASSIGNMENT DETAILS</Text>
                  </View>
                  <View style={styles.assignmentDetailsContainer}>
                    <Text style={styles.assignmentTitle}>
                      {currentAssignment?.title || 'Assignment'}
                    </Text>
                    {currentAssignment?.description && (
                      <Text style={styles.assignmentDescription}>
                        {currentAssignment.description}
                      </Text>
                    )}
                    {currentAssignment?.due_date && (
                      <View style={styles.dueDateContainer}>
                        <Text style={styles.dueDateText}>
                          Due: {formatDate(currentAssignment.due_date)}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                <View style={styles.submissionSection}>
                  <View style={styles.sectionHeaderContainer}>
                    <Text style={styles.sectionHeaderTitle}>YOUR SUBMISSION</Text>
                  </View>
                  <View style={styles.submissionInfoContainer}>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>SUBMITTED AT</Text>
                      <Text style={styles.infoValue}>
                        {formatDate(existingSubmission.submitted_at)}
                      </Text>
                    </View>

                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>STATUS</Text>
                      <View
                        style={[
                          styles.statusPill,
                          getStatusStyle(existingSubmission.status),
                        ]}
                      >
                        <Text style={styles.statusPillText}>
                          {existingSubmission.status}
                        </Text>
                      </View>
                    </View>

                    {existingSubmission.content && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>CONTENT</Text>
                        <Text style={styles.infoValue}>{existingSubmission.content}</Text>
                      </View>
                    )}

                    {existingSubmission.feedback && (
                      <View style={styles.feedbackContainer}>
                        <Text style={styles.feedbackLabel}>INSTRUCTOR FEEDBACK</Text>
                        <Text style={styles.feedbackText}>{existingSubmission.feedback}</Text>
                      </View>
                    )}
                  </View>

                  {existingSubmission.file_url && (
                    <View style={styles.attachedFilesContainer}>
                      <Text style={styles.attachedFilesTitle}>Attached File</Text>
                      <View style={styles.fileItemSubmitted}>
                        <View style={styles.fileInfoSubmitted}>
                          <Text style={styles.fileNameSubmitted}>
                            {existingSubmission.original_filenames || 
                              getFileNameFromUrl(existingSubmission.file_url)}
                          </Text>
                          <Text style={styles.fileUploadDate}>
                            Uploaded: {formatDate(existingSubmission.submitted_at)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.downloadButton}
                          onPress={() =>
                            handleDownloadFile(
                              existingSubmission.file_url,
                              existingSubmission.id,
                              existingSubmission.id,
                              existingSubmission.original_filenames || undefined,
                              null
                            )
                          }
                          disabled={isDownloading}
                        >
                          {isDownloading ? (
                            <ActivityIndicator size="small" color="#ffffff" />
                          ) : (
                            <Text style={styles.downloadIcon}>↓</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <View style={styles.actionButtonContainer}>
                    <TouchableOpacity
                      style={[
                        styles.deleteSubmissionButton,
                        isDeleting && styles.buttonDisabled,
                      ]}
                      onPress={handleDeleteSubmission}
                      disabled={isDeleting}
                    >
                      {isDeleting ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text style={styles.deleteButtonText}>Delete Submission</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            ) : (
              <>
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Assignment Content</Text>
                  <View style={styles.inputContainer}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Enter your submission content..."
                      placeholderTextColor="#9ca3af"
                      value={content}
                      onChangeText={setContent}
                      multiline
                      textAlignVertical="top"
                    />
                  </View>
                </View>

                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Attach Files</Text>
                  <TouchableOpacity
                    style={[
                      styles.filePickerButton,
                      isPickingFiles && styles.filePickerButtonDisabled,
                    ]}
                    onPress={pickFiles}
                    disabled={isPickingFiles}
                  >
                    <Text style={styles.filePickerButtonText}>
                      {isPickingFiles ? 'Selecting files...' : '+ Add Files'}
                    </Text>
                  </TouchableOpacity>

                  {selectedFiles.length > 0 && (
                    <View style={styles.filesList}>
                      {selectedFiles.map((file, index) => (
                        <View key={index} style={styles.fileItem}>
                          <View style={styles.fileInfo}>
                            <Text style={styles.fileName}>{file.name}</Text>
                            <Text style={styles.fileSize}>{formatFileSize(file.size)}</Text>
                          </View>
                          <TouchableOpacity
                            style={styles.removeButton}
                            onPress={() => removeFile(index)}
                          >
                            <Text style={styles.removeButtonText}>×</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </>
            )}
          </ScrollView>

          {!existingSubmission && (
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[
                  styles.submitButton,
                  (isSubmitting || (!content.trim() && selectedFiles.length === 0)) &&
                    styles.submitButtonDisabled,
                ]}
                onPress={handleSubmit}
                disabled={isSubmitting || (!content.trim() && selectedFiles.length === 0)}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.submitButtonText}>Submit Assignment</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333333',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1a1a1a',
  },
  placeholder: {
    width: 32,
  },
  modalContent: {
    flex: 1,
    padding: 16,
  },
  modalFooter: {
    padding: 16,
    backgroundColor: '#ffffff',
  },
  loadingContainer: {
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666666',
  },
  detailsSection: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f8f9fa',
  },
  sectionHeaderTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666666',
    letterSpacing: 1,
    flex: 1,
  },
  assignmentDetailsContainer: {
    padding: 16,
  },
  assignmentTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a1a',
    marginBottom: 12,
  },
  assignmentDescription: {
    fontSize: 15,
    color: '#555555',
    lineHeight: 22,
    marginBottom: 16,
  },
  dueDateContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff3cd',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  dueDateText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#856404',
  },
  submissionSection: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  submissionInfoContainer: {
    padding: 16,
  },
  infoRow: {
    marginBottom: 16,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#666666',
    letterSpacing: 1,
    marginBottom: 8,
  },
  infoValue: {
    fontSize: 15,
    color: '#1a1a1a',
    lineHeight: 22,
  },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1a1a1a',
    letterSpacing: 0.5,
  },
  attachedFilesContainer: {
    padding: 16,
  },
  attachedFilesTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1a1a1a',
    marginBottom: 12,
  },
  fileItemSubmitted: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 14,
    borderRadius: 10,
  },
  fileInfoSubmitted: {
    flex: 1,
  },
  fileNameSubmitted: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  fileUploadDate: {
    fontSize: 13,
    color: '#666666',
  },
  downloadButton: {
    width: 100,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadIcon: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  feedbackContainer: {
    marginTop: 16,
    padding: 12,
    backgroundColor: '#f0f8ff',
    borderRadius: 8,
  },
  feedbackLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#007AFF',
    letterSpacing: 1,
    marginBottom: 8,
  },
  feedbackText: {
    fontSize: 14,
    color: '#1a1a1a',
    lineHeight: 20,
  },
  actionButtonContainer: {
    padding: 16,
  },
  deleteSubmissionButton: {
    backgroundColor: '#ff3b30',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ff3b30',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  deleteButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 16,
    letterSpacing: 0.5,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
    color: '#1a1a1a',
  },
  inputContainer: {
    marginBottom: 12,
  },
  textInput: {
    borderRadius: 12,
    padding: 16,
    fontSize: 15,
    backgroundColor: '#ffffff',
    minHeight: 120,
    color: '#111827',
  },
  filePickerButton: {
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    backgroundColor: '#f0f8ff',
    marginTop: 0,
  },
  filePickerButtonDisabled: {
    opacity: 0.6,
  },
  filePickerButtonText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
    marginBottom: 20,
  },
  submitButtonDisabled: {
    opacity: 0.5,
    backgroundColor: '#9ca3af',
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  filesList: {
    marginTop: 12,
  },
  fileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    padding: 14,
    marginBottom: 8,
    borderRadius: 10,
  },
  fileInfo: {
    flex: 1,
  },
  fileName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  fileSize: {
    fontSize: 13,
    color: '#666666',
  },
  removeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#ff3b30',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButtonText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: 'bold',
    lineHeight: 22,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: '#e3f2fd',
    borderRadius: 10,
    marginTop: 16,
  },
  statusText: {
    marginLeft: 8,
    fontSize: 15,
    fontWeight: '600',
    color: '#1976d2',
  },
});
