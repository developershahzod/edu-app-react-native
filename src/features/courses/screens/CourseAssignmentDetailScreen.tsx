import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import RNFS from 'react-native-fs';
import FileViewer from 'react-native-file-viewer';
import { pick, types } from '@react-native-documents/picker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiContext } from '~/core/contexts/ApiContext';
import { CourseSharedScreensParamList } from '../navigation/CourseSharedScreens';

type Props = NativeStackScreenProps<
  CourseSharedScreensParamList,
  'CourseAssignmentDetail'
>;

interface SelectedFile {
  uri: string;
  id?: string;
  name: string;
  type: string;
  size: number;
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

export const CourseAssignmentDetailScreen = ({ route, navigation }: Props) => {
  const { courseId, assignmentId, assignment } = route.params;
  const { token } = useApiContext();
  const queryClient = useQueryClient();

  console.log('=== CourseAssignmentDetailScreen ===');
  console.log('CourseId:', courseId);
  console.log('AssignmentId:', assignmentId);
  console.log('Assignment from params:', assignment);
  console.log('Token:', token ? 'Present' : 'Missing');

  const [content, setContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [isPickingFiles, setIsPickingFiles] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Use passed assignment data or fetch if not provided (backwards compatibility)
  const assignmentQuery = useQuery({
    queryKey: ['assignment', assignmentId],
    queryFn: async () => {
      // If assignment data was passed, use it
      if (assignment) {
        console.log('✅ Using assignment data from navigation params');
        return assignment;
      }
      
      // Otherwise fetch from API (teacher/admin endpoint - may fail for students)
      console.log('⚠️ No assignment data passed, fetching from API...');
      const response = await fetch(
        `https://edu-api.qalb.uz/api/v1/assignments/${assignmentId}`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );
      console.log('Assignment response status:', response.status);
      if (!response.ok) throw new Error('Failed to fetch assignment');
      
      const json = await response.json();
      
      console.log('=== ASSIGNMENT API RESPONSE ===');
      console.log('Raw JSON:', JSON.stringify(json, null, 2));
      console.log('Type:', typeof json);
      console.log('Keys:', json ? Object.keys(json) : 'null');
      
      return json;
    },
    enabled: !!assignmentId && !!token,
    initialData: assignment, // Use passed data as initial data
  });

  // Fetch submission
  const submissionQuery = useQuery({
    queryKey: ['assignmentSubmission', assignmentId],
    queryFn: async (): Promise<AssignmentSubmission | null> => {
      console.log('Fetching submission for assignment:', assignmentId);
      const response = await fetch(
        `https://edu-api.qalb.uz/api/v1/assignments/${assignmentId}/my-submission`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );

      console.log('Submission response status:', response.status);
      if (response.status === 404) {
        console.log('No submission found');
        return null;
      }
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

      const data = await response.json();
      console.log('=== MY-SUBMISSION RESPONSE ===');
      console.log('Assignment ID:', assignmentId);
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
    enabled: !!assignmentId && !!token,
  });

  const submitAssignmentMutation = useMutation({
    mutationFn: async (data: { content: string; files: SelectedFile[] }) => {
      console.log('=== SUBMITTING ASSIGNMENT ===');
      console.log('Assignment ID:', assignmentId);
      console.log('Content:', data.content);
      console.log('Files count:', data.files.length);
      
      const formData = new FormData();
      formData.append('content', data.content);

      data.files.forEach((file) => {
        console.log('Adding file:', file.name, file.type, file.size);
        formData.append('files', {
          uri: file.uri,
          type: file.type,
          name: file.name,
        } as any);
      });

      const url = `https://edu-api.qalb.uz/api/v1/assignments/${assignmentId}/submissions/with-files`;
      console.log('Submission URL:', url);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      console.log('Response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Submission error:', errorText);
        throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
      }

      const result = await response.json();
      console.log('✅ Submission success:', result);
      return result;
    },
    onSuccess: () => {
      console.log('✅ Submission successful, invalidating queries');
      queryClient.invalidateQueries({ queryKey: ['assignment', assignmentId] });
      queryClient.invalidateQueries({ queryKey: ['assignmentSubmission', assignmentId] });
      
      Alert.alert('Success', 'Assignment submitted successfully!', [
        {
          text: 'OK',
          onPress: () => navigation.goBack(),
        },
      ]);
    },
    onError: (error: any) => {
      console.error('❌ Submission error:', error);
      Alert.alert('Error', `Failed to submit assignment: ${error.message}`, [
        { text: 'OK' },
      ]);
    },
  });

  const deleteSubmissionMutation = useMutation({
    mutationFn: async () => {
      console.log('=== DELETING SUBMISSION ===');
      console.log('Assignment ID:', assignmentId);
      
      const url = `https://edu-api.qalb.uz/api/v1/assignments/${assignmentId}/submissions`;
      console.log('Delete URL:', url);
      
      const response = await fetch(url, {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      
      console.log('Delete response status:', response.status);
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Delete error:', errorText);
        throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
      }
      
      console.log('✅ Delete successful');
      return true;
    },
    onSuccess: () => {
      console.log('Invalidating queries after delete');
      queryClient.invalidateQueries({ queryKey: ['assignment', assignmentId] });
      queryClient.invalidateQueries({ queryKey: ['assignmentSubmission', assignmentId] });
      
      Alert.alert('Success', 'Submission deleted successfully!', [
        { text: 'OK' },
      ]);
    },
    onError: (error: any) => {
      console.error('❌ Delete error:', error);
      Alert.alert('Error', `Failed to delete submission: ${error.message}`, [
        { text: 'OK' },
      ]);
    },
  });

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

      const resolvedFileId = fileId || (fileUrl ? extractFileIdFromUrl(fileUrl) : undefined);

      let downloadUrl = fileUrl;
      if (submissionId) {
        downloadUrl = `https://edu-api.qalb.uz/api/v1/submissions/${submissionId}/files/${fileUrl}/download-direct?inline=false`;
        console.log('✅ Using direct endpoint: /submissions/' + submissionId + '/files/' + fileUrl + '/download-direct');
      } else if (fileUrl) {
        console.log('✅ Using file_url from my-submission response');
        console.log('File URL value:', fileUrl);
        console.log('File URL type:', typeof fileUrl);
        
        // Check if file_url is a full URL or needs to be constructed
        // if (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
        //   console.log('⚠️ File URL is not a full URL, may need to construct it');
        //   // If it's a relative path or ID, try to construct the URL
        //   if (fileUrl.includes('/') || fileUrl.startsWith('submissions/') || fileUrl.startsWith('api/')) {
        //     const normalized = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
        //     downloadUrl = `https://edu-api.qalb.uz${normalized}`;
        //     console.log('Constructed URL:', downloadUrl);
        //   }
        // }
      } else {
        throw new Error('No file_url or file_id available');
      }

      console.log('Final download URL:', downloadUrl);
      //Alert.alert('Download URL', downloadUrl);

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

  const pickFiles = async () => {
    try {
      setIsPickingFiles(true);
      const results = await pick({
        type: [types.pdf, types.images, types.video, types.zip, types.doc, types.docx],
        allowMultiSelection: true,
      });
      setSelectedFiles((prev) => [...prev, ...results.map((r) => ({
        uri: r.uri,
        name: r.name || 'file',
        type: r.type || 'application/octet-stream',
        size: r.size || 0,
      }))]);
    } catch (error) {
      console.error('File pick error:', error);
    } finally {
      setIsPickingFiles(false);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = () => {
    console.log('=== HANDLE SUBMIT CALLED ===');
    console.log('Content length:', content.length);
    console.log('Content trimmed length:', content.trim().length);
    console.log('Files count:', selectedFiles.length);
    
    if (!content.trim() && selectedFiles.length === 0) {
      console.log('❌ Validation failed: No content or files');
      Alert.alert('Validation Error', 'Please enter content or select files');
      return;
    }
    
    console.log('✅ Validation passed, submitting...');
    submitAssignmentMutation.mutate({ content: content.trim(), files: selectedFiles });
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

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const getStatusStyle = (status: string) => {
    switch (status?.toUpperCase()) {
      case 'SUBMITTED':
        return { backgroundColor: '#e3f2fd', borderColor: '#2196f3' };
      case 'GRADED':
        return { backgroundColor: '#e8f5e9', borderColor: '#4caf50' };
      case 'REJECTED':
        return { backgroundColor: '#ffebee', borderColor: '#f44336' };
      default:
        return { backgroundColor: '#f5f5f5', borderColor: '#9e9e9e' };
    }
  };

  const getFileNameFromUrl = (url: string) => url.split('/').pop() || 'file';
  const extractFileIdFromUrl = (url: string) => {
    if (!url) return undefined;
    const match = url.match(/\/files\/([^\/?]+)/i);
    return match ? match[1] : undefined;
  };

  const currentAssignment = assignmentQuery.data;
  const existingSubmission = submissionQuery.data;
  const isLoadingAssignment = assignmentQuery.isLoading;
  const isLoadingSubmission = submissionQuery.isLoading;
  const isSubmitting = submitAssignmentMutation.isPending;
  const isDeleting = deleteSubmissionMutation.isPending;

  const isLoading = isLoadingAssignment || isLoadingSubmission;

  console.log('=== Render State ===');
  console.log('isLoading:', isLoading);
  console.log('currentAssignment:', currentAssignment);
  console.log('existingSubmission:', existingSubmission);
  console.log('Assignment query error:', assignmentQuery.error);
  console.log('Submission query error:', submissionQuery.error);

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Assignment Header */}
     

      <ScrollView style={styles.container}>
        {isLoading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#007AFF" />
            <Text style={styles.loadingText}>Loading assignment details...</Text>
          </View>
        )}

        {!isLoading && (
        <>
          {/* Assignment Details */}
          <View style={styles.detailsSection}>
            <View style={styles.sectionHeaderContainer}>
              <Text style={styles.sectionHeaderTitle}>DESCRIPTION</Text>
            </View>
            <View style={styles.assignmentDetailsContainer}>
              <Text style={styles.assignmentDescription}>
                {currentAssignment?.description || 'No description available'}
              </Text>
            </View>
          </View>

          {existingSubmission ? (
            <View style={styles.submissionSection}>
              <View style={styles.sectionHeaderContainer}>
                <Text style={styles.sectionHeaderTitle}>YOUR SUBMISSION</Text>
              </View>

              <View style={styles.submissionInfoContainer}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>DESCRIPTION</Text>
                  <Text style={styles.infoValue}>
                    {existingSubmission.content || 'No description provided'}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>STATUS</Text>
                  <View style={[styles.statusPill, getStatusStyle(existingSubmission.status)]}>
                    <Text style={styles.statusPillText}>{existingSubmission.status}</Text>
                  </View>
                </View>
              </View>

              {existingSubmission.file_url && (
                <View style={styles.attachedFilesContainer}>
                  <Text style={styles.attachedFilesTitle}>Attached Files:</Text>
                  <TouchableOpacity
                    style={styles.fileItemSubmitted}
                    onPress={() =>
                      handleDownloadFile(
                        existingSubmission.file_url,
                        existingSubmission.id,
                        existingSubmission.file_id,
                        existingSubmission.original_filenames ||
                          getFileNameFromUrl(existingSubmission.file_url),
                        null,
                      )
                    }
                  >
                    <View style={styles.fileInfoSubmitted}>
                      <Text style={styles.fileNameSubmitted}>
                        {existingSubmission.original_filenames ||
                          getFileNameFromUrl(existingSubmission.file_url)}
                      </Text>
                      <Text style={styles.fileUploadDate}>
                        Uploaded: {formatDate(existingSubmission.submitted_at)}
                      </Text>
                    </View>
                    <View style={styles.downloadButton}>
                      {isDownloading ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>
                          Download
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>

                  {existingSubmission.feedback && (
                    <View style={styles.feedbackContainer}>
                      <Text style={styles.feedbackLabel}>FEEDBACK</Text>
                      <Text style={styles.feedbackText}>{existingSubmission.feedback}</Text>
                    </View>
                  )}
                </View>
              )}

              {existingSubmission.status === 'REJECTED' && (
                <View style={styles.actionButtonContainer}>
                  <TouchableOpacity
                    style={[styles.deleteSubmissionButton, isDeleting && styles.buttonDisabled]}
                    onPress={() => deleteSubmissionMutation.mutate()}
                    disabled={isDeleting}
                  >
                    {isDeleting ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.deleteButtonText}>Delete Submission</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Assignment Content</Text>
                <View style={styles.inputContainer}>
                  <TextInput
                    style={styles.textInput}
                    multiline
                    numberOfLines={6}
                    placeholder="Enter your assignment text here..."
                    placeholderTextColor="#9ca3af"
                    value={content}
                    onChangeText={setContent}
                    editable={!isSubmitting}
                    textAlignVertical="top"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.filePickerButton, isPickingFiles && styles.filePickerButtonDisabled]}
                  onPress={pickFiles}
                  disabled={isPickingFiles || isSubmitting}
                >
                  {isPickingFiles ? (
                    <ActivityIndicator size="small" color="#007AFF" />
                  ) : (
                    <Text style={styles.filePickerButtonText}>+ Select Files</Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.section}>
                {selectedFiles.length > 0 && (
                  <View style={styles.filesList}>
                    {selectedFiles.map((file, index) => (
                      <View key={index} style={styles.fileItem}>
                        <View style={styles.fileInfo}>
                          <Text style={styles.fileName} numberOfLines={1}>
                            {file.name}
                          </Text>
                          <Text style={styles.fileSize}>{formatFileSize(file.size)}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.removeButton}
                          onPress={() => removeFile(index)}
                          disabled={isSubmitting}
                        >
                          <Text style={styles.removeButtonText}>×</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </View>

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
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.submitButtonText}>Submit Assignment</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </>
      )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,

    backgroundColor: '#f5f5f5',
  },
  headerContainer: {
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerContent: {
    padding: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1a1a1a',
    marginBottom: 8,
    lineHeight: 28,
  },
  headerDueDateBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fff3cd',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#ffc107',
  },
  headerDueDateText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#856404',
  },
  container: {
    flex: 1,
    padding: 16,
    marginBottom: 50,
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
});
