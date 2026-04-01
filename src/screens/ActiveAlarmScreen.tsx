import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { getCurrentLocation, stopBackgroundTracking } from '../services/locationService';
import { getRouteInfo } from '../services/mapsApi';
import { useAlarmStore } from '../store/useAlarmStore';
import { decodePolyline } from '../utils/polyline';
import { haversineDistance } from '../utils/geo';
import { colors, spacing, radius, typography } from '../theme';
import { RouteInfo, LatLng, TravelMode, Alarm } from '../types';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'ActiveAlarm'>;

const { height: SCREEN_H } = Dimensions.get('window');

const TRAVEL_ICON: Record<TravelMode, string> = {
  driving: '🚗',
  transit: '🚆',
  walking: '🚶',
};

function StatBox({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <View style={sb.box}>
      <Text style={sb.value}>{value}</Text>
      <Text style={sb.unit}>{unit}</Text>
      <Text style={sb.label}>{label}</Text>
    </View>
  );
}

const sb = StyleSheet.create({
  box: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  value: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '700',
  },
  unit: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 11,
  },
});

export default function ActiveAlarmScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { alarmId } = route.params;

  const { alarms, updateAlarmStatus, setActiveAlarm } = useAlarmStore();
  const alarm = alarms.find((a) => a.id === alarmId) as Alarm | undefined;

  const mapRef = useRef<MapView>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [currentPos, setCurrentPos] = useState<LatLng | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [polylineCoords, setPolylineCoords] = useState<LatLng[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggered, setTriggered] = useState(alarm?.status === 'triggered');

  // Detect if alarm was triggered in the background
  useEffect(() => {
    if (alarm?.status === 'triggered') {
      setTriggered(true);
    }
  }, [alarm?.status]);

  const refresh = useCallback(async () => {
    if (!alarm) return;

    const loc = await getCurrentLocation();
    if (!loc) return;

    const pos: LatLng = {
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    };
    setCurrentPos(pos);

    const info = await getRouteInfo(pos, alarm.destination.location, alarm.travelMode);
    if (info) {
      setRouteInfo(info);
      if (info.polyline) {
        setPolylineCoords(decodePolyline(info.polyline));
      }

      // Check trigger in foreground too (belt-and-suspenders)
      const { trigger } = alarm;
      if (trigger.type === 'distance') {
        const distKm = haversineDistance(pos, alarm.destination.location);
        if (distKm <= trigger.threshold && alarm.status === 'active') {
          handleTriggered();
        }
      } else if (trigger.type === 'eta' && info.durationMinutes <= trigger.threshold) {
        if (alarm.status === 'active') handleTriggered();
      } else if (
        trigger.type === 'transit_stops' &&
        info.remainingStops !== undefined &&
        info.remainingStops <= trigger.threshold
      ) {
        if (alarm.status === 'active') handleTriggered();
      }
    }

    setLoading(false);

    // Fit map to show both markers
    if (mapRef.current && pos) {
      mapRef.current.fitToCoordinates(
        [pos, alarm.destination.location],
        { edgePadding: { top: 80, right: 40, bottom: SCREEN_H * 0.45, left: 40 }, animated: true }
      );
    }
  }, [alarm]);

  const handleTriggered = useCallback(() => {
    if (!alarm || alarm.status !== 'active') return;
    updateAlarmStatus(alarm.id, 'triggered', Date.now());
    setActiveAlarm(null);
    setTriggered(true);
    if (intervalRef.current) clearInterval(intervalRef.current);
    stopBackgroundTracking();
  }, [alarm]);

  // Initial load + polling every 60 s
  useEffect(() => {
    refresh();
    intervalRef.current = setInterval(refresh, 60_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [refresh]);

  const handleStop = () => {
    Alert.alert('Stop Alarm', 'Are you sure you want to stop this alarm?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: async () => {
          if (intervalRef.current) clearInterval(intervalRef.current);
          await stopBackgroundTracking();
          if (alarm) {
            updateAlarmStatus(alarm.id, 'dismissed');
            setActiveAlarm(null);
          }
          navigation.goBack();
        },
      },
    ]);
  };

  if (!alarm) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={typography.h3}>Alarm not found.</Text>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={{ color: colors.primary, marginTop: 12 }}>Go back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const distKm = currentPos
    ? haversineDistance(currentPos, alarm.destination.location)
    : null;

  return (
    <View style={styles.container}>
      {/* MAP */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        showsUserLocation
        showsMyLocationButton={false}
        customMapStyle={darkMapStyle}
        initialRegion={{
          latitude: alarm.destination.location.latitude,
          longitude: alarm.destination.location.longitude,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        }}
      >
        {/* Route polyline */}
        {polylineCoords.length > 0 && (
          <Polyline
            coordinates={polylineCoords}
            strokeColor={colors.primary}
            strokeWidth={3}
          />
        )}

        {/* Destination marker */}
        <Marker
          coordinate={alarm.destination.location}
          title={alarm.destination.name}
          description={alarm.destination.address}
          pinColor={triggered ? colors.warning : colors.primary}
        />
      </MapView>

      {/* Header overlay */}
      <SafeAreaView style={styles.headerOverlay} edges={['top']}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.headerContent}>
          <Text style={styles.headerDest} numberOfLines={1}>
            {TRAVEL_ICON[alarm.travelMode]}  {alarm.destination.name}
          </Text>
          <View style={[styles.statusPill, triggered && styles.statusPillTriggered]}>
            <View style={[styles.statusDot, triggered && styles.statusDotTriggered]} />
            <Text style={[styles.statusText, triggered && styles.statusTextTriggered]}>
              {triggered ? 'TRIGGERED' : 'ACTIVE'}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      {/* TRIGGERED BANNER */}
      {triggered && (
        <View style={styles.triggeredBanner}>
          <Text style={styles.triggeredIcon}>⏰</Text>
          <Text style={styles.triggeredText}>Alarm triggered!</Text>
        </View>
      )}

      {/* BOTTOM SHEET */}
      <View style={styles.sheet}>
        {/* Stats row */}
        <View style={styles.statsRow}>
          <StatBox
            value={routeInfo ? String(routeInfo.durationMinutes) : '--'}
            unit="min"
            label="ETA"
          />
          <StatBox
            value={distKm != null ? (distKm < 1 ? `${Math.round(distKm * 1000)}` : distKm.toFixed(1)) : '--'}
            unit={distKm != null && distKm < 1 ? 'm' : 'km'}
            label="Distance"
          />
          {alarm.travelMode === 'transit' && (
            <StatBox
              value={routeInfo?.remainingStops != null ? String(routeInfo.remainingStops) : '--'}
              unit="stops"
              label="Remaining"
            />
          )}
        </View>

        {/* Trigger info */}
        <View style={styles.triggerInfo}>
          <Text style={styles.triggerInfoLabel}>Alert when</Text>
          <Text style={styles.triggerInfoValue}>
            {alarm.trigger.type === 'eta' && `${alarm.trigger.threshold} min ETA remaining`}
            {alarm.trigger.type === 'distance' && `${alarm.trigger.threshold} km from destination`}
            {alarm.trigger.type === 'transit_stops' &&
              `${alarm.trigger.threshold} stop${alarm.trigger.threshold === 1 ? '' : 's'} remaining`}
          </Text>
        </View>

        {triggered ? (
          <TouchableOpacity style={styles.dismissBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.dismissBtnText}>Dismiss</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.stopBtn} onPress={handleStop}>
            <Text style={styles.stopBtnText}>■  Stop Alarm</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flex: 1, backgroundColor: colors.bg },
  map: {
    flex: 1,
  },
  // Header overlay
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(15,14,23,0.85)',
    gap: spacing.sm,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backBtnText: { color: colors.text, fontSize: 22, lineHeight: 26 },
  headerContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerDest: { ...typography.h3, flex: 1, marginRight: spacing.sm },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '33',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  statusPillTriggered: {
    backgroundColor: colors.warning + '33',
    borderColor: colors.warning,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  statusDotTriggered: { backgroundColor: colors.warning },
  statusText: { color: colors.primary, fontSize: 10, fontWeight: '700' },
  statusTextTriggered: { color: colors.warning },

  // Triggered banner
  triggeredBanner: {
    position: 'absolute',
    top: 100,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    shadowColor: colors.warning,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 12,
    elevation: 8,
  },
  triggeredIcon: { fontSize: 20 },
  triggeredText: { color: '#000', fontWeight: '700', fontSize: 16 },

  // Bottom sheet
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15,14,23,0.96)',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? 36 : spacing.lg,
    gap: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  triggerInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
  },
  triggerInfoLabel: { ...typography.caption },
  triggerInfoValue: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
    marginLeft: spacing.sm,
  },
  stopBtn: {
    backgroundColor: colors.error,
    borderRadius: radius.full,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  stopBtnText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  dismissBtn: {
    backgroundColor: colors.success,
    borderRadius: radius.full,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  dismissBtnText: { color: colors.white, fontSize: 16, fontWeight: '700' },
});

// ─── Dark map style ───────────────────────────────────────────────────────────

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#1C1B2E' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0F0E17' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#A7A9BE' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#252438' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#2D2B45' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2D2B45' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0F0E17' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#252438' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#1C1B2E' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6C63FF' }] },
];
