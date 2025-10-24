import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import {
  Alert,
  FlatList,
  Modal,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { ListItem } from '@lib/ui/components/ListItem';
import { IndentedDivider } from '@lib/ui/components/IndentedDivider';
import { OverviewList } from '@lib/ui/components/OverviewList';
import { Icon } from '@lib/ui/components/Icon';
import { BottomBarSpacer } from '../../../core/components/BottomBarSpacer';

import { faPlus } from '@fortawesome/free-solid-svg-icons';

import { useGetCourseThreads } from '../../../core/queries/courseHooks';
import { useCourseContext } from '../contexts/CourseContext';
import { useApiContext } from '../../../core/contexts/ApiContext';

export const CourseForumScreen = () => {
  const { t } = useTranslation();
  const courseId = useCourseContext();
  const threadsQuery = useGetCourseThreads(courseId);
  const navigation = useNavigation<any>();
  const { token } = useApiContext();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const data = Array.isArray(threadsQuery.data)
    ? (threadsQuery.data as Array<{ id: string; title: string; author?: { name?: string; surname?: string } }>)
    : [];

  const resetForm = () => {
    setTitle('');
    setContent('');
  };

  const handleCreateThread = async () => {
    if (!token) {
      Alert.alert(
        t('courseForum.authErrorTitle', { defaultValue: 'Authentication required' }),
        t('courseForum.authErrorMessage', { defaultValue: 'You need to log in again to create a thread.' })
      );
      return;
    }
    if (!title.trim() || !content.trim()) {
      Alert.alert(t('Error'), t('courseForum.validationRequired', { defaultValue: 'Title and content are required.' }));
      return;
    }
    setIsSubmitting(true);
    try {
      const response = await fetch(`https://edu-api.qalb.uz/api/v1/courses/${courseId}/threads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: title.trim(), content: content.trim() }),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Failed to create thread');
      }

      resetForm();
      setIsModalVisible(false);
      await threadsQuery.refetch();
    } catch (error: any) {
      Alert.alert(
        t('courseForum.createErrorTitle', { defaultValue: 'Unable to create thread' }),
        error?.message || t('courseForum.createErrorMessage', { defaultValue: 'Please try again later.' })
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        initialNumToRender={15}
        refreshControl={<RefreshControl queries={[threadsQuery]} manual />}
        data={data}
        keyExtractor={item => String(item.id)}
        renderItem={({ item: thread, index }) => (
          <ListItem
            title={thread.title}
            subtitle={
              thread.author
                ? `${thread.author?.name || ''} ${thread.author?.surname || ''}`.trim()
                : undefined
            }
            onPress={() => navigation.navigate('CourseForumThread' as never, { threadId: thread.id } as never)}
          />
        )}
        ItemSeparatorComponent={() => <IndentedDivider indent={16} />}
        ListEmptyComponent={() => (
          threadsQuery.isLoading ? (
            <OverviewList emptyStateText={t('common.loading')} />
          ) : (
            <OverviewList emptyStateText={t('courseForum.emptyState', { defaultValue: 'No threads yet. Be the first to start a conversation!' })} />
          )
        )}
        ListFooterComponent={<BottomBarSpacer />}
      />

      <TouchableOpacity
        style={{
          position: 'absolute',
          bottom: 100,
          right: 24,
          backgroundColor: '#007AFF',
          borderRadius: 100,
          width: 60,
          height: 60,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 24,
          paddingVertical: 17,
        }}
        activeOpacity={0.8}
        onPress={() => {
          resetForm();
          setIsModalVisible(true);
        }}
        accessibilityLabel={t('courseForum.newThread', { defaultValue: 'New thread' })}
      >
        <Icon icon={faPlus} color="#fff" size={20} />
      </TouchableOpacity>

      <Modal
        visible={isModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!isSubmitting) {
            setIsModalVisible(false);
          }
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              backgroundColor: '#fff',
              borderRadius: 16,
              padding: 20,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '700', marginBottom: 12 }}>
              {t('courseForum.createThreadTitle', { defaultValue: 'Create a new thread' })}
            </Text>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: '#d1d5db',
                borderRadius: 8,
                paddingHorizontal: 12,
                paddingVertical: 10,
                marginBottom: 12,
                fontSize: 16,
              }}
              placeholder={t('courseForum.formTitlePlaceholder', { defaultValue: 'Thread title' })}
              value={title}
              onChangeText={setTitle}
              editable={!isSubmitting}
            />
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: '#d1d5db',
                borderRadius: 8,
                paddingHorizontal: 12,
                paddingVertical: 10,
                minHeight: 120,
                textAlignVertical: 'top',
                fontSize: 16,
                marginBottom: 16,
              }}
              placeholder={t('courseForum.formContentPlaceholder', { defaultValue: 'Describe your topic...' })}
              multiline
              value={content}
              onChangeText={setContent}
              editable={!isSubmitting}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <TouchableOpacity
                onPress={() => {
                  if (!isSubmitting) {
                    setIsModalVisible(false);
                  }
                }}
                style={{ paddingVertical: 10, paddingHorizontal: 16 }}
                disabled={isSubmitting}
              >
                <Text style={{ color: '#6b7280', fontWeight: '600' }}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCreateThread}
                style={{
                  backgroundColor: '#007AFF',
                  borderRadius: 8,
                  paddingVertical: 10,
                  paddingHorizontal: 16,
                  opacity: isSubmitting ? 0.6 : 1,
                }}
                disabled={isSubmitting}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>
                  {isSubmitting
                    ? t('courseForum.creating', { defaultValue: 'Creating...' })
                    : t('courseForum.create', { defaultValue: 'Create' })}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
    
  );
}
