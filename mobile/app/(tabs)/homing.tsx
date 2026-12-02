import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Home, Play, CircleCheck as CheckCircle, TriangleAlert as AlertTriangle, RefreshCw } from 'lucide-react-native';

interface HomingStatus {
  joint: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  progress: number;
}

export default function HomingScreen() {
  const [isHoming, setIsHoming] = useState(false);
  const [homingStatus, setHomingStatus] = useState<HomingStatus[]>([
    { joint: 'Base', status: 'pending', progress: 0 },
    { joint: 'Hombro', status: 'pending', progress: 0 },
    { joint: 'Codo', status: 'pending', progress: 0 },
    { joint: 'Muñeca 1', status: 'pending', progress: 0 },
    { joint: 'Muñeca 2', status: 'pending', progress: 0 },
    { joint: 'Gripper', status: 'pending', progress: 0 },
  ]);

  const startHoming = async () => {
    setIsHoming(true);

    // Simular proceso de homing secuencial
    for (let i = 0; i < homingStatus.length; i++) {
      // Marcar como ejecutándose
      setHomingStatus(prev => prev.map((item, index) =>
        index === i ? { ...item, status: 'running', progress: 0 } : item
      ));

      // Simular progreso
      for (let progress = 0; progress <= 100; progress += 20) {
        await new Promise(resolve => setTimeout(resolve, 200));
        setHomingStatus(prev => prev.map((item, index) =>
          index === i ? { ...item, progress } : item
        ));
      }

      // Marcar como completado
      setHomingStatus(prev => prev.map((item, index) =>
        index === i ? { ...item, status: 'completed', progress: 100 } : item
      ));
    }

    setIsHoming(false);
  };

  const resetHoming = () => {
    setHomingStatus(prev => prev.map(item => ({
      ...item,
      status: 'pending',
      progress: 0
    })));
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle size={20} color="#10B981" />;
      case 'running':
        return <RefreshCw size={20} color="#F59E0B" />;
      case 'error':
        return <AlertTriangle size={20} color="#EF4444" />;
      default:
        return <View style={styles.pendingDot} />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return '#10B981';
      case 'running':
        return '#F59E0B';
      case 'error':
        return '#EF4444';
      default:
        return '#E5E7EB';
    }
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
            <Text style={styles.infoTitle}>Proceso de Calibración</Text>
            <Text style={styles.infoDescription}>
              El homing calibra cada articulación a su posición de referencia.
              Este proceso es necesario después de encender el sistema.
            </Text>
          </View>
        </View>

        <View style={styles.controlSection}>
          <TouchableOpacity
            style={[
              styles.homingButton,
              { backgroundColor: isHoming ? '#6B7280' : '#2563EB' }
            ]}
            onPress={startHoming}
            disabled={isHoming}
          >
            <Play size={24} color="white" />
            <Text style={styles.homingButtonText}>
              {isHoming ? 'Ejecutando Homing...' : 'Iniciar Homing'}
            </Text>
          </TouchableOpacity>

          {!isHoming && (
            <TouchableOpacity
              style={styles.resetButton}
              onPress={resetHoming}
            >
              <RefreshCw size={20} color="#6B7280" />
              <Text style={styles.resetButtonText}>Reiniciar</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.sectionTitle}>Estado de las Articulaciones</Text>

        {homingStatus.map((item, index) => (
          <View key={item.joint} style={styles.jointCard}>
            <View style={styles.jointHeader}>
              <View style={styles.jointInfo}>
                <Text style={styles.jointName}>{item.joint}</Text>
                <Text style={styles.jointStatus}>
                  {item.status === 'pending' && 'Esperando'}
                  {item.status === 'running' && 'Calibrando...'}
                  {item.status === 'completed' && 'Completado'}
                  {item.status === 'error' && 'Error'}
                </Text>
              </View>
              {getStatusIcon(item.status)}
            </View>

            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${item.progress}%`,
                      backgroundColor: getStatusColor(item.status)
                    }
                  ]}
                />
              </View>
              <Text style={styles.progressText}>{item.progress}%</Text>
            </View>
          </View>
        ))}

        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>Resumen del Sistema</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Estado General:</Text>
            <Text style={[
              styles.summaryValue,
              { color: homingStatus.every(item => item.status === 'completed') ? '#10B981' : '#F59E0B' }
            ]}>
              {homingStatus.every(item => item.status === 'completed') ? 'Calibrado' : 'Pendiente'}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Articulaciones OK:</Text>
            <Text style={styles.summaryValue}>
              {homingStatus.filter(item => item.status === 'completed').length} / {homingStatus.length}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Tiempo Estimado:</Text>
            <Text style={styles.summaryValue}>~2-3 minutos</Text>
          </View>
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
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressBar: {
    flex: 1,
    height: 6,
    backgroundColor: '#E5E7EB',
    borderRadius: 3,
    marginRight: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '600',
    minWidth: 35,
    textAlign: 'right',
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
});