import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  NativeStackNavigationOptions,
} from '@react-navigation/native-stack';

import HomeScreen from '../screens/HomeScreen';
import CreateAlarmScreen from '../screens/CreateAlarmScreen';
import ActiveAlarmScreen from '../screens/ActiveAlarmScreen';
import { colors } from '../theme';

export type RootStackParamList = {
  Home: undefined;
  CreateAlarm: undefined;
  ActiveAlarm: { alarmId: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const defaultOptions: NativeStackNavigationOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: colors.bg },
  animation: 'slide_from_right',
};

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={defaultOptions}>
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen
          name="CreateAlarm"
          component={CreateAlarmScreen}
          options={{ animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="ActiveAlarm" component={ActiveAlarmScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
