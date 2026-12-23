import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  BackHandler,
  TextInput,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Zap } from 'lucide-react-native';
import { apiRequest, storage, TOKEN_KEY, REFRESH_KEY } from './src/api';
import { AuthScreen } from './src/screens/AuthScreen';
import { WorkspaceScreen } from './src/screens/WorkspaceScreen';
import { ChannelChatScreen } from './src/screens/ChannelChatScreen';

// Lock app-wide font & scaling so custom phone system fonts don't override app UI
(Text as any).defaultProps = (Text as any).defaultProps || {};
(Text as any).defaultProps.style = { fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif' };
(Text as any).defaultProps.allowFontScaling = false;
(TextInput as any).defaultProps = (TextInput as any).defaultProps || {};
(TextInput as any).defaultProps.style = { fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif' };
(TextInput as any).defaultProps.allowFontScaling = false;

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<{ ws: any; ch: any } | null>(null);
  const [activeWs, setActiveWs] = useState<any | null>(null);
  const [showSplash] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const token = await storage.getItem(TOKEN_KEY);
        if (!token) {
          setLoading(false);
          return;
        }
        const res = await apiRequest('/auth/me');
        setUser(res.user);
        setWorkspaces(res.workspaces || []);
      } catch {
        await Promise.all([
          storage.removeItem(TOKEN_KEY),
          storage.removeItem(REFRESH_KEY),
        ]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleLogout = async () => {
    await Promise.all([
      storage.removeItem(TOKEN_KEY),
      storage.removeItem(REFRESH_KEY),
    ]);
    setUser(null);
    setWorkspaces([]);
    setSelectedChannel(null);
  };

  if (showSplash || loading) {
    return (
      <View style={styles.splash}>
        <StatusBar style="dark" />
        <View style={styles.splashLogo}>
          <Zap size={36} color="#FFFFFF" />
        </View>
        <Text style={styles.splashTitle}>FlutterFlirt Connect</Text>
        <Text style={styles.splashSub}>Team Messaging & Instant Meet</Text>
        <ActivityIndicator size="small" color="#4F46E5" style={{ marginTop: 24 }} />
      </View>
    );
  }

  if (!user) {
    return (
      <>
        <StatusBar style="dark" />
        <AuthScreen
          onSuccess={async (u, t) => {
            setLoading(true);
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                const res = await apiRequest('/auth/me', {
                  headers: { Authorization: `Bearer ${t}` },
                });
                setWorkspaces(res.workspaces || []);
                setUser(res.user || u);
                setLoading(false);
                return;
              } catch {
                await new Promise((r) => setTimeout(r, 1500));
              }
            }
            setUser(u);
            setLoading(false);
          }}
        />
      </>
    );
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedChannel) {
        setSelectedChannel(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectedChannel]);

  if (selectedChannel) {
    return (
      <>
        <StatusBar style="dark" />
        <ChannelChatScreen
          workspace={selectedChannel.ws}
          channel={selectedChannel.ch}
          user={user}
          onBack={() => setSelectedChannel(null)}
        />
      </>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <WorkspaceScreen
        user={user}
        workspaces={workspaces}
        initialWorkspace={activeWs}
        onWorkspaceChange={setActiveWs}
        onWorkspacesChange={setWorkspaces}
        onSelectChannel={(ws, ch) => {
          setActiveWs(ws);
          setSelectedChannel({ ws, ch });
        }}
        onLogout={handleLogout}
      />
    </>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashLogo: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#4F46E5',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  splashTitle: { color: '#0F172A', fontSize: 24, fontWeight: '800' },
  splashSub: { color: '#64748B', fontSize: 13, marginTop: 4 },
  chatStub: { flex: 1, backgroundColor: '#F8FAFC' },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 4 },
  chatTitle: { color: '#0F172A', fontSize: 17, fontWeight: '800' },
  chatBody: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  chatHint: { color: '#64748B', fontSize: 14, fontWeight: '600' },
});
