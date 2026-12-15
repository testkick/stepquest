# Scan Telemetry Diagnostics Guide

## Overview

This document provides comprehensive diagnostic tools and procedures for investigating why "Scan Area" searches may not be appearing in the Supabase `scan_history` table on physical devices.

---

## ✅ Current Status

### Database Verification

**✅ CONFIRMED: The telemetry system IS working!**

Query results show:
- **22 total scans** in the `scan_history` table
- Multiple anonymous scans with `device_id` present
- 1 authenticated scan with `user_id` present
- Location context being captured correctly
- Recent timestamps (2026-01-15 to 2026-01-16)

**Sample Data:**
```json
{
  "id": "46572014-4d97-400c-96f5-70847b8f5e04",
  "user_id": "705ee790-929d-4cb4-9430-66061bb83eae",
  "device_id": "04a9b358-b6c6-44f8-b3af-31c8944203f6",
  "location_context": "East Vancouver, Vancouver",
  "scanned_at": "2026-01-16 04:35:57.446+00"
}
```

---

## 🔍 Enhanced Diagnostic System

### New Features Added

1. **Environment Variable Logging** - Verifies Supabase URL and API key are present
2. **Device ID Validation** - Ensures device UUID is generated correctly
3. **Network Error Detection** - Identifies connectivity issues
4. **Offline Queue Monitoring** - Tracks events waiting to sync
5. **Detailed Error Stack Traces** - Provides full context for failures

---

## 📊 Running Diagnostics

### On Physical Device

When "Scan Area" is pressed, you'll now see comprehensive console logs:

```typescript
📍 ========== SCAN EVENT START ==========

🔧 Environment Check: {
  hasSupabaseUrl: true,
  hasSupabaseKey: true,
  urlMatches: true
}

👤 User Status: {
  isAuthenticated: false,
  userId: 'anonymous'
}

📱 Device ID: {
  hasDeviceId: true,
  deviceIdPrefix: '869f98fc...'
}

📍 Scan Event Payload: {
  coords: '(49.266660, -123.101280)',
  context: 'East Vancouver, Vancouver',
  accuracy: '20.5m',
  user: 'guest',
  deviceId: '869f98fc...',
  timestamp: '2026-01-16T12:34:56.789Z'
}

☁️ Attempting cloud upload...

🔧 TELEMETRY DIAGNOSTICS: {
  attempt: 1,
  hasSupabaseUrl: true,
  supabaseUrlPrefix: 'https://vgxahcphknywljnjyyew...',
  hasSupabaseKey: true,
  supabaseKeyLength: 164,
  deviceId: '869f98fc-b194-42ad-a29a-c8bf7cac8c41',
  userId: 'anonymous'
}

✅ Scan event logged to cloud [☁️ anonymous (guest)] {
  location: 'East Vancouver, Vancouver',
  coords: '(49.266660, -123.101280)',
  deviceId: '869f98fc...',
  timestamp: '2026-01-16T12:34:56.789Z'
}

✅ Cloud upload successful!

📍 ========== SCAN EVENT END ==========
```

### Programmatic Diagnostics

You can also run diagnostics programmatically:

```typescript
import { getDiagnostics, printDiagnostics } from '@/services/telemetry';

// Get diagnostic data
const diagnostics = await getDiagnostics();
console.log(diagnostics);

// Or print formatted to console
await printDiagnostics();
```

**Example Output:**
```
🔍 ========== TELEMETRY DIAGNOSTICS ==========
📦 Environment: {
  hasSupabaseUrl: true,
  hasSupabaseKey: true,
  supabaseUrlPrefix: 'https://vgxahcphknywljnjyyew...'
}
👤 User: {
  isAuthenticated: false,
  userId: null
}
📱 Device: {
  deviceId: '869f98fc-b194-42ad-a29a-c8bf7cac8c41',
  deviceIdPrefix: '869f98fc...'
}
🗃️ Queue: {
  totalEvents: 3,
  scanEvents: 3,
  oldestEvent: '2026-01-16T10:00:00.000Z'
}
🔍 ========================================
```

---

## 🔧 Common Issues and Solutions

### Issue 1: Environment Variables Missing

**Symptoms:**
```
🔧 Environment Check: {
  hasSupabaseUrl: false,
  hasSupabaseKey: false
}
```

**Solution:**
Verify `.env` file exists and contains:
```env
EXPO_PUBLIC_SUPABASE_URL=https://vgxahcphknywljnjyyew.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

For physical builds (EAS/TestFlight), ensure environment variables are injected:
- Check `eas.json` for environment variable configuration
- Verify build secrets in EAS dashboard
- Confirm variables are accessible at runtime

---

### Issue 2: Device ID Generation Failed

**Symptoms:**
```
📱 Device ID: {
  hasDeviceId: false,
  deviceIdPrefix: 'MISSING'
}
❌ CRITICAL: Failed to get device ID! Scan cannot be logged.
```

**Solution:**
1. Check AsyncStorage permissions
2. Verify `react-native-get-random-values` is installed
3. Ensure `uuid` package is available
4. Check for storage quota issues on device

**Debug:**
```typescript
import { getAnonymousDeviceId, resetAnonymousDeviceId } from '@/services/anonymousDeviceId';

// Force regenerate device ID
const newId = await resetAnonymousDeviceId();
console.log('New device ID:', newId);
```

---

### Issue 3: Network Connectivity Issues

**Symptoms:**
```
❌ Failed to log scan event (attempt 1/4): {
  error: 'Network request failed',
  errorType: 'Error',
  isNetworkError: true
}
🔄 Retrying in 1000ms... (attempt 2/4)
```

**Solution:**
1. Verify internet connectivity on device
2. Check Supabase project status: https://status.supabase.com
3. Confirm firewall/VPN not blocking requests
4. Test direct API access: `curl https://vgxahcphknywljnjyyew.supabase.co`

**Automatic Handling:**
- System retries 3 times with exponential backoff (1s, 3s, 5s)
- If all retries fail, event is queued for later sync
- Queue automatically processes when connection is restored

---

### Issue 4: Scans Stuck in Offline Queue

**Symptoms:**
```
📦 Event queued. Current queue size: 15
```

**Solution:**
Check queue status:
```typescript
import { getQueueSize, processQueue } from '@/services/telemetry';

// Check queue size
const queueSize = await getQueueSize();
console.log(`Queue has ${queueSize} events`);

// Manually trigger queue processing
await processQueue();
```

**Automatic Behavior:**
- Queue processes automatically after each scan attempt
- Events are retried up to 10 times
- Old events are discarded after 10 failed attempts

---

### Issue 5: Permission Errors (RLS Policies)

**Symptoms:**
```
❌ SUPABASE INSERT ERROR: {
  code: '42501',
  message: 'new row violates row-level security policy',
  hint: 'Check RLS policies on scan_history table'
}
```

**Solution:**
Verify RLS policies allow anonymous inserts:
```sql
-- Check current policies
SELECT * FROM pg_policies WHERE tablename = 'scan_history';

-- Ensure policy allows anonymous scans
CREATE POLICY "Allow anonymous scan inserts"
ON scan_history
FOR INSERT
TO anon, authenticated
WITH CHECK (true);
```

---

## 🔐 Anonymous Data Claiming

### How It Works

When a user signs in, all anonymous scans associated with their `device_id` are automatically claimed and linked to their account.

### Database Function

```sql
SELECT claim_anonymous_data(
  '705ee790-929d-4cb4-9430-66061bb83eae'::uuid,  -- user_id
  '869f98fc-b194-42ad-a29a-c8bf7cac8c41'         -- device_id
);
```

**Expected Result:**
```json
{
  "success": true,
  "scans_claimed": 5,
  "missions_claimed": 0,
  "device_id": "869f98fc-b194-42ad-a29a-c8bf7cac8c41",
  "user_id": "705ee790-929d-4cb4-9430-66061bb83eae"
}
```

### Verification

Check if anonymous scans were claimed:
```sql
-- Before claiming (anonymous)
SELECT COUNT(*) FROM scan_history
WHERE device_id = '869f98fc...' AND user_id IS NULL;
-- Result: 5

-- After claiming (authenticated)
SELECT COUNT(*) FROM scan_history
WHERE device_id = '869f98fc...' AND user_id = '705ee790...';
-- Result: 5
```

### Integration

The claiming process is automatic and happens in `AuthContext.tsx`:

```typescript
// After sign-in
const { data, error } = await claimAnonymousData(userId, (progress) => {
  console.log(progress.message);
});

console.log(`Claimed ${data.scansClaimed} scans, ${data.missionsClaimed} missions`);
```

---

## 📱 Physical Device Testing

### Pre-Flight Checklist

Before testing on a physical device:

1. ✅ Verify `.env` file exists with correct values
2. ✅ Rebuild the app with latest changes: `npx expo prebuild && npm run ios`
3. ✅ Check device has internet connectivity
4. ✅ Enable console logging (connect device to Xcode/Android Studio)
5. ✅ Clear app data if testing from scratch

### Live Monitoring

Connect device to development machine and monitor console:

**iOS:**
```bash
# In Xcode
Window → Devices and Simulators → Select Device → View Device Logs
```

**Android:**
```bash
# Using adb
adb logcat | grep -i "stepquest"
```

### Test Procedure

1. **Open app on device**
   - Check for diagnostic logs in console
   - Verify environment variables are loaded

2. **Press "Scan Area" button**
   - Watch for `========== SCAN EVENT START ==========` log
   - Verify device ID is present
   - Check cloud upload status

3. **Query database**
   ```sql
   SELECT * FROM scan_history
   ORDER BY scanned_at DESC
   LIMIT 5;
   ```

4. **Verify in database**
   - Check if new scan appears
   - Verify `device_id` matches console log
   - Confirm `location_context` is populated

---

## 🚨 Troubleshooting Production Builds

### EAS Build

If scans work in development but not in production:

1. **Check build configuration** (`eas.json`):
   ```json
   {
     "build": {
       "production": {
         "env": {
           "EXPO_PUBLIC_SUPABASE_URL": "https://vgxahcphknywljnjyyew.supabase.co",
           "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJ..."
         }
       }
     }
   }
   ```

2. **Verify environment variables in build**:
   - Check EAS dashboard for build secrets
   - Ensure variables are marked as `EXPO_PUBLIC_*`
   - Confirm no typos in variable names

3. **Test production build locally**:
   ```bash
   # Create production build
   eas build --platform ios --profile production --local

   # Install and test
   # Monitor console logs while testing
   ```

### TestFlight

For TestFlight builds:

1. **Enable analytics/crash reporting** to capture errors
2. **Add remote logging** (e.g., Sentry, LogRocket)
3. **Check device console** via Xcode Devices window
4. **Monitor Supabase logs** for API errors

---

## 📊 Monitoring in Production

### Database Queries

**Check scan activity:**
```sql
-- Scans in last 24 hours
SELECT
  COUNT(*) as total_scans,
  COUNT(DISTINCT device_id) as unique_devices,
  COUNT(DISTINCT user_id) as authenticated_users
FROM scan_history
WHERE scanned_at > NOW() - INTERVAL '24 hours';
```

**Check for stuck anonymous scans:**
```sql
-- Anonymous scans older than 7 days
SELECT
  device_id,
  COUNT(*) as scan_count,
  MIN(scanned_at) as oldest_scan,
  MAX(scanned_at) as newest_scan
FROM scan_history
WHERE user_id IS NULL
  AND scanned_at < NOW() - INTERVAL '7 days'
GROUP BY device_id
ORDER BY scan_count DESC;
```

### Health Metrics

Key metrics to monitor:
- **Scan success rate**: Scans logged vs. scan button presses
- **Queue size**: Number of events waiting to sync
- **Anonymous vs. authenticated**: Ratio of guest scans
- **Claim success rate**: Scans successfully claimed after sign-in

---

## 🎯 Success Criteria

The telemetry system is working correctly when:

✅ **Environment variables** are accessible (`hasSupabaseUrl: true`)
✅ **Device ID** is generated and cached (`hasDeviceId: true`)
✅ **Scans appear in database** within 1-2 seconds
✅ **Location context** is populated from reverse geocoding
✅ **Queue remains empty** or processes quickly
✅ **Anonymous data** is claimed successfully after sign-in

---

## 📞 Support

If issues persist after following this guide:

1. **Collect diagnostic logs** using `printDiagnostics()`
2. **Check database** for recent scans
3. **Verify network connectivity** to Supabase
4. **Review console logs** for error messages
5. **Test with minimal reproduction** case

---

## 🔄 Recent Changes (2026-01-16)

### Enhanced Logging
- Added environment variable verification
- Added device ID validation
- Added network error detection
- Added detailed error stack traces
- Added queue size monitoring

### Database Function
- Created `claim_anonymous_data()` SQL function
- Grants `EXECUTE` permission to `authenticated` role
- Returns JSON with claimed counts
- Handles errors gracefully

### Diagnostic Tools
- Added `getDiagnostics()` function
- Added `printDiagnostics()` function
- Enhanced console output formatting
- Added structured logging with emojis

---

**Last Updated:** 2026-01-16
**Verified Working:** ✅ 22 scans in database
**System Status:** 🟢 Operational
