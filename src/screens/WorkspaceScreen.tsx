import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  SafeAreaView,
  Platform,
  StatusBar,
  Image,
  Alert,
  RefreshControl,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  Hash,
  Lock,
  Plus,
  LogOut,
  ChevronDown,
  MessageSquare,
  X,
  Home,
  Video,
  Headphones,
  User as UserIcon,
  Search,
} from 'lucide-react-native';
import { apiRequest, API_BASE } from '../api';
import { MeetScreen } from './MeetScreen';
import { WorkspaceSkeleton } from '../components/Skeleton';

interface WorkspaceScreenProps {
  user: any;
  workspaces: any[];
  initialWorkspace?: any;
  onWorkspaceChange?: (ws: any) => void;
  onWorkspacesChange: (ws: any[]) => void;
  onSelectChannel: (ws: any, ch: any) => void;
  onLogout: () => void;
}

export const WorkspaceScreen: React.FC<WorkspaceScreenProps> = ({
  user,
  workspaces,
  initialWorkspace,
  onWorkspaceChange,
  onWorkspacesChange,
  onSelectChannel,
  onLogout,
}) => {
  const [currentWs, setCurrentWs] = useState<any>(initialWorkspace || workspaces[0] || null);
  const [channels, setChannels] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [showWsPicker, setShowWsPicker] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);

  const [showNewDm, setShowNewDm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [activeTab, setActiveTab] = useState<'home' | 'dms' | 'meet' | 'you'>('home');
  const [huddleRoomId, setHuddleRoomId] = useState<string | null>(null);
  const [isInCall, setIsInCall] = useState(false);
  const [quickStatus, setQuickStatus] = useState<string | null>(
    user?.status_text ? `${user?.status_emoji || ''} ${user.status_text}`.trim() : null
  );

  const handleSelectQuickStatus = async (st: string) => {
    const clearing = quickStatus === st;
    setQuickStatus(clearing ? null : st);
    const [emoji, ...rest] = st.split(' ');
    const text = rest.join(' ');
    try {
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          status_emoji: clearing ? null : emoji,
          status_text: clearing ? null : text,
        }),
      });
    } catch {}
  };
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatar_url || null);
  const [resolvedAvatarUrl, setResolvedAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (user?.avatar_url) setAvatarUrl(user.avatar_url);
  }, [user?.avatar_url]);

  useEffect(() => {
    const raw = avatarUrl;
    if (!raw) {
      setResolvedAvatarUrl(null);
      return;
    }
    if (raw.includes('/files/') && raw.includes('/download')) {
      const path = raw.replace(API_BASE, '');
      apiRequest<{ download_url?: string }>(path)
        .then((res) => {
          if (res?.download_url) setResolvedAvatarUrl(res.download_url);
        })
        .catch(() => {});
    } else {
      setResolvedAvatarUrl(raw);
    }
  }, [avatarUrl]);

  const handlePickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to upload your profile picture.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setUploadingAvatar(true);

      const fileName = asset.fileName || `avatar-${Date.now()}.jpg`;
      const mimeType = asset.mimeType || 'image/jpeg';
      const fileSize = asset.fileSize || 102400;

      const wsId = currentWs?.id || workspaces[0]?.id;
      if (!wsId) {
        Alert.alert('No Workspace', 'Please select or create a workspace first.');
        return;
      }

      const presign = await apiRequest<{ file_id: string; upload_url: string }>('/files/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          workspace_id: wsId,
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
        throw new Error(`S3 upload failed (${uploadRes.status})`);
      }

      await apiRequest(`/files/${presign.file_id}/complete`, { method: 'POST' });
      const newUrl = `${API_BASE}/files/${presign.file_id}/download`;
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ avatar_url: newUrl }),
      });
      setAvatarUrl(asset.uri);
      setResolvedAvatarUrl(asset.uri);
    } catch (err) {
      Alert.alert('Upload Failed', 'Could not upload profile photo to S3.');
    } finally {
      setUploadingAvatar(false);
    }
  };
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [showCreateWs, setShowCreateWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');

  const handleCreateWorkspace = async () => {
    if (!newWsName.trim()) return;
    setCreating(true);
    try {
      const res = await apiRequest<any>('/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      const ws = res?.workspace || res;
      const updated = [...workspaces, ws];
      onWorkspacesChange(updated);
      setCurrentWs(ws);
      setNewWsName('');
      setShowCreateWs(false);
      setShowWsPicker(false);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not create workspace.');
    } finally {
      setCreating(false);
    }
  };

  const handleSearch = async () => {
    if (!currentWs?.id || !searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await apiRequest<any[]>(
        `/workspaces/${currentWs.id}/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      setSearchResults(Array.isArray(res) ? res : []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    apiRequest<{ user?: any }>('/auth/me')
      .then((res) => {
        if (res?.user?.avatar_url) setAvatarUrl(res.user.avatar_url);
        if (res?.user?.status_text) {
          setQuickStatus(`${res.user.status_emoji || ''} ${res.user.status_text}`.trim());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (currentWs) onWorkspaceChange?.(currentWs);
  }, [currentWs]);

  useEffect(() => {
    if (!currentWs && workspaces.length > 0) {
      setCurrentWs(workspaces[0]);
    } else if (workspaces.length === 0) {
      apiRequest('/auth/me')
        .then((res) => {
          if (Array.isArray(res?.workspaces) && res.workspaces.length > 0) {
            onWorkspacesChange(res.workspaces);
            setCurrentWs(res.workspaces[0]);
          }
        })
        .catch(() => {});
    }
  }, [workspaces]);

  const loadWorkspaceData = async (wsId: string) => {
    setLoading(true);
    try {
      const [chRes, memRes] = await Promise.all([
        apiRequest<any[]>(`/workspaces/${wsId}/channels`),
        apiRequest<any[]>(`/workspaces/${wsId}/members`).catch(() => []),
      ]);
      setChannels(Array.isArray(chRes) ? chRes : []);
      setMembers(Array.isArray(memRes) ? memRes : []);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('token') || msg.includes('unauthorized') || msg.includes('401')) {
        onLogout();
        return;
      }
      console.warn('Load workspace error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentWs?.id) {
      loadWorkspaceData(currentWs.id);
    }
  }, [currentWs?.id]);

  const handleCreateChannel = async () => {
    if (!currentWs?.id || !newChannelName.trim()) return;
    setCreating(true);
    try {
      const ch = await apiRequest(`/workspaces/${currentWs.id}/channels`, {
        method: 'POST',
        body: JSON.stringify({
          name: newChannelName.trim().toLowerCase().replace(/\s+/g, '-'),
          is_private: isPrivate,
        }),
      });
      setChannels((prev) => [...prev, ch]);
      setNewChannelName('');
      setIsPrivate(false);
      setShowCreateChannel(false);
    } catch (err) {
      console.error('Create channel error:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleStartDm = async (targetUserId: string) => {
    if (!currentWs?.id) return;
    setCreating(true);
    try {
      const dm = await apiRequest(`/workspaces/${currentWs.id}/dms`, {
        method: 'POST',
        body: JSON.stringify({ user_ids: [targetUserId] }),
      });
      setChannels((prev) => (prev.some((c) => c.id === dm.id) ? prev : [dm, ...prev]));
      setShowNewDm(false);
      onSelectChannel(currentWs, dm);
    } catch (err) {
      console.error('Start DM error:', err);
    } finally {
      setCreating(false);
    }
  };

  const isDmChannel = (c: any) => Boolean(c.is_dm || c.channel_type === 'dm' || !c.name);
  const publicChannels = channels.filter((c) => !isDmChannel(c));
  const dmChannels = channels.filter((c) => isDmChannel(c));
  const otherMembers = members.filter((m) => m.id !== user?.id);

  return (
    <SafeAreaView style={styles.container}>
      {/* Slack-Style Dark-Slate Top Header (hidden during full-screen Meet/Huddle) */}
      {!isInCall && (
        <View style={styles.header}>
        <TouchableOpacity
          style={styles.wsBtn}
          onPress={() => setShowWsPicker(true)}
        >
          <View style={styles.wsAvatar}>
            <Text style={styles.wsAvatarText}>
              {(currentWs?.name || 'W')[0].toUpperCase()}
            </Text>
          </View>
          <View>
            <View style={styles.wsTitleRow}>
              <Text style={styles.wsName} numberOfLines={1}>
                {currentWs?.name || 'Select Workspace'}
              </Text>
              <ChevronDown size={16} color="#CBD5E1" />
            </View>
            <Text style={styles.wsSub}>{user?.full_name}</Text>
          </View>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setShowSearch(true)}
          >
            <Search size={18} color="#E2E8F0" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
            <LogOut size={18} color="#FDA4AF" />
          </TouchableOpacity>
        </View>
      </View>
      )}

      {loading ? (
        <WorkspaceSkeleton />
      ) : activeTab === 'you' ? (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: 14 }]}>
          {/* Sleek Native Profile Header */}
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              padding: 18,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 16,
              marginBottom: 14,
              borderWidth: 1,
              borderColor: '#E2E8F0',
            }}
          >
            <TouchableOpacity onPress={handlePickAvatar} disabled={uploadingAvatar} style={{ position: 'relative' }}>
              <View
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 20,
                  backgroundColor: '#4F46E5',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {resolvedAvatarUrl ? (
                  <Image source={{ uri: resolvedAvatarUrl }} style={{ width: 68, height: 68 }} />
                ) : (
                  <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '800' }}>
                    {(user?.full_name || user?.email || 'U')[0].toUpperCase()}
                  </Text>
                )}
              </View>
              <View
                style={{
                  position: 'absolute',
                  bottom: -2,
                  right: -2,
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: '#10B981',
                  borderWidth: 3,
                  borderColor: '#FFFFFF',
                }}
              />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                {user?.full_name || 'Member'}
              </Text>
              <Text style={{ fontSize: 13, color: '#64748B', marginTop: 2 }} numberOfLines={1}>
                {user?.email}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: '#ECFDF5',
                    paddingHorizontal: 10,
                    paddingVertical: 3,
                    borderRadius: 12,
                  }}
                >
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#10B981' }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#047857' }}>
                    {quickStatus || 'Active'}
                  </Text>
                </View>
                <TouchableOpacity onPress={handlePickAvatar} disabled={uploadingAvatar}>
                  <Text style={{ fontSize: 11, color: '#4F46E5', fontWeight: '700' }}>
                    {uploadingAvatar ? 'Uploading...' : 'Edit photo'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Quick Status */}
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', letterSpacing: 0.8, marginBottom: 8, marginLeft: 4 }}>
            SET A STATUS
          </Text>
          <View style={[styles.card, { padding: 14, marginBottom: 16 }]}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[
                '📅 In a meeting',
                '🚗 Commuting',
                '🤒 Out sick',
                '🌴 Vacationing',
                '💻 Working remotely',
              ].map((st) => {
                const selected = quickStatus === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => handleSelectQuickStatus(st)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: selected ? '#4F46E5' : '#E2E8F0',
                      backgroundColor: selected ? '#EEF2FF' : '#F8FAFC',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: selected ? '#4F46E5' : '#334155' }}>
                      {st}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Contact Information */}
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', letterSpacing: 0.8, marginBottom: 8, marginLeft: 4 }}>
            DETAILS
          </Text>
          <View style={[styles.card, { marginBottom: 16, overflow: 'hidden' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '500' }}>Email</Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: '#0F172A' }}>{user?.email}</Text>
            </View>
            <View style={{ height: 1, backgroundColor: '#F1F5F9', marginHorizontal: 16 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '500' }}>Local Time</Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: '#0F172A' }}>
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (IST)
              </Text>
            </View>
          </View>

          {/* My Workspaces */}
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', letterSpacing: 0.8, marginBottom: 8, marginLeft: 4 }}>
            WORKSPACES ({workspaces.length})
          </Text>
          <View style={[styles.card, { marginBottom: 20, overflow: 'hidden' }]}>
            {workspaces.length === 0 ? (
              <View style={{ padding: 16, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: '#64748B' }}>No workspaces yet</Text>
              </View>
            ) : (
              workspaces.map((ws, idx) => (
                <TouchableOpacity
                  key={ws.id}
                  onPress={() => {
                    setCurrentWs(ws);
                    setActiveTab('home');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    borderTopWidth: idx === 0 ? 0 : 1,
                    borderTopColor: '#F1F5F9',
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={styles.wsAvatar}>
                      <Text style={styles.wsAvatarText}>{(ws.name || 'W')[0].toUpperCase()}</Text>
                    </View>
                    <View>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>{ws.name}</Text>
                      <Text style={{ fontSize: 12, color: '#64748B' }}>{ws.role || 'Member'}</Text>
                    </View>
                  </View>
                  <Text style={{ color: '#4F46E5', fontWeight: '700', fontSize: 13 }}>Switch →</Text>
                </TouchableOpacity>
              ))
            )}
          </View>

          <TouchableOpacity
            style={{
              backgroundColor: '#FFF1F2',
              borderWidth: 1,
              borderColor: '#FECDD3',
              borderRadius: 14,
              paddingVertical: 14,
              alignItems: 'center',
            }}
            onPress={onLogout}
          >
            <Text style={{ color: '#E11D48', fontSize: 15, fontWeight: '700' }}>Sign Out</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : huddleRoomId ? (
        <MeetScreen
          user={user}
          initialRoomId={huddleRoomId}
          isHuddle
          onExitHuddle={() => {
            setHuddleRoomId(null);
            setIsInCall(false);
          }}
          onCallStateChange={setIsInCall}
        />
      ) : activeTab === 'meet' ? (
        <MeetScreen user={user} onCallStateChange={setIsInCall} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
              onRefresh={async () => {
                if (!currentWs?.id) return;
                setRefreshing(true);
                await loadWorkspaceData(currentWs.id);
                setRefreshing(false);
              }}
            />
          }
        >
          {activeTab === 'home' && (
            <>
              {/* Slack-Style "Jump to..." Search Bar */}
              <TouchableOpacity
                style={styles.jumpBar}
                onPress={() => setShowSearch(true)}
              >
                <Search size={16} color="#64748B" />
                <Text style={styles.jumpText}>Jump to...</Text>
              </TouchableOpacity>

              {/* Quick Action Pills */}
              <View style={styles.quickRow}>
                <TouchableOpacity
                  style={styles.quickCard}
                  onPress={() => setHuddleRoomId('huddle-workspace')}
                >
                  <Headphones size={18} color="#4F46E5" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', marginTop: 6 }}>Huddles</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickCard}
                  onPress={() => setActiveTab('dms')}
                >
                  <MessageSquare size={18} color="#4F46E5" />
                  <Text style={styles.quickLabel}>DMs ({dmChannels.length})</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickCard}
                  onPress={() => setActiveTab('meet')}
                >
                  <Video size={18} color="#059669" />
                  <Text style={styles.quickLabel}>Instant Meet</Text>
                </TouchableOpacity>
              </View>

              {/* Channels Section */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>CHANNELS</Text>
                {currentWs?.role !== 'guest' && (
                  <TouchableOpacity onPress={() => setShowCreateChannel(true)}>
                    <Plus size={18} color="#4F46E5" />
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.card}>
                {!currentWs ? (
                  <View style={{ padding: 20, alignItems: 'center', gap: 10 }}>
                    <Text style={styles.emptyText}>No workspaces yet</Text>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { paddingHorizontal: 20 }]}
                      onPress={() => setShowCreateWs(true)}
                    >
                      <Text style={styles.primaryBtnText}>+ Create Workspace</Text>
                    </TouchableOpacity>
                  </View>
                ) : publicChannels.length === 0 ? (
                  <Text style={styles.emptyText}>No channels yet</Text>
                ) : (
                  publicChannels.map((ch) => (
                    <TouchableOpacity
                      key={ch.id}
                      style={styles.row}
                      onPress={() => onSelectChannel(currentWs, ch)}
                    >
                      <View style={styles.chIconBox}>
                        {ch.is_private ? (
                          <Lock size={14} color="#4F46E5" />
                        ) : (
                          <Hash size={14} color="#4F46E5" />
                        )}
                      </View>
                      <Text style={[styles.rowText, ch.unread > 0 && { fontWeight: '800', color: '#0F172A' }]}>
                        {ch.name}
                      </Text>
                      {ch.unread > 0 && (
                        <View style={{ marginLeft: 'auto', backgroundColor: '#E11D48', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 }}>
                          <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>{ch.unread}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))
                )}
              </View>

              {/* Direct Messages Preview on Home (Slack Style) */}
              {dmChannels.length > 0 && (
                <>
                  <View style={[styles.sectionHeader, { marginTop: 20 }]}>
                    <Text style={styles.sectionTitle}>DIRECT MESSAGES</Text>
                    <TouchableOpacity onPress={() => setShowNewDm(true)}>
                      <Plus size={18} color="#4F46E5" />
                    </TouchableOpacity>
                  </View>
                  <View style={styles.card}>
                    {dmChannels.map((dm) => {
                      const other = dm.dm_users?.find((u: any) => u.id !== user?.id);
                      const label = other?.full_name || dm.name || 'Direct Message';
                      return (
                        <TouchableOpacity
                          key={dm.id}
                          style={styles.row}
                          onPress={() => onSelectChannel(currentWs, dm)}
                        >
                          <View style={styles.dmAvatar}>
                            <Text style={styles.dmAvatarText}>{label[0].toUpperCase()}</Text>
                            <View
                              style={[
                                styles.onlineDot,
                                !(dm.dm_users?.some((u: any) => u.is_online || u.status === 'online')) && {
                                  backgroundColor: '#94A3B8',
                                },
                              ]}
                            />
                          </View>
                          <Text style={styles.rowText}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          )}

          {activeTab === 'dms' && (
            <>
              {/* Direct Messages Section */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>DIRECT MESSAGES</Text>
                <TouchableOpacity onPress={() => setShowNewDm(true)}>
                  <Plus size={18} color="#4F46E5" />
                </TouchableOpacity>
              </View>
              <View style={styles.card}>
                {dmChannels.length === 0 ? (
                  <Text style={styles.emptyText}>No direct messages yet</Text>
                ) : (
                  dmChannels.map((dm) => {
                    const other = dm.dm_users?.find((u: any) => u.id !== user?.id);
                    const label = other?.full_name || dm.name || 'Direct Message';
                    return (
                      <TouchableOpacity
                        key={dm.id}
                        style={styles.row}
                        onPress={() => onSelectChannel(currentWs, dm)}
                      >
                        <MessageSquare size={16} color="#4F46E5" />
                        <Text style={styles.rowText}>{label}</Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </>
          )}
        </ScrollView>
      )}

      {/* Industry-Standard Bottom Tab Bar */}
      <View style={styles.bottomBar}>
        {[
          { id: 'home', label: 'Home', Icon: Home },
          { id: 'dms', label: 'DMs', Icon: MessageSquare },
          { id: 'meet', label: 'Meet', Icon: Video },
          { id: 'you', label: 'You', Icon: UserIcon },
        ].map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <TouchableOpacity
              key={id}
              style={styles.bottomTab}
              onPress={() => setActiveTab(id as any)}
            >
              <View
                style={
                  active
                    ? {
                        backgroundColor: '#EEF2FF',
                        paddingHorizontal: 14,
                        paddingVertical: 4,
                        borderRadius: 14,
                      }
                    : { paddingVertical: 4 }
                }
              >
                <Icon size={20} color={active ? '#4F46E5' : '#64748B'} />
              </View>
              <Text style={[styles.bottomLabel, active && styles.bottomLabelActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Workspace Switcher Modal */}
      <Modal visible={showWsPicker} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Switch Workspace</Text>
              <TouchableOpacity onPress={() => setShowWsPicker(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            {workspaces.map((ws) => (
              <TouchableOpacity
                key={ws.id}
                style={[
                  styles.wsOption,
                  ws.id === currentWs?.id && styles.wsOptionActive,
                ]}
                onPress={() => {
                  setCurrentWs(ws);
                  setShowWsPicker(false);
                }}
              >
                <Text style={styles.wsOptionText}>{ws.name}</Text>
                <Text style={styles.wsRole}>{ws.role}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 6 }]}
              onPress={() => {
                setShowWsPicker(false);
                setShowCreateWs(true);
              }}
            >
              <Text style={styles.primaryBtnText}>+ Create New Workspace</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Workspace Modal */}
      <Modal visible={showCreateWs} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Workspace</Text>
              <TouchableOpacity onPress={() => setShowCreateWs(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={newWsName}
              onChangeText={setNewWsName}
              placeholder="e.g. Acme Engineering"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleCreateWorkspace}
              disabled={creating}
            >
              <Text style={styles.primaryBtnText}>
                {creating ? 'Creating...' : 'Create Workspace'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Channel Modal */}
      <Modal visible={showCreateChannel} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Channel</Text>
              <TouchableOpacity onPress={() => setShowCreateChannel(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={newChannelName}
              onChangeText={setNewChannelName}
              placeholder="e.g. design-team"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={styles.toggleRow}
              onPress={() => setIsPrivate((v) => !v)}
            >
              <Text style={styles.toggleText}>Make Private Channel</Text>
              <View style={[styles.pill, isPrivate && styles.pillActive]}>
                <Text style={[styles.pillText, isPrivate && { color: '#FFFFFF' }]}>
                  {isPrivate ? 'Private' : 'Public'}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleCreateChannel}
              disabled={creating}
            >
              <Text style={styles.primaryBtnText}>
                {creating ? 'Creating...' : 'Create Channel'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* New DM Modal */}
      <Modal visible={showNewDm} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Direct Message</Text>
              <TouchableOpacity onPress={() => setShowNewDm(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            {otherMembers.length === 0 ? (
              <Text style={styles.emptyText}>No other members in workspace.</Text>
            ) : (
              otherMembers.map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={styles.wsOption}
                  onPress={() => handleStartDm(m.id)}
                  disabled={creating}
                >
                  <Text style={styles.wsOptionText}>{m.full_name}</Text>
                  <Text style={styles.wsRole}>{m.email}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      </Modal>
      {/* Global Search Modal */}
      <Modal visible={showSearch} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '75%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Search {currentWs?.name}</Text>
              <TouchableOpacity onPress={() => setShowSearch(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search messages..."
                placeholderTextColor="#94A3B8"
                onSubmitEditing={handleSearch}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, { paddingHorizontal: 14 }]}
                onPress={handleSearch}
              >
                <Text style={styles.primaryBtnText}>Go</Text>
              </TouchableOpacity>
            </View>
            {searching ? (
              <ActivityIndicator color="#4F46E5" style={{ marginVertical: 16 }} />
            ) : (
              <ScrollView style={{ maxHeight: 280 }}>
                {searchResults.length === 0 ? (
                  <Text style={styles.emptyText}>No messages found.</Text>
                ) : (
                  searchResults.map((r) => (
                    <View key={r.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                      <Text style={{ fontWeight: '700', fontSize: 12, color: '#0F172A' }}>
                        {r.sender_name || 'Member'} · #{r.channel_name || 'channel'}
                      </Text>
                      <Text style={{ fontSize: 13, color: '#334155', marginTop: 2 }}>{r.body}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 12,
    paddingBottom: 12,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  wsBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wsAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wsAvatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  wsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wsName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', maxWidth: 190 },
  wsSub: { color: '#94A3B8', fontSize: 12 },
  iconBtn: { padding: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)' },
  logoutBtn: { padding: 8, borderRadius: 10, backgroundColor: 'rgba(225,29,72,0.18)' },
  scroll: { padding: 16, paddingBottom: 28 },
  jumpBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    marginBottom: 14,
  },
  jumpText: { color: '#64748B', fontSize: 14, fontWeight: '500' },
  quickRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  quickCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  quickLabel: { color: '#0F172A', fontSize: 13, fontWeight: '700' },
  chIconBox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dmAvatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dmAvatarText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  onlineDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: { color: '#64748B', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rowText: { color: '#0F172A', fontSize: 15, fontWeight: '600' },
  emptyText: { color: '#94A3B8', fontSize: 13, padding: 16, textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
    paddingBottom: 40,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#0F172A', fontSize: 17, fontWeight: '800' },
  wsOption: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  wsOptionActive: { borderColor: '#4F46E5', backgroundColor: '#EEF2FF' },
  wsOptionText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  wsRole: { color: '#64748B', fontSize: 12 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: '#0F172A',
    fontSize: 14,
  },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleText: { color: '#334155', fontSize: 14, fontWeight: '600' },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#4F46E5' },
  pillText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  primaryBtn: {
    backgroundColor: '#4F46E5',
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
    paddingBottom: Platform.OS === 'android' ? 14 : 22,
    elevation: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
  },
  bottomTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  bottomLabel: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  bottomLabelActive: { color: '#4F46E5', fontWeight: '700' },
});
