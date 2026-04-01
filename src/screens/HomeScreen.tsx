import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useAlarmStore } from '../store/useAlarmStore';
import { stopBackgroundTracking } from '../services/locationService';
import { colors, spacing, radius, typography } from '../theme';
import { Alarm, TravelMode } from '../types';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const TRAVEL_ICON: Record<TravelMode, string> = {
  driving: '🚗',
  transit: '🚆',
  walking: '🚶',
};

function triggerLabel(alarm: Alarm): string {
  const { trigger } = alarm;
  switch (trigger.type) {
    case 'eta':
      return `Alert: ${trigger.threshold} min ETA`;
    case 'distance':
      return `Alert: ${trigger.threshold} km away`;
    case 'transit_stops':
      return `Alert: ${trigger.threshold} stop${trigger.threshold === 1 ? '' : 's'} left`;
  }
}

function statusColor(alarm: Alarm): string {
  switch (alarm.status) {
    case 'active':
      return colors.primary;
    case 'triggered':
      return colors.warning;
    case 'dismissed':
      return colors.textSecondary;
    default:
      return colors.textSecondary;
  }
}

function statusLabel(alarm: Alarm): string {
  switch (alarm.status) {
    case 'active':
      return 'ACTIVE';
    case 'triggered':
      return 'TRIGGERED';
    case 'dismissed':
      return 'DONE';
    default:
      return 'IDLE';
  }
}

// ─── Alarm card ───────────────────────────────────────────────────────────────

function AlarmCard({ alarm, onView, onStop, onDelete }: {
  alarm: Alarm;
  onView: () => void;
  onStop: () => void;
  onDelete: () => void;
}) {
  const isActive = alarm.status === 'active';
  const dotColor = statusColor(alarm);

  return (
    <TouchableOpacity
      style={[styles.card, isActive && styles.cardActive]}
      onPress={onView}
      onLongPress={onDelete}
      activeOpacity={0.8}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardIcon}>
            {TRAVEL_ICON[alarm.travelMode]}
          </Text>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {alarm.destination.name}
          </Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: dotColor + '33', borderColor: dotColor }]}>
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <Text style={[styles.statusText, { color: dotColor }]}>
            {statusLabel(alarm)}
          </Text>
        </View>
      </View>

      <Text style={styles.cardAddress} numberOfLines={1}>
        {alarm.destination.address}
      </Text>
      <Text style={styles.cardTrigger}>{triggerLabel(alarm)}</Text>

      {isActive && (
        <View style={styles.cardActions}>
          <TouchableOpacity style={styles.btnView} onPress={onView}>
            <Text style={styles.btnViewText}>View Map</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btnStop} onPress={onStop}>
            <Text style={styles.btnStopText}>Stop</Text>
          </TouchableOpacity>
        </View>
      )}
    </TouchableOpacity>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { alarms, activeAlarmId, removeAlarm, updateAlarmStatus, setActiveAlarm } =
    useAlarmStore();

  // Re-render when the screen comes back into focus so triggered alarms refresh
  useFocusEffect(useCallback(() => {}, []));

  const activeAlarms = alarms.filter((a) => a.status === 'active');
  const pastAlarms = alarms.filter((a) => a.status !== 'active');

  const handleStop = async (alarm: Alarm) => {
    Alert.alert('Stop Alarm', `Stop the alarm for "${alarm.destination.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: async () => {
          await stopBackgroundTracking();
          updateAlarmStatus(alarm.id, 'dismissed');
          setActiveAlarm(null);
        },
      },
    ]);
  };

  const handleDelete = (alarm: Alarm) => {
    if (alarm.status === 'active') {
      Alert.alert('Cannot Delete', 'Stop the alarm first before deleting it.');
      return;
    }
    Alert.alert('Delete Alarm', `Delete alarm for "${alarm.destination.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => removeAlarm(alarm.id),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bg} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>ETA Clock</Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => navigation.navigate('CreateAlarm')}
        >
          <Text style={styles.addBtnText}>＋</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={[...activeAlarms, ...pastAlarms]}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>⏰</Text>
            <Text style={styles.emptyTitle}>No alarms yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap + to set a location-based alarm
            </Text>
            <TouchableOpacity
              style={styles.emptyBtn}
              onPress={() => navigation.navigate('CreateAlarm')}
            >
              <Text style={styles.emptyBtnText}>Create Alarm</Text>
            </TouchableOpacity>
          </View>
        }
        ListHeaderComponent={
          alarms.length > 0 ? (
            <Text style={styles.sectionLabel}>
              {activeAlarms.length > 0 ? 'Active' : 'Alarms'}
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <AlarmCard
            alarm={item}
            onView={() =>
              item.status === 'active'
                ? navigation.navigate('ActiveAlarm', { alarmId: item.id })
                : undefined
            }
            onStop={() => handleStop(item)}
            onDelete={() => handleDelete(item)}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: {
    ...typography.h1,
    color: colors.primary,
    letterSpacing: 0.5,
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: {
    color: colors.white,
    fontSize: 22,
    lineHeight: 26,
  },
  list: {
    padding: spacing.md,
    flexGrow: 1,
  },
  sectionLabel: {
    ...typography.label,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  // Card
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardActive: {
    borderColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  cardIcon: {
    fontSize: 18,
    marginRight: 6,
  },
  cardTitle: {
    ...typography.h3,
    flex: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  cardAddress: {
    ...typography.caption,
    marginBottom: 4,
  },
  cardTrigger: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  btnView: {
    flex: 1,
    backgroundColor: colors.primary + '22',
    borderRadius: radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  btnViewText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  btnStop: {
    flex: 1,
    backgroundColor: colors.error + '22',
    borderRadius: radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.error,
  },
  btnStopText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  // Empty state
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    gap: spacing.sm,
  },
  emptyIcon: {
    fontSize: 56,
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    ...typography.h2,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.full,
  },
  emptyBtnText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
});
