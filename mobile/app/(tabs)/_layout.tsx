import { Tabs } from 'expo-router';
import { Settings, Hand, Home, Gamepad2, Lightbulb } from 'lucide-react-native';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWebSocketContext } from '@/contexts/WebSocketContext';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { sendCommand } = useWebSocketContext();

  const handleEmergencyStop = () => {
    sendCommand({ cmd: 'emergency_stop' });
  };

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#2563EB',
          tabBarInactiveTintColor: '#6B7280',
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopColor: '#E5E7EB',
            height: 80,
            paddingBottom: 20,
            paddingTop: 8,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Manual',
            tabBarIcon: ({ size, color }) => (
              <Hand size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="homing"
          options={{
            title: 'Homing',
            tabBarIcon: ({ size, color }) => (
              <Home size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="presets"
          options={{
            title: 'Presets',
            tabBarIcon: ({ size, color }) => (
              <Settings size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="joystick"
          options={{
            title: 'Joysticks',
            tabBarIcon: ({ size, color }) => (
              <Gamepad2 size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="lighting"
          options={{
            title: 'Luz',
            tabBarIcon: ({ size, color }) => (
              <Lightbulb size={size} color={color} />
            ),
          }}
        />
      </Tabs>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Parada de emergencia"
        activeOpacity={0.75}
        style={[styles.emergencyButton, { bottom: 92 + insets.bottom }]}
        onPress={handleEmergencyStop}
      >
        <Text style={styles.emergencyText}>PARAR</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emergencyButton: {
    position: 'absolute',
    right: 16,
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    zIndex: 1000,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  emergencyText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },
});