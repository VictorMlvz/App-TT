import React, { useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  Animated,
  ScrollView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Gamepad2, ArrowUp, RotateCw, MoveHorizontal } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

const JOYSTICK_SIZE = 130;
const KNOB_SIZE = 52;
const MAX_DISTANCE = (JOYSTICK_SIZE - KNOB_SIZE) / 2;

// ── Single Joystick ───────────────────────────────────────────────────────────

interface JoystickProps {
  title: string;
  icon: React.ReactNode;
  color: string;
  axis: 'x' | 'y' | 'both';
  onValue: (x: number, y: number) => void;
}

function Joystick({ title, icon, color, axis, onValue }: JoystickProps) {
  const pos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  // Raw pixel values tracked separately to avoid Animated read-back issues
  const current = useRef({ x: 0, y: 0 });
  const [displayX, setDisplayX] = useState(0);
  const [displayY, setDisplayY] = useState(0);
  const [active, setActive] = useState(false);

  const clamp = (dx: number, dy: number) => {
    let cx = axis === 'y' ? 0 : dx;
    let cy = axis === 'x' ? 0 : dy;
    const dist = Math.sqrt(cx * cx + cy * cy);
    if (dist > MAX_DISTANCE) {
      cx = (cx / dist) * MAX_DISTANCE;
      cy = (cy / dist) * MAX_DISTANCE;
    }
    return { cx, cy };
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        // Always reset offset accumulation — start fresh from center
        pos.setValue({ x: 0, y: 0 });
        setActive(true);
      },
      onPanResponderMove: (_, g) => {
        const { cx, cy } = clamp(g.dx, g.dy);
        current.current = { x: cx, y: cy };
        pos.setValue({ x: cx, y: cy });

        const nx = Math.round((cx / MAX_DISTANCE) * 100);
        const ny = Math.round((-cy / MAX_DISTANCE) * 100);
        setDisplayX(nx);
        setDisplayY(ny);
        onValue(nx, ny);
      },
      onPanResponderRelease: () => {
        current.current = { x: 0, y: 0 };
        Animated.spring(pos, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
          tension: 200,
          friction: 10,
        }).start();
        setDisplayX(0);
        setDisplayY(0);
        setActive(false);
        onValue(0, 0);
      },
      onPanResponderTerminate: () => {
        current.current = { x: 0, y: 0 };
        pos.setValue({ x: 0, y: 0 });
        setDisplayX(0);
        setDisplayY(0);
        setActive(false);
        onValue(0, 0);
      },
    })
  ).current;

  const displayValue =
    axis === 'y' ? displayY : axis === 'x' ? displayX : `${displayX},${displayY}`;

  return (
    <View style={styles.joystickWrapper}>
      <View style={styles.joystickHeader}>
        {icon}
        <Text style={styles.joystickTitle}>{title}</Text>
      </View>

      <View style={[styles.joystickBase, active && styles.joystickBaseActive]}>
        {/* Grid lines */}
        <View style={styles.crossH} />
        <View style={styles.crossV} />

        <Animated.View
          style={[
            styles.knob,
            {
              backgroundColor: color,
              transform: [{ translateX: pos.x }, { translateY: pos.y }],
              shadowColor: color,
            },
          ]}
          {...panResponder.panHandlers}
        />
      </View>

      <View style={[styles.valueBadge, { borderColor: color }]}>
        <Text style={[styles.valueBadgeText, { color }]}>{displayValue}</Text>
        <Text style={styles.valueBadgeUnit}>%</Text>
      </View>
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function JoystickControlScreen() {
  const { isConnected, sendCommand: send } = useWebSocketContext();

  const valRef = useRef({ height: 0, rotation: 0, x: 0 });

  const dispatch = useCallback(() => {
    if (!isConnected) return;
    send({
      type: 'joystick',
      height: valRef.current.height,
      rotation: valRef.current.rotation,
      x: valRef.current.x,
    });
  }, [isConnected, send]);

  const [displayVals, setDisplayVals] = useState({ height: 0, rotation: 0, x: 0 });

  const onHeight = useCallback((_: number, y: number) => {
    valRef.current.height = y;
    setDisplayVals(v => ({ ...v, height: y }));
    dispatch();
  }, [dispatch]);

  const onRotation = useCallback((x: number) => {
    valRef.current.rotation = x;
    setDisplayVals(v => ({ ...v, rotation: x }));
    dispatch();
  }, [dispatch]);

  const onX = useCallback((x: number) => {
    valRef.current.x = x;
    setDisplayVals(v => ({ ...v, x }));
    dispatch();
  }, [dispatch]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient colors={['#1F2937', '#374151']} style={styles.header}>
        <Text style={styles.headerTitle}>Control por Joysticks</Text>
        <View style={styles.headerRight}>
          <View style={[styles.statusDot, { backgroundColor: isConnected ? '#10B981' : '#6B7280' }]} />
          <Gamepad2 size={26} color="white" />
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {!isConnected && (
          <View style={styles.noConnBanner}>
            <Text style={styles.noConnText}>
              Conecta la ESP32 en la pestana Manual para enviar comandos
            </Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>Efector Final</Text>

        <View style={styles.joysticksRow}>
          <Joystick
            title="Altura"
            icon={<ArrowUp size={18} color="#10B981" />}
            color="#10B981"
            axis="y"
            onValue={onHeight}
          />
          <Joystick
            title="Rotacion"
            icon={<RotateCw size={18} color="#2563EB" />}
            color="#2563EB"
            axis="x"
            onValue={(x) => onRotation(x)}
          />
          <Joystick
            title="Eje X"
            icon={<MoveHorizontal size={18} color="#F59E0B" />}
            color="#F59E0B"
            axis="x"
            onValue={(x) => onX(x)}
          />
        </View>

        {/* Status card */}
        <View style={styles.statusCard}>
          <Text style={styles.statusCardTitle}>Estado Actual</Text>
          <View style={styles.statusGrid}>
            <View style={styles.statusItem}>
              <Text style={styles.statusLabel}>Altura</Text>
              <Text style={[styles.statusValue, { color: '#10B981' }]}>
                {displayVals.height > 0 ? '+' : ''}{displayVals.height}%
              </Text>
            </View>
            <View style={styles.statusItem}>
              <Text style={styles.statusLabel}>Rotacion</Text>
              <Text style={[styles.statusValue, { color: '#2563EB' }]}>
                {displayVals.rotation > 0 ? '+' : ''}{displayVals.rotation}%
              </Text>
            </View>
            <View style={styles.statusItem}>
              <Text style={styles.statusLabel}>Pos. X</Text>
              <Text style={[styles.statusValue, { color: '#F59E0B' }]}>
                {displayVals.x > 0 ? '+' : ''}{displayVals.x}%
              </Text>
            </View>
          </View>
        </View>

        {/* Protocol note */}
        <View style={styles.protocolCard}>
          <Text style={styles.protocolTitle}>Protocolo WebSocket</Text>
          <Text style={styles.protocolCode}>
            {JSON.stringify(
              { type: 'joystick', height: displayVals.height, rotation: displayVals.rotation, x: displayVals.x },
              null,
              2
            )}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F4F6' },
  header: {
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: 'white' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  noConnBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
  },
  noConnText: { fontSize: 13, color: '#92400E', fontWeight: '500' },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 24,
    textAlign: 'center',
  },
  joysticksRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 30,
  },
  // Joystick
  joystickWrapper: { alignItems: 'center', flex: 1, marginHorizontal: 4 },
  joystickHeader: { alignItems: 'center', marginBottom: 12, gap: 4 },
  joystickTitle: { fontSize: 13, fontWeight: '600', color: '#1F2937', textAlign: 'center' },
  joystickBase: {
    width: JOYSTICK_SIZE,
    height: JOYSTICK_SIZE,
    borderRadius: JOYSTICK_SIZE / 2,
    backgroundColor: '#E5E7EB',
    borderWidth: 2,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  joystickBaseActive: {
    borderColor: '#9CA3AF',
    backgroundColor: '#D1D5DB',
  },
  crossH: {
    position: 'absolute',
    width: '100%',
    height: 1,
    backgroundColor: '#CBD5E1',
  },
  crossV: {
    position: 'absolute',
    width: 1,
    height: '100%',
    backgroundColor: '#CBD5E1',
  },
  knob: {
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.7)',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 6,
  },
  valueBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    backgroundColor: 'white',
  },
  valueBadgeText: { fontSize: 16, fontWeight: 'bold' },
  valueBadgeUnit: { fontSize: 11, color: '#9CA3AF', marginLeft: 2 },
  // Status card
  statusCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  statusCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 16,
    textAlign: 'center',
  },
  statusGrid: { flexDirection: 'row', justifyContent: 'space-around' },
  statusItem: { alignItems: 'center' },
  statusLabel: { fontSize: 12, color: '#6B7280', marginBottom: 4 },
  statusValue: { fontSize: 22, fontWeight: 'bold' },
  // Protocol card
  protocolCard: {
    backgroundColor: '#1F2937',
    borderRadius: 12,
    padding: 16,
  },
  protocolTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9CA3AF',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  protocolCode: {
    fontFamily: 'Courier New',
    fontSize: 12,
    color: '#34D399',
    lineHeight: 18,
  },
});
