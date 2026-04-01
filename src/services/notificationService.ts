import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestNotificationPermissions(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;

  const { status } = await Notifications.requestPermissionsAsync();

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alarm', {
      name: 'Location Alarms',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400],
      lightColor: '#6C63FF',
      sound: 'alarm',
    });
  }

  return status === 'granted';
}

export async function sendAlarmNotification(
  destinationName: string,
  body: string
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `⏰ ${destinationName}`,
      body,
      sound: Platform.OS === 'android' ? 'alarm' : 'default',
      data: { type: 'alarm_triggered' },
      priority: Notifications.AndroidNotificationPriority.MAX,
    },
    trigger: null, // fire immediately
  });
}
