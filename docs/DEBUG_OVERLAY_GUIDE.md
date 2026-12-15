# Debug Overlay User Guide

## 📱 **Accessing the Debug Overlay**

The Debug Overlay is a hidden developer tool for troubleshooting environment variables, connection issues, and telemetry sync on physical devices.

### **How to Open:**
1. **Triple-tap anywhere on the screen** (map, HUD, carousel, etc.)
2. The Debug Overlay will slide up from the bottom
3. Triple-tap again to close

---

## 🔄 **Hard Refresh Feature**

The **Hard Refresh** button is your first line of defense when debugging environment or connection issues on physical devices.

### **What It Does:**

1. **Clears Environment Variable Cache**
   - Forces re-reading of all environment variables
   - Useful when you've updated `.env` or EAS secrets

2. **Processes Queued Telemetry Events**
   - Attempts to sync any pending scan events to the cloud
   - Retries failed database writes

3. **Reloads All Diagnostic Data**
   - Re-checks Supabase connection
   - Re-validates IDFA/device ID
   - Updates all status information

### **When to Use:**

- ✅ After updating environment variables in `.env`
- ✅ After deploying new EAS build with updated secrets
- ✅ When scans aren't syncing to database
- ✅ When environment variables show as `MISSING`
- ✅ After network connectivity issues
- ✅ When troubleshooting connection problems

### **How to Use:**

1. **Open Debug Overlay** (triple-tap)
2. **Tap "Hard Refresh"** button in the header (next to close button)
3. **Wait for refresh to complete** (button will say "Refreshing...")
4. **Check the banner message:**
   - ✅ Green banner: "Refresh complete! Environment reloaded."
   - ❌ Red banner: "Refresh failed. Check console for details."
5. **Verify environment variables** updated in the sections below

---

## 📊 **Debug Sections Explained**

### **🌐 Environment**

Shows the status of critical environment variables:

- **Supabase URL**: Your Supabase project URL
  - ✅ Should show: `https://vgxahcphknywljnjyyew.supabase.co`
  - ❌ If shows `MISSING`: Check `.env` file or EAS secrets

- **Supabase Key**: Anonymous key for database access
  - ✅ Should show: `Present`
  - ❌ If shows `MISSING`: Check `.env` file or EAS secrets

- **Auth Broker**: Authentication broker endpoint
  - ⚠️ Shows `MISSING` if not configured (optional for non-auth features)

- **Platform**: Current platform (iOS, Android, Web)

**Critical Warning:**
If any required variables are missing, you'll see a red warning box explaining which variables are missing and how this affects functionality.

### **📊 App Tracking**

Shows iOS App Tracking Transparency (ATT) status:

- **ATT Status**:
  - `authorized`: User granted tracking permission ✅
  - `denied`: User denied tracking permission
  - `unavailable`: Not available (Android, Expo Go)

- **Apple IDFA**:
  - Shows full IDFA if tracking is authorized
  - Shows `Not available` if denied or unavailable

**Special Case:**
If ATT shows `authorized` but IDFA is null, you'll see a warning explaining that "Limit Ad Tracking" may be enabled in device settings.

### **📱 Device Identity**

Shows anonymous device identifier:

- **Anonymous UUID**:
  - Locally generated UUID for anonymous tracking
  - Persists across app restarts
  - Used for scan history and journey analytics

This UUID is generated on app startup and ensures all users (even guests) have a device identifier for telemetry.

### **📡 Telemetry & Scan Sync**

Critical section for debugging scan logging issues:

- **User Status**:
  - `Authenticated`: Signed in user ✅
  - `Guest`: Anonymous user (scans still logged via device ID)

- **Queued Events**: Total events waiting to sync
  - ✅ `0 total`: All events synced successfully
  - ⚠️ `> 0 total`: Events queued (check connection)

- **Queued Scans**: Number of scan events waiting to sync
  - ✅ `0 scans`: All scans logged successfully
  - ❌ `> 0 scans`: Scans failed to sync (see warning below)

- **Oldest Queued**: Timestamp of oldest pending event
  - Shows how long events have been waiting

**Sync Pending Warning:**
If `Queued Scans > 0`, you'll see an orange warning box explaining:
- Possible causes (no internet, missing credentials, network timeout)
- Events will auto-sync when connection is restored
- Use **Hard Refresh** to retry sync immediately

### **✅ Connection Status**

Final verification of Supabase connection:

- ✅ **Connected to Supabase**:
  - Environment variables are present
  - All scans will be logged to database

- ❌ **Supabase Not Configured**:
  - Environment variables are missing
  - Scans will be queued locally (not synced)

---

## 🧪 **Troubleshooting Workflows**

### **Problem: Environment Variables Show as MISSING**

**Solution:**

1. **For Local Development:**
   ```bash
   # Check if .env file exists
   ls -la .env

   # Verify variables in .env
   cat .env | grep EXPO_PUBLIC_SUPABASE_URL

   # Restart Metro server
   npm start -- --clear
   ```

2. **For Physical Device:**
   - Open Debug Overlay
   - Tap **Hard Refresh**
   - Check if variables now show as present

3. **For Production Builds:**
   - Verify EAS secrets: `eas secret:list`
   - Rebuild with updated secrets
   - Install new build

### **Problem: Scans Not Syncing to Database**

**Solution:**

1. **Check Debug Overlay:**
   - Open Debug Overlay (triple-tap)
   - Check **Queued Scans** count
   - If `> 0`, scans are queued locally

2. **Try Hard Refresh:**
   - Tap **Hard Refresh** button
   - Wait for "Refresh complete" message
   - Check if **Queued Scans** count decreases

3. **Check Environment:**
   - Verify **Supabase URL** and **Supabase Key** are present
   - Check **Connection Status** at bottom

4. **Check Console Logs:**
   - Connect device to Xcode (iOS) or Android Studio (Android)
   - Look for telemetry errors:
     ```
     ❌ SUPABASE INSERT ERROR
     ❌ Failed to log scan event
     ```

### **Problem: IDFA Shows as Null**

**Solution:**

1. **Check ATT Status:**
   - If `denied`: User denied tracking (IDFA unavailable)
   - If `authorized` but IDFA null: Check device settings

2. **Device Settings (iOS):**
   - Settings → Privacy & Security → Tracking
   - Ensure tracking is enabled for Stepquest
   - Settings → Privacy & Security → Apple Advertising
   - Disable "Limit Ad Tracking"

3. **Note:**
   - Anonymous UUID is always available as fallback
   - IDFA is optional (used only when available)

---

## 💡 **Pro Tips**

### **Quick Environment Check:**
1. Triple-tap to open Debug Overlay
2. Look at top-right corner for green checkmarks:
   - ✅ Supabase URL
   - ✅ Supabase Key
3. If any red ❌, tap **Hard Refresh**

### **Verify Scan Logging:**
1. Perform a scan ("Get Quests?" button)
2. Open Debug Overlay
3. Check **Queued Scans**:
   - Should be `0 scans` if sync succeeded
   - If `> 0 scans`, use **Hard Refresh**

### **After Updating .env:**
1. Restart Metro: `npm start -- --clear`
2. Force quit app
3. Relaunch app
4. Open Debug Overlay
5. Tap **Hard Refresh**
6. Verify variables updated

### **On Physical Device:**
- Keep Debug Overlay open while testing
- Use **Hard Refresh** after any configuration changes
- Watch **Queued Scans** count to verify sync
- Check console logs in Xcode/Android Studio for details

---

## 🎯 **Expected Behavior**

### **Healthy App State:**
```
🌐 Environment:
  ✅ Supabase URL: https://vgxahcphknywljnjyyew.supabase.co
  ✅ Supabase Key: Present
  ℹ️ Platform: iOS

📱 Device Identity:
  ✅ Anonymous UUID: abc12345-...

📡 Telemetry & Scan Sync:
  ✅ Queued Events: 0 total
  ✅ Queued Scans: 0 scans

✅ Connection Status:
  Connected to Supabase
  All scans will be logged to the database
```

### **After Hard Refresh:**
1. Button text changes to "Refreshing..."
2. Green banner appears: "✅ Refresh complete! Environment reloaded."
3. All sections update with latest data
4. **Queued Scans** count decreases (if sync successful)

---

## 🚨 **When to Contact Support**

If after trying **Hard Refresh** and following troubleshooting steps:

- Environment variables still show as `MISSING`
- **Queued Scans** count keeps increasing
- Red "Refresh failed" banner persists
- Console shows repeated database errors

**Include in Support Request:**
1. Screenshot of Debug Overlay
2. Console logs from device
3. Platform (iOS/Android)
4. Build type (dev/production)
5. Steps to reproduce

---

## 📚 **Related Documentation**

- [Environment Setup Guide](./ENVIRONMENT_SETUP.md) - Configure environment variables
- [Crash Fix Summary](./CRASH_FIX_SUMMARY.md) - Recent environment fixes
- [Telemetry Architecture](./TELEMETRY_ARCHITECTURE.md) - How scan logging works

---

## 🎓 **For Developers**

The Debug Overlay provides runtime diagnostics that are invaluable during development and testing:

- **Environment Variables**: Verifies runtime access to configuration
- **Device Identity**: Ensures anonymous tracking is functioning
- **Telemetry Queue**: Monitors offline sync queue status
- **Hard Refresh**: Clears caches and forces re-initialization

Use this tool extensively during:
- Local development setup
- Testing on physical devices
- Troubleshooting production builds
- Debugging environment variable issues
- Verifying database connectivity

The overlay is **always available** (even in production builds) via triple-tap, making it perfect for field testing and user support.
