import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Animated, PanResponder, View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Save, Play, Trash2, Plus, CircleCheck, TriangleAlert, FolderPlus, ChevronDown, ChevronUp, Pencil, Folder, GripVertical, Square } from 'lucide-react-native';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

interface Preset {
  id: string;
  name: string;
  description: string;
  positions: number[];
  created: string;
  groupId?: string | null;
}

interface PresetGroup {
  id: string;
  name: string;
  description: string;
  created: string;
  sequenceMode: SequenceMode;
  sequenceIntervalMs: number;
  sequenceRepetitions: number;
}

type SequenceMode = 'once' | 'loop' | 'ping_pong';

interface PresetForm {
  name: string;
  description: string;
  positions: (number | string)[];
  groupId: string | null;
}

type ExecutionState = 'waiting' | 'sending' | 'executing' | 'completed' | 'error';
type SequenceExecutionStatus = 'sending' | 'executing' | 'waiting_next' | 'completed' | 'error';

interface SequenceRun {
  groupId: string;
  route: string[];
  routeIndex: number;
  mode: SequenceMode;
  intervalMs: number;
  repetitions: number;
  status: SequenceExecutionStatus;
  message: string | null;
}

const PHYSICAL_SERVO_COUNT = 5;
const PRESETS_STORAGE_KEY = '@app_tt/presets';
const PRESET_GROUPS_STORAGE_KEY = '@app_tt/preset_groups';

const SERVO_LIMITS = [
  { min: -90, max: 90, label: 'Base' },
  { min: -90, max: 90, label: 'Hombro' },
  { min: -90, max: 90, label: 'Codo' },
  { min: -90, max: 90, label: 'Muñeca' },
  { min: 0, max: 100, label: 'Gripper' },
];

const DEFAULT_SEQUENCE_INTERVAL_MS = 1000;

const normalizeSequenceMode = (value: unknown): SequenceMode =>
  value === 'loop' || value === 'ping_pong' ? value : 'once';

const normalizePositiveNumber = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

const getPresetConfirmation = (
  message: any
): { status: 'pending' | 'ok' | 'error'; message: string | null } => {
  if (!message || typeof message !== 'object') {
    return {
      status: 'error',
      message: 'Respuesta inválida recibida del backend.',
    };
  }

  if (message.status === 'error') {
    return {
      status: 'error',
      message: message.message || message.msg || 'El backend informó un error.',
    };
  }

  if (message.status !== 'ok' || message.cmd !== 'preset') {
    return { status: 'pending', message: null };
  }

  let espResponse = message.esp_response;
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
    return {
      status: 'error',
      message: 'El backend no incluyó una respuesta válida del ESP32.',
    };
  }

  if (espResponse.status === 'error') {
    return {
      status: 'error',
      message: espResponse.msg || 'El ESP32 informó un error.',
    };
  }

  if (espResponse.status === 'ok' && espResponse.cmd === 'preset') {
    return { status: 'ok', message: null };
  }

  return { status: 'pending', message: null };
};

const buildSequenceRoute = (
  presetIds: string[],
  mode: SequenceMode,
  repetitions: number
): string[] => {
  if (presetIds.length === 0) return [];

  let cycleRoute = presetIds;
  if (mode === 'ping_pong' && presetIds.length > 1) {
    cycleRoute = [
      ...presetIds,
      ...presetIds.slice(1, -1).reverse(),
    ];
  }

  if (mode === 'once' || repetitions === 0) return cycleRoute;
  return Array.from({ length: repetitions }, () => cycleRoute).flat();
};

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

interface PresetLayout {
  y: number;
  height: number;
}

interface DraggablePresetRowProps {
  groupId: string;
  preset: Preset;
  index: number;
  groupPresetIds: string[];
  layouts: React.MutableRefObject<Record<string, PresetLayout>>;
  disabled: boolean;
  onReorder: (fromIndex: number, toIndex: number) => void;
  children: (
    panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'],
    isDragging: boolean
  ) => React.ReactNode;
}

function DraggablePresetRow({
  groupId,
  preset,
  index,
  groupPresetIds,
  layouts,
  disabled,
  onReorder,
  children,
}: DraggablePresetRowProps) {
  const translation = useRef(new Animated.ValueXY()).current;
  const [isDragging, setIsDragging] = useState(false);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: () => setIsDragging(true),
    onPanResponderMove: Animated.event(
      [null, { dx: translation.x, dy: translation.y }],
      { useNativeDriver: false }
    ),
    onPanResponderRelease: (_, gesture) => {
      const currentLayout = layouts.current[`${groupId}:${preset.id}`];
      if (currentLayout) {
        const draggedCenter = currentLayout.y + currentLayout.height / 2 + gesture.dy;
        const targetIndex = groupPresetIds.findIndex((presetId) => {
          const targetLayout = layouts.current[`${groupId}:${presetId}`];
          return targetLayout && draggedCenter < targetLayout.y + targetLayout.height / 2;
        });
        const destination = targetIndex === -1 ? groupPresetIds.length - 1 : targetIndex;
        if (destination !== index) onReorder(index, destination);
      }

      setIsDragging(false);
      translation.setValue({ x: 0, y: 0 });
    },
    onPanResponderTerminate: () => {
      setIsDragging(false);
      translation.setValue({ x: 0, y: 0 });
    },
  }), [disabled, groupId, groupPresetIds, index, layouts, onReorder, preset.id, translation]);

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => {
        layouts.current[`${groupId}:${preset.id}`] = {
          y: nativeEvent.layout.y,
          height: nativeEvent.layout.height,
        };
      }}
      style={[
        styles.draggableRow,
        isDragging && styles.draggableRowActive,
        { transform: translation.getTranslateTransform() },
      ]}
    >
      {children(panResponder.panHandlers, isDragging)}
    </Animated.View>
  );
}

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
    groupId: null,
  });
  const [groups, setGroups] = useState<PresetGroup[]>([]);
  const presetLayouts = useRef<Record<string, PresetLayout>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [isGroupModalVisible, setIsGroupModalVisible] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [sequenceMode, setSequenceMode] = useState<SequenceMode>('once');
  const [sequenceIntervalMs, setSequenceIntervalMs] = useState(
    String(DEFAULT_SEQUENCE_INTERVAL_MS)
  );
  const [sequenceRepetitions, setSequenceRepetitions] = useState('1');
  const [groupError, setGroupError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [isPresetsLoaded, setIsPresetsLoaded] = useState(false);
  const [executionState, setExecutionState] = useState<ExecutionState>('waiting');
  const [executionPresetId, setExecutionPresetId] = useState<string | null>(null);
  const [executionMessage, setExecutionMessage] = useState<string | null>(null);
  const [  sequenceRun, setSequenceRun] = useState<SequenceRun | null>(null);
  const operationStartSequence = useRef<number>(0);
  const operationTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceStartSequence = useRef<number>(0);
  const sequenceTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSequenceRunning = sequenceRun !== null &&
    (sequenceRun.status === 'sending' ||
      sequenceRun.status === 'executing' ||
      sequenceRun.status === 'waiting_next');

  const clearExecutionTimeout = useCallback(() => {
    if (operationTimeout.current) {
      clearTimeout(operationTimeout.current);
      operationTimeout.current = null;
    }
  }, []);

  const clearSequenceTimeout = useCallback(() => {
    if (sequenceTimeout.current) {
      clearTimeout(sequenceTimeout.current);
      sequenceTimeout.current = null;
    }
  }, []);

  const resetExecution = useCallback(() => {
    clearExecutionTimeout();
    clearSequenceTimeout();
    setSelectedPreset(null);
    setExecutionPresetId(null);
    setExecutionState('waiting');
    setExecutionMessage(null);
    setSequenceRun(null);
  }, [clearExecutionTimeout, clearSequenceTimeout]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        resetExecution();
      };
    }, [resetExecution])
  );

  const openCreateModal = (groupId: string | null = null) => {
    setEditingPresetId(null);
    setNewPresetForm({
      name: '',
      description: '',
      positions: ['0', '0', '0', '0', '0'],
      groupId,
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
      groupId: preset.groupId ?? null,
    });
    setFormError(null);
    setIsModalVisible(true);
  };

  const persistPresets = async (nextPresets: Preset[]) => {
    try {
      await AsyncStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(nextPresets));
    } catch {
      showStorageError('No se pudo guardar el preset en el almacenamiento local.');
    }
  };

  const showStorageError = (message: string) => {
    if (Platform.OS === 'web') {
      globalThis.alert?.(message);
    } else {
      Alert.alert('Error', message);
    }
  };

  const persistGroups = async (nextGroups: PresetGroup[]) => {
    try {
      await AsyncStorage.setItem(PRESET_GROUPS_STORAGE_KEY, JSON.stringify(nextGroups));
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    let active = true;

    const loadPresets = async () => {
      try {
        const [stored, storedGroups] = await Promise.all([
          AsyncStorage.getItem(PRESETS_STORAGE_KEY),
          AsyncStorage.getItem(PRESET_GROUPS_STORAGE_KEY),
        ]);
        if (!active) return;

        let loadedGroups: PresetGroup[] = [];
        try {
          if (storedGroups !== null) {
            const parsedGroups = JSON.parse(storedGroups);
            if (Array.isArray(parsedGroups)) {
              loadedGroups = parsedGroups.filter((group) =>
                group &&
                typeof group.id === 'string' &&
                typeof group.name === 'string' &&
                typeof group.description === 'string' &&
                typeof group.created === 'string'
              ).map((group) => ({
                ...group,
                sequenceMode: normalizeSequenceMode(group.sequenceMode),
                sequenceIntervalMs: Math.min(
                  30000,
                  Math.max(
                    100,
                    normalizePositiveNumber(
                      group.sequenceIntervalMs,
                      DEFAULT_SEQUENCE_INTERVAL_MS
                    )
                  )
                ),
                sequenceRepetitions: Math.min(
                  99,
                  Math.floor(
                    normalizePositiveNumber(group.sequenceRepetitions, 1)
                  )
                ),
              }));
            }
          }
        } catch {
          loadedGroups = [];
        }
        setGroups(loadedGroups);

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
                groupId: loadedGroups.some((group) => group.id === preset.groupId)
                  ? preset.groupId
                  : null,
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
            groupId: newPresetForm.groupId,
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
        groupId: newPresetForm.groupId,
      };
      const nextPresets = [preset, ...presets];
      setPresets(nextPresets);
      persistPresets(nextPresets);
    }

    closeCreateModal();
  };

  const openCreateGroupModal = () => {
    setEditingGroupId(null);
    setGroupName('');
    setGroupDescription('');
    setSequenceMode('once');
    setSequenceIntervalMs(String(DEFAULT_SEQUENCE_INTERVAL_MS));
    setSequenceRepetitions('1');
    setGroupError(null);
    setIsGroupModalVisible(true);
  };

  const openEditGroupModal = (group: PresetGroup) => {
    setEditingGroupId(group.id);
    setGroupName(group.name);
    setGroupDescription(group.description);
    setSequenceMode(group.sequenceMode);
    setSequenceIntervalMs(String(group.sequenceIntervalMs));
    setSequenceRepetitions(String(group.sequenceRepetitions));
    setGroupError(null);
    setIsGroupModalVisible(true);
  };

  const saveGroup = async () => {
    const name = groupName.trim();
    if (!name) {
      setGroupError('Ingresa un nombre para el grupo.');
      return;
    }

    if (groups.some((group) =>
      group.id !== editingGroupId &&
      group.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
    )) {
      setGroupError('Ya existe un grupo con ese nombre.');
      return;
    }

    const intervalMs = Number(sequenceIntervalMs);
    if (!Number.isFinite(intervalMs) || intervalMs < 100 || intervalMs > 30000) {
      setGroupError('El intervalo debe estar entre 100 ms y 30 segundos.');
      return;
    }

    const repetitions = Number(sequenceRepetitions);
    if (
      sequenceRepetitions.trim() === '' ||
      !Number.isInteger(repetitions) ||
      repetitions < 0 ||
      repetitions > 99
    ) {
      setGroupError('Las repeticiones deben ser un número entero entre 0 y 99.');
      return;
    }

    let nextGroups: PresetGroup[];
    if (editingGroupId) {
      nextGroups = groups.map((group) =>
        group.id === editingGroupId
          ? {
            ...group,
            name,
            description: groupDescription.trim(),
            sequenceMode,
            sequenceIntervalMs: intervalMs,
            sequenceRepetitions: repetitions,
          }
          : group
      );
    } else {
      nextGroups = [{
        id: String(Date.now()),
        name,
        description: groupDescription.trim(),
        created: new Date().toLocaleDateString('es-ES'),
        sequenceMode,
        sequenceIntervalMs: intervalMs,
        sequenceRepetitions: repetitions,
      }, ...groups];
    }

    if (!await persistGroups(nextGroups)) {
      setGroupError('No se pudieron guardar los grupos en el almacenamiento local.');
      return;
    }
    setGroups(nextGroups);
    setIsGroupModalVisible(false);
    setEditingGroupId(null);
  };

  const deleteGroup = (groupId: string) => {
    const group = groups.find((item) => item.id === groupId);
    if (!group) return;

    const confirmDelete = async () => {
      const nextGroups = groups.filter((item) => item.id !== groupId);
      const nextPresets = presets.map((preset) =>
        preset.groupId === groupId ? { ...preset, groupId: null } : preset
      );
      try {
        await AsyncStorage.multiSet([
          [PRESET_GROUPS_STORAGE_KEY, JSON.stringify(nextGroups)],
          [PRESETS_STORAGE_KEY, JSON.stringify(nextPresets)],
        ]);
      } catch {
        showStorageError('No se pudo eliminar el grupo del almacenamiento local.');
        return;
      }
      setGroups(nextGroups);
      setPresets(nextPresets);
    };

    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`¿Eliminar el grupo "${group.name}"? Sus presets quedarán sin grupo.`)) {
        confirmDelete();
      }
      return;
    }

    Alert.alert(
      'Eliminar grupo',
      `¿Deseas eliminar "${group.name}"? Sus presets quedarán sin grupo.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: confirmDelete },
      ]
    );
  };

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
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

    if (executionPresetId !== null || isSequenceRunning) return;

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

  const stopSequence = useCallback(() => {
    clearSequenceTimeout();
    setSequenceRun(null);
  }, [clearSequenceTimeout]);

  const startSequence = (group: PresetGroup) => {
    if (executionPresetId !== null) return;

    const sequenceIsActive = sequenceRun !== null &&
      (sequenceRun.status === 'sending' ||
        sequenceRun.status === 'executing' ||
        sequenceRun.status === 'waiting_next');
    if (sequenceIsActive) return;

    const groupPresets = presets.filter((preset) => preset.groupId === group.id);
    if (groupPresets.length === 0) {
      setSequenceRun({
        groupId: group.id,
        route: [],
        routeIndex: 0,
        mode: group.sequenceMode,
        intervalMs: group.sequenceIntervalMs,
        repetitions: group.sequenceRepetitions,
        status: 'error',
        message: 'El grupo no tiene posiciones para ejecutar.',
      });
      return;
    }

    const route = buildSequenceRoute(
      groupPresets.map((preset) => preset.id),
      group.sequenceMode,
      group.sequenceRepetitions
    );
    setSequenceRun({
      groupId: group.id,
      route,
      routeIndex: 0,
      mode: group.sequenceMode,
      intervalMs: group.sequenceIntervalMs,
      repetitions: group.sequenceRepetitions,
      status: 'sending',
      message: null,
    });
  };

  useEffect(() => {
    if (
      sequenceRun?.status !== 'sending' ||
      sequenceRun.route.length === 0
    ) return;

    const preset = presets.find(
      (item) => item.id === sequenceRun.route[sequenceRun.routeIndex]
    );
    if (!preset) {
      setSequenceRun((current) =>
        current
          ? {
            ...current,
            status: 'error',
            message: 'Una posición de la secuencia ya no existe.',
          }
          : null
      );
      return;
    }

    if (!isConnected) {
      setSequenceRun((current) =>
        current
          ? {
            ...current,
            status: 'error',
            message: isConnecting
              ? 'Conectando con el backend.'
              : 'Sin comunicación con el backend.',
          }
          : null
      );
      return;
    }

    sequenceStartSequence.current = lastMessageSequence;
    const sent = sendCommand({
      cmd: 'preset',
      preset: preset.id,
      positions: preset.positions.slice(0, PHYSICAL_SERVO_COUNT),
    });

    if (!sent) {
      setSequenceRun((current) =>
        current
          ? {
            ...current,
            status: 'error',
            message: 'No se pudo enviar el comando al backend.',
          }
          : null
      );
      return;
    }

    setSequenceRun((current) =>
      current
        ? {
          ...current,
          status: 'executing',
          message: `Ejecutando posición ${sequenceRun.routeIndex + 1} de ${sequenceRun.route.length}.`,
        }
        : null
    );
  }, [isConnected, isConnecting, lastMessageSequence, presets, sendCommand, sequenceRun]);

  useEffect(() => {
    if (sequenceRun?.status !== 'executing') return;
    if (lastMessageSequence <= sequenceStartSequence.current) return;

    const confirmation = getPresetConfirmation(lastMessage);
    if (confirmation.status === 'pending') return;

    if (confirmation.status === 'error') {
      setSequenceRun((current) =>
        current
          ? {
            ...current,
            status: 'error',
            message: confirmation.message,
          }
          : null
      );
      return;
    }

    setSequenceRun((current) =>
      current
        ? {
          ...current,
          status: 'waiting_next',
          message: `Posición ${current.routeIndex + 1} confirmada.`,
        }
        : null
    );
  }, [lastMessage, lastMessageSequence, sequenceRun]);

  useEffect(() => {
    if (sequenceRun?.status !== 'waiting_next') return;

    clearSequenceTimeout();
    sequenceTimeout.current = setTimeout(() => {
      setSequenceRun((current) => {
        if (!current) return null;

        const isLastStep = current.routeIndex >= current.route.length - 1;
        if (isLastStep && current.repetitions !== 0) {
          return {
            ...current,
            status: 'completed',
            message: 'Secuencia completada.',
          };
        }

        return {
          ...current,
          routeIndex: isLastStep ? 0 : current.routeIndex + 1,
          status: 'sending',
          message: null,
        };
      });
    }, sequenceRun.intervalMs);

    return clearSequenceTimeout;
  }, [clearSequenceTimeout, sequenceRun]);

  useEffect(() => {
    if (
      sequenceRun?.status !== 'sending' &&
      sequenceRun?.status !== 'executing'
    ) return;

    clearSequenceTimeout();
    sequenceTimeout.current = setTimeout(() => {
      setSequenceRun((current) =>
        current
          ? {
            ...current,
            status: 'error',
            message: 'El backend no respondió a tiempo.',
          }
          : null
      );
    }, 15000);

    return clearSequenceTimeout;
  }, [clearSequenceTimeout, sequenceRun]);

  useEffect(() => {
    if (!isSequenceRunning || isConnected) return;

    setSequenceRun((current) =>
      current
        ? {
          ...current,
          status: 'error',
          message: 'Se perdió la comunicación con el backend.',
        }
        : null
    );
  }, [isConnected, isSequenceRunning]);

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

  useEffect(() => {
    if (
      executionPresetId !== null &&
      (executionState === 'completed' || executionState === 'error')
    ) {
      clearExecutionTimeout();
      setExecutionPresetId(null);
    }
  }, [executionState, executionPresetId, clearExecutionTimeout]);

  useEffect(() => {
    if (executionState !== 'sending' && executionState !== 'executing') return;

    clearExecutionTimeout();
    operationTimeout.current = setTimeout(() => {
      setExecutionState('error');
      setExecutionMessage('El backend no respondió a tiempo. Estado físico del robot desconocido.');
      setExecutionPresetId(null);
    }, 15000);

    return clearExecutionTimeout;
  }, [executionState, clearExecutionTimeout]);

  const resetExecutionState = () => {
    resetExecution();
  };

  const renderPresetCard = (
    preset: Preset,
    dragHandlers?: ReturnType<typeof PanResponder.create>['panHandlers'],
    isActive = false,
    moveUp?: () => void,
    moveDown?: () => void
  ) => (
    <View key={preset.id} style={[styles.presetCard, isActive && styles.presetCardDragging]}>
      <View style={styles.presetHeader}>
        {Platform.OS === 'web' && (moveUp || moveDown) ? (
          <View style={styles.webReorderControls}>
            <TouchableOpacity
              style={styles.reorderButton}
              onPress={moveUp}
              disabled={!moveUp}
              accessibilityRole="button"
              accessibilityLabel={`Mover ${preset.name} hacia arriba`}
            >
              <ChevronUp size={17} color="#4B5563" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.reorderButton}
              onPress={moveDown}
              disabled={!moveDown}
              accessibilityRole="button"
              accessibilityLabel={`Mover ${preset.name} hacia abajo`}
            >
              <ChevronDown size={17} color="#4B5563" />
            </TouchableOpacity>
          </View>
        ) : dragHandlers && Platform.OS !== 'web' ? (
          <View
            {...dragHandlers}
            style={styles.dragHandle}
            accessible
            accessibilityRole="button"
            accessibilityLabel={`Reordenar ${preset.name}`}
          >
            <GripVertical size={20} color="#6B7280" />
          </View>
        ) : null}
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
            disabled={executionPresetId !== null || isSequenceRunning}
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
            disabled={executionPresetId !== null || isSequenceRunning}
            accessibilityRole="button"
            accessibilityLabel={`Editar preset ${preset.name}`}
          >
            <Pencil size={16} color="white" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, styles.deleteButton]}
            onPress={() => deletePreset(preset.id)}
            disabled={executionPresetId !== null || isSequenceRunning}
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
  );

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient
        colors={['#1F2937', '#374151']}
        style={styles.header}
      >
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Grupos de Presets</Text>
          <Text style={styles.headerSubtitle}>Organiza posiciones para secuencias futuras</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.addButton}
            onPress={openCreateGroupModal}
            accessibilityLabel="Crear grupo"
          >
            <FolderPlus size={22} color="white" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => openCreateModal()}
            disabled={isSequenceRunning}
            accessibilityLabel="Crear preset"
          >
            <Plus size={24} color="white" />
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionTitle}>Tus grupos</Text>
            <Text style={styles.sectionDescription}>
              Agrupa presets y administra sus posiciones.
            </Text>
          </View>
          <TouchableOpacity style={styles.createGroupButton} onPress={openCreateGroupModal}>
            <FolderPlus size={16} color="#2563EB" />
            <Text style={styles.createGroupButtonText}>Nuevo grupo</Text>
          </TouchableOpacity>
        </View>

        {!isPresetsLoaded ? (
          <View style={styles.emptyStateContainer}>
            <Text style={styles.emptyStateTitle}>Cargando presets...</Text>
          </View>
        ) : presets.length === 0 && groups.length === 0 ? (
          <View style={styles.emptyStateContainer}>
            <View style={styles.emptyStateIcon}>
              <Folder size={28} color="#2563EB" />
            </View>
            <Text style={styles.emptyStateTitle}>Empieza creando un grupo</Text>
            <Text style={styles.emptyStateText}>
              Organiza tus posiciones en grupos para tenerlas listas para futuras secuencias.
            </Text>
            <TouchableOpacity style={styles.emptyStateButton} onPress={openCreateGroupModal}>
              <FolderPlus size={18} color="white" />
              <Text style={styles.emptyStateButtonText}>Crear primer grupo</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {groups.map((group) => {
              const groupPresets = presets.filter((preset) => preset.groupId === group.id);
              const groupPresetIds = groupPresets.map((preset) => preset.id);
              const isCollapsed = collapsedGroups.has(group.id);
              const isCurrentSequence = sequenceRun?.groupId === group.id;
              const isSequenceActive = isCurrentSequence &&
                (sequenceRun.status === 'sending' ||
                  sequenceRun.status === 'executing' ||
                  sequenceRun.status === 'waiting_next');
              const reorderGroup = (fromIndex: number, toIndex: number) => {
                if (
                  fromIndex === toIndex ||
                  fromIndex < 0 ||
                  toIndex < 0 ||
                  fromIndex >= groupPresets.length ||
                  toIndex >= groupPresets.length
                ) return;

                const reorderedGroup = [...groupPresets];
                const [movedPreset] = reorderedGroup.splice(fromIndex, 1);
                reorderedGroup.splice(toIndex, 0, movedPreset);

                let groupPresetIndex = 0;
                const nextPresets = presets.map((item) =>
                  item.groupId === group.id
                    ? reorderedGroup[groupPresetIndex++]
                    : item
                );
                setPresets(nextPresets);
                void persistPresets(nextPresets);
              };

              return (
                <View key={group.id} style={styles.groupCard}>
                  <View style={styles.groupHeader}>
                    <TouchableOpacity
                      style={styles.groupHeading}
                      onPress={() => toggleGroup(group.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${isCollapsed ? 'Expandir' : 'Contraer'} grupo ${group.name}`}
                    >
                      <View style={styles.groupIcon}>
                        <Folder size={19} color="#2563EB" />
                      </View>
                      <View style={styles.groupInfo}>
                        <Text style={styles.groupName}>{group.name}</Text>
                        <Text style={styles.groupMeta}>
                          {groupPresets.length} {groupPresets.length === 1 ? 'posición' : 'posiciones'}
                        </Text>
                      </View>
                      {isCollapsed
                        ? <ChevronDown size={20} color="#6B7280" />
                        : <ChevronUp size={20} color="#6B7280" />}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.sequenceButton,
                        isSequenceActive && styles.sequenceButtonActive,
                      ]}
                      onPress={() =>
                        isSequenceActive ? stopSequence() : startSequence(group)
                      }
                      disabled={
                        groupPresets.length === 0 ||
                        (sequenceRun !== null &&
                          sequenceRun.groupId !== group.id &&
                          (sequenceRun.status === 'sending' ||
                            sequenceRun.status === 'executing' ||
                            sequenceRun.status === 'waiting_next'))
                      }
                      accessibilityRole="button"
                      accessibilityLabel={
                        isSequenceActive
                          ? `Detener secuencia ${group.name}`
                          : `Ejecutar secuencia ${group.name}`
                      }
                    >
                      {isSequenceActive
                        ? <Square size={15} color="white" />
                        : <Play size={15} color="white" />}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.groupIconButton}
                      onPress={() => openEditGroupModal(group)}
                      disabled={isSequenceRunning}
                      accessibilityLabel={`Editar grupo ${group.name}`}
                    >
                      <Pencil size={17} color="#4B5563" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.groupIconButton}
                      onPress={() => deleteGroup(group.id)}
                      disabled={isSequenceRunning}
                      accessibilityLabel={`Eliminar grupo ${group.name}`}
                    >
                      <Trash2 size={17} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                  {!isCollapsed && (
                    <View style={styles.groupContent}>
                      {group.description ? (
                        <Text style={styles.groupDescription}>{group.description}</Text>
                      ) : null}
                      {isCurrentSequence && sequenceRun.message ? (
                        <View
                          style={[
                            styles.sequenceStatus,
                            sequenceRun.status === 'error' && styles.sequenceStatusError,
                            sequenceRun.status === 'completed' && styles.sequenceStatusCompleted,
                          ]}
                        >
                          <Text style={styles.sequenceStatusText}>
                            {sequenceRun.message}
                          </Text>
                        </View>
                      ) : null}
                      {groupPresets.length > 1 && (
                        <View style={styles.orderHint}>
                          <GripVertical size={15} color="#6B7280" />
                          <Text style={styles.orderHintText}>
                            {Platform.OS === 'web'
                              ? 'Usa las flechas para cambiar el orden.'
                              : 'Mantén presionado el asa y arrastra para cambiar el orden.'}
                          </Text>
                        </View>
                      )}
                      {groupPresets.length > 0 ? (
                        groupPresets.map((preset, index) => (
                          <DraggablePresetRow
                            key={preset.id}
                            groupId={group.id}
                            preset={preset}
                            index={index}
                            groupPresetIds={groupPresetIds}
                            layouts={presetLayouts}
                            disabled={executionPresetId !== null || isSequenceRunning}
                            onReorder={reorderGroup}
                          >
                            {(panHandlers, isDragging) =>
                              renderPresetCard(
                                preset,
                                panHandlers,
                                isDragging,
                                index > 0 ? () => reorderGroup(index, index - 1) : undefined,
                                index < groupPresets.length - 1
                                  ? () => reorderGroup(index, index + 1)
                                  : undefined
                              )
                            }
                          </DraggablePresetRow>
                        ))
                      ) : (
                        <Text style={styles.groupEmptyText}>Este grupo todavía no tiene posiciones.</Text>
                      )}
                      <TouchableOpacity
                        style={styles.addPositionButton}
                        onPress={() => openCreateModal(group.id)}
                        disabled={isSequenceRunning}
                      >
                        <Plus size={17} color="#2563EB" />
                        <Text style={styles.addPositionText}>Agregar posición</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}

            {presets.some((preset) => !preset.groupId || !groups.some((group) => group.id === preset.groupId)) && (
              <View style={styles.ungroupedSection}>
                <View style={styles.ungroupedHeading}>
                  <Text style={styles.ungroupedTitle}>Sin grupo</Text>
                  <Text style={styles.groupMeta}>
                    {presets.filter((preset) =>
                      !preset.groupId || !groups.some((group) => group.id === preset.groupId)
                    ).length} posiciones
                  </Text>
                </View>
                {presets
                  .filter((preset) =>
                    !preset.groupId || !groups.some((group) => group.id === preset.groupId)
                  )
                  .map((preset) => renderPresetCard(preset))}
                <TouchableOpacity
                  style={styles.addPositionButton}
                  onPress={() => openCreateModal()}
                  disabled={isSequenceRunning}
                >
                  <Plus size={17} color="#2563EB" />
                  <Text style={styles.addPositionText}>Agregar posición sin grupo</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {(presets.length > 0 || groups.length > 0) && (
          <TouchableOpacity style={styles.createPresetButton} onPress={openCreateGroupModal}>
            <FolderPlus size={22} color="#2563EB" />
            <Text style={styles.createPresetText}>Crear Nuevo Grupo</Text>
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
            <Text style={styles.modalSectionTitle}>Grupo</Text>
            <View style={styles.groupPicker}>
              <TouchableOpacity
                style={[
                  styles.groupPickerOption,
                  newPresetForm.groupId === null && styles.groupPickerOptionSelected,
                ]}
                onPress={() => setNewPresetForm((prev) => ({ ...prev, groupId: null }))}
              >
                <Text
                  style={[
                    styles.groupPickerText,
                    newPresetForm.groupId === null && styles.groupPickerTextSelected,
                  ]}
                >
                  Sin grupo
                </Text>
              </TouchableOpacity>
              {groups.map((group) => (
                <TouchableOpacity
                  key={group.id}
                  style={[
                    styles.groupPickerOption,
                    newPresetForm.groupId === group.id && styles.groupPickerOptionSelected,
                  ]}
                  onPress={() => setNewPresetForm((prev) => ({ ...prev, groupId: group.id }))}
                >
                  <Text
                    style={[
                      styles.groupPickerText,
                      newPresetForm.groupId === group.id && styles.groupPickerTextSelected,
                    ]}
                  >
                    {group.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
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

      <Modal visible={isGroupModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.sequenceModalContent]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                {editingGroupId ? 'Editar Grupo' : 'Nuevo Grupo'}
              </Text>
              {groupError ? <Text style={styles.modalError}>{groupError}</Text> : null}
              <TextInput
                style={styles.input}
                placeholder="Nombre del grupo"
                placeholderTextColor="#9CA3AF"
                value={groupName}
                onChangeText={setGroupName}
                maxLength={40}
              />
              <TextInput
                style={[styles.input, styles.descriptionInput]}
                placeholder="Descripción (opcional)"
                placeholderTextColor="#9CA3AF"
                value={groupDescription}
                onChangeText={setGroupDescription}
                multiline
                maxLength={120}
              />
              <Text style={styles.modalSectionTitle}>Modo de secuencia</Text>
              <View style={styles.sequenceModePicker}>
                {([
                  { value: 'once', label: 'Una vez' },
                  { value: 'loop', label: 'Bucle' },
                  { value: 'ping_pong', label: 'Ida y vuelta' },
                ] as const).map((option) => (
                  <TouchableOpacity
                    key={option.value}
                    style={[
                      styles.sequenceModeOption,
                      sequenceMode === option.value && styles.sequenceModeOptionSelected,
                    ]}
                    onPress={() => setSequenceMode(option.value)}
                  >
                    <Text
                      style={[
                        styles.sequenceModeText,
                        sequenceMode === option.value && styles.sequenceModeTextSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.modalSectionTitle}>Intervalo entre posiciones</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                value={sequenceIntervalMs}
                onChangeText={setSequenceIntervalMs}
                placeholder="1000"
                placeholderTextColor="#9CA3AF"
              />
              <Text style={styles.inputHint}>Milisegundos (100 a 30000).</Text>
              {sequenceMode !== 'once' && (
                <>
                  <Text style={styles.modalSectionTitle}>Repeticiones</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={sequenceRepetitions}
                    onChangeText={setSequenceRepetitions}
                    placeholder="1"
                    placeholderTextColor="#9CA3AF"
                  />
                  <Text style={styles.inputHint}>
                    Usa 0 para repetir indefinidamente.
                  </Text>
                </>
              )}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.actionButton, styles.saveButton, styles.modalSaveButton]}
                  onPress={saveGroup}
                >
                  <Save size={16} color="white" />
                  <Text style={styles.actionButtonText}>Guardar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.deleteButton, styles.modalCancelButton]}
                  onPress={() => {
                    setIsGroupModalVisible(false);
                    setEditingGroupId(null);
                  }}
                >
                  <Text style={styles.actionButtonText}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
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
          <TouchableOpacity style={styles.wsResponseButton} onPress={resetExecutionState}>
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
  headerCopy: {
    flex: 1,
  },
  headerSubtitle: {
    color: '#D1D5DB',
    fontSize: 12,
    marginTop: 4,
  },
  headerActions: {
    flexDirection: 'row',
    marginLeft: 12,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  sectionDescription: {
    color: '#6B7280',
    fontSize: 13,
    marginTop: 4,
  },
  createGroupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  createGroupButtonText: {
    color: '#2563EB',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  groupCard: {
    backgroundColor: 'white',
    borderRadius: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  groupHeading: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  groupIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  groupInfo: {
    flex: 1,
    marginRight: 8,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
  },
  groupMeta: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 3,
  },
  groupIconButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  sequenceButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  sequenceButtonActive: {
    backgroundColor: '#EF4444',
  },
  groupContent: {
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    padding: 12,
  },
  orderHint: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 4,
    marginBottom: 8,
  },
  orderHintText: {
    color: '#6B7280',
    fontSize: 12,
    marginLeft: 5,
  },
  groupDescription: {
    color: '#6B7280',
    fontSize: 13,
    marginHorizontal: 4,
    marginBottom: 9,
  },
  sequenceStatus: {
    backgroundColor: '#DBEAFE',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginHorizontal: 4,
    marginBottom: 10,
  },
  sequenceStatusError: {
    backgroundColor: '#FEE2E2',
  },
  sequenceStatusCompleted: {
    backgroundColor: '#D1FAE5',
  },
  sequenceStatusText: {
    color: '#374151',
    fontSize: 12,
    fontWeight: '600',
  },
  groupEmptyText: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 18,
  },
  addPositionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 9,
    paddingVertical: 11,
    marginTop: 4,
  },
  addPositionText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 7,
  },
  ungroupedSection: {
    marginTop: 6,
    marginBottom: 12,
  },
  ungroupedHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 10,
  },
  ungroupedTitle: {
    fontSize: 16,
    color: '#4B5563',
    fontWeight: '700',
  },
  draggableRow: {
    position: 'relative',
    zIndex: 0,
  },
  draggableRowActive: {
    zIndex: 10,
    elevation: 8,
  },
  webReorderControls: {
    flexDirection: 'column',
    justifyContent: 'center',
    marginLeft: -9,
    marginRight: 6,
  },
  reorderButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
    marginVertical: 2,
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
  presetCardDragging: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#A5B4FC',
  },
  dragHandle: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    marginLeft: -9,
    marginRight: 6,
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
  sequenceModalContent: {
    maxHeight: '90%',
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
  sequenceModePicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  sequenceModeOption: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginRight: 8,
    marginBottom: 8,
  },
  sequenceModeOptionSelected: {
    borderColor: '#2563EB',
    backgroundColor: '#DBEAFE',
  },
  sequenceModeText: {
    color: '#4B5563',
    fontSize: 13,
  },
  sequenceModeTextSelected: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  inputHint: {
    color: '#6B7280',
    fontSize: 12,
    marginTop: -8,
    marginBottom: 12,
  },
  groupPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  groupPickerOption: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  groupPickerOptionSelected: {
    borderColor: '#2563EB',
    backgroundColor: '#DBEAFE',
  },
  groupPickerText: {
    color: '#4B5563',
    fontSize: 13,
  },
  groupPickerTextSelected: {
    color: '#1D4ED8',
    fontWeight: '700',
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