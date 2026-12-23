import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
  Alert,
  Image,
  RefreshControl,
  Share,
  Modal,
} from 'react-native';
import { io, Socket } from 'socket.io-client';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ArrowLeft, Send, Hash, Lock, Paperclip } from 'lucide-react-native';
import { apiRequest, storage, TOKEN_KEY } from '../api';
import { ChatSkeleton } from '../components/Skeleton';

const SOCKET_URL = 'https://flutterflirt-connect-1.onrender.com';

function AttachmentImage({
  file,
  onPreview,
}: {
  file: { id: string; filename?: string; mime_type?: string };
  onPreview: (url: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const isImage = !file.mime_type || file.mime_type.startsWith('image/');

  useEffect(() => {
    if (!file?.id || !isImage) return;
    apiRequest<{ download_url?: string }>(`/files/${file.id}/download`)
      .then((res) => {
        if (res?.download_url) setUrl(res.download_url);
      })
      .catch(() => {});
  }, [file?.id, isImage]);

  if (!isImage) {
    return (
      <Text style={{ fontSize: 13, color: '#4F46E5', marginTop: 4 }}>
        📎 {file.filename || 'Attachment'}
      </Text>
    );
  }
  if (!url) {
    return (
      <View
        style={{
          width: 200,
          height: 140,
          borderRadius: 10,
          backgroundColor: '#F1F5F9',
          marginTop: 6,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="small" color="#4F46E5" />
      </View>
    );
  }
  return (
    <TouchableOpacity activeOpacity={0.9} onPress={() => onPreview(url)}>
      <Image
        source={{ uri: url }}
        style={{ width: 200, height: 140, borderRadius: 10, marginTop: 6 }}
        resizeMode="cover"
      />
    </TouchableOpacity>
  );
}

interface ChannelChatScreenProps {
  workspace: any;
  channel: any;
  user: any;
  onBack: () => void;
}

export const ChannelChatScreen: React.FC<ChannelChatScreenProps> = ({
  workspace,
  channel,
  user,
  onBack,
}) => {
  const [messages, setMessages] = useState<any[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const listRef = useRef<FlatList>(null);

  const isDm = Boolean(channel.is_dm || channel.channel_type === 'dm' || !channel.name);
  const title = isDm
    ? channel.dm_users?.find((u: any) => u.id !== user?.id)?.full_name ||
      channel.name ||
      'Direct Message'
    : channel.name;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [data, mems] = await Promise.all([
          apiRequest<any>(`/channels/${channel.id}/messages`),
          workspace?.id
            ? apiRequest<any[]>(`/workspaces/${workspace.id}/members`).catch(() => [])
            : Promise.resolve([]),
        ]);
        if (mounted) {
          const map: Record<string, string> = {};
          if (Array.isArray(mems)) {
            mems.forEach((m: any) => {
              if (m?.id && m?.full_name) map[m.id] = m.full_name;
            });
          }
          if (user?.id && user?.full_name) map[user.id] = user.full_name;
          setUsersMap(map);
          const list = Array.isArray(data)
            ? data
            : Array.isArray(data?.messages)
            ? data.messages
            : [];
          setMessages(list);
        }
      } catch (err) {
        console.error('Load messages error:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    (async () => {
      const token = await storage.getItem(TOKEN_KEY);
      if (!token || !mounted) return;
      const socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['polling', 'websocket'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setReconnecting(false);
        socket.emit('channel.join', { channel_id: channel.id });
      });
      socket.on('disconnect', () => setReconnecting(true));
      socket.on('connect_error', () => setReconnecting(true));

      socket.on('message.created', (msg: any) => {
        if (msg.channel_id !== channel.id) return;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      });

      socket.on('message.updated', (msg: any) => {
        if (msg.channel_id !== channel.id) return;
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)));
      });

      socket.on('message.deleted', (payload: any) => {
        if (payload?.channel_id !== channel.id) return;
        setMessages((prev) => prev.filter((m) => m.id !== payload.id));
      });

      socket.on('typing.start', (p: any) => {
        if (p?.channel_id === channel.id && p?.user_id !== user?.id) {
          setTypingUser(p?.full_name || 'Someone');
          setTimeout(() => setTypingUser(null), 2500);
        }
      });
    })();

    return () => {
      mounted = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [channel.id]);

  const handleAttachImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to send attachments.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setUploading(true);

      const fileName = asset.fileName || `attachment-${Date.now()}.jpg`;
      const mimeType = asset.mimeType || 'image/jpeg';
      const fileSize = asset.fileSize || 102400;

      const presign = await apiRequest<{ file_id: string; upload_url: string }>('/files/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          workspace_id: workspace.id,
          filename: fileName,
          mime_type: mimeType,
          size_bytes: fileSize,
        }),
      });

      const uploadRes = await FileSystem.uploadAsync(presign.upload_url, asset.uri, {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': mimeType },
      });
      if (uploadRes.status < 200 || uploadRes.status >= 300) {
        throw new Error('Upload failed');
      }

      await apiRequest(`/files/${presign.file_id}/complete`, { method: 'POST' });

      const bodyText = text.trim() ? `${text.trim()}\n📎 ${fileName}` : `📎 ${fileName}`;
      setText('');
      const created = await apiRequest(`/channels/${channel.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: bodyText, file_ids: [presign.file_id] }),
      });
      const msg = created?.message || created;
      if (msg?.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch {
      Alert.alert('Attachment Failed', 'Could not upload attachment to S3.');
    } finally {
      setUploading(false);
    }
  };

  const handleMessageLongPress = (item: any) => {
    const isMine = item.user_id === user?.id;
    const buttons: any[] = [
      {
        text: 'Reply in Thread',
        onPress: () => setReplyingTo(item),
      },
      {
        text: 'Copy / Share Text',
        onPress: () => Share.share({ message: item.body || '' }),
      },
    ];
    if (isMine) {
      buttons.push({
        text: 'Delete Message',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(`/messages/${item.id}`, { method: 'DELETE' });
            setMessages((prev) => prev.filter((m) => m.id !== item.id));
          } catch {
            Alert.alert('Error', 'Could not delete message.');
          }
        },
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Message Actions', item.body?.slice(0, 80) || 'Attachment', buttons);
  };

  const handleSend = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setText('');
    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      channel_id: channel.id,
      user_id: user?.id,
      sender_name: user?.full_name || 'You',
      body,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const parentId = replyingTo?.id;
      setReplyingTo(null);
      const created = await apiRequest(`/channels/${channel.id}/messages`, {
        method: 'POST',
        body: JSON.stringify(parentId ? { body, parent_id: parentId } : { body }),
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        return withoutTemp.some((m) => m.id === created.id)
          ? withoutTemp
          : [...withoutTemp, created];
      });
    } catch (err) {
      console.error('Send message error:', err);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setText(body);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Reconnecting Banner */}
      {reconnecting && (
        <View style={{ backgroundColor: '#FEF3C7', paddingVertical: 6, paddingHorizontal: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: '#92400E' }}>
            Reconnecting to chat...
          </Text>
        </View>
      )}

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        {!isDm &&
          (channel.is_private ? (
            <Lock size={16} color="#64748B" />
          ) : (
            <Hash size={16} color="#64748B" />
          ))}
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {/* Messages List */}
      {loading ? (
        <ChatSkeleton />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
              onRefresh={async () => {
                setRefreshing(true);
                try {
                  const data = await apiRequest<any>(`/channels/${channel.id}/messages`);
                  const list = Array.isArray(data)
                    ? data
                    : Array.isArray(data?.messages)
                    ? data.messages
                    : [];
                  setMessages(list);
                } catch {}
                setRefreshing(false);
              }}
            />
          }
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No messages yet. Say hello!</Text>
          }
          renderItem={({ item }) => {
            const sender =
              item.sender_name ||
              item.user?.full_name ||
              usersMap[item.user_id] ||
              (item.user_id === user?.id ? user?.full_name : 'Member');
            const time = item.created_at
              ? new Date(item.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';
            return (
              <TouchableOpacity
                activeOpacity={0.85}
                onLongPress={() => handleMessageLongPress(item)}
                style={styles.msgRow}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{sender[0].toUpperCase()}</Text>
                </View>
                <View style={styles.msgBody}>
                  <View style={styles.msgMeta}>
                    <Text style={styles.sender}>{sender}</Text>
                    <Text style={styles.time}>{time}</Text>
                  </View>
                  <Text style={styles.msgText}>{item.body}</Text>
                  {Array.isArray(item.attachments || item.files) &&
                    (item.attachments || item.files).map((f: any) => (
                      <AttachmentImage
                        key={f.id || f.filename}
                        file={f}
                        onPreview={setPreviewImageUrl}
                      />
                    ))}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {!!typingUser && (
        <Text style={styles.typing}>{typingUser} is typing...</Text>
      )}

      {/* Composer */}
      {!!replyingTo && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#EEF2FF',
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: '#E0E7FF',
          }}
        >
          <Text style={{ fontSize: 12, color: '#4F46E5', fontWeight: '600', flex: 1 }} numberOfLines={1}>
            Replying to: {replyingTo.body || 'Attachment'}
          </Text>
          <TouchableOpacity onPress={() => setReplyingTo(null)}>
            <Text style={{ fontSize: 12, color: '#64748B', fontWeight: '700', marginLeft: 10 }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.composer}>
        <TouchableOpacity
          style={{ padding: 8, marginRight: 4 }}
          onPress={handleAttachImage}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="#4F46E5" />
          ) : (
            <Paperclip size={20} color="#64748B" />
          )}
        </TouchableOpacity>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={(val) => {
            setText(val);
            socketRef.current?.emit('typing.start', {
              channel_id: channel.id,
              full_name: user?.full_name,
            });
          }}
          placeholder={`Message ${isDm ? title : '#' + title}`}
          placeholderTextColor="#94A3B8"
          multiline
        />
        <TouchableOpacity
          style={[styles.sendBtn, !text.trim() && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!text.trim() || sending}
        >
          <Send size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      <Modal visible={!!previewImageUrl} transparent animationType="fade">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' }}>
          <TouchableOpacity
            onPress={() => setPreviewImageUrl(null)}
            style={{
              position: 'absolute',
              top: 48,
              right: 20,
              zIndex: 10,
              backgroundColor: 'rgba(255,255,255,0.2)',
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
            }}
          >
            <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>✕ Close</Text>
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={{ width: '100%', height: '80%' }}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 28, 32) + 8 : 50,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 4 },
  headerTitle: { color: '#0F172A', fontSize: 17, fontWeight: '800', flex: 1 },
  list: { padding: 16, gap: 14 },
  emptyText: { color: '#94A3B8', textAlign: 'center', marginTop: 40, fontSize: 14 },
  msgRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  msgBody: { flex: 1, gap: 2 },
  msgMeta: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sender: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  time: { color: '#94A3B8', fontSize: 11 },
  msgText: { color: '#1E293B', fontSize: 14, lineHeight: 20 },
  typing: {
    paddingHorizontal: 16,
    paddingBottom: 4,
    fontSize: 12,
    color: '#64748B',
    fontStyle: 'italic',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    paddingBottom: Platform.OS === 'android' ? 16 : 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 100,
    color: '#0F172A',
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.45 },
});
