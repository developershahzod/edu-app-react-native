import { useMemo, useState } from 'react';
import { SafeAreaView, ScrollView, View, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { Text } from 'react-native';
import { useRoute } from '@react-navigation/native';

import { RefreshControl } from '@lib/ui/components/RefreshControl';

import { useGetForumThread } from '../../../core/queries/courseHooks';
import { useCreateForumPost } from '../../../core/queries/courseHooks';

export const CourseForumThreadScreen = () => {
  const route = useRoute<any>();
  const { threadId } = route.params as { courseId: number | string; threadId: string };

  const threadQuery = useGetForumThread(threadId);
  const createPost = useCreateForumPost(threadId);
  const [content, setContent] = useState('');

  const title = useMemo(() => {
    return (threadQuery.data as any)?.title ?? '';
  }, [threadQuery.data]);

  const authorName = useMemo(() => {
    const a = (threadQuery.data as any)?.author;
    return a ? `${a.name ?? ''} ${a.surname ?? ''}`.trim() : '';
  }, [threadQuery.data]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl queries={[threadQuery]} manual />}
        contentContainerStyle={{ paddingVertical: 12, paddingHorizontal: 16, paddingBottom: 70 }}
      >
        {threadQuery.isLoading ? (
          <View style={{ paddingVertical: 16 }}>
            <Text style={{ color: '#6b7280' }}>Loading…</Text>
          </View>
        ) : threadQuery.isError ? (
          <View style={{ paddingVertical: 16 }}>
            <Text style={{ color: 'crimson' }}>Error loading thread</Text>
          </View>
        ) : threadQuery.data ? (
          <View>
            <View style={{ marginBottom: 12 }}>
              <Text style={{ fontSize: 18, fontWeight: '700' }}>{title}</Text>
              {authorName ? (
                <Text style={{ color: '#6b7280' }}>{authorName}</Text>
              ) : null}
            </View>
            <View style={{ gap: 10 }}>
              {((threadQuery.data as any)?.posts ?? []).map((p: any) => {
                const name = p.author ? `${p.author.name ?? ''} ${p.author.surname ?? ''}`.trim() : '—';
                return (
                  <View key={p.id} style={{
                    alignSelf: 'flex-start',
                    maxWidth: '88%',
                    backgroundColor: '#e7f1ff',
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    borderBottomLeftRadius: 4,
                  }}>
                    <Text style={{ fontWeight: '700', color: '#111827' }}>{name || '—'}</Text>
                    <Text style={{ marginTop: 6, color: '#111827' }}>{p.content}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Fixed bottom composer with keyboard avoidance */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 84 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
       
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: '#e5e7eb',
            backgroundColor: '#ffffff',
          }}
        >
          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder="Write your message..."
            multiline
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: '#e5e7eb',
              borderRadius: 16,
              paddingHorizontal: 12,
              paddingVertical: 8,
              maxHeight: 120,
              backgroundColor: '#fff',
            }}
            editable={!createPost.isPending}
          />
          <TouchableOpacity
            onPress={() => {
              const trimmed = content.trim();
              if (!trimmed) return;
              createPost.mutate(
                { content: trimmed },
                {
                  onSuccess: () => setContent(''),
                },
              );
            }}
            disabled={createPost.isPending || !content.trim()}
            style={{
              backgroundColor: '#007AFF',
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 12,
              opacity: createPost.isPending || !content.trim() ? 0.5 : 1,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
