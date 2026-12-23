import { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, ViewStyle } from 'react-native';

interface SkeletonBoxProps {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export function SkeletonBox({ width = '100%', height, borderRadius = 8, style }: SkeletonBoxProps) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: '#E2E8F0',
          opacity,
        },
        style,
      ]}
    />
  );
}

export function WorkspaceSkeleton() {
  return (
    <View style={styles.container}>
      <SkeletonBox height={44} borderRadius={12} style={{ marginBottom: 14 }} />
      <View style={styles.row}>
        <SkeletonBox width="48%" height={46} borderRadius={12} />
        <SkeletonBox width="48%" height={46} borderRadius={12} />
      </View>
      <SkeletonBox width={90} height={12} borderRadius={6} style={{ marginTop: 18, marginBottom: 10 }} />
      <View style={styles.card}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={styles.listRow}>
            <SkeletonBox width={26} height={26} borderRadius={7} />
            <SkeletonBox width="55%" height={14} borderRadius={6} />
          </View>
        ))}
      </View>
      <SkeletonBox width={120} height={12} borderRadius={6} style={{ marginTop: 18, marginBottom: 10 }} />
      <View style={styles.card}>
        {[1, 2].map((i) => (
          <View key={i} style={styles.listRow}>
            <SkeletonBox width={28} height={28} borderRadius={8} />
            <SkeletonBox width="45%" height={14} borderRadius={6} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function ChatSkeleton() {
  return (
    <View style={styles.chatContainer}>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <View key={i} style={styles.msgRow}>
          <SkeletonBox width={36} height={36} borderRadius={10} />
          <View style={{ flex: 1, gap: 6 }}>
            <SkeletonBox width={i % 2 === 0 ? '35%' : '45%'} height={12} borderRadius={6} />
            <SkeletonBox width={i % 2 === 0 ? '85%' : '65%'} height={14} borderRadius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#F8FAFC' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 14,
  },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chatContainer: { flex: 1, padding: 16, gap: 18, backgroundColor: '#FFFFFF' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
});
