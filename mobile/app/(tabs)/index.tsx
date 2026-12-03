import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, GestureResponderEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Play, Pause, Square, RotateCw, Wifi, WifiOff, Lightbulb } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

interface JointState {
  name: string;
  angle: number;
  min: number;
  max: number;
}

export default function ManualControl() {
  const [isRunning, setIsRunning] = useState(false);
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
    { name: 'Base', angle: 0, min: -180, max: 180 },
    { name: 'Hombro', angle: 45, min: -90, max: 90 },
    { name: 'Codo', angle: -30, min: -135, max: 135 },
    { name: 'Muñeca 1', angle: 0, min: -180, max: 180 },
    { name: 'Muñeca 2', angle: 0, min: -90, max: 90 },
  ]);

  const sliderWidths = useRef<Record<number, number>>({});

  const setJointAngle = (index: number, angle: number) => {
    setJoints(prev => {
      const joint = prev[index];
      if (!joint) return prev;

      const boundedAngle = Math.max(joint.min, Math.min(joint.max, angle));
      const nextAngle = Math.round(boundedAngle * 10) / 10;

      if (nextAngle === joint.angle) return prev;

      const updated = prev.map((item, i) =>
        i === index ? { ...item, angle: nextAngle } : item
      );
      send({ cmd: 'move', joint: index, angle: nextAngle });
      return updated;
    });
  };

  const updateJointAngle = (index: number, delta: number) => {
    setJoints(prev => {
      const updated = prev.map((joint, i) => {
        if (i !== index) return joint;
        return { ...joint, angle: Math.max(joint.min, Math.min(joint.max, joint.angle + delta)) };
      });
      send({ cmd: 'move', joint: index, angle: updated[index].angle });
      return updated;
    });
  };

  const updateJointFromTouch = (index: number, event: GestureResponderEvent) => {
    const width = sliderWidths.current[index];
    const locationX = event.nativeEvent.locationX;

    if (!width || !Number.isFinite(locationX)) return;

    setJoints(prev => {
      const joint = prev[index];
      if (!joint) return prev;

      const percentage = Math.max(0, Math.min(1, locationX / width));
      const angle = joint.min + percentage * (joint.max - joint.min);
      const nextAngle = Math.round(angle * 10) / 10;

      if (nextAngle === joint.angle) return prev;

      const updated = prev.map((item, i) =>
        i === index ? { ...item, angle: nextAngle } : item
      );
      send({ cmd: 'move', joint: index, angle: nextAngle });
      return updated;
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

  const handleEmergencyStop = () => {
    send({ cmd: 'emergency_stop' });
    setIsRunning(false);
  };

  const connectionButtonColor = () => {
    if (isConnected) return '#EF4444';
    if (isConnecting) return '#F59E0B';
    return '#10B981';
  };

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

        {/* ── Control Buttons ── */}
        <View style={styles.controlButtons}>
          <TouchableOpacity
            style={[styles.controlButton, { backgroundColor: isRunning ? '#EF4444' : '#10B981' }]}
            onPress={() => setIsRunning(r => !r)}
          >
            {isRunning ? <Pause size={20} color="white" /> : <Play size={20} color="white" />}
            <Text style={styles.controlButtonText}>{isRunning ? 'Pausar' : 'Iniciar'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.controlButton, { backgroundColor: '#F59E0B' }]}
            onPress={() => send({ cmd: 'stop' })}>
            <Square size={20} color="white" />
            <Text style={styles.controlButtonText}>Parar</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.controlButton, { backgroundColor: '#6366F1' }]}
            onPress={() => send({ cmd: 'reset' })}>
            <RotateCw size={20} color="white" />
            <Text style={styles.controlButtonText}>Reset</Text>
          </TouchableOpacity>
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

        {/* ── WebSocket Protocol Preview ── */}
        {isConnected && (
          <View style={styles.protocolCard}>
            <Text style={styles.protocolTitle}>Ultimo mensaje enviado</Text>
            <Text style={styles.protocolCode}>
              {JSON.stringify({ cmd: 'move', joint: 0, angle: joints[0].angle }, null, 2)}
            </Text>
          </View>
        )}

        {/* ── Emergency Stop ── */}
        <TouchableOpacity style={styles.emergencyStop} onPress={handleEmergencyStop}>
          <Text style={styles.emergencyText}>PARADA DE EMERGENCIA</Text>
        </TouchableOpacity>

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
  // Control buttons
  controlButtons: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 },
  controlButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 12,
    marginHorizontal: 5,
  },
  controlButtonText: { color: 'white', fontWeight: '600', marginLeft: 8 },
  // Joints
  sectionTitle: { fontSize: 20, fontWeight: 'bold', color: '#1F2937', marginBottom: 20 },
  jointsContainer: { marginBottom: 24 },
  jointCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  jointHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  jointName: { fontSize: 18, fontWeight: '600', color: '#1F2937' },
  jointValue: { fontSize: 18, fontWeight: 'bold', color: '#2563EB' },
  jointControls: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  jointButton: {
    backgroundColor: '#E5E7EB',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginHorizontal: 2,
  },
  jointButtonText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  jointSliderContainer: { flex: 1, marginHorizontal: 15 },
  jointSlider: {
    height: 28,
    backgroundColor: 'transparent',
    borderRadius: 14,
    justifyContent: 'center',
  },
  jointSliderFill: {
    height: 6,
    backgroundColor: '#2563EB',
    borderRadius: 3,
    position: 'absolute',
    left: 0,
    top: 11,
  },
  jointSliderThumb: {
    width: 20,
    height: 20,
    backgroundColor: '#2563EB',
    borderRadius: 10,
    position: 'absolute',
    top: 4,
    marginLeft: -10,
    borderWidth: 2,
    borderColor: 'white',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
    elevation: 3,
  },
  jointLimits: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  limitText: { fontSize: 12, color: '#6B7280' },
  // Protocol preview
  protocolCard: {
    backgroundColor: '#1F2937',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  protocolTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#9CA3AF',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  protocolCode: {
    fontFamily: 'Courier New',
    fontSize: 12,
    color: '#34D399',
    lineHeight: 18,
  },
  // Emergency
  emergencyStop: {
    backgroundColor: '#DC2626',
    paddingVertical: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  emergencyText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
});
