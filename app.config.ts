import { ExpoConfig, ConfigContext } from 'expo/config';

const googleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'ETA Clock',
  slug: 'eta-clock',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  splash: {
    backgroundColor: '#0F0E17',
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.etaclock.app',
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'ETA Clock needs your location to monitor your journey and trigger alarms.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'ETA Clock needs background location access to trigger alarms while the app is in the background.',
      NSLocationAlwaysUsageDescription:
        'ETA Clock needs background location access to trigger alarms while the app is in the background.',
      UIBackgroundModes: ['location', 'fetch'],
    },
    config: {
      googleMapsApiKey,
    },
  },
  android: {
    package: 'com.etaclock.app',
    adaptiveIcon: {
      backgroundColor: '#0F0E17',
    },
    permissions: [
      'ACCESS_FINE_LOCATION',
      'ACCESS_COARSE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'VIBRATE',
      'RECEIVE_BOOT_COMPLETED',
    ],
    config: {
      googleMaps: {
        apiKey: googleMapsApiKey,
      },
    },
  },
  plugins: [
    [
      'expo-location',
      {
        locationAlwaysAndWhenInUsePermission:
          'ETA Clock needs background location access to trigger alarms while the app is in the background.',
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#6C63FF',
        sounds: ['./assets/alarm.wav'],
      },
    ],
  ],
});
