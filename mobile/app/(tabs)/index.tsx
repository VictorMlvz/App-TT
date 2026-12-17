import React, { useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, GestureResponderEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Wifi, WifiOff, Lightbulb } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

interface JointState {
  name: string;
  angle: number;
  min: number;
  max: number;
}

export default function ManualControl() {
  const [lampAddress, setLampAddress] = useState('');

  const {
    isConnected,
    isConnecting,
    sendCommand: send,
    connect,
    disconnect,
    setServerAddress,
    error,
  } = useWebSocketContext();

  const [joints, setJoints] = useState<JointState[]>([
    { name: 'Base', angle: 0, min: -150, max: 150 },
    { name: 'Hombro', angle: 0, min: -90, max: 90 },
    { name: 'Codo', angle: 0, min: -90, max: 90 },
    { name: 'Muñeca', angle: 0, min: -90, max: 90 },
    { name: 'Gripper', angle: 0, min: 0, max: 100 },
  ]);

  const sliderWidths = useRef<Record<number, number>>({});
  const isManualScreenFocused = useRef(false);
  const latestJointAngles = useRef<number[]>([0, 0, 0, 0, 0]);
  const dirtyJoints = useRef<Set<number>>(new Set());
  const lastSentAngles = useRef<number[]>([NaN, NaN, NaN, NaN, NaN]);

  const updateJointAngle = (index: number, delta: number) => {
    setJoints(prev => prev.map((joint, i) => {
      if (i !== index) return joint;
      const nextAngle = Math.round(Math.max(joint.min, Math.min(joint.max, joint.angle + delta)) * 10) / 10;
      latestJointAngles.current[index] = nextAngle;
      dirtyJoints.current.add(index);
      return { ...joint, angle: nextAngle };
    }));
  };

  const updateJointFromTouch = (index: number, event: GestureResponderEvent) => {
    const width = sliderWidths.current[index];
    const locationX = event.nativeEvent.locationX;
    if (!width || !Number.isFinite(locationX)) return;

    setJoints(prev => {
      const joint = prev[index];
      if (!joint) return prev;

      const percentage = Math.max(0, Math.min(1, locationX / width));
      const nextAngle = Math.round((joint.min + percentage * (joint.max - joint.min)) * 10) / 10;
      if (nextAngle === joint.angle) return prev;

      latestJointAngles.current[index] = nextAngle;
      dirtyJoints.current.add(index);
      return prev.map((item, i) => i === index ? { ...item, angle: nextAngle } : item);
    });
  };

  const handleConnectPress = () => {
    if (isConnected || isConnecting) {
      disconnect();
      setServerAddress('');
      return;
    }

    const addressValue = lampAddress.trim();
    if (!addressValue) return;

    const address = addressValue.startsWith('ws://') || addressValue.startsWith('wss://')
      ? addressValue
      : `ws://${addressValue}:8765`;

    setServerAddress(address);
    connect(address);
  };

  const connectionButtonColor = () => {
    if (isConnected) return '#EF4444';
    if (isConnecting) return '#F59E0B';
    return '#10B981';
  };

  // Restart references on focus
  useFocusEffect(
    React.useCallback(() => {
      isManualScreenFocused.current = true;
      latestJointAngles.current = [0, 0, 0, 0, 0];
      dirtyJoints.current.clear();
      lastSentAngles.current = [NaN, NaN, NaN, NaN, NaN];
      setJoints(prev => prev.map(joint => ({ ...joint, angle: 0 })));

      return () => {
        isManualScreenFocused.current = false;
        latestJointAngles.current = [0, 0, 0, 0, 0];
        dirtyJoints.current.clear();
        lastSentAngles.current = [NaN, NaN, NaN, NaN, NaN];
        setJoints(prev => prev.map(joint => ({ ...joint, angle: 0 })));
      };
    }, [])
  );

  useEffect(() => {
    if (!isConnected) return;

    const interval = setInterval(() => {
      if (!isManualScreenFocused.current) return;

      dirtyJoints.current.forEach(index => {
        const angle = latestJointAngles.current[index];
        if (!Number.isFinite(angle) || lastSentAngles.current[index] === angle) return;

        if (send({ cmd: 'move', joint: index, angle })) {
          lastSentAngles.current[index] = angle;
          dirtyJoints.current.delete(index);
        }
      });
    }, 33);

    const statusInterval = setInterval(() => {
      send({ cmd: 'ping' });
    }, 500);

    return () => {
      clearInterval(interval);
      clearInterval(statusInterval);
    };
  }, [isConnected, send]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient colors={['#1F2937', '#374151']} style={styles.header}>
        <Text style={styles.headerTitle}>Control Manual</Text>
        <View style={styles.statusContainer}>
          <View style={[styles.statusDot, {
            backgroundColor:
              isConnected ? '#10B981' :
                isConnecting ? '#F59E0B' : '#EF4444',
          }]} />
          <Text style={styles.statusText}>
            {isConnected ? 'Conectado' : isConnecting ? 'Conectando...' : 'Desconectado'}
          </Text>
        </View>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>

        {/* ── Connection Card ── */}
        <View style={[styles.connectionCard, isConnected && styles.connectionCardActive]}>
          <View style={styles.connectionHeader}>
            {isConnected
              ? <Wifi size={24} color="#10B981" />
              : <WifiOff size={24} color="#EF4444" />}
            <Text style={styles.connectionTitle}>Conectar a Lámpara Inteligente</Text>
          </View>

          <View style={styles.connectionContent}>
            <View style={styles.statusBadge}>
              <View style={[styles.statusIndicator, {
                backgroundColor:
                  isConnected ? '#10B981' :
                    isConnecting ? '#F59E0B' : '#EF4444',
              }]} />
              <Text style={styles.statusBadgeText}>
                {isConnected ? 'Conectado' : isConnecting ? 'Conectando...' : 'Desconectado'}
              </Text>
            </View>

            <TextInput
              style={[styles.addressInput, isConnected && styles.addressInputDisabled]}
              placeholder="IP de la ESP32 — ej: 192.168.1.100"
              placeholderTextColor="#9CA3AF"
              value={lampAddress}
              onChangeText={setLampAddress}
              editable={!isConnected && !isConnecting}
              keyboardType="decimal-pad"
              autoCorrect={false}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={[styles.connectionButton, { backgroundColor: connectionButtonColor() }]}
              onPress={handleConnectPress}
            >
              {isConnected ? (
                <>
                  <WifiOff size={18} color="white" />
                  <Text style={styles.connectionButtonText}>Desconectar</Text>
                </>
              ) : isConnecting ? (
                <Text style={styles.connectionButtonText}>Conectando...</Text>
              ) : (
                <>
                  <Wifi size={18} color="white" />
                  <Text style={styles.connectionButtonText}>Conectar</Text>
                </>
              )}
            </TouchableOpacity>

            {error && (
              <View style={styles.errorInfo}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {isConnected && (
              <View style={styles.connectedInfo}>
                <Lightbulb size={16} color="#10B981" />
                <Text style={styles.connectedText}>
                  ws://{lampAddress}:8765 — listo para recibir comandos
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* ── Joint Controls ── */}
        <View style={styles.jointsContainer}>
          <Text style={styles.sectionTitle}>Control de Articulaciones</Text>

          {joints.map((joint, index) => (
            <View key={joint.name} style={styles.jointCard}>
              <View style={styles.jointHeader}>
                <Text style={styles.jointName}>{joint.name}</Text>
                <Text style={styles.jointValue}>{joint.angle.toFixed(1)}°</Text>
              </View>

              <View style={styles.jointControls}>
                <TouchableOpacity style={styles.jointButton} onPress={() => updateJointAngle(index, -10)}>
                  <Text style={styles.jointButtonText}>-10°</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.jointButton} onPress={() => updateJointAngle(index, -5)}>
                  <Text style={styles.jointButtonText}>-5°</Text>
                </TouchableOpacity>

                <View style={styles.jointSliderContainer}>
                  <View
                    style={styles.jointSlider}
                    onLayout={(event) => {
                      sliderWidths.current[index] = event.nativeEvent.layout.width;
                    }}
                    onStartShouldSetResponder={() => true}
                    onMoveShouldSetResponder={() => true}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={(event) => updateJointFromTouch(index, event)}
                    onResponderMove={(event) => updateJointFromTouch(index, event)}
                    hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  >
                    <View
                      style={[
                        styles.jointSliderFill,
                        { width: `${((joint.angle - joint.min) / (joint.max - joint.min)) * 100}%` },
                      ]}
                    />
                    <View
                      style={[
                        styles.jointSliderThumb,
                        { left: `${((joint.angle - joint.min) / (joint.max - joint.min)) * 100}%` },
                      ]}
                    />
                  </View>
                </View>

                <TouchableOpacity style={styles.jointButton} onPress={() => updateJointAngle(index, 5)}>
                  <Text style={styles.jointButtonText}>+5°</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.jointButton} onPress={() => updateJointAngle(index, 10)}>
                  <Text style={styles.jointButtonText}>+10°</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.jointLimits}>
                <Text style={styles.limitText}>{joint.min}°</Text>
                <Text style={styles.limitText}>{joint.max}°</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
}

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
  statusContainer: { flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  statusText: { color: 'white', fontSize: 14 },
  content: { flex: 1, padding: 20 },
  // Connection card
  connectionCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    borderLeftWidth: 4,
    borderLeftColor: '#2563EB',
  },
  connectionCardActive: { borderLeftColor: '#10B981' },
  connectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  connectionTitle: { fontSize: 16, fontWeight: '700', color: '#1F2937', marginLeft: 12 },
  connectionContent: { gap: 12 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusIndicator: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusBadgeText: { fontSize: 12, fontWeight: '600', color: '#4B5563' },
  addressInput: {
    borderWidth: 2,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
    color: '#1F2937',
    fontFamily: 'Courier New',
  },
  addressInputDisabled: { backgroundColor: '#F9FAFB', color: '#9CA3AF' },
  connectionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
  },
  connectionButtonText: { color: 'white', fontWeight: '600', marginLeft: 8 },
  errorInfo: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  errorText: { fontSize: 12, color: '#EF4444', fontWeight: '500' },
  connectedInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    gap: 8,
  },
  connectedText: { fontSize: 12, fontWeight: '500', color: '#10B981', flex: 1 },
  // Joints control
  jointsContainer: { marginTop: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#1F2937', marginBottom: 16 },
  jointCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  jointHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  jointName: { fontSize: 16, fontWeight: '500', color: '#1F2937' },
  jointValue: { fontSize: 16, fontWeight: '500', color: '#4B5563' },
  jointControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  jointButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jointButtonText: { fontSize: 14, fontWeight: '600', color: '#2563EB' },
  jointSliderContainer: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
    marginHorizontal: 8,
  },
  jointSlider: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: 'transparent',
  },
  jointSliderFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#2563EB',
  },
  jointSliderThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'white',
    borderWidth: 2,
    borderColor: '#2563EB',
    top: 50,
    marginTop: -8,
  },
  jointLimits: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  limitText: { fontSize: 12, fontWeight: '500', color: '#4B5563' },
});
