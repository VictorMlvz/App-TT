import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Save, Play, Trash2, Plus, CircleCheck, TriangleAlert } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

interface Preset {
  id: string;
  name: string;
  description: string;
  positions: number[];
  created: string;
}

interface PresetForm {
  name: string;
  description: string;
  positions: (number | string)[];
}

type ExecutionState = 'waiting' | 'sending' | 'executing' | 'completed' | 'error';

const PHYSICAL_SERVO_COUNT = 5;
const PRESETS_STORAGE_KEY = '@app_tt/presets';

const SERVO_LIMITS = [
  { min: -150, max: 150, label: 'Base' },
  { min: -90, max: 90, label: 'Hombro' },
  { min: -90, max: 90, label: 'Codo' },
  { min: -90, max: 90, label: 'Muñeca' },
  { min: 0, max: 100, label: 'Gripper' },
];

const DEFAULT_PRESETS: Preset[] = [
  {
    id: '1',
    name: 'Posición Inicial',
    description: 'Posición de reposo segura',
    positions: [0, 45, -30, 0, 0],
    created: '2024-01-15'
  },
  {
    id: '2',
    name: 'Punto de Trabajo A',
    description: 'Posición para operación en zona A',
    positions: [90, 30, -45, 90, 45],
    created: '2024-01-16'
  },
  {
    id: '3',
    name: 'Mantenimiento',
    description: 'Posición para acceso a componentes',
    positions: [-90, 60, -90, 0, 0],
    created: '2024-01-17'
  },
  {
    id: '4',
    name: 'Recogida de Piezas',
    description: 'Optimizada para manipulación de objetos',
    positions: [45, 15, -60, 45, 100],
    created: '2024-01-18'
  },
];

export default function PresetsScreen() {
  const {
    isConnected,
    isConnecting,
    sendCommand,
    lastMessage,
    lastMessageSequence,
  } = useWebSocketContext();

  const [presets, setPresets] = useState<Preset[]>(DEFAULT_PRESETS);

  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newPresetForm, setNewPresetForm] = useState<PresetForm>({
    name: '',
    description: '',
    positions: [0, 0, 0, 0, 0],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [isPresetsLoaded, setIsPresetsLoaded] = useState(false);
  const [executionState, setExecutionState] = useState<ExecutionState>('waiting');
  const [executionPresetId, setExecutionPresetId] = useState<string | null>(null);
  const [executionMessage, setExecutionMessage] = useState<string | null>(null);
  const operationStartSequence = useRef<number>(0);

  const openCreateModal = () => {
    setEditingPresetId(null);
    setNewPresetForm({
      name: '',
      description: '',
      positions: ['0', '0', '0', '0', '0'],
    });
    setFormError(null);
    setIsModalVisible(true);
  };

  const openEditModal = (preset: Preset) => {
    setEditingPresetId(preset.id);
    setNewPresetForm({
      name: preset.name,
      description: preset.description,
      positions: preset.positions.slice(0, PHYSICAL_SERVO_COUNT).map(String),
    });
    setFormError(null);
    setIsModalVisible(true);
  };

  const persistPresets = async (nextPresets: Preset[]) => {
    try {
      await AsyncStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(nextPresets));
    } catch {
      setFormError('No se pudo guardar el preset en el almacenamiento local.');
    }
  };

  useEffect(() => {
    let active = true;

    const loadPresets = async () => {
      try {
        const stored = await AsyncStorage.getItem(PRESETS_STORAGE_KEY);
        if (!active) return;

        if (stored !== null) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setPresets(parsed.filter((preset) =>
              preset &&
              typeof preset.id === 'string' &&
              typeof preset.name === 'string' &&
              typeof preset.description === 'string' &&
              typeof preset.created === 'string' &&
              Array.isArray(preset.positions)
            ).map((preset) => {
              const normalizedPositions = SERVO_LIMITS.map((limit, index) => {
                const value = Number(preset.positions[index]);
                return Number.isFinite(value)
                  ? Math.max(limit.min, Math.min(limit.max, value))
                  : 0;
              });

              return {
                ...preset,
                positions: normalizedPositions,
              };
            }))
          } else {
            setPresets(DEFAULT_PRESETS);
          }
        } else {
          setPresets(DEFAULT_PRESETS);
          await AsyncStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(DEFAULT_PRESETS));
        }
      } catch {
        if (active) setPresets(DEFAULT_PRESETS);
      } finally {
        if (active) setIsPresetsLoaded(true);
      }
    };

    loadPresets();
    return () => {
      active = false;
    };
  }, []);

  const closeCreateModal = () => {
    setIsModalVisible(false);
    setEditingPresetId(null);
  };

  const updatePosition = (index: number, value: string) => {
    setNewPresetForm((prev) => {
      const positions = [...prev.positions];
      positions[index] = value;
      return { ...prev, positions };
    });
  };

  const saveNewPreset = () => {
    const name = newPresetForm.name.trim();
    if (!name) {
      setFormError('Ingresa un nombre para el preset.');
      return;
    }

    const duplicate = presets.some((preset) =>
      preset.id !== editingPresetId &&
      preset.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (duplicate) {
      setFormError('Ya existe un preset con ese nombre.');
      return;
    }

    const positions: number[] = [];
    for (let index = 0; index < PHYSICAL_SERVO_COUNT; index += 1) {
      const rawValue = String(newPresetForm.positions[index] ?? '').trim();
      if (rawValue === '') {
        setFormError(`El valor de ${SERVO_LIMITS[index].label} no puede estar vacío.`);
        return;
      }

      const value = Number(rawValue);
      if (!Number.isFinite(value)) {
        setFormError(`${SERVO_LIMITS[index].label} debe contener un valor numérico.`);
        return;
      }

      const { min, max } = SERVO_LIMITS[index];
      if (value < min || value > max) {
        setFormError(`${SERVO_LIMITS[index].label} debe estar entre ${min}° y ${max}°.`);
        return;
      }
      positions.push(value);
    }

    if (editingPresetId) {
      const nextPresets = presets.map((preset) =>
        preset.id === editingPresetId
          ? {
            ...preset,
            name,
            description: newPresetForm.description.trim() || 'Sin descripción',
            positions,
          }
          : preset
      );
      setPresets(nextPresets);
      persistPresets(nextPresets);
    } else {
      const preset: Preset = {
        id: String(Date.now()),
        name,
        description: newPresetForm.description.trim() || 'Sin descripción',
        positions,
        created: new Date().toLocaleDateString('es-ES'),
      };
      const nextPresets = [preset, ...presets];
      setPresets(nextPresets);
      persistPresets(nextPresets);
    }

    closeCreateModal();
  };

  const deletePreset = (presetId: string) => {
    const preset = presets.find((item) => item.id === presetId);
    if (!preset) return;

    const confirmDelete = () => {
      const nextPresets = presets.filter((item) => item.id !== presetId);
      setPresets(nextPresets);
      persistPresets(nextPresets);
      if (executionPresetId === presetId) {
        setExecutionPresetId(null);
        setExecutionState('waiting');
        setExecutionMessage(null);
        setSelectedPreset(null);
      }
    };

    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`¿Eliminar el preset "${preset.name}"?`)) {
        confirmDelete();
      }
      return;
    }

    Alert.alert(
      'Eliminar preset',
      `¿Deseas eliminar "${preset.name}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: confirmDelete },
      ]
    );
  };

  const executePreset = (preset: Preset) => {
    setExecutionMessage(null);

    if (executionPresetId !== null) return;

    if (!isConnected) {
      setSelectedPreset(preset.id);
      setExecutionPresetId(preset.id);
      setExecutionState('error');
      setExecutionMessage(
        isConnecting
          ? 'Conectando con el backend. Estado físico del robot desconocido.'
          : 'Sin comunicación con el backend. Estado físico del robot desconocido.'
      );
      return;
    }

    setSelectedPreset(preset.id);
    setExecutionPresetId(preset.id);
    operationStartSequence.current = lastMessageSequence;
    setExecutionState('sending');

    const sent = sendCommand({
      cmd: 'preset',
      preset: preset.id,
      positions: preset.positions.slice(0, PHYSICAL_SERVO_COUNT),
    });

    if (!sent) {
      setExecutionState('error');
      setExecutionMessage('No se pudo enviar el comando al backend. Estado físico del robot desconocido.');
    } else {
      setExecutionState('executing');
    }
  };

  useEffect(() => {
    if (executionState !== 'executing' || executionPresetId === null) return;

    if (lastMessageSequence <= operationStartSequence.current) return;

    if (!lastMessage || typeof lastMessage !== 'object') {
      setExecutionState('error');
      setExecutionMessage('Respuesta inválida recibida del backend. Estado físico del robot desconocido.');
      return;
    }

    if (lastMessage.status === 'error') {
      setExecutionState('error');
      setExecutionMessage(
        lastMessage.message || lastMessage.msg || 'El backend informó un error al ejecutar el preset.'
      );
      return;
    }

    if (lastMessage.status !== 'ok' || lastMessage.cmd !== 'preset') return;

    let espResponse = lastMessage.esp_response;

    if (Array.isArray(espResponse)) {
      let parsedResponse: any = null;
      for (const item of espResponse) {
        if (typeof item === 'string') {
          try {
            const parsed = JSON.parse(item);
            if (parsed?.cmd === 'preset' || parsed?.status === 'error') {
              parsedResponse = parsed;
              break;
            }
          } catch {
            // Una línea no JSON no constituye confirmación del ESP32.
          }
        } else if (typeof item === 'object' && item !== null) {
          parsedResponse = item;
          break;
        }
      }
      espResponse = parsedResponse;
    }

    if (!espResponse || typeof espResponse !== 'object') {
      setExecutionState('error');
      setExecutionMessage('El backend no incluyó una respuesta válida del ESP32. Estado físico desconocido.');
      return;
    }

    if (espResponse.status === 'error') {
      setExecutionState('error');
      setExecutionMessage(
        espResponse.msg || 'El ESP32 informó un error al ejecutar el preset.'
      );
      return;
    }

    if (
      espResponse.status === 'ok' &&
      espResponse.cmd === 'preset'
    ) {
      setExecutionState('completed');
      setExecutionMessage('Preset ejecutado y confirmado por el ESP32.');
    }
  }, [lastMessage, lastMessageSequence, executionState, executionPresetId]);

  useEffect(() => {
    if (
      (executionState === 'sending' || executionState === 'executing') &&
      !isConnected
    ) {
      setExecutionState('error');
      setExecutionMessage('Se perdió la comunicación con el backend. Estado físico del robot desconocido.');
    }
  }, [isConnected, executionState]);

  const resetExecution = () => {
    setSelectedPreset(null);
    setExecutionPresetId(null);
    setExecutionState('waiting');
    setExecutionMessage(null);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient
        colors={['#1F2937', '#374151']}
        style={styles.header}
      >
        <Text style={styles.headerTitle}>Presets de Posición</Text>
        <TouchableOpacity style={styles.addButton} onPress={openCreateModal}>
          <Plus size={24} color="white" />
        </TouchableOpacity>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>Posiciones Guardadas</Text>

        {!isPresetsLoaded ? (
          <View style={styles.emptyStateContainer}>
            <Text style={styles.emptyStateTitle}>Cargando presets...</Text>
          </View>
        ) : presets.length === 0 ? (
          <View style={styles.emptyStateContainer}>
            <View style={styles.emptyStateIcon}>
              <Save size={28} color="#2563EB" />
            </View>
            <Text style={styles.emptyStateTitle}>No hay presets guardados</Text>
            <Text style={styles.emptyStateText}>
              Crea una posición para guardarla y ejecutarla posteriormente.
            </Text>
            <TouchableOpacity style={styles.emptyStateButton} onPress={openCreateModal}>
              <Plus size={18} color="white" />
              <Text style={styles.emptyStateButtonText}>Crear primer preset</Text>
            </TouchableOpacity>
          </View>
        ) : (
          presets.map((preset) => (
            <View key={preset.id} style={styles.presetCard}>
              <View style={styles.presetHeader}>
                <View style={styles.presetInfo}>
                  <Text style={styles.presetName}>{preset.name}</Text>
                  <Text style={styles.presetDescription}>{preset.description}</Text>
                  <Text style={styles.presetDate}>Creado: {preset.created}</Text>
                </View>

                <View style={styles.presetActions}>
                  <TouchableOpacity
                    style={[
                      styles.actionButton,
                      styles.executeButton,
                      selectedPreset === preset.id && executionState === 'executing' && styles.executingButton,
                      executionState === 'completed' && selectedPreset === preset.id && styles.completedButton,
                      executionState === 'error' && selectedPreset === preset.id && styles.errorButton,
                    ]}
                    onPress={() => executePreset(preset)}
                    disabled={executionPresetId !== null}
                  >
                    {executionState === 'completed' && selectedPreset === preset.id ? (
                      <CircleCheck size={16} color="white" />
                    ) : executionState === 'error' && selectedPreset === preset.id ? (
                      <TriangleAlert size={16} color="white" />
                    ) : (
                      <Play size={16} color="white" />
                    )}
                    <Text style={styles.actionButtonText}>
                      {executionState === 'sending' && selectedPreset === preset.id
                        ? 'Enviando...'
                        : executionState === 'executing' && selectedPreset === preset.id
                          ? 'Ejecutando...'
                          : executionState === 'completed' && selectedPreset === preset.id
                            ? 'Completado'
                            : executionState === 'error' && selectedPreset === preset.id
                              ? 'Error'
                              : 'Ejecutar'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionButton, styles.saveButton]}
                    onPress={() => openEditModal(preset)}
                    disabled={executionPresetId !== null}
                  >
                    <Save size={16} color="white" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionButton, styles.deleteButton]}
                    onPress={() => deletePreset(preset.id)}
                    disabled={executionPresetId !== null}
                  >
                    <Trash2 size={16} color="white" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.positionGrid}>
                {preset.positions.map((position, index) => (
                  <View key={index} style={styles.positionItem}>
                    <Text style={styles.positionLabel}>J{index + 1}</Text>
                    <Text style={styles.positionValue}>{position}°</Text>
                  </View>
                ))}
              </View>
            </View>
          ))
        )}

        {presets.length > 0 && (
          <TouchableOpacity style={styles.createPresetButton} onPress={openCreateModal}>
            <Plus size={24} color="#2563EB" />
            <Text style={styles.createPresetText}>Crear Nuevo Preset</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <Modal visible={isModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{editingPresetId ? 'Editar Preset' : 'Nuevo Preset'}</Text>
            {formError ? <Text style={styles.modalError}>{formError}</Text> : null}
            <TextInput
              style={styles.input}
              placeholder="Nombre del preset"
              placeholderTextColor="#9CA3AF"
              value={newPresetForm.name}
              onChangeText={(text) => setNewPresetForm((prev) => ({ ...prev, name: text }))}
            />
            <TextInput
              style={[styles.input, styles.descriptionInput]}
              placeholder="Descripción (opcional)"
              placeholderTextColor="#9CA3AF"
              value={newPresetForm.description}
              onChangeText={(text) => setNewPresetForm((prev) => ({ ...prev, description: text }))}
              multiline
            />
            <Text style={styles.modalSectionTitle}>Ángulos por Junta</Text>
            <View style={styles.modalPositionsGrid}>
              {SERVO_LIMITS.map((limit, index) => (
                <View key={index} style={styles.positionInputGroup}>
                  <Text style={styles.positionLabel}>
                    J{index + 1} · {limit.label} ({limit.min} a {limit.max}°)
                  </Text>
                  <TextInput
                    style={styles.positionInput}
                    keyboardType="decimal-pad"
                    value={String(newPresetForm.positions[index] ?? '0')}
                    onChangeText={(value) => updatePosition(index, value)}
                  />
                </View>
              ))}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.actionButton, styles.saveButton, styles.modalSaveButton]} onPress={saveNewPreset}>
                <Save size={16} color="white" />
                <Text style={styles.actionButtonText}>Guardar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionButton, styles.deleteButton, styles.modalCancelButton]} onPress={closeCreateModal}>
                <Text style={styles.actionButtonText}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {executionMessage && (
        <View
          style={[
            styles.wsResponseContainer,
            executionState === 'error' ? styles.wsResponseError : null,
          ]}
        >
          <View style={styles.wsResponseCopy}>
            {executionState === 'completed'
              ? <CircleCheck size={18} color="white" />
              : executionState === 'error'
                ? <TriangleAlert size={18} color="white" />
                : null}
            <Text style={styles.wsResponseText}>{executionMessage}</Text>
          </View>
          <TouchableOpacity style={styles.wsResponseButton} onPress={resetExecution}>
            <Text style={styles.actionButtonText}>Cerrar</Text>
          </TouchableOpacity>
        </View>
      )}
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
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 20,
  },
  presetCard: {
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
  presetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  presetInfo: {
    flex: 1,
  },
  presetName: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 4,
  },
  presetDescription: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  presetDate: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  presetActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginLeft: 8,
  },
  executeButton: {
    backgroundColor: '#10B981',
  },
  executingButton: {
    backgroundColor: '#F59E0B',
  },
  completedButton: {
    backgroundColor: '#34D399',
  },
  errorButton: {
    backgroundColor: '#F87171',
  },
  saveButton: {
    backgroundColor: '#6366F1',
  },
  deleteButton: {
    backgroundColor: '#EF4444',
  },
  actionButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  positionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  positionItem: {
    width: '30%',
    alignItems: 'center',
    marginBottom: 10,
  },
  positionLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 2,
  },
  positionValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2563EB',
  },
  createPresetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'white',
    paddingVertical: 20,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    borderStyle: 'dashed',
    marginTop: 20,
  },
  createPresetText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2563EB',
    marginLeft: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  modalSectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 16,
    marginBottom: 10,
  },
  modalError: {
    color: '#B91C1C',
    marginBottom: 10,
    fontSize: 13,
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#111827',
    fontSize: 14,
    marginBottom: 12,
  },
  descriptionInput: {
    minHeight: 60,
    textAlignVertical: 'top',
  },
  modalPositionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  positionInputGroup: {
    width: '48%',
    marginBottom: 12,
  },
  positionInput: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#111827',
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  modalSaveButton: {
    flex: 1,
    justifyContent: 'center',
  },
  modalCancelButton: {
    flex: 1,
    justifyContent: 'center',
    marginLeft: 10,
    backgroundColor: '#EF4444',
  },
  wsResponseContainer: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    backgroundColor: '#10B981',
    borderRadius: 12,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 5,
  },
  wsResponseText: {
    color: 'white',
    fontSize: 14,
    flex: 1,
  },
  wsResponseButton: {
    marginLeft: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 12,
    padding: 8,
  },
  errorContainer: {
    position: 'absolute',
    bottom: 100,
    left: 20,
    right: 20,
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 5,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    marginLeft: 10,
  },
  wsResponseError: {
    backgroundColor: '#F87171',
  },
  wsResponseCopy: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyStateContainer: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  emptyStateIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 6,
  },
  emptyStateText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyStateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyStateButtonText: {
    color: 'white',
    fontWeight: '700',
    marginLeft: 8,
  },
});