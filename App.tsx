/**
 * ETA Clock — Location-Based Alarm App
 *
 * Setup:
 * 1. Copy .env.example to .env and add your Google Maps API key
 * 2. Run: npm install
 * 3. Run: npx expo start
 *
 * Required Google Cloud APIs:
 *   - Maps SDK for Android / iOS
 *   - Directions API
 *   - Places API
 */

// IMPORTANT: The background location task must be imported at the top level
// so TaskManager registers it before any task can be executed.
import './src/tasks/locationTask';

import React, { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';

import AppNavigator from './src/navigation/AppNavigator';
import { requestNotificationPermissions } from './src/services/notificationService';
import { useAlarmStore } from './src/store/useAlarmStore';

export default function App() {
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const notificationListener = useRef<Notifications.Subscription>();
  const responseListener = useRef<Notifications.Subscription>();

  const { alarms, updateAlarmStatus, setActiveAlarm } = useAlarmStore();

  useEffect(() => {
    // Request notification permissions on launch
    requestNotificationPermissions();

    // Listen for incoming notifications while the app is foregrounded
    notificationListener.current = Notifications.addNotificationReceivedListener(
      (notification) => {
        const data = notification.request.content.data;
        if (data?.type === 'alarm_triggered') {
          // The background task will have already updated AsyncStorage;
          // we just need to sync the in-memory store from the persisted state.
          // Re-read is handled automatically by Zustand hydration on next render.
        }
      }
    );

    // Handle tapping a notification
    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      () => {
        // Navigation is handled naturally since the app opens to the last screen.
        // If needed, navigate to Home to show the triggered alarm.
      }
    );

    // When app comes to foreground, re-sync any alarms triggered in background
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        // Zustand persist will re-hydrate from AsyncStorage automatically
        useAlarmStore.persist.rehydrate();
      }
      appStateRef.current = nextState;
    });

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
      subscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor="#0F0E17" />
      <AppNavigator />
    </SafeAreaProvider>
  );
}
