import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Lightbulb, Sun, Moon, Zap, Power } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

interface BeamProps {
  brightness: number;
  on: boolean;
}

function LightBeam({ brightness, on }: BeamProps) {
  const intensity = on ? brightness / 100 : 0;
  const coneWidth = 40 + intensity * 180;
  const glowOpacity = 0.15 + intensity * 0.75;
  const coreOpacity = 0.3 + intensity * 0.7;
  const tint = on
    ? `rgba(255, ${Math.round(245 - intensity * 10)}, ${Math.round(220 - intensity * 30)}, ${glowOpacity})`
    : 'rgba(200,200,200,0.05)';

  return (
    <View style={styles.beamContainer}>
      <View
        style={[
          styles.beamGlow,
          {
            width: coneWidth + 80,
            height: 240,
            opacity: on ? glowOpacity * 0.5 : 0.03,
            backgroundColor: on ? '#FEF9C3' : '#9CA3AF',
          },
        ]}
      />
      <View
        style={[
          styles.beamCone,
          {
            borderTopWidth: 0,
            borderLeftWidth: coneWidth / 2,
            borderRightWidth: coneWidth / 2,
            borderBottomWidth: 200,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: tint,
            opacity: coreOpacity,
          },
        ]}
      />
      <View
        style={[
          styles.beamCore,
          {
            width: 20 + intensity * 60,
            opacity: on ? 0.4 + intensity * 0.6 : 0.05,
            backgroundColor: on ? '#FFFFFF' : '#D1D5DB',
          },
        ]}
      />
      <View style={styles.lampHead}>
        <View
          style={[
            styles.lampBulb,
            {
              backgroundColor: on
                ? `rgba(255, 250, 210, ${0.4 + intensity * 0.6})`
                : '#4B5563',
              shadowOpacity: on ? 0.3 + intensity * 0.7 : 0,
              shadowRadius: 6 + intensity * 24,
            },
          ]}
        >
          <Lightbulb size={28} color={on ? '#FBBF24' : '#9CA3AF'} />
        </View>
      </View>
      <View
        style={[
          styles.floorProjection,
          {
            width: coneWidth * 0.7,
            opacity: on ? 0.2 + intensity * 0.5 : 0.03,
            backgroundColor: on ? '#FEF9C3' : '#9CA3AF',
          },
        ]}
      />
    </View>
  );
}

interface DialProps {
  value: number;
  onValue: (v: number) => void;
  disabled?: boolean;
}

const DIAL_SIZE = 220;
const DIAL_STROKE = 16;

function BrightnessDial({ value, onValue, disabled }: DialProps) {
  const zones = Array.from({ length: 12 }, (_, i) => (i + 1) * (100 / 12));

  return (
    <View style={styles.dialWrapper}>
      <View style={[styles.dial, disabled && styles.dialDisabled]}>
        <View style={styles.dialBgRing} />
        {zones.map((zone, i) => {
          const active = value >= zone - 100 / 12;
          const angle = (i / 12) * 360 - 90;
          return (
            <View
              key={i}
              style={[
                styles.dialTick,
                {
                  transform: [{ rotate: `${angle}deg` }],
                  backgroundColor: active ? '#FBBF24' : '#E5E7EB',
                  opacity: active ? 1 : 0.4,
                },
              ]}
            />
          );
        })}
        <View style={styles.dialCenter}>
          <Text style={styles.dialValue}>{Math.round(value)}</Text>
          <Text style={styles.dialUnit}>%</Text>
        </View>
      </View>

      <View style={styles.dialControls}>
        <TouchableOpacity
          style={styles.dialBtn}
          onPress={() => onValue(Math.max(0, value - 5))}
          disabled={disabled}
        >
          <Text style={styles.dialBtnText}>-5</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dialBtn}
          onPress={() => onValue(Math.max(0, value - 1))}
          disabled={disabled}
        >
          <Text style={styles.dialBtnText}>-1</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dialBtn}
          onPress={() => onValue(Math.min(100, value + 1))}
          disabled={disabled}
        >
          <Text style={styles.dialBtnText}>+1</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dialBtn}
          onPress={() => onValue(Math.min(100, value + 5))}
          disabled={disabled}
        >
          <Text style={styles.dialBtnText}>+5</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function LightingScreen() {
  const { isConnected, sendCommand } = useWebSocketContext();
  const [brightness, setBrightness] = useState(0);
  const [on, setOn] = useState(false);

  const sendLight = useCallback(
    (b: number, isOn: boolean) => {
      if (!isConnected) return;
      sendCommand({
        cmd: 'light',
        brightness: isOn ? b : 0,
        colorTemperature: 5500,
        orientationX: 0,
        orientationY: 0,
      });
    },
    [isConnected, sendCommand]
  );

  const togglePower = () => {
    const next = !on;
    setOn(next);
    sendLight(brightness, next);
  };

  const updateBrightness = (v: number) => {
    setBrightness(v);
    if (!on && v > 0) setOn(true);
    sendLight(v, v > 0);
  };

  const setPreset = (v: number) => {
    setBrightness(v);
    setOn(v > 0);
    sendLight(v, v > 0);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient colors={['#1F2937', '#374151']} style={styles.header}>
        <Text style={styles.headerTitle}>Control de Iluminación</Text>
        <View style={styles.statusContainer}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isConnected ? '#10B981' : '#EF4444' },
            ]}
          />
          <Lightbulb size={26} color="white" />
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 30 }}
      >
        {!isConnected && (
          <View style={styles.noConnBanner}>
            <Text style={styles.noConnText}>
              Conecta la ESP32 en la pestaña Manual para enviar comandos
            </Text>
          </View>
        )}

        <View style={styles.beamCard}>
          <LightBeam brightness={brightness} on={on} />
        </View>

        <TouchableOpacity
          style={[
            styles.powerButton,
            { backgroundColor: on ? '#F59E0B' : '#374151' },
          ]}
          onPress={togglePower}
        >
          <Power size={24} color={on ? '#1F2937' : '#9CA3AF'} />
          <Text style={[styles.powerButtonText, { color: on ? '#1F2937' : '#9CA3AF' }]}>
            {on ? 'Encendida' : 'Apagada'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Intensidad del Haz</Text>
        <BrightnessDial
          value={brightness}
          onValue={updateBrightness}
          disabled={false}
        />

        <Text style={styles.sectionTitle}>Niveles Rápidos</Text>
        <View style={styles.presetsRow}>
          <TouchableOpacity style={styles.presetBtn} onPress={() => setPreset(0)}>
            <Moon size={20} color="#6B7280" />
            <Text style={styles.presetBtnText}>0%</Text>
            <Text style={styles.presetBtnLabel}>Apagado</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.presetBtn} onPress={() => setPreset(25)}>
            <Lightbulb size={20} color="#FBBF24" />
            <Text style={styles.presetBtnText}>25%</Text>
            <Text style={styles.presetBtnLabel}>Bajo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.presetBtn} onPress={() => setPreset(50)}>
            <Sun size={20} color="#F59E0B" />
            <Text style={styles.presetBtnText}>50%</Text>
            <Text style={styles.presetBtnLabel}>Medio</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.presetBtn} onPress={() => setPreset(100)}>
            <Zap size={20} color="#EF4444" />
            <Text style={styles.presetBtnText}>100%</Text>
            <Text style={styles.presetBtnLabel}>Máximo</Text>
          </TouchableOpacity>
        </View>

        {isConnected && (
          <View style={styles.protocolCard}>
            <Text style={styles.protocolTitle}>Último mensaje enviado</Text>
            <Text style={styles.protocolCode}>
              {JSON.stringify(
                {
                  cmd: 'light',
                  brightness: on ? brightness : 0,
                  colorTemperature: 5500,
                  orientationX: 0,
                  orientationY: 0,
                },
                null,
                2
              )}
            </Text>
          </View>
        )}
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
  statusContainer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  content: { flex: 1, padding: 20 },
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
    marginBottom: 20,
    marginTop: 10,
    textAlign: 'center',
  },
  beamCard: {
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    alignItems: 'center',
    overflow: 'hidden',
  },
  beamContainer: {
    width: 280,
    height: 280,
    alignItems: 'center',
    justifyContent: 'flex-start',
    position: 'relative',
  },
  beamGlow: {
    position: 'absolute',
    top: 20,
    borderRadius: 200,
    zIndex: 0,
  },
  beamCone: {
    position: 'absolute',
    top: 50,
    width: 0,
    height: 0,
    borderStyle: 'solid',
    zIndex: 1,
  },
  beamCore: {
    position: 'absolute',
    top: 55,
    height: 200,
    borderRadius: 40,
    zIndex: 2,
  },
  lampHead: {
    position: 'absolute',
    top: 10,
    zIndex: 3,
  },
  lampBulb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.15)',
    shadowColor: '#FBBF24',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
  floorProjection: {
    position: 'absolute',
    bottom: 0,
    height: 24,
    borderRadius: 100,
    zIndex: 1,
  },
  powerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 10,
    gap: 10,
  },
  powerButtonText: { fontSize: 18, fontWeight: 'bold' },
  dialWrapper: { alignItems: 'center', marginBottom: 20 },
  dial: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dialDisabled: { opacity: 0.5 },
  dialBgRing: {
    position: 'absolute',
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    borderWidth: DIAL_STROKE,
    borderColor: '#E5E7EB',
  },
  dialTick: {
    position: 'absolute',
    width: 8,
    height: DIAL_STROKE,
    borderRadius: 4,
    top: 0,
    left: DIAL_SIZE / 2 - 4,
    transformOrigin: '4px 110px',
  },
  dialCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialValue: { fontSize: 48, fontWeight: 'bold', color: '#1F2937' },
  dialUnit: { fontSize: 16, color: '#6B7280', marginTop: -4 },
  dialControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
    gap: 8,
  },
  dialBtn: {
    backgroundColor: '#E5E7EB',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  dialBtnText: { fontSize: 14, fontWeight: '600', color: '#374151' },
  presetsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  presetBtn: {
    flex: 1,
    backgroundColor: 'white',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  presetBtnText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
    marginTop: 8,
  },
  presetBtnLabel: { fontSize: 11, color: '#6B7280', marginTop: 2 },
  protocolCard: {
    backgroundColor: '#1F2937',
    borderRadius: 12,
    padding: 16,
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
});
