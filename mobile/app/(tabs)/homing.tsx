import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Home, Play, CircleCheck as CheckCircle, TriangleAlert as AlertTriangle, RefreshCw } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

type HomingProcessState = 'idle' | 'sending' | 'completed' | 'error';

const SERVOMOTORS = ['Base', 'Hombro', 'Codo', 'Muñeca', 'Gripper'];

export default function HomingScreen() {
  const {
    isConnected,
    isConnecting,
    sendCommand,
    lastMessage,
    lastMessageSequence,
  } = useWebSocketContext();

  const [processState, setProcessState] = useState<HomingProcessState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const operationStartSequence = useRef<number>(0);

  const startHoming = () => {
    setErrorMessage(null);

    if (!isConnected) {
      setProcessState('error');
      setErrorMessage(
        isConnecting
          ? 'Conectando con el backend. Estado del hardware desconocido.'
          : 'Sin comunicación con el backend. Estado del hardware desconocido.'
      );
      return;
    }

    operationStartSequence.current = lastMessageSequence;
    setProcessState('sending');

    const sent = sendCommand({ cmd: 'homing' });
    if (!sent) {
      setProcessState('error');
      setErrorMessage('No se pudo enviar el comando. Estado del hardware desconocido.');
    }
  };

  const resetHoming = () => {
    operationStartSequence.current = lastMessageSequence;
    setProcessState('idle');
    setErrorMessage(null);
  };

  useEffect(() => {
    if (processState !== 'sending') return;

    // Ignora cualquier payload recibido antes de iniciar esta operación.
    if (lastMessageSequence <= operationStartSequence.current) return;

    if (lastMessage?.status === 'error') {
      setProcessState('error');
      setErrorMessage(
        lastMessage.message || lastMessage.msg || 'El backend informó un error durante el homing.'
      );
      return;
    }

    if (
      lastMessage?.status === 'ok' &&
      lastMessage?.cmd === 'homing' &&
      lastMessage?.esp_response?.status === 'error'
    ) {
      setProcessState('error');
      setErrorMessage(
        lastMessage.esp_response.msg || 'El ESP32 informó un error durante el homing.'
      );
      return;
    }

    if (
      lastMessage?.status === 'ok' &&
      lastMessage?.cmd === 'homing' &&
      lastMessage?.esp_response?.status === 'homing_complete'
    ) {
      setProcessState('completed');
      setErrorMessage(null);
    }
  }, [lastMessage, lastMessageSequence, processState]);

  useEffect(() => {
    if (processState === 'sending' && !isConnected) {
      setProcessState('error');
      setErrorMessage('Se perdió la comunicación con el backend. Estado del hardware desconocido.');
    }
  }, [isConnected, processState]);

  const getProcessIcon = () => {
    if (processState === 'completed') {
      return <CheckCircle size={20} color="#10B981" />;
    }
    if (processState === 'error') {
      return <AlertTriangle size={20} color="#EF4444" />;
    }
    return <View style={styles.pendingDot} />;
  };

  const getProcessText = () => {
    switch (processState) {
      case 'sending':
        return 'Enviando instrucción al sistema...';
      case 'completed':
        return 'Homing completado por el hardware';
      case 'error':
        return 'Error de comunicación o ejecución';
      default:
        return 'Esperando iniciar homing';
    }
  };

  const getProcessColor = () => {
    if (processState === 'completed') return '#10B981';
    if (processState === 'error') return '#EF4444';
    if (processState === 'sending') return '#F59E0B';
    return '#E5E7EB';
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient
        colors={['#1F2937', '#374151']}
        style={styles.header}
      >
        <Text style={styles.headerTitle}>Homing del Sistema</Text>
        <Home size={28} color="white" />
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.infoCard}>
          <AlertTriangle size={24} color="#F59E0B" />
          <View style={styles.infoText}>
            <Text style={styles.infoTitle}>Proceso de Homing</Text>
            <Text style={styles.infoDescription}>
              La instrucción se envía al backend y al ESP32. El estado se actualiza
              únicamente mediante la confirmación real del hardware.
            </Text>
          </View>
        </View>

        <View style={styles.controlSection}>
          <TouchableOpacity
            style={[
              styles.homingButton,
              { backgroundColor: processState === 'sending' ? '#6B7280' : '#2563EB' }
            ]}
            onPress={startHoming}
            disabled={processState === 'sending'}
          >
            <Play size={24} color="white" />
            <Text style={styles.homingButtonText}>
              {processState === 'sending' ? 'Enviando Homing...' : 'Iniciar Homing'}
            </Text>
          </TouchableOpacity>

          {processState !== 'sending' && (
            <TouchableOpacity
              style={styles.resetButton}
              onPress={resetHoming}
            >
              <RefreshCw size={20} color="#6B7280" />
              <Text style={styles.resetButtonText}>Reiniciar</Text>
            </TouchableOpacity>
          )}
        </View>

        {errorMessage && (
          <View style={styles.errorCard}>
            <AlertTriangle size={20} color="#EF4444" />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>Servomotores</Text>

        {SERVOMOTORS.map((name) => (
          <View key={name} style={styles.jointCard}>
            <View style={styles.jointHeader}>
              <View style={styles.jointInfo}>
                <Text style={styles.jointName}>{name}</Text>
                <Text style={styles.jointStatus}>
                  {processState === 'completed'
                    ? 'Confirmación global recibida'
                    : processState === 'sending'
                      ? 'Esperando confirmación global'
                      : processState === 'error'
                        ? 'Estado desconocido'
                        : 'Esperando'}
                </Text>
              </View>
              {processState === 'completed'
                ? <CheckCircle size={20} color="#10B981" />
                : processState === 'error'
                  ? <AlertTriangle size={20} color="#EF4444" />
                  : <View style={styles.pendingDot} />}
            </View>
          </View>
        ))}

        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>Estado del Sistema</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Comunicación:</Text>
            <Text style={[styles.summaryValue, { color: isConnected ? '#10B981' : '#EF4444' }]}>
              {isConnected ? 'Conectada' : 'Desconectada'}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Homing:</Text>
            <Text style={[styles.summaryValue, { color: getProcessColor() }]}>
              {getProcessText()}
            </Text>
          </View>

          {getProcessIcon()}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  header: {
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  infoCard: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    marginBottom: 24,
  },
  infoText: {
    flex: 1,
    marginLeft: 12,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#92400E',
    marginBottom: 4,
  },
  infoDescription: {
    fontSize: 14,
    color: '#B45309',
    lineHeight: 20,
  },
  controlSection: {
    marginBottom: 30,
  },
  homingButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  homingButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    marginLeft: 12,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  resetButtonText: {
    color: '#6B7280',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 20,
  },
  jointCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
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
    marginBottom: 12,
  },
  jointInfo: {
    flex: 1,
  },
  jointName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 2,
  },
  jointStatus: {
    fontSize: 14,
    color: '#6B7280',
  },
  pendingDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },
  summaryCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginTop: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  summaryLabel: {
    fontSize: 14,
    color: '#6B7280',
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  errorCard: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    marginLeft: 8,
  },
});