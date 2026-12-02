import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { WebSocketProvider } from '@/contexts/WebSocketContext';

export default function RootLayout() {
  useFrameworkReady();

  return (
    <WebSocketProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="+not-found" />
      </Stack>
      <StatusBar style="auto" />
    </WebSocketProvider>
  );
}
