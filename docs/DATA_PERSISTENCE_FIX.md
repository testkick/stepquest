# Data Persistence Fix - Production Environment & IDFA Tracking

## 🚨 Critical Issues Resolved

### **Issue #1: Missing Scans in Supabase (ROOT CAUSE FOUND)**

**Problem**: Production builds (TestFlight/EAS) were **NOT** configured with Supabase environment variables in `eas.json`.

**Root Cause**: While the `.env` file contained the correct Supabase URL and API key, the `eas.json` build configuration was completely missing these variables for all build profiles (development, preview, production).

**Impact**: Every production build was running without database connectivity. Scans were being queued locally but never reaching the database.

**✅ Fix Applied**: Added Supabase environment variables to all build profiles in `eas.json`:

```json
{
  "build": {
    "development": {
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "https://vgxahcphknywljnjyyew.supabase.co",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGci..."
      }
    },
    "preview": {
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "https://vgxahcphknywljnjyyew.supabase.co",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGci..."
      }
    },
    "production": {
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "https://vgxahcphknywljnjyyew.supabase.co",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGci..."
      }
    }
  }
}
```

---

### **Issue #2: Missing Apple IDFA**

**Problem**: While ATT permission was granted, the actual Apple IDFA was not being captured or logged properly.

**✅ Enhancements Made**:

1. **Enhanced Diagnostic Logging** in `services/trackingService.ts`:
   - Full IDFA is now logged to console for debugging
   - Detailed error messages if IDFA retrieval fails
   - Warning messages if permission is granted but IDFA is null

2. **Comprehensive Sync Logging**:
   - Tracks when IDFA is synced to `auth.users.user_metadata`
   - Tracks when IDFA is synced to `profiles` table
   - Shows full IDFA value during sync for verification

**Console Output Example**:
```
📊 ========== IDFA RETRIEVAL ==========
📊 Tracking permission: GRANTED
📊 Attempting to retrieve Apple IDFA...
📊 IDFA Retrieval Result: {
  hasIDFA: true,
  idfaLength: 36,
  idfaPrefix: 'A1B2C3D4...',
  fullIDFA: 'A1B2C3D4-5678-90AB-CDEF-1234567890AB'
}
📊 ====================================
📊 ========== SYNCING TRACKING DATA ==========
📊 Syncing tracking data to profile for user 705ee790...
📊 Data to sync: {
  trackingStatus: 'authorized',
  hasIDFA: true,
  idfaPrefix: 'A1B2C3D4...',
  fullIDFA: 'A1B2C3D4-5678-90AB-CDEF-1234567890AB'
}
✅ Tracking data synced to auth.users.user_metadata
✅ Tracking data synced to profiles table successfully!
📊 ============================================
```

---

### **Issue #3: No Verification Tool on Physical Devices**

**✅ New Feature**: **Debug Overlay** - Professional diagnostic panel accessible via triple-tap

**Features**:
- ✅ Shows current Supabase URL and API key status
- ✅ Shows Apple IDFA (full value for debugging)
- ✅ Shows Anonymous Device UUID
- ✅ Shows user authentication status
- ✅ Shows telemetry queue size
- ✅ Shows connection status to Supabase
- ✅ Animated slide-in from bottom
- ✅ Professional dark glass-morphism design

**Access Method**: Triple-tap anywhere on the screen to show/hide

**Screenshot Preview**:
```
┌─────────────────────────────────────┐
│ 🐛 Debug Info                     × │
├─────────────────────────────────────┤
│ 🌐 Environment                      │
│  Supabase URL  ✓ vgxahcphknyw...   │
│  Supabase Key  ✓ Present           │
│  Platform      ios                  │
├─────────────────────────────────────┤
│ 📊 App Tracking                     │
│  ATT Status    ✓ authorized         │
│  Apple IDFA    ✓ A1B2C3D4-5678...   │
├─────────────────────────────────────┤
│ 📱 Device Identity                  │
│  Anonymous UUID ✓ 869f98fc-b194... │
├─────────────────────────────────────┤
│ 📡 Telemetry                        │
│  User Status   ⚠ Guest              │
│  Queue Size    ✓ 0 events           │
├─────────────────────────────────────┤
│ ✅ Connection Status                │
│  [✓] Connected to Supabase          │
│  All scans will be logged to DB     │
└─────────────────────────────────────┘
```

---

## 📝 Files Modified

### **1. eas.json** (CRITICAL FIX)
**Added**: Supabase environment variables to all build profiles
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_AUTH_BROKER_URL`

### **2. services/trackingService.ts** (ENHANCED)
**Added**:
- Comprehensive IDFA retrieval logging (lines 79-110)
- Full IDFA value logging for debugging
- Enhanced sync logging with detailed status (lines 205-274)
- Error details for failed IDFA retrieval

### **3. components/DebugOverlay.tsx** (NEW)
**Created**: Professional debug overlay component
- Triple-tap gesture detection
- Animated slide-in panel
- Glass-morphism dark theme
- Real-time environment diagnostics
- IDFA and UUID display
- Connection status indicator

### **4. app/index.tsx** (ENHANCED)
**Added**:
- Debug overlay state management (lines 202-227)
- Triple-tap gesture handler
- Pressable wrapper for tap detection
- DebugOverlay component integration

---

## 🚀 How to Test on Physical Device

### **Step 1: Rebuild the App**

The most critical step is to rebuild the app with the new `eas.json` configuration:

```bash
# For TestFlight (production)
eas build --platform ios --profile production

# For preview/internal testing
eas build --platform ios --profile preview
```

**IMPORTANT**: The existing TestFlight build **WILL NOT** have database connectivity. You MUST rebuild and upload a new version.

### **Step 2: Install & Connect Device**

1. Install the new build on your physical device
2. Connect device to Mac via USB
3. Open Xcode → Window → Devices and Simulators
4. Select your device → View Device Logs

### **Step 3: Verify Environment Variables**

1. Open the app on device
2. **Triple-tap anywhere** on the screen
3. The Debug Overlay will slide up from the bottom
4. Check the "Environment" section:
   - ✅ **Supabase URL**: Should show `vgxahcphknyw...`
   - ✅ **Supabase Key**: Should show "Present"
   - ✅ **Connection Status**: Should show green checkmark

**If environment variables are missing:**
- The old build is still installed
- Rebuild with new `eas.json` configuration
- Verify EAS secrets in dashboard

### **Step 4: Test Scan Logging**

1. Press "Scan Area" button
2. Watch Xcode device logs for:
   ```
   📍 ========== SCAN EVENT START ==========
   🔧 Environment Check: {
     hasSupabaseUrl: true,
     hasSupabaseKey: true,
     urlMatches: true
   }
   ☁️ Attempting cloud upload...
   ✅ Scan event logged to cloud [☁️ anonymous (guest)]
   ✅ Cloud upload successful!
   📍 ========== SCAN EVENT END ==========
   ```

3. Verify in Supabase dashboard:
   ```sql
   SELECT * FROM scan_history
   ORDER BY scanned_at DESC
   LIMIT 5;
   ```

### **Step 5: Verify IDFA Capture**

1. If not already done, trigger ATT permission prompt
2. Grant "Allow Tracking" permission
3. **Triple-tap** to open Debug Overlay
4. Check "App Tracking" section:
   - ✅ **ATT Status**: Should show "authorized"
   - ✅ **Apple IDFA**: Should show full IDFA (36 characters)

5. In Xcode logs, look for:
   ```
   📊 ========== IDFA RETRIEVAL ==========
   📊 IDFA Retrieval Result: {
     hasIDFA: true,
     fullIDFA: 'A1B2C3D4-5678-90AB-CDEF-1234567890AB'
   }
   ```

6. Verify in Supabase:
   ```sql
   SELECT id, idfa, tracking_status, tracking_updated_at
   FROM profiles
   WHERE id = '<your-user-id>';
   ```

---

## 🔍 Troubleshooting

### **Scans Still Not Appearing**

**Symptom**: Debug Overlay shows "Supabase URL: MISSING"

**Fix**:
1. The new build with updated `eas.json` was not installed
2. Delete app from device
3. Rebuild with `eas build` and install new version

---

### **IDFA is Null Despite Permission**

**Symptom**: ATT shows "authorized" but IDFA is null

**Possible Causes**:
1. User has "Limit Ad Tracking" enabled in iOS Settings
2. Device is in simulator (simulators return null IDFA)
3. TestFlight beta builds may have restricted IDFA access

**Verification**:
- Check iOS Settings → Privacy & Security → Tracking
- Ensure "Allow Apps to Request to Track" is ON
- Test on physical device, not simulator

---

### **Triple-Tap Not Working**

**Symptom**: Debug Overlay doesn't appear

**Fix**:
- Tap faster (within 400ms between taps)
- Tap on empty space (not on buttons/controls)
- Check console for "🐛 Triple-tap detected!" message

---

## 📊 Database Verification Queries

### **Check Recent Scans**
```sql
SELECT
  id,
  user_id,
  device_id,
  location_context,
  scanned_at,
  created_at
FROM scan_history
ORDER BY scanned_at DESC
LIMIT 10;
```

### **Check IDFA in Profiles**
```sql
SELECT
  id,
  tracking_status,
  idfa,
  tracking_updated_at,
  anonymous_device_id
FROM profiles
WHERE idfa IS NOT NULL;
```

### **Check Anonymous Device Usage**
```sql
SELECT
  device_id,
  COUNT(*) as scan_count,
  MIN(scanned_at) as first_scan,
  MAX(scanned_at) as last_scan
FROM scan_history
WHERE user_id IS NULL
GROUP BY device_id
ORDER BY scan_count DESC;
```

---

## ✅ Success Criteria

The system is working correctly when:

### **Environment**
- ✅ Debug Overlay shows Supabase URL: `vgxahcphknyw...`
- ✅ Debug Overlay shows Supabase Key: "Present"
- ✅ Debug Overlay shows Connection Status: Green checkmark

### **Scan Telemetry**
- ✅ Console shows "Scan event logged to cloud"
- ✅ Database receives new scans within 1-2 seconds
- ✅ Location context is populated
- ✅ Device ID is present

### **IDFA Tracking**
- ✅ Console shows "IDFA Retrieval Result" with full IDFA
- ✅ Debug Overlay shows full IDFA value
- ✅ Profiles table has `idfa` column populated
- ✅ User metadata contains `idfa` field

### **Queue**
- ✅ Debug Overlay shows "Queue Size: 0 events"
- ✅ No events stuck in offline queue

---

## 🎯 Next Build Requirements

For the next production build, remember to:

1. ✅ **Always** include environment variables in `eas.json`
2. ✅ Test on physical device before submitting to TestFlight
3. ✅ Use Debug Overlay to verify environment on device
4. ✅ Check Supabase dashboard for incoming data
5. ✅ Verify IDFA is captured for authenticated users

---

## 📞 Support

If issues persist after following this guide:

1. **Collect Debug Overlay screenshot** (triple-tap on device)
2. **Collect Xcode device logs** during scan attempt
3. **Verify database** with provided SQL queries
4. **Check `eas.json`** is properly configured
5. **Confirm new build** was installed (not old version)

---

**Last Updated**: 2026-01-16
**Critical Fix**: ✅ Supabase environment variables added to `eas.json`
**New Feature**: ✅ Triple-tap Debug Overlay
**Status**: 🟢 Ready for production rebuild
