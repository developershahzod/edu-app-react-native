import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { CtaButton } from '@lib/ui/components/CtaButton';
import { List } from '@lib/ui/components/List';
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
  id: string;
  assignment_id: string;
  student_id: string;
  submitted_at: string;
  status: string;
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

      return response.json();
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
      case 'ACCEPTED':
        return { backgroundColor: '#d4edda', borderColor: '#28a745' };
      case 'REJECTED':
        return { backgroundColor: '#f8d7da', borderColor: '#dc3545' };
      case 'PENDING':
        return { backgroundColor: '#fff3cd', borderColor: '#ffc107' };
      default:
        return { backgroundColor: '#e2e3e5', borderColor: '#6c757d' };
    }
  };

  const handleDownloadFile = async (
    fileUrl: string,
    submissionId: string,
    fileId?: string,
  ) => {
    try {
      // If we have a file ID, use the proper download endpoint
      let downloadUrl = fileUrl;

      if (fileId && submissionId) {
        downloadUrl = `https://edu-api.qalb.uz/api/v1/submissions/${submissionId}/files/${fileId}/download-direct?inline=false`;
      }

      // Open the file URL in the browser or download manager
      const supported = await Linking.canOpenURL(downloadUrl);

      if (supported) {
        await Linking.openURL(downloadUrl);
      } else {
        Alert.alert('Error', 'Cannot open this file type');
      }
    } catch (error) {
      console.error('Download error:', error);
      Alert.alert('Error', 'Failed to download file');
    }
  };

  const resetUploadForm = () => {
    setContent('');
    setSelectedFiles([]);
    setSelectedAssignmentId(null);
  };

  const openUploadModal = (assignmentId: string) => {
    setSelectedAssignmentId(assignmentId);
    setShowUploadModal(true);
  };

  const closeUploadModal = () => {
    setShowUploadModal(false);
    resetUploadForm();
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
        allowMultiSelection: false,
      });

      const result = results[0];
      if (!result.name || !result.size || !result.type) return;

      if (result.size > 32 * 1000000) {
        Alert.alert(
          'File Size Error',
          'File size exceeds 32MB limit. Please select a smaller file.',
        );
        return;
      }

      const newFile = {
        uri: result.uri,
        name: result.name,
        type: result.type,
        size: result.size,
      };

      setSelectedFiles(prev => [...prev, newFile]);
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

  const isSubmitting =
    submitAssignmentMutation.isPending || submitAssignmentMutation.isLoading;
  const isDeleting =
    deleteSubmissionMutation.isPending || deleteSubmissionMutation.isLoading;
  const isLoadingSubmission = submissionQuery.isLoading;
  const existingSubmission = submissionQuery.data;

  const currentAssignment = assignmentsQuery.data?.find(
    assignment => assignment.id === selectedAssignmentId,
  );

  return (
    <>
      <ScrollView
        refreshControl={<RefreshControl manual queries={[assignmentsQuery]} />}
      >
        <SafeAreaView>
          {!assignmentsQuery.isLoading &&
            assignmentsQuery.data &&
            (assignmentsQuery.data.length > 0 ? (
              <List indented>
                {assignmentsQuery.data.map((assignment, index) => (
                  <CourseAssignmentListItem
                    key={assignment.id}
                    item={assignment}
                    accessibilityListLabel={accessibilityListLabel(
                      index,
                      assignmentsQuery.data.length,
                    )}
                    disabled={isDisabled}
                    onPress={() => openUploadModal(assignment.id)}
                  />
                ))}
              </List>
            ) : (
              <OverviewList
                emptyStateText={t('courseAssignmentsTab.emptyState')}
              />
            ))}
          {isCacheMissing && (
            <OverviewList emptyStateText={t('common.cacheMiss')} />
          )}
          <BottomBarSpacer />
        </SafeAreaView>
      </ScrollView>

      {/* Upload Modal */}
      <Modal
        visible={showUploadModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeUploadModal}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={closeUploadModal}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Assignment</Text>
            <View style={styles.placeholder} />
          </View>

          <ScrollView style={styles.modalContent}>
            {isLoadingSubmission && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>
                  Loading assignment details...
                </Text>
              </View>
            )}

            {!isLoadingSubmission && (
              <>
                {/* Assignment Details */}
                <View style={styles.detailsSection}>
                  <View style={styles.sectionHeaderContainer}>
                    <Text style={styles.sectionHeaderTitle}>
                      ASSIGNMENT DETAILS
                    </Text>
                  </View>
                  <View style={styles.assignmentDetailsContainer}>
                    <Text style={styles.assignmentTitle}>
                      {currentAssignment?.title || 'Assignment'}
                    </Text>

                    <Text style={styles.assignmentDescription}>
                      {currentAssignment?.description ||
                        'No description available'}
                    </Text>

                    {currentAssignment?.due_date && (
                      <View style={styles.dueDateContainer}>
                        <Text style={styles.dueDateText}>
                          Due: {formatDate(currentAssignment.due_date)}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {existingSubmission ? (
                  <View style={styles.submissionSection}>
                    <View style={styles.sectionHeaderContainer}>
                      <Text style={styles.sectionHeaderTitle}>
                        YOUR SUBMISSION
                      </Text>
                    </View>

                    {/* Description and Status at the top */}
                    <View style={styles.submissionInfoContainer}>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>DESCRIPTION</Text>
                        <Text style={styles.infoValue}>
                          {existingSubmission.content ||
                            'No description provided'}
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
                    </View>

                    {/* Attached Files with Download */}
                    {existingSubmission.file_url && (
                      <View style={styles.attachedFilesContainer}>
                        <Text style={styles.attachedFilesTitle}>
                          Attached Files:
                        </Text>
                        <TouchableOpacity
                          style={styles.fileItemSubmitted}
                          onPress={() =>
                            handleDownloadFile(
                              existingSubmission.file_url,
                              existingSubmission.id,
                            )
                          }
                          activeOpacity={0.7}
                        >
                          <View style={styles.fileInfoSubmitted}>
                            <Text style={styles.fileNameSubmitted}>
                              {getFileNameFromUrl(existingSubmission.file_url)}
                            </Text>
                            <Text style={styles.fileUploadDate}>
                              Uploaded:{' '}
                              {formatDate(existingSubmission.submitted_at)}
                            </Text>
                          </View>
                          <View style={styles.downloadButton}>
                            <Text style={styles.downloadIcon}>↓</Text>
                          </View>
                        </TouchableOpacity>

                        {/* Feedback Section */}
                        {(existingSubmission.status === 'ACCEPTED' ||
                          existingSubmission.status === 'REJECTED') &&
                          currentAssignment?.feedback && (
                            <View style={styles.feedbackContainer}>
                              <Text style={styles.feedbackLabel}>FEEDBACK</Text>
                              <Text style={styles.feedbackText}>
                                {currentAssignment.feedback}
                              </Text>
                            </View>
                          )}
                      </View>
                    )}

                    {/* Delete button for rejected submissions */}
                    {existingSubmission.status === 'REJECTED' && (
                      <View style={styles.actionButtonContainer}>
                        <TouchableOpacity
                          style={[
                            styles.deleteSubmissionButton,
                            isDeleting && styles.buttonDisabled,
                          ]}
                          onPress={handleDeleteSubmission}
                          disabled={isDeleting}
                          activeOpacity={0.7}
                        >
                          {isDeleting ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Text style={styles.deleteButtonText}>
                              Delete Submission
                            </Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ) : (
                  <>
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>
                        Assignment Content
                      </Text>
                      <TextInput
                        style={styles.textInput}
                        multiline
                        numberOfLines={6}
                        placeholder="Enter your assignment text here..."
                        value={content}
                        onChangeText={setContent}
                        editable={!isSubmitting}
                        textAlignVertical="top"
                      />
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
                                <Text style={styles.fileSize}>
                                  {formatFileSize(file.size)}
                                </Text>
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

                    {isSubmitting && (
                      <View style={styles.statusContainer}>
                        <ActivityIndicator size="small" color="#007AFF" />
                        <Text style={styles.statusText}>Submitting...</Text>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
          </ScrollView>

          {!isLoadingSubmission && !existingSubmission && (
            <View style={styles.modalFooter}>
              <CtaButton
                title="Submit Assignment"
                action={handleSubmit}
                disabled={
                  isDisabled ||
                  isSubmitting ||
                  (!content.trim() && selectedFiles.length === 0)
                }
              />
              <TouchableOpacity
                style={[
                  styles.filePickerButton,
                  isPickingFiles && styles.filePickerButtonDisabled,
                ]}
                onPress={pickFiles}
                disabled={isPickingFiles || isSubmitting}
              >
                {isPickingFiles ? (
                  <ActivityIndicator size="small" color="#007AFF" />
                ) : (
                  <Text style={styles.filePickerButtonText}>Select Files</Text>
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
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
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
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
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
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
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
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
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
    borderWidth: 1.5,
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1a1a1a',
    letterSpacing: 0.5,
  },
  attachedFilesContainer: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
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
    borderWidth: 1,
    borderColor: '#e0e0e0',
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
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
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
    borderLeftWidth: 4,
    borderLeftColor: '#007AFF',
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
  textInput: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    backgroundColor: '#ffffff',
    minHeight: 120,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  filePickerButton: {
    borderWidth: 2,
    borderColor: '#007AFF',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    backgroundColor: '#f0f8ff',
    marginTop: 12,
  },
  filePickerButtonDisabled: {
    opacity: 0.6,
  },
  filePickerButtonText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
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
    borderWidth: 1,
    borderColor: '#e0e0e0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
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
