import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Share,
  Alert,
  ActivityIndicator,
  Modal,
  SafeAreaView,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';
import { io, Socket } from 'socket.io-client';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Hand,
  Users,
  MessageSquare,
  Smile,
  Share2,
  ShieldAlert,
  Check,
  X,
  Send,
  Pin,
  PinOff,
  FileText,
  RefreshCw,
} from 'lucide-react-native';
import { API_BASE, storage } from '../api';

const SOCKET_URL = 'https://flutterflirt-connect-1.onrender.com';
const REACTIONS = ['👍', '🎉', '❤️', '😂', '👏', '🔥'];

interface MeetScreenProps {
  user: any;
  initialRoomId?: string;
  isHuddle?: boolean;
  onExitHuddle?: () => void;
  onCallStateChange?: (inCall: boolean) => void;
}

interface Peer {
  peerId: string;
  name?: string;
  isHost?: boolean;
  micOn?: boolean;
  camOn?: boolean;
}

interface ChatMessage {
  id: string;
  senderName: string;
  text: string;
  time: string;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
}

export function MeetScreen({ user, initialRoomId, isHuddle, onExitHuddle, onCallStateChange }: MeetScreenProps) {
  const resolvedUserName = user?.full_name || user?.display_name || user?.name || user?.email || 'Member';
  const [displayName, setDisplayName] = useState(resolvedUserName);
  const [roomId, setRoomId] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [inCall, setInCall] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [status, setStatus] = useState<'idle' | 'waiting' | 'joined' | 'denied'>('idle');
  const [loading, setLoading] = useState(false);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [camFacing, setCamFacing] = useState<'front' | 'back'>('front');
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [handRaised, setHandRaised] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const [peers, setPeers] = useState<Peer[]>([]);
  const [raisedHands, setRaisedHands] = useState<string[]>([]);
  const [requests, setRequests] = useState<{ requestId: string; name: string }[]>([]);

  const [showReactions, setShowReactions] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChat, setUnreadChat] = useState(0);
  const [showPeople, setShowPeople] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const showChatRef = useRef(false);

  useEffect(() => {
    onCallStateChange?.(inCall || status === 'waiting');
  }, [inCall, status]);

  useEffect(() => {
    showChatRef.current = showChat;
    if (showChat) setUnreadChat(0);
  }, [showChat]);

  const generateMeetCode = () => {
    const seg = (len: number) =>
      Array.from({ length: len }, () => 'abcdefghijkmnopqrstuvwxyz'[Math.floor(Math.random() * 25)]).join('');
    return `${seg(3)}-${seg(4)}-${seg(3)}`;
  };

  const cleanupSocket = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  };

  useEffect(() => {
    if (initialRoomId && !inCall && status === 'idle') {
      setRoomId(initialRoomId);
      setIsHost(true);
      connectToRoom(initialRoomId, true);
    }
    return () => {
      cleanupSocket();
    };
  }, [initialRoomId]);

  const connectToRoom = async (targetRoom: string, hostFlag: boolean) => {
    if (!camPermission?.granted) requestCamPermission().catch(() => {});
    if (!micPermission?.granted) requestMicPermission().catch(() => {});
    const myName = displayName.trim() || resolvedUserName;
    if (hostFlag) {
      setStatus('joined');
      setInCall(true);
      setLoading(false);
      setPeers([{ peerId: 'me', name: myName, isHost: true, micOn, camOn }]);
    } else {
      setLoading(true);
    }

    try {
      const token = await storage.getItem('access_token');
      const socket = io(SOCKET_URL, {
        auth: { token },
        transports: ['polling', 'websocket'],
        timeout: 20000,
        reconnectionAttempts: 5,
      });
      socketRef.current = socket;

      socket.io.on('reconnect_failed', () => {
        setLoading(false);
        if (!hostFlag) {
          Alert.alert('Connection Error', 'Could not reach meeting server. Please try again.');
          handleResetCall();
        }
      });

      socket.on('connect', () => {
        if (hostFlag) {
          socket.emit('meet.create', { roomId: targetRoom, name: myName });
          setPeers((prev) =>
            prev.map((p) => (p.peerId === 'me' ? { ...p, peerId: socket.id || 'me' } : p))
          );
        } else {
          socket.emit('meet.request_join', { roomId: targetRoom, name: myName });
          setStatus('waiting');
        }
        setLoading(false);
      });

      socket.on('meet.created', () => {
        setStatus('joined');
        setInCall(true);
      });

      socket.on('meet.join_accepted', (data: { peers?: Peer[] }) => {
        setStatus('joined');
        setInCall(true);
        if (Array.isArray(data?.peers)) {
          const myId = socket.id || 'me';
          const myName = displayName.trim() || resolvedUserName;
          const others = data.peers.filter((p) => p.peerId !== myId);
          setPeers([{ peerId: myId, name: myName, isHost: false, micOn, camOn }, ...others]);
        }
      });

      socket.on('meet.join_declined', () => {
        setStatus('denied');
        setInCall(false);
        Alert.alert('Entry Denied', 'The host declined your request to join.');
        cleanupSocket();
      });

      socket.on('meet.error', (data: { message?: string }) => {
        setLoading(false);
        Alert.alert('Meeting Error', data?.message || 'Could not join meeting.');
        handleResetCall();
      });

      socket.on('meet.blocked', () => {
        Alert.alert('Removed', 'You were removed from the meeting by the host.');
        handleResetCall();
      });

      socket.on('meet.join_request', (req: { requestId: string; name: string }) => {
        setRequests((prev) => {
          if (prev.some((r) => r.requestId === req.requestId)) return prev;
          return [...prev, req];
        });
      });

      socket.on('meet.peer_joined', (data: { peerId: string; name: string }) => {
        setPeers((prev) => {
          if (prev.some((p) => p.peerId === data.peerId)) return prev;
          return [...prev, { peerId: data.peerId, name: data.name, micOn: true, camOn: true }];
        });
      });

      socket.on('meet.peer_left', (data: { peerId: string }) => {
        setPeers((prev) => prev.filter((p) => p.peerId !== data.peerId));
        setRaisedHands((prev) => prev.filter((id) => id !== data.peerId));
        setPinnedId((prev) => (prev === data.peerId ? null : prev));
      });

      socket.on('meet.hand_raise', (data: { peerId: string; raised: boolean }) => {
        setRaisedHands((prev) => {
          if (data.raised) {
            return prev.includes(data.peerId) ? prev : [...prev, data.peerId];
          }
          return prev.filter((id) => id !== data.peerId);
        });
      });

      socket.on('meet.reaction', (data: { emoji: string; senderName?: string }) => {
        const id = `${Date.now()}-${Math.random()}`;
        setFloatingReactions((prev) => [
          ...prev.slice(-6),
          { id, emoji: data.emoji, senderName: data.senderName || 'Someone' },
        ]);
        setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
        }, 3000);
      });

      socket.on('meet.chat', (msg: { senderName?: string; text: string; time?: string }) => {
        const item: ChatMessage = {
          id: `${Date.now()}-${Math.random()}`,
          senderName: msg.senderName || 'Participant',
          text: msg.text,
          time: msg.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setChatMessages((prev) => [...prev, item]);
        if (!showChatRef.current) {
          setUnreadChat((c) => c + 1);
        }
      });

      socket.on('meet.ended', () => {
        Alert.alert('Meeting Ended', 'The host ended the meeting for everyone.');
        handleResetCall();
      });

      fetch(`${API_BASE}/meet/${targetRoom}/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: displayName.trim() || resolvedUserName }),
      }).catch(() => {});
    } catch {
      setLoading(false);
      Alert.alert('Error', 'Could not connect to meeting server.');
    }
  };

  const handleStartInstantMeeting = () => {
    const code = generateMeetCode();
    setRoomId(code);
    setIsHost(true);
    connectToRoom(code, true);
  };

  const handleJoinMeeting = () => {
    const trimmed = joinCode.trim().replace(/^https?:\/\/.*\/meet\//, '');
    if (!trimmed) {
      Alert.alert('Enter Code', 'Please enter a valid meeting code (e.g. abc-defg-hij).');
      return;
    }
    setRoomId(trimmed);
    setIsHost(false);
    connectToRoom(trimmed, false);
  };

  const handleRespondRequest = (requestId: string, accepted: boolean) => {
    socketRef.current?.emit('meet.respond_join', { roomId, requestId, accepted });
    setRequests((prev) => prev.filter((r) => r.requestId !== requestId));
  };

  const handleBlockUser = (targetId: string, targetName: string) => {
    Alert.alert('Remove & Block', `Remove ${targetName} from this meeting?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          socketRef.current?.emit('meet.block_user', { roomId, targetId });
          setPeers((prev) => prev.filter((p) => p.peerId !== targetId));
        },
      },
    ]);
  };

  const toggleHandRaise = () => {
    const next = !handRaised;
    const myId = socketRef.current?.id || 'me';
    setHandRaised(next);
    socketRef.current?.emit('meet.hand_raise', {
      roomId,
      raised: next,
      name: displayName.trim() || resolvedUserName,
    });
    setRaisedHands((prev) => {
      if (next) return prev.includes(myId) ? prev : [...prev, myId];
      return prev.filter((id) => id !== myId);
    });
  };

  const sendReaction = (emoji: string) => {
    setShowReactions(false);
    const senderName = displayName.trim() || resolvedUserName;
    socketRef.current?.emit('meet.reaction', { roomId, emoji, senderName });
    const id = `${Date.now()}-${Math.random()}`;
    setFloatingReactions((prev) => [...prev.slice(-6), { id, emoji, senderName }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 3000);
  };

  const sendChatMessage = () => {
    const text = chatInput.trim();
    if (!text) return;
    const senderName = displayName.trim() || resolvedUserName;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    socketRef.current?.emit('meet.chat', { roomId, senderName, text, time });
    setChatMessages((prev) => [...prev, { id: `${Date.now()}`, senderName, text, time }]);
    setChatInput('');
  };

  const handleShareLink = async () => {
    await Share.share({
      message: `Join my FlutterFlirt Meet!\nMeeting code: ${roomId}`,
    });
  };

  const handleShareTranscript = async () => {
    const lines =
      chatMessages.length > 0
        ? chatMessages.map((m) => `[${m.time}] ${m.senderName}: ${m.text}`).join('\n')
        : 'No in-call chat messages yet.';
    await Share.share({
      message: `Meeting Summary (${roomId})\nParticipants: ${peers.length}\n\nChat Transcript:\n${lines}`,
    });
  };

  const handleResetCall = () => {
    cleanupSocket();
    setInCall(false);
    setStatus('idle');
    setRoomId('');
    setPeers([]);
    setRequests([]);
    setRaisedHands([]);
    setChatMessages([]);
    setFloatingReactions([]);
    setHandRaised(false);
    setPinnedId(null);
    setShowChat(false);
    setShowPeople(false);
    setShowReactions(false);
    if (onExitHuddle) onExitHuddle();
  };

  const handleLeaveCall = () => {
    if (isHost) {
      Alert.alert('Leave Meeting', 'Do you want to leave or end the meeting for everyone?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave Call',
          onPress: () => {
            socketRef.current?.emit('meet.leave', { roomId });
            handleResetCall();
          },
        },
        {
          text: 'End for Everyone',
          style: 'destructive',
          onPress: () => {
            socketRef.current?.emit('meet.end_all', { roomId });
            handleResetCall();
          },
        },
      ]);
    } else {
      socketRef.current?.emit('meet.leave', { roomId });
      handleResetCall();
    }
  };

  // Waiting Room UI
  if (status === 'waiting') {
    return (
      <SafeAreaView style={styles.darkContainer}>
        <View style={styles.waitingBox}>
          <ActivityIndicator size="large" color="#8ab4f8" />
          <Text style={styles.waitingTitle}>Asking to be let in...</Text>
          <Text style={styles.waitingSub}>
            You'll join the meeting ({roomId}) when the host lets you in.
          </Text>
          <TouchableOpacity style={styles.cancelWaitBtn} onPress={handleResetCall}>
            <Text style={styles.cancelWaitText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // In-Call Google Meet / Zoom UI
  if (inCall) {
    const myId = socketRef.current?.id || 'me';
    const displayPeers: Peer[] =
      peers.length > 0
        ? peers
        : [{ peerId: myId, name: displayName.trim() || 'You', isHost, micOn, camOn }];

    const pinnedPeer = pinnedId ? displayPeers.find((p) => p.peerId === pinnedId) : null;
    const gridPeers = pinnedPeer
      ? displayPeers.filter((p) => p.peerId !== pinnedPeer.peerId)
      : displayPeers;

    return (
      <SafeAreaView style={styles.darkContainer}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.codePill} onPress={handleShareLink}>
            <Text style={styles.codeText}>{roomId}</Text>
            <Share2 size={14} color="#8ab4f8" />
            <Text style={{ color: '#8ab4f8', fontSize: 11, fontWeight: '700' }}>Share</Text>
          </TouchableOpacity>

          <View style={styles.topRightPills}>
            {raisedHands.length > 0 && (
              <View style={styles.handCountPill}>
                <Hand size={13} color="#fdd663" />
                <Text style={styles.handCountText}>{raisedHands.length}</Text>
              </View>
            )}
            <TouchableOpacity style={styles.peoplePill} onPress={handleShareTranscript}>
              <FileText size={14} color="#e8eaed" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.peoplePill} onPress={() => setShowPeople(true)}>
              <Users size={14} color="#e8eaed" />
              <Text style={styles.peoplePillText}>{displayPeers.length}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Host Waiting Room Banner */}
        {isHost && requests.length > 0 && (
          <View style={styles.admitBanner}>
            <Text style={styles.admitText} numberOfLines={1}>
              {requests[0].name} wants to join
            </Text>
            <View style={styles.admitActions}>
              <TouchableOpacity
                style={styles.declineBtn}
                onPress={() => handleRespondRequest(requests[0].requestId, false)}
              >
                <X size={16} color="#f28b82" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.acceptBtn}
                onPress={() => handleRespondRequest(requests[0].requestId, true)}
              >
                <Check size={16} color="#81c995" />
                <Text style={styles.acceptText}>Admit</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Spotlight / Pinned Tile */}
        {pinnedPeer && (
          <View style={styles.pinnedCard}>
            <TouchableOpacity style={styles.unpinBtn} onPress={() => setPinnedId(null)}>
              <PinOff size={14} color="#e8eaed" />
              <Text style={styles.unpinText}>Unpin</Text>
            </TouchableOpacity>
            <View style={styles.avatarCircleLarge}>
              <Text style={styles.avatarLetterLarge}>
                {(pinnedPeer.name || 'U').charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.pinnedName}>
              {pinnedPeer.name || 'Participant'} {pinnedPeer.peerId === myId ? '(You)' : ''}
            </Text>
          </View>
        )}

        {/* 2-Column Participant Grid */}
        <ScrollView contentContainerStyle={styles.gridContainer}>
          <View style={styles.gridWrap}>
            {gridPeers.map((peer) => {
              const isMe = peer.peerId === myId;
              const peerHand = raisedHands.includes(peer.peerId);
              const peerMic = isMe ? micOn : peer.micOn !== false;
              const peerCam = isMe ? camOn : peer.camOn !== false;
              const initial = (peer.name || 'U').charAt(0).toUpperCase();

              return (
                <View
                  key={peer.peerId}
                  style={[
                    styles.tile,
                    gridPeers.length <= 2 && styles.tileSingle,
                    gridPeers.length === 2 && styles.tileDouble,
                    peerHand && styles.tileHandRaised,
                  ]}
                >
                  {isMe && peerCam && camPermission?.granted && (
                    <CameraView facing={camFacing} style={StyleSheet.absoluteFill} />
                  )}

                  {peerHand && (
                    <View style={styles.tileHandBadge}>
                      <Hand size={12} color="#202124" />
                    </View>
                  )}

                  <View style={styles.tileTopRight}>
                    {isMe && peerCam && (
                      <TouchableOpacity
                        style={styles.tileIconBtn}
                        onPress={() => setCamFacing((f) => (f === 'front' ? 'back' : 'front'))}
                      >
                        <RefreshCw size={12} color="#e8eaed" />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={styles.tileIconBtn}
                      onPress={() => setPinnedId(peer.peerId)}
                    >
                      <Pin size={12} color="#e8eaed" />
                    </TouchableOpacity>
                    {isHost && !isMe && (
                      <TouchableOpacity
                        style={styles.tileIconBtn}
                        onPress={() => handleBlockUser(peer.peerId, peer.name || 'User')}
                      >
                        <ShieldAlert size={12} color="#f28b82" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {!(isMe && peerCam && camPermission?.granted) && (
                    <View style={[styles.avatarCircle, !peerCam && styles.avatarMuted]}>
                      <Text style={styles.avatarLetter}>{initial}</Text>
                    </View>
                  )}

                  <View style={styles.tileFooter}>
                    <Text style={styles.tileName} numberOfLines={1}>
                      {peer.name || 'Participant'} {isMe ? '(You)' : ''}
                    </Text>
                    <View style={styles.tileIcons}>
                      {!peerCam && <VideoOff size={13} color="#f28b82" />}
                      {peerMic ? (
                        <Mic size={13} color="#8ab4f8" />
                      ) : (
                        <MicOff size={13} color="#f28b82" />
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>

        {/* Floating Reactions */}
        {floatingReactions.length > 0 && (
          <View style={styles.floatingArea} pointerEvents="none">
            {floatingReactions.map((r) => (
              <View key={r.id} style={styles.floatingPill}>
                <Text style={styles.floatingEmoji}>{r.emoji}</Text>
                <Text style={styles.floatingName}>{r.senderName}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Reactions Picker */}
        {showReactions && (
          <View style={styles.reactionBar}>
            {REACTIONS.map((emoji) => (
              <TouchableOpacity key={emoji} style={styles.reactionBtn} onPress={() => sendReaction(emoji)}>
                <Text style={styles.reactionEmoji}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Bottom Google Meet Control Bar */}
        <View style={styles.controlBar}>
          <TouchableOpacity
            style={[styles.ctrlBtn, !micOn && styles.ctrlBtnOff]}
            onPress={() => setMicOn(!micOn)}
          >
            {micOn ? <Mic size={19} color="#e8eaed" /> : <MicOff size={19} color="#fff" />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ctrlBtn, !camOn && styles.ctrlBtnOff]}
            onPress={() => setCamOn(!camOn)}
          >
            {camOn ? <Video size={19} color="#e8eaed" /> : <VideoOff size={19} color="#fff" />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ctrlBtn, handRaised && styles.ctrlBtnActive]}
            onPress={toggleHandRaise}
          >
            <Hand size={19} color={handRaised ? '#202124' : '#e8eaed'} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ctrlBtn, showReactions && styles.ctrlBtnActive]}
            onPress={() => setShowReactions(!showReactions)}
          >
            <Smile size={19} color={showReactions ? '#202124' : '#e8eaed'} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.ctrlBtn} onPress={() => setShowChat(true)}>
            <MessageSquare size={19} color="#e8eaed" />
            {unreadChat > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadChat}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.leaveBtn} onPress={handleLeaveCall}>
            <PhoneOff size={19} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* In-Call Chat Modal */}
        <Modal visible={showChat} animationType="slide" transparent>
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.drawer}>
              <View style={styles.drawerHeader}>
                <Text style={styles.drawerTitle}>In-call messages</Text>
                <TouchableOpacity onPress={() => setShowChat(false)}>
                  <X size={22} color="#e8eaed" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.drawerBody}>
                {chatMessages.length === 0 ? (
                  <Text style={styles.emptyDrawerText}>
                    Messages can only be seen by people in the call and are deleted when the call ends.
                  </Text>
                ) : (
                  chatMessages.map((m) => (
                    <View key={m.id} style={styles.chatBubble}>
                      <View style={styles.chatMeta}>
                        <Text style={styles.chatSender}>{m.senderName}</Text>
                        <Text style={styles.chatTime}>{m.time}</Text>
                      </View>
                      <Text style={styles.chatText}>{m.text}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
              <View style={styles.chatInputRow}>
                <TextInput
                  style={styles.chatInput}
                  placeholder="Send a message to everyone"
                  placeholderTextColor="#9aa0a6"
                  value={chatInput}
                  onChangeText={setChatInput}
                  onSubmitEditing={sendChatMessage}
                />
                <TouchableOpacity style={styles.sendBtn} onPress={sendChatMessage}>
                  <Send size={18} color="#8ab4f8" />
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* People Modal */}
        <Modal visible={showPeople} animationType="slide" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.drawer}>
              <View style={styles.drawerHeader}>
                <Text style={styles.drawerTitle}>People ({displayPeers.length})</Text>
                <TouchableOpacity onPress={() => setShowPeople(false)}>
                  <X size={22} color="#e8eaed" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.drawerBody}>
                {displayPeers.map((p) => {
                  const isMe = p.peerId === myId;
                  return (
                    <View key={p.peerId} style={styles.personRow}>
                      <View style={styles.personLeft}>
                        <View style={styles.personAvatar}>
                          <Text style={styles.personAvatarText}>
                            {(p.name || 'U').charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View>
                          <Text style={styles.personName}>
                            {p.name || 'Participant'} {isMe ? '(You)' : ''}
                          </Text>
                          {p.isHost && <Text style={styles.hostTag}>Meeting host</Text>}
                        </View>
                      </View>
                      <View style={styles.personRight}>
                        {raisedHands.includes(p.peerId) && <Hand size={16} color="#fdd663" />}
                        {isHost && !isMe && (
                          <TouchableOpacity
                            style={styles.removeBtn}
                            onPress={() => handleBlockUser(p.peerId, p.name || 'User')}
                          >
                            <Text style={styles.removeBtnText}>Remove</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // Pre-join / Lobby UI (matches web InstantMeetRoom pre-join)
  return (
    <SafeAreaView style={styles.lobbyContainer}>
      <ScrollView contentContainerStyle={styles.lobbyContent}>
        <View style={styles.lobbyHero}>
          <View style={styles.lobbyIconCircle}>
            <Video size={32} color="#6366f1" />
          </View>
          <Text style={styles.lobbyTitle}>Instant Meetings</Text>
          <Text style={styles.lobbySubtitle}>
            Start or join a Google Meet-style video meeting right inside FlutterFlirt Connect.
          </Text>
        </View>

        <View style={styles.prejoinBox}>
          <Text style={styles.prejoinLabel}>YOUR DISPLAY NAME</Text>
          <TextInput
            style={styles.nameInput}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your name"
            placeholderTextColor="#94a3b8"
          />
          <View style={styles.prejoinToggles}>
            <TouchableOpacity
              style={[styles.prejoinToggleBtn, !micOn && styles.prejoinToggleOff]}
              onPress={() => setMicOn(!micOn)}
            >
              {micOn ? <Mic size={16} color="#0f172a" /> : <MicOff size={16} color="#fff" />}
              <Text style={[styles.prejoinToggleText, !micOn && { color: '#fff' }]}>
                {micOn ? 'Mic On' : 'Mic Off'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.prejoinToggleBtn, !camOn && styles.prejoinToggleOff]}
              onPress={() => setCamOn(!camOn)}
            >
              {camOn ? <Video size={16} color="#0f172a" /> : <VideoOff size={16} color="#fff" />}
              <Text style={[styles.prejoinToggleText, !camOn && { color: '#fff' }]}>
                {camOn ? 'Cam On' : 'Cam Off'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={styles.newMeetBtn}
          onPress={handleStartInstantMeeting}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Video size={20} color="#fff" />
              <Text style={styles.newMeetBtnText}>New Instant Meeting</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>OR JOIN WITH CODE</Text>
          <View style={styles.dividerLine} />
        </View>

        <View style={styles.joinCard}>
          <TextInput
            style={styles.codeInput}
            placeholder="Enter meeting code (e.g. abc-defg-hij)"
            placeholderTextColor="#94a3b8"
            value={joinCode}
            onChangeText={setJoinCode}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity style={styles.joinBtn} onPress={handleJoinMeeting} disabled={loading}>
            <Text style={styles.joinBtnText}>Join</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lobbyContainer: {
    flex: 1,
    backgroundColor: '#f8fafc',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  lobbyContent: { padding: 20, paddingTop: 24 },
  lobbyHero: { alignItems: 'center', marginBottom: 20 },
  lobbyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  lobbyTitle: { fontSize: 22, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  lobbySubtitle: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 19 },
  prejoinBox: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 16,
  },
  prejoinLabel: { fontSize: 11, fontWeight: '700', color: '#64748b', marginBottom: 6 },
  nameInput: {
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0f172a',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 10,
  },
  prejoinToggles: { flexDirection: 'row', gap: 10 },
  prejoinToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  prejoinToggleOff: { backgroundColor: '#ef4444' },
  prejoinToggleText: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  newMeetBtn: {
    backgroundColor: '#6366f1',
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  newMeetBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 20, gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#e2e8f0' },
  dividerText: { fontSize: 11, fontWeight: '700', color: '#94a3b8' },
  joinCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  codeInput: { flex: 1, fontSize: 15, color: '#0f172a', paddingHorizontal: 8 },
  joinBtn: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    justifyContent: 'center',
  },
  joinBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  darkContainer: {
    flex: 1,
    backgroundColor: '#202124',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  waitingBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28 },
  waitingTitle: { color: '#e8eaed', fontSize: 20, fontWeight: '700', marginTop: 18 },
  waitingSub: { color: '#9aa0a6', fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  cancelWaitBtn: {
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: '#3c4043',
  },
  cancelWaitText: { color: '#e8eaed', fontWeight: '600' },

  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#292a2d',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  codeText: { color: '#e8eaed', fontSize: 12, fontWeight: '600' },
  topRightPills: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  handCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#3c4043',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  handCountText: { color: '#fdd663', fontSize: 12, fontWeight: '700' },
  peoplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#292a2d',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  peoplePillText: { color: '#e8eaed', fontSize: 13, fontWeight: '600' },

  admitBanner: {
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#292a2d',
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#3c4043',
  },
  admitText: { color: '#e8eaed', fontSize: 13, fontWeight: '600', flex: 1, marginRight: 8 },
  admitActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  declineBtn: { padding: 6, borderRadius: 8, backgroundColor: '#3c4043' },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1e3a2f',
  },
  acceptText: { color: '#81c995', fontSize: 12, fontWeight: '700' },

  pinnedCard: {
    marginHorizontal: 12,
    marginBottom: 8,
    backgroundColor: '#292a2d',
    borderRadius: 16,
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#8ab4f8',
    position: 'relative',
  },
  unpinBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#3c4043',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  unpinText: { color: '#e8eaed', fontSize: 11, fontWeight: '600' },
  avatarCircleLarge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#6366f1',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  avatarLetterLarge: { color: '#fff', fontSize: 32, fontWeight: '700' },
  pinnedName: { color: '#e8eaed', fontSize: 14, fontWeight: '700' },

  gridContainer: { padding: 10, flexGrow: 1 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  tile: {
    width: '48.5%',
    aspectRatio: 0.85,
    backgroundColor: '#292a2d',
    borderRadius: 14,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  tileSingle: {
    width: '100%',
    aspectRatio: 0.85,
  },
  tileDouble: {
    aspectRatio: 1.18,
  },
  tileHandRaised: { borderColor: '#fdd663' },
  tileHandBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: '#fdd663',
    borderRadius: 12,
    padding: 5,
  },
  tileTopRight: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    gap: 6,
  },
  tileIconBtn: {
    backgroundColor: '#3c4043',
    borderRadius: 12,
    padding: 5,
  },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#8ab4f8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMuted: { backgroundColor: '#5f6368' },
  avatarLetter: { color: '#202124', fontSize: 28, fontWeight: '700' },
  tileFooter: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  tileName: { color: '#e8eaed', fontSize: 12, fontWeight: '600', flex: 1, marginRight: 6 },
  tileIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  captionBar: {
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  captionText: { color: '#e8eaed', fontSize: 12, flex: 1 },
  captionLangBtn: { color: '#8ab4f8', fontSize: 12, fontWeight: '700', marginLeft: 8 },
  langMenu: {
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#292a2d',
    borderRadius: 10,
    padding: 6,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  langItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#3c4043' },
  langItemActive: { backgroundColor: '#8ab4f8' },
  langItemText: { color: '#e8eaed', fontSize: 12, fontWeight: '600' },

  floatingArea: {
    position: 'absolute',
    bottom: 92,
    left: 16,
    gap: 6,
  },
  floatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(41,42,45,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  floatingEmoji: { fontSize: 18 },
  floatingName: { color: '#e8eaed', fontSize: 12, fontWeight: '600' },

  reactionBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#292a2d',
    marginHorizontal: 20,
    marginBottom: 10,
    paddingVertical: 10,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#3c4043',
  },
  reactionBtn: { padding: 4 },
  reactionEmoji: { fontSize: 24 },

  controlBar: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    backgroundColor: '#202124',
    borderTopWidth: 1,
    borderTopColor: '#292a2d',
  },
  ctrlBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#3c4043',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ctrlBtnOff: { backgroundColor: '#ea4335' },
  ctrlBtnActive: { backgroundColor: '#8ab4f8' },
  leaveBtn: {
    width: 52,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#ea4335',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#8ab4f8',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#202124', fontSize: 10, fontWeight: '800' },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  drawer: {
    backgroundColor: '#292a2d',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '72%',
    padding: 16,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#3c4043',
  },
  drawerTitle: { color: '#e8eaed', fontSize: 17, fontWeight: '700' },
  drawerBody: { flex: 1, marginTop: 12 },
  emptyDrawerText: { color: '#9aa0a6', fontSize: 13, textAlign: 'center', marginTop: 24, lineHeight: 20 },
  chatBubble: { marginBottom: 12, backgroundColor: '#202124', padding: 10, borderRadius: 10 },
  chatMeta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  chatSender: { color: '#8ab4f8', fontSize: 12, fontWeight: '700' },
  chatTime: { color: '#9aa0a6', fontSize: 11 },
  chatText: { color: '#e8eaed', fontSize: 14 },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#202124',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 8,
  },
  chatInput: { flex: 1, color: '#e8eaed', fontSize: 14 },
  sendBtn: { padding: 6 },

  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#3c4043',
  },
  personLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#6366f1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatarText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  personName: { color: '#e8eaed', fontSize: 14, fontWeight: '600' },
  hostTag: { color: '#8ab4f8', fontSize: 11, marginTop: 2 },
  personRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  removeBtn: {
    backgroundColor: '#3c4043',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  removeBtnText: { color: '#f28b82', fontSize: 12, fontWeight: '600' },
});

export default MeetScreen;
