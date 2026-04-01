import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alarm, AlarmStatus } from '../types';

interface AlarmStore {
  alarms: Alarm[];
  activeAlarmId: string | null;
  addAlarm: (alarm: Alarm) => void;
  updateAlarm: (id: string, patch: Partial<Alarm>) => void;
  removeAlarm: (id: string) => void;
  setActiveAlarm: (id: string | null) => void;
  getActiveAlarm: () => Alarm | undefined;
  updateAlarmStatus: (id: string, status: AlarmStatus, triggeredAt?: number) => void;
}

export const useAlarmStore = create<AlarmStore>()(
  persist(
    (set, get) => ({
      alarms: [],
      activeAlarmId: null,

      addAlarm: (alarm) =>
        set((s) => ({ alarms: [...s.alarms, alarm] })),

      updateAlarm: (id, patch) =>
        set((s) => ({
          alarms: s.alarms.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        })),

      removeAlarm: (id) =>
        set((s) => ({
          alarms: s.alarms.filter((a) => a.id !== id),
          activeAlarmId: s.activeAlarmId === id ? null : s.activeAlarmId,
        })),

      setActiveAlarm: (id) => set({ activeAlarmId: id }),

      getActiveAlarm: () => {
        const { alarms, activeAlarmId } = get();
        return alarms.find((a) => a.id === activeAlarmId);
      },

      updateAlarmStatus: (id, status, triggeredAt) =>
        set((s) => ({
          alarms: s.alarms.map((a) =>
            a.id === id
              ? { ...a, status, ...(triggeredAt !== undefined ? { triggeredAt } : {}) }
              : a
          ),
        })),
    }),
    {
      name: 'alarm-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
