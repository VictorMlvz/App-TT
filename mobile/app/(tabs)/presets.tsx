import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Save, Play, Trash2, Plus } from 'lucide-react-native';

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
  positions: number[];
}

export default function PresetsScreen() {
  const [presets, setPresets] = useState<Preset[]>([
    {
      id: '1',
      name: 'Posición Inicial',
      description: 'Posición de reposo segura',
      positions: [0, 45, -30, 0, 0, 50],
      created: '2024-01-15'
    },
    {
      id: '2',
      name: 'Punto de Trabajo A',
      description: 'Posición para operación en zona A',
      positions: [90, 30, -45, 90, 45, 80],
      created: '2024-01-16'
    },
    {
      id: '3',
      name: 'Mantenimiento',
      description: 'Posición para acceso a componentes',
      positions: [-90, 60, -90, 0, -45, 0],
      created: '2024-01-17'
    },
    {
      id: '4',
      name: 'Recogida de Piezas',
      description: 'Optimizada para manipulación de objetos',
      positions: [45, 15, -60, 45, 90, 100],
      created: '2024-01-18'
    },
  ]);

  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newPresetForm, setNewPresetForm] = useState<PresetForm>({
    name: '',
    description: '',
    positions: [0, 0, 0, 0, 0, 0],
  });
  const [formError, setFormError] = useState<string | null>(null);

  const openCreateModal = () => {
    setNewPresetForm({
      name: '',
      description: '',
      positions: [0, 0, 0, 0, 0, 0],
    });
    setFormError(null);
    setIsModalVisible(true);
  };

  const closeCreateModal = () => {
    setIsModalVisible(false);
  };

  const updatePosition = (index: number, value: string) => {
    const numeric = Number(value);
    setNewPresetForm((prev) => {
      const positions = [...prev.positions];
      positions[index] = Number.isNaN(numeric) ? 0 : numeric;
      return { ...prev, positions };
    });
  };

  const saveNewPreset = () => {
    const name = newPresetForm.name.trim();
    if (!name) {
      setFormError('Ingresa un nombre para el preset.');
      return;
    }

    const preset: Preset = {
      id: String(Date.now()),
      name,
      description: newPresetForm.description.trim() || 'Sin descripción',
      positions: newPresetForm.positions,
      created: new Date().toLocaleDateString('es-ES'),
    };

    setPresets((prev) => [preset, ...prev]);
    closeCreateModal();
  };

  const deletePreset = (presetId: string) => {
    setPresets((prev) => prev.filter((preset) => preset.id !== presetId));
    if (selectedPreset === presetId) {
      setSelectedPreset(null);
    }
  };

  const executePreset = (preset: Preset) => {
    setSelectedPreset(preset.id);
    // Simular ejecución
    setTimeout(() => {
      setSelectedPreset(null);
    }, 2000);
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
        
        {presets.map((preset) => (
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
                    selectedPreset === preset.id && styles.executingButton
                  ]}
                  onPress={() => executePreset(preset)}
                  disabled={selectedPreset === preset.id}
                >
                  <Play size={16} color="white" />
                  <Text style={styles.actionButtonText}>
                    {selectedPreset === preset.id ? 'Ejecutando...' : 'Ejecutar'}
                  </Text>
                </TouchableOpacity>
                
                <TouchableOpacity style={[styles.actionButton, styles.saveButton]}>
                  <Save size={16} color="white" />
                </TouchableOpacity>
                
                <TouchableOpacity
                  style={[styles.actionButton, styles.deleteButton]}
                  onPress={() => deletePreset(preset.id)}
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
        ))}

        <TouchableOpacity style={styles.createPresetButton} onPress={openCreateModal}>
          <Plus size={24} color="#2563EB" />
          <Text style={styles.createPresetText}>Crear Nuevo Preset</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={isModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Nuevo Preset</Text>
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
              {newPresetForm.positions.map((position, index) => (
                <View key={index} style={styles.positionInputGroup}>
                  <Text style={styles.positionLabel}>J{index + 1}</Text>
                  <TextInput
                    style={styles.positionInput}
                    keyboardType="numeric"
                    value={String(position)}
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
});