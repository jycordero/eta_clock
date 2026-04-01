import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';

import { searchPlaces, getPlaceDetails, PlacePrediction } from '../services/mapsApi';
import { requestLocationPermissions, startBackgroundTracking } from '../services/locationService';
import { requestNotificationPermissions } from '../services/notificationService';
import { useAlarmStore } from '../store/useAlarmStore';
import { colors, spacing, radius, typography } from '../theme';
import { Alarm, AlarmTriggerType, TravelMode, Place } from '../types';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Step = 1 | 2 | 3;

const TRAVEL_MODES: { key: TravelMode; icon: string; label: string }[] = [
  { key: 'driving', icon: '🚗', label: 'Drive' },
  { key: 'transit', icon: '🚆', label: 'Transit' },
  { key: 'walking', icon: '🚶', label: 'Walk' },
];

const TRIGGER_TYPES: {
  key: AlarmTriggerType;
  icon: string;
  label: string;
  unit: string;
  defaultValue: number;
  min: number;
  max: number;
  transitOnly?: boolean;
}[] = [
  {
    key: 'eta',
    icon: '⏱',
    label: 'Minutes from destination (ETA)',
    unit: 'min',
    defaultValue: 10,
    min: 1,
    max: 120,
  },
  {
    key: 'distance',
    icon: '📍',
    label: 'Distance from destination',
    unit: 'km',
    defaultValue: 1,
    min: 0.1,
    max: 50,
  },
  {
    key: 'transit_stops',
    icon: '🚉',
    label: 'Stops remaining (transit)',
    unit: 'stop(s)',
    defaultValue: 1,
    min: 1,
    max: 30,
    transitOnly: true,
  },
];

// ─── Step indicator ───────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: Step }) {
  return (
    <View style={si.row}>
      {([1, 2, 3] as Step[]).map((s) => (
        <React.Fragment key={s}>
          <View style={[si.dot, current >= s && si.dotActive]}>
            <Text style={[si.dotNum, current >= s && si.dotNumActive]}>
              {s}
            </Text>
          </View>
          {s < 3 && (
            <View style={[si.line, current > s && si.lineActive]} />
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

const si = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dotActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  dotNum: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  dotNumActive: {
    color: colors.white,
  },
  line: {
    flex: 1,
    height: 2,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  lineActive: {
    backgroundColor: colors.primary,
  },
});

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function CreateAlarmScreen() {
  const navigation = useNavigation<Nav>();
  const { addAlarm, setActiveAlarm } = useAlarmStore();

  // Wizard state
  const [step, setStep] = useState<Step>(1);

  // Step 1 — destination
  const [query, setQuery] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const sessionToken = useRef(uuidv4());

  // Step 2 — travel mode + trigger type
  const [travelMode, setTravelMode] = useState<TravelMode>('transit');
  const [triggerType, setTriggerType] = useState<AlarmTriggerType>('transit_stops');

  // Step 3 — threshold
  const [threshold, setThreshold] = useState('1');
  const [starting, setStarting] = useState(false);

  const currentTriggerDef = TRIGGER_TYPES.find((t) => t.key === triggerType)!;

  // ── Step 1 handlers ──

  const handleSearchChange = useCallback(async (text: string) => {
    setQuery(text);
    setSelectedPlace(null);
    if (text.length < 2) {
      setPredictions([]);
      return;
    }
    setLoadingSearch(true);
    const results = await searchPlaces(text, sessionToken.current);
    setPredictions(results);
    setLoadingSearch(false);
  }, []);

  const handleSelectPrediction = async (pred: PlacePrediction) => {
    setLoadingSearch(true);
    const details = await getPlaceDetails(pred.placeId, sessionToken.current);
    setLoadingSearch(false);
    if (!details) {
      Alert.alert('Error', 'Could not fetch place details. Check your API key.');
      return;
    }
    const place: Place = {
      placeId: pred.placeId,
      name: pred.mainText,
      address: pred.secondaryText || details.address,
      location: details.location,
    };
    setSelectedPlace(place);
    setQuery(pred.mainText);
    setPredictions([]);
    // Refresh session token after a selection (billing best practice)
    sessionToken.current = uuidv4();
  };

  // ── Step 2 handlers ──

  const handleTravelMode = (mode: TravelMode) => {
    setTravelMode(mode);
    // auto-switch to a compatible trigger type
    if (mode !== 'transit' && triggerType === 'transit_stops') {
      setTriggerType('eta');
    }
  };

  // ── Step 3 — start alarm ──

  const handleStart = async () => {
    if (!selectedPlace) return;

    const value = parseFloat(threshold);
    if (isNaN(value) || value < currentTriggerDef.min) {
      Alert.alert(
        'Invalid value',
        `Minimum is ${currentTriggerDef.min} ${currentTriggerDef.unit}`
      );
      return;
    }

    setStarting(true);

    const locGranted = await requestLocationPermissions();
    if (!locGranted) {
      setStarting(false);
      Alert.alert(
        'Location Permission Required',
        'Please grant "Always" location access in Settings for background alarms to work.',
        [{ text: 'OK' }]
      );
      return;
    }

    const notifGranted = await requestNotificationPermissions();
    if (!notifGranted) {
      Alert.alert('Notification Permission', 'Notifications are required for the alarm to fire.');
    }

    const alarm: Alarm = {
      id: uuidv4(),
      label: selectedPlace.name,
      destination: selectedPlace,
      travelMode,
      trigger: { type: triggerType, threshold: value },
      status: 'active',
      createdAt: Date.now(),
    };

    addAlarm(alarm);
    setActiveAlarm(alarm.id);

    try {
      await startBackgroundTracking();
    } catch (err) {
      console.warn('Background tracking start error:', err);
    }

    setStarting(false);
    navigation.replace('ActiveAlarm', { alarmId: alarm.id });
  };

  // ── Render ──

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New Alarm</Text>
          <View style={{ width: 60 }} />
        </View>

        <StepIndicator current={step} />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── STEP 1 ── */}
          {step === 1 && (
            <View>
              <Text style={styles.stepTitle}>Where are you going?</Text>
              <View style={styles.searchRow}>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search destination…"
                  placeholderTextColor={colors.textSecondary}
                  value={query}
                  onChangeText={handleSearchChange}
                  autoFocus
                  returnKeyType="search"
                />
                {loadingSearch && (
                  <ActivityIndicator color={colors.primary} style={{ marginRight: 12 }} />
                )}
              </View>

              {predictions.length > 0 && (
                <View style={styles.predictions}>
                  {predictions.map((pred) => (
                    <TouchableOpacity
                      key={pred.placeId}
                      style={styles.predictionRow}
                      onPress={() => handleSelectPrediction(pred)}
                    >
                      <Text style={styles.predMain}>{pred.mainText}</Text>
                      {pred.secondaryText ? (
                        <Text style={styles.predSub} numberOfLines={1}>
                          {pred.secondaryText}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {selectedPlace && (
                <View style={styles.selectedCard}>
                  <Text style={styles.selectedIcon}>✅</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.selectedName}>{selectedPlace.name}</Text>
                    <Text style={styles.selectedAddress}>{selectedPlace.address}</Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* ── STEP 2 ── */}
          {step === 2 && (
            <View>
              <Text style={styles.stepTitle}>How are you travelling?</Text>

              <View style={styles.modeRow}>
                {TRAVEL_MODES.map(({ key, icon, label }) => (
                  <TouchableOpacity
                    key={key}
                    style={[styles.modeBtn, travelMode === key && styles.modeBtnActive]}
                    onPress={() => handleTravelMode(key)}
                  >
                    <Text style={styles.modeIcon}>{icon}</Text>
                    <Text style={[styles.modeLabel, travelMode === key && styles.modeLabelActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.stepTitle, { marginTop: spacing.lg }]}>
                Alert me when…
              </Text>

              {TRIGGER_TYPES.filter(
                (t) => !t.transitOnly || travelMode === 'transit'
              ).map((t) => (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.triggerRow, triggerType === t.key && styles.triggerRowActive]}
                  onPress={() => setTriggerType(t.key)}
                >
                  <View style={[styles.radio, triggerType === t.key && styles.radioActive]}>
                    {triggerType === t.key && <View style={styles.radioDot} />}
                  </View>
                  <Text style={styles.triggerIcon}>{t.icon}</Text>
                  <Text style={[styles.triggerLabel, triggerType === t.key && styles.triggerLabelActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* ── STEP 3 ── */}
          {step === 3 && selectedPlace && (
            <View>
              <Text style={styles.stepTitle}>Set your threshold</Text>

              <View style={styles.thresholdCard}>
                <Text style={styles.thresholdIcon}>{currentTriggerDef.icon}</Text>
                <Text style={styles.thresholdPrompt}>
                  Alert me when there{' '}
                  {currentTriggerDef.key === 'transit_stops' ? 'are' : 'is'}…
                </Text>
                <View style={styles.thresholdRow}>
                  <TextInput
                    style={styles.thresholdInput}
                    value={threshold}
                    onChangeText={setThreshold}
                    keyboardType="numeric"
                    selectTextOnFocus
                  />
                  <Text style={styles.thresholdUnit}>{currentTriggerDef.unit}</Text>
                  <Text style={styles.thresholdUnitSuffix}>
                    {currentTriggerDef.key === 'eta'
                      ? 'remaining'
                      : currentTriggerDef.key === 'distance'
                      ? 'to destination'
                      : 'left'}
                  </Text>
                </View>
              </View>

              {/* Summary card */}
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>ALARM SUMMARY</Text>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryKey}>Destination</Text>
                  <Text style={styles.summaryVal}>{selectedPlace.name}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryKey}>Travel mode</Text>
                  <Text style={styles.summaryVal}>
                    {TRAVEL_MODES.find((m) => m.key === travelMode)?.icon}{' '}
                    {travelMode.charAt(0).toUpperCase() + travelMode.slice(1)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryKey}>Alert when</Text>
                  <Text style={styles.summaryVal}>
                    {threshold} {currentTriggerDef.unit}{' '}
                    {currentTriggerDef.key === 'eta'
                      ? 'ETA remaining'
                      : currentTriggerDef.key === 'distance'
                      ? 'from destination'
                      : 'stop(s) left'}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Bottom navigation */}
        <View style={styles.footer}>
          {step > 1 && (
            <TouchableOpacity
              style={styles.footerBack}
              onPress={() => setStep((s) => (s - 1) as Step)}
            >
              <Text style={styles.footerBackText}>Back</Text>
            </TouchableOpacity>
          )}

          {step < 3 ? (
            <TouchableOpacity
              style={[
                styles.footerNext,
                step === 1 && !selectedPlace && styles.footerNextDisabled,
              ]}
              disabled={step === 1 && !selectedPlace}
              onPress={() => setStep((s) => (s + 1) as Step)}
            >
              <Text style={styles.footerNextText}>Next →</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.footerNext, styles.footerStart]}
              onPress={handleStart}
              disabled={starting}
            >
              {starting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.footerNextText}>▶  Start Alarm</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: 4, width: 60 },
  backText: { color: colors.primary, fontSize: 16 },
  headerTitle: { ...typography.h3 },
  content: { padding: spacing.md, paddingBottom: 120 },
  stepTitle: { ...typography.h2, marginBottom: spacing.md },

  // Search
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing.md,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    paddingVertical: 14,
  },
  predictions: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  predictionRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  predMain: { ...typography.body },
  predSub: { ...typography.caption, marginTop: 2 },
  selectedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '22',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.md,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  selectedIcon: { fontSize: 20 },
  selectedName: { ...typography.h3, color: colors.primary },
  selectedAddress: { ...typography.caption, marginTop: 2 },

  // Travel mode
  modeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 4,
  },
  modeBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '22',
  },
  modeIcon: { fontSize: 26 },
  modeLabel: { ...typography.caption, fontWeight: '600' },
  modeLabelActive: { color: colors.primary },

  // Trigger type
  triggerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  triggerRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '15',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  triggerIcon: { fontSize: 20 },
  triggerLabel: { ...typography.body, flex: 1 },
  triggerLabelActive: { color: colors.primary, fontWeight: '600' },

  // Threshold
  thresholdCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  thresholdIcon: { fontSize: 40 },
  thresholdPrompt: { ...typography.body, color: colors.textSecondary },
  thresholdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  thresholdInput: {
    color: colors.text,
    fontSize: 40,
    fontWeight: '700',
    textAlign: 'center',
    minWidth: 80,
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
    paddingBottom: 4,
  },
  thresholdUnit: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: '600',
  },
  thresholdUnitSuffix: { ...typography.body, color: colors.textSecondary },

  // Summary
  summaryCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryLabel: { ...typography.label, textTransform: 'uppercase', letterSpacing: 1 },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryKey: { ...typography.caption },
  summaryVal: { ...typography.body, fontWeight: '600' },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: spacing.md,
    paddingBottom: spacing.lg,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  footerBack: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  footerBackText: { color: colors.textSecondary, fontSize: 15, fontWeight: '600' },
  footerNext: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: spacing.md,
    borderRadius: radius.full,
    alignItems: 'center',
  },
  footerNextDisabled: { backgroundColor: colors.border },
  footerStart: { backgroundColor: colors.success },
  footerNextText: { color: colors.white, fontSize: 16, fontWeight: '700' },
});
