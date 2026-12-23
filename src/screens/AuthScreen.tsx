import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Mail, Lock, User as UserIcon, ArrowRight, ShieldCheck } from 'lucide-react-native';
import { apiRequest, storage, TOKEN_KEY, REFRESH_KEY } from '../api';

interface AuthScreenProps {
  onSuccess: (user: any, token: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const saveTokensAndFinish = async (res: any) => {
    const accessToken = res.accessToken || res.access_token;
    const refreshToken = res.refreshToken || res.refresh_token;
    if (accessToken) {
      await storage.setItem(TOKEN_KEY, accessToken);
    }
    if (refreshToken) {
      await storage.setItem(REFRESH_KEY, refreshToken);
    }
    onSuccess(res.user, accessToken);
  };

  const handleSubmit = async () => {
    setError('');
    setInfo('');
    if (!email.trim() || !password.trim() || (mode === 'register' && !fullName.trim())) {
      setError('Please fill in all required fields.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        await saveTokensAndFinish(res);
      } else {
        const res = await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fullName.trim(),
            email: email.trim(),
            password,
          }),
        });
        if (res.verification_required) {
          setOtpStep(true);
          setInfo('We sent a 6-digit verification code to your email.');
        } else {
          await saveTokensAndFinish(res);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/verify-email-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), otp: otpCode.trim() }),
      });
      await saveTokensAndFinish(res);
    } catch (err: any) {
      setError(err.message || 'Invalid or expired OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setInfo('');
    try {
      await apiRequest('/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setInfo('A new verification code has been sent.');
    } catch (err: any) {
      setError(err.message || 'Could not resend code');
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Next-Gen Team Workspace</Text>
            </View>
            <Text style={styles.title}>FlutterFlirt Connect</Text>
            <Text style={styles.subtitle}>
              {otpStep
                ? 'Verify your email to continue'
                : mode === 'login'
                ? 'Sign in to access your organization channels'
                : 'Create your workspace account'}
            </Text>
          </View>

          {!otpStep && (
            <View style={styles.tabs}>
              <TouchableOpacity
                style={[styles.tab, mode === 'login' && styles.tabActive]}
                onPress={() => {
                  setMode('login');
                  setError('');
                }}
              >
                <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
                  Sign In
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tab, mode === 'register' && styles.tabActive]}
                onPress={() => {
                  setMode('register');
                  setError('');
                }}
              >
                <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
                  Create Account
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {!!error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
          {!!info && (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{info}</Text>
            </View>
          )}

          {otpStep ? (
            <View style={styles.form}>
              <Text style={styles.label}>6-DIGIT VERIFICATION CODE</Text>
              <View style={styles.inputWrap}>
                <ShieldCheck size={18} color="#94A3B8" />
                <TextInput
                  style={styles.input}
                  value={otpCode}
                  onChangeText={setOtpCode}
                  placeholder="Enter 6-digit code"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleVerifyOtp}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Verify & Continue</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={handleResendOtp} style={styles.linkBtn}>
                <Text style={styles.linkText}>Resend code</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              {mode === 'register' && (
                <View style={styles.field}>
                  <Text style={styles.label}>FULL NAME</Text>
                  <View style={styles.inputWrap}>
                    <UserIcon size={18} color="#94A3B8" />
                    <TextInput
                      style={styles.input}
                      value={fullName}
                      onChangeText={setFullName}
                      placeholder="Pranjal Soni"
                      placeholderTextColor="#64748B"
                      autoCapitalize="words"
                    />
                  </View>
                </View>
              )}

              <View style={styles.field}>
                <Text style={styles.label}>WORK EMAIL</Text>
                <View style={styles.inputWrap}>
                  <Mail size={18} color="#94A3B8" />
                  <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@company.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>PASSWORD</Text>
                <View style={styles.inputWrap}>
                  <Lock size={18} color="#94A3B8" />
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                  />
                </View>
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSubmit}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnContent}>
                    <Text style={styles.primaryBtnText}>
                      {mode === 'login' ? 'Sign In to Workspace' : 'Create Account'}
                    </Text>
                    <ArrowRight size={18} color="#FFFFFF" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#EEF2FF',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 28 : 0,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 16 : 28,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#E0E7FF',
    overflow: 'hidden',
    shadowColor: '#4F46E5',
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  header: {
    padding: 24,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 12,
  },
  badgeText: { color: '#475569', fontSize: 11, fontWeight: '700' },
  title: { color: '#0F172A', fontSize: 24, fontWeight: '800', marginBottom: 4 },
  subtitle: { color: '#64748B', fontSize: 13 },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    padding: 4,
    borderRadius: 24,
    backgroundColor: '#F1F5F9',
  },
  tab: { flex: 1, paddingVertical: 11, borderRadius: 20, alignItems: 'center' },
  tabActive: { backgroundColor: '#4F46E5' },
  tabText: { color: '#64748B', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF' },
  errorBox: {
    margin: 16,
    marginBottom: 0,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: { color: '#DC2626', fontSize: 12, fontWeight: '600' },
  infoBox: {
    margin: 16,
    marginBottom: 0,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  infoText: { color: '#059669', fontSize: 12, fontWeight: '600' },
  form: { padding: 20, gap: 14 },
  field: { gap: 6 },
  label: { color: '#475569', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
  },
  input: { flex: 1, color: '#0F172A', fontSize: 14 },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: '#4F46E5',
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnContent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  linkBtn: { alignItems: 'center', paddingVertical: 8 },
  linkText: { color: '#4F46E5', fontSize: 13, fontWeight: '600' },
});
