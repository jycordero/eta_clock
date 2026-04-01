/**
 * Background location task.
 *
 * NOTE: This file must be imported at the very top level of the app (App.tsx)
 * so that the task is registered before expo-task-manager needs it.
 *
 * The task reads/writes AsyncStorage directly instead of going through
 * the Zustand store, because background tasks may run in a fresh JS context
 * on iOS where the in-memory store has not hydrated yet.
 */
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getRouteInfo } from '../services/mapsApi';
import { sendAlarmNotification } from '../services/notificationService';
import { haversineDistance } from '../utils/geo';
import { Alarm } from '../types';

export const LOCATION_TASK_NAME = 'bg-location-alarm';

// ─── Helpers to read/write persisted Zustand state directly ──────────────────

async function readActiveAlarm(): Promise<Alarm | null> {
  try {
    const raw = await AsyncStorage.getItem('alarm-storage');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state?.activeAlarmId) return null;
    return (
      (state.alarms as Alarm[]).find((a) => a.id === state.activeAlarmId) ??
      null
    );
  } catch {
    return null;
  }
}

async function markAlarmTriggered(alarmId: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem('alarm-storage');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state) return;

    state.alarms = (state.alarms as Alarm[]).map((a) =>
      a.id === alarmId
        ? { ...a, status: 'triggered', triggeredAt: Date.now() }
        : a
    );
    state.activeAlarmId = null;

    await AsyncStorage.setItem('alarm-storage', JSON.stringify(parsed));
  } catch {
    /* best-effort */
  }
}

// ─── Task definition ──────────────────────────────────────────────────────────

TaskManager.defineTask(
  LOCATION_TASK_NAME,
  async ({ data, error }: TaskManager.TaskManagerTaskBody<{ locations: Location.LocationObject[] }>) => {
    if (error) {
      console.warn('[locationTask] error:', error.message);
      return;
    }

    const locations = data?.locations;
    if (!locations?.length) return;

    const alarm = await readActiveAlarm();
    if (!alarm || alarm.status !== 'active') return;

    const latest = locations[locations.length - 1];
    const origin = {
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
    };

    const { trigger, destination, travelMode } = alarm;
    let shouldTrigger = false;
    let notificationBody = '';

    try {
      if (trigger.type === 'distance') {
        const distKm = haversineDistance(origin, destination.location);
        if (distKm <= trigger.threshold) {
          shouldTrigger = true;
          const meters = Math.round(distKm * 1000);
          notificationBody = `You are ${meters < 1000 ? `${meters}m` : `${distKm.toFixed(1)}km`} from ${destination.name}`;
        }
      } else {
        const route = await getRouteInfo(origin, destination.location, travelMode);
        if (!route) return;

        if (trigger.type === 'eta' && route.durationMinutes <= trigger.threshold) {
          shouldTrigger = true;
          notificationBody =
            route.durationMinutes <= 1
              ? `You are almost at ${destination.name}!`
              : `${route.durationMinutes} min remaining to ${destination.name}`;
        } else if (
          trigger.type === 'transit_stops' &&
          route.remainingStops !== undefined &&
          route.remainingStops <= trigger.threshold
        ) {
          shouldTrigger = true;
          notificationBody =
            route.remainingStops === 0
              ? `Your stop is next: ${destination.name}`
              : `${route.remainingStops} stop${route.remainingStops === 1 ? '' : 's'} remaining to ${destination.name}`;
        }
      }

      if (shouldTrigger) {
        await markAlarmTriggered(alarm.id);
        await sendAlarmNotification(destination.name, notificationBody);
      }
    } catch (err) {
      console.warn('[locationTask] check error:', err);
    }
  }
);
