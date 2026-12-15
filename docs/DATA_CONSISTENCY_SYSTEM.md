# Data Consistency and Conflict Resolution System

## Overview

The Data Consistency System ensures that physical activity data is perfectly synchronized across the entire app without any discrepancies or double-counting. It reconciles data from multiple sources:

- **Live Pedometer**: Real-time steps during active missions (Expo Sensors)
- **Health Apps**: Daily totals from Apple Health / Google Fit
- **Mission History**: Completed missions stored in the database
- **Active Missions**: In-progress mission tracking

## Architecture

### Core Components

#### 1. **ActivitySyncManager** (`services/activitySyncManager.ts`)
The single source of truth for all activity data. This service:
- Fetches data from health apps and mission history
- Reconciles conflicting data sources
- Prevents double-counting by tracking mission time ranges
- Provides unified snapshots of activity data
- Maintains smooth transitions to prevent UI jumps

#### 2. **useActivitySync** (`hooks/useActivitySync.ts`)
React hook that:
- Initializes and manages the sync manager
- Provides automatic periodic syncing
- Handles app foreground/background transitions
- Exposes unified activity snapshot to components

#### 3. **useMissionActivitySync** (`hooks/useMissionActivitySync.ts`)
Integration hook that:
- Updates the sync manager with live mission progress
- Registers completed missions to prevent double-counting
- Ensures active mission steps are included in the unified totals

### Data Flow

```
┌─────────────────┐
│  Apple Health/  │
│  Google Fit     │◄──── Periodic sync (5 minutes)
└────────┬────────┘
         │
         ▼
┌────────────────────┐      ┌──────────────────┐
│ ActivitySyncManager│◄─────│ Mission History  │
│  (Single Source    │      │  (Completed)     │
│   of Truth)        │      └──────────────────┘
└────────┬───────────┘
         │                  ┌──────────────────┐
         │◄─────────────────│ Active Mission   │
         │  Live updates    │  (usePedometer)  │
         │                  └──────────────────┘
         ▼
┌────────────────────┐
│ Unified Snapshot   │
│  ├─ totalSteps     │
│  ├─ missionSteps   │
│  ├─ passiveSteps   │
│  └─ activeMission  │
└────────┬───────────┘
         │
         ▼
┌────────────────────┐
│  UI Components     │
│  ├─ Journal        │
│  ├─ HUD            │
│  └─ Activity Rings │
└────────────────────┘
```

## Conflict Resolution Strategy

### Problem: Double Counting

When a user completes a mission with 1,000 steps:
1. The mission is saved with `stepsCompleted: 1000`
2. The health app also records those same 1,000 steps
3. Without reconciliation, we'd show 2,000 total steps ❌

### Solution: Intelligent Reconciliation

The system uses a "prefer-mission" strategy:

```typescript
if (healthSteps > missionSteps) {
  // User walked outside of missions
  passiveSteps = healthSteps - missionSteps;
  totalSteps = healthSteps; // Health app is comprehensive
} else {
  // Mission tracking captured more than health (edge case)
  passiveSteps = 0;
  totalSteps = missionSteps; // Use mission data
}
```

**Result**: Each step is counted exactly once ✅

## Key Features

### 1. Smooth Transitions

The system prevents jarring "jumps" in displayed numbers:

```typescript
// Numbers animate smoothly instead of jumping
<SmoothActivityCounter
  value={snapshot.totalSteps}
  duration={500} // 500ms transition
/>
```

### 2. Real-Time Updates

Active mission progress is reflected immediately:

```typescript
// Called every time steps change during a mission
activitySyncManager.updateActiveMission(
  stepsInMission,
  distanceInMission
);
```

### 3. Mission Time Tracking

The system tracks when missions occurred to prevent future double-counting:

```typescript
interface MissionTimeRange {
  missionId: string;
  startTime: Date;
  endTime: Date;
  steps: number;
}
```

### 4. Data Breakdown

Users can see where their steps came from:

```typescript
snapshot = {
  totalSteps: 5000,
  passiveSteps: 3000,    // From health app (non-mission)
  missionSteps: 1500,    // From completed missions
  activeMissionSteps: 500 // From current mission
}
```

## Usage

### In Components

```tsx
import { useActivitySync } from '@/hooks/useActivitySync';

function MyComponent() {
  const { snapshot, isSyncing, sync } = useActivitySync({
    autoSync: true,
    syncInterval: 5 * 60 * 1000, // 5 minutes
  });

  if (!snapshot) return <Loading />;

  return (
    <View>
      <Text>Total Steps: {snapshot.totalSteps}</Text>
      <Text>Mission Steps: {snapshot.missionSteps}</Text>
      <Text>Passive Steps: {snapshot.passiveSteps}</Text>

      {snapshot.activeMissionSteps > 0 && (
        <Text>Active Mission: +{snapshot.activeMissionSteps}</Text>
      )}

      <Button onPress={() => sync(true)}>Refresh</Button>
    </View>
  );
}
```

### In Mission Tracking

```tsx
import { useMissionActivitySync } from '@/hooks/useMissionActivitySync';

function MissionScreen() {
  const { activeMission } = useMission();

  // Automatically syncs mission progress
  useMissionActivitySync({
    activeMission,
    isCompleted: missionState === 'completed',
  });

  // Rest of component...
}
```

### Registering Completed Missions

```typescript
import { registerCompletedMissionWithSync } from '@/hooks/useMissionActivitySync';

async function completeMission() {
  const completedMission = {
    id: '...',
    stepsCompleted: 1000,
    startedAt: '...',
    completedAt: '...',
    // ...
  };

  // Save to database
  await saveCompletedMission(completedMission);

  // Register with sync manager
  await registerCompletedMissionWithSync(completedMission);
}
```

## UI Components

### EnhancedSyncIndicator

Shows detailed sync status with data source breakdown:

```tsx
<EnhancedSyncIndicator
  snapshot={activitySnapshot}
  isSyncing={isSyncing}
/>
```

Features:
- Last sync time
- Data source breakdown (Health App, Missions, Active Mission)
- Live indicator for active missions
- Warning if health sync is not enabled

### UnifiedActivityDashboard

Comprehensive activity display:

```tsx
<UnifiedActivityDashboard
  snapshot={activitySnapshot}
  onRefresh={() => sync(true)}
/>
```

Features:
- Smooth animated counters
- Progress bars for goals
- Data source legend
- Visual breakdown of passive vs. active activity

### SmoothActivityCounter

Animated number counter with smooth transitions:

```tsx
<SmoothActivityCounter
  value={steps}
  duration={500}
  formatter={(v) => v.toLocaleString()}
/>
```

Prevents jarring jumps when data syncs in the background.

## Configuration

### Sync Intervals

```typescript
// Default: 5 minutes
const { snapshot } = useActivitySync({
  syncInterval: 5 * 60 * 1000,
});

// For real-time updates
const { snapshot } = useActivitySync({
  syncInterval: 30 * 1000, // 30 seconds
});
```

### Conflict Resolution Strategy

```typescript
activitySyncManager.setConfig({
  conflictResolution: 'prefer-mission', // Default
  // or 'prefer-health'
  // or 'additive'
});
```

### Debug Mode

```typescript
const { snapshot } = useActivitySync({
  debug: true, // Enables detailed logging
});
```

## Performance Considerations

### Minimal Re-renders

The system uses ref-based tracking to avoid unnecessary re-renders:

```typescript
// Only updates when steps change by ≥5
if (Math.abs(newSteps - lastSteps) >= 5) {
  updateSnapshot();
}
```

### Optimistic Updates

Active mission progress updates immediately without waiting for database:

```typescript
// Instant UI update
activitySyncManager.updateActiveMission(steps, distance);

// Background database save
saveProgress().catch(error => queue(error));
```

### Offline Support

The system queues failed syncs for retry:

```typescript
try {
  await syncToDatabase();
} catch (error) {
  await queueForRetry(data);
}
```

## Testing

### Manual Testing

1. Complete a mission with X steps
2. Check health app shows X steps
3. Verify journal shows X steps total (not 2X)
4. Start a new mission
5. Verify live counter updates immediately
6. Complete the second mission
7. Verify totals are cumulative without double-counting

### Edge Cases Handled

- ✅ Health app reports fewer steps than mission (mission takes priority)
- ✅ Midnight reset (tracking resets at 00:00)
- ✅ App backgrounded during mission (progress saved)
- ✅ Multiple missions in one day (all counted correctly)
- ✅ Mission cancelled mid-way (no partial counting)
- ✅ Health sync disabled (graceful degradation)

## Troubleshooting

### Steps Not Updating

1. Check health app permissions are granted
2. Verify `healthAuthorized === true`
3. Check last sync time: `snapshot.lastHealthSync`
4. Manually trigger sync: `sync(true)`

### Numbers Jumping

1. Verify smooth transitions are enabled: `smoothTransitions: true`
2. Check sync interval isn't too short
3. Review console logs for large step deltas

### Mission Steps Not Showing

1. Verify mission was registered: Check for "Registering completed mission" log
2. Check `snapshot.missionSteps` in debug output
3. Ensure mission has valid timestamps

## Future Enhancements

- [ ] Interpolated transitions for ultra-smooth animations
- [ ] Historical data analysis (weekly/monthly trends)
- [ ] Predictive sync (anticipate when user will check app)
- [ ] Conflict resolution UI (let user choose data source)
- [ ] Export data for external analysis

## Related Files

- `services/activitySyncManager.ts` - Core sync logic
- `hooks/useActivitySync.ts` - React integration
- `hooks/useMissionActivitySync.ts` - Mission integration
- `components/journal/EnhancedSyncIndicator.tsx` - Sync status UI
- `components/journal/UnifiedActivityDashboard.tsx` - Activity display
- `components/journal/SmoothActivityCounter.tsx` - Animated counters

## Support

For questions or issues related to data consistency:
1. Check console logs for detailed sync information
2. Enable debug mode: `useActivitySync({ debug: true })`
3. Verify TypeScript with: `npx tsc --noEmit`
4. Review data flow diagram above

---

**Last Updated**: 2024
**Version**: 1.0.0
**Status**: ✅ Production Ready
