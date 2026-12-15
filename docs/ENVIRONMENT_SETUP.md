# Environment Variable Setup Guide

This guide explains how to configure environment variables for Stepquest in different environments.

---

## 🔧 **Local Development (Expo Go / Dev Server)**

### Setup Steps:

1. **Create `.env` file in project root:**
   ```bash
   touch .env
   ```

2. **Add required environment variables:**
   ```env
   # Supabase Configuration (REQUIRED)
   EXPO_PUBLIC_SUPABASE_URL=https://vgxahcphknywljnjyyew.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here

   # Authentication Broker (REQUIRED for auth)
   EXPO_PUBLIC_AUTH_BROKER_URL=https://your-auth-broker-url.com

   # Google Maps API (REQUIRED for maps)
   EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here

   # Newell AI (REQUIRED for mission generation)
   EXPO_PUBLIC_NEWELL_API_URL=https://api.newell.ai
   EXPO_PUBLIC_PROJECT_ID=your_project_id_here
   ```

3. **Restart Metro Server:**
   ```bash
   npm start -- --clear
   ```

   **IMPORTANT:** Environment variables are loaded at server start. Changes to `.env` require a full restart.

### Verification:

Check console logs on app startup:
```
🚀 ========== APP INITIALIZATION ==========
🔧 Environment Variables Check:
  - EXPO_PUBLIC_SUPABASE_URL: SET ✅
  - EXPO_PUBLIC_SUPABASE_ANON_KEY: SET ✅
  ...
```

---

## 📱 **Production Builds (EAS Build)**

For production builds via EAS (Expo Application Services), environment variables must be configured in EAS Secrets.

### Setup Steps:

1. **Install EAS CLI (if not already installed):**
   ```bash
   npm install -g eas-cli
   ```

2. **Login to EAS:**
   ```bash
   eas login
   ```

3. **Configure EAS Secrets:**

   Add each environment variable as a secret:
   ```bash
   eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_URL --value "https://vgxahcphknywljnjyyew.supabase.co" --type string

   eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your_anon_key" --type string

   eas secret:create --scope project --name EXPO_PUBLIC_AUTH_BROKER_URL --value "your_broker_url" --type string

   eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_MAPS_API_KEY --value "your_api_key" --type string

   eas secret:create --scope project --name EXPO_PUBLIC_NEWELL_API_URL --value "https://api.newell.ai" --type string

   eas secret:create --scope project --name EXPO_PUBLIC_PROJECT_ID --value "your_project_id" --type string
   ```

4. **Verify Secrets:**
   ```bash
   eas secret:list
   ```

5. **Build Your App:**
   ```bash
   # iOS
   eas build --platform ios --profile production

   # Android
   eas build --platform android --profile production
   ```

### How It Works:

- EAS automatically injects secrets into `process.env` at build time
- The `utils/envConfig.ts` utility checks `process.env` first
- For runtime access, it falls back to `expo-constants` if needed

---

## 🧪 **Testing Environment Variables**

### Local Dev:

1. **Triple-tap anywhere in the app** to open Debug Overlay
2. Check the **🌐 Environment** section:
   - All required variables should show as `SET` ✅
   - If any show `MISSING`, restart Metro server

### Production Build:

1. Install the production build on a device
2. **Triple-tap anywhere in the app** to open Debug Overlay
3. Check the **🌐 Environment** section:
   - Verify Supabase URL matches expected value
   - Verify Supabase Key shows as `Present`

---

## 🚨 **Troubleshooting**

### App Crashes on Startup:

**Symptom:** "Required environment variable EXPO_PUBLIC_SUPABASE_URL is missing!"

**Fix:**
1. Verify `.env` file exists in project root
2. Verify `.env` contains all required variables
3. Restart Metro server: `npm start -- --clear`
4. Force quit app and relaunch

### Environment Variables Not Detected in Production Build:

**Symptom:** Debug Overlay shows `MISSING` for required variables

**Fix:**
1. Verify EAS secrets are configured: `eas secret:list`
2. Rebuild the app after adding secrets
3. Ensure secrets are scoped to `project`, not `account`

### Supabase Client Fails to Initialize:

**Symptom:** Console shows "CRITICAL: Supabase credentials missing!"

**Fix:**
1. Check if the error lists which specific variables are missing
2. For local dev: Add missing variables to `.env`
3. For production: Add missing secrets via `eas secret:create`
4. Restart/rebuild app

---

## 📚 **Reference: Required Environment Variables**

| Variable | Description | Required For |
|----------|-------------|--------------|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL | Database, Auth, Storage |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key | Database, Auth, Storage |
| `EXPO_PUBLIC_AUTH_BROKER_URL` | Authentication broker endpoint | Social auth (Google, Apple) |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps API key | Map display, Places API |
| `EXPO_PUBLIC_NEWELL_API_URL` | Newell AI API endpoint | Mission generation |
| `EXPO_PUBLIC_PROJECT_ID` | Newell project identifier | Mission generation |

---

## 🔒 **Security Notes**

- **Never commit `.env` to version control** (already in `.gitignore`)
- Use EAS Secrets for production builds (not `app.json`)
- The `EXPO_PUBLIC_*` prefix makes variables accessible in client code
- Non-public secrets should NOT use `EXPO_PUBLIC_*` prefix
- For CI/CD: Use EAS secrets or GitHub Actions secrets

---

## 📖 **Additional Resources**

- [Expo Environment Variables](https://docs.expo.dev/guides/environment-variables/)
- [EAS Build Secrets](https://docs.expo.dev/build-reference/variables/)
- [Supabase Client Setup](https://supabase.com/docs/reference/javascript/initializing)
