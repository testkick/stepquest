# 🔐 Supabase Setup for Instant Access Onboarding

## Overview

Stepquest uses **instant access onboarding** - users get full access immediately after signup without waiting for email verification. This document covers two configuration options depending on your needs.

## Option 1: Instant Access (Recommended - Current Implementation)

Users get immediate access after signup. Email verification is optional and handled in the background.

### Benefits
- ✅ Zero friction onboarding
- ✅ Users start exploring in seconds
- ✅ Higher conversion rates
- ✅ Professional UX

### Setup Steps

1. **Disable Email Confirmations** (Recommended for Beta)
   - Go to **Supabase Dashboard → Authentication → Settings**
   - Find **"Enable email confirmations"**
   - Toggle **OFF** ❌
   - Click **Save**

2. **Configure Deep Links** (For optional verification emails)
   - Still update URL configuration for users who choose to verify later
   - See "Deep Link Configuration" section below

## Option 2: Optional Verification (Current App Behavior)

Keep email confirmations enabled but don't block access. Users can verify anytime.

### Setup Steps

1. **Keep Email Confirmations Enabled**
   - Go to **Supabase Dashboard → Authentication → Settings**
   - **"Enable email confirmations"** stays **ON** ✅

2. **Configure Deep Links**
   - See "Deep Link Configuration" section below

3. **Verify RLS Policies Don't Block Unverified Users**
   - The app handles unverified users gracefully
   - Ensure your RLS policies allow access

---

## Deep Link Configuration

### Required for Email Verification Links

---

## 📋 Step-by-Step Configuration

### 1. Open Your Supabase Project Dashboard

1. Go to [https://app.supabase.com](https://app.supabase.com)
2. Select your Stepquest project
3. Click on **"Authentication"** in the left sidebar
4. Navigate to **"URL Configuration"**

### 2. Update Site URL

**Field:** `Site URL`
**Value:** `fastshot://`

This tells Supabase that your app uses the `fastshot://` custom scheme.

### 3. Update Redirect URLs

**Field:** `Redirect URLs`
**Add this URL:** `fastshot://auth/callback`

Click the **"+"** button to add the redirect URL, then **Save**.

#### Why This Matters
- Supabase email confirmation links will now open your app instead of a web browser
- The format will be: `fastshot://auth/callback#access_token=...&refresh_token=...`
- Your app will automatically capture the tokens and log the user in

---

## ✅ Verification Checklist

After updating the settings:

- [ ] Site URL is set to: `fastshot://`
- [ ] Redirect URLs includes: `fastshot://auth/callback`
- [ ] Click **"Save"** at the bottom of the page
- [ ] Wait 1-2 minutes for changes to propagate

## 🧪 Testing the Setup

1. **Register a new test account** in your app
2. **Check your email** for the confirmation message
3. **Tap "Verify App"** in the email
4. **Expected behavior:**
   - ✅ Your app should open automatically
   - ✅ You'll see "Confirming your email..." screen
   - ✅ After confirmation, you'll be redirected to the main explorer view
   - ✅ You should be logged in

## 🚨 Troubleshooting

### Issue: Email still redirects to localhost

**Possible causes:**
1. Changes haven't propagated yet (wait 2-3 minutes)
2. Old confirmation email - request a new one by signing up again
3. Browser cached the old link - use a different email address for testing

### Issue: App opens but shows "Invalid confirmation link"

**Possible causes:**
1. The redirect URL might be incorrect
2. Double-check: `fastshot://auth/callback` (no trailing slash)
3. Ensure the URL scheme matches exactly (lowercase "fastshot")

### Issue: App doesn't open at all

**Possible causes:**
1. Deep linking might not be working on your device
2. Try uninstalling and reinstalling the app
3. Check that the app is installed (not just in dev mode)

---

## 🏗️ For Development Environments

If you're using multiple environments (dev, staging, prod), you can add multiple redirect URLs:

```
fastshot://auth/callback
fastshotdev://auth/callback
fastshotstaging://auth/callback
```

Just update the `scheme` field in `app.json` to match the environment.

---

## 📱 How It Works (Technical Details)

### 1. User Signs Up
```typescript
// In AuthContext.tsx (line 194-200)
await supabase.auth.signUp({
  email,
  password,
  options: {
    emailRedirectTo: 'fastshot://auth/callback',
  },
});
```

### 2. User Clicks Email Link
Supabase sends email with link format:
```
fastshot://auth/callback#access_token=...&refresh_token=...&type=signup
```

### 3. App Opens and Handles Callback
```typescript
// In app/auth/callback.tsx
// - Extracts tokens from URL parameters
// - Calls supabase.auth.setSession()
// - Establishes user session
// - Redirects to home screen
```

### 4. Session Established
- User is now logged in
- Local data syncs to cloud
- User can explore the app

---

## 🎨 High-End Experience

The callback screen provides:
- ✨ Professional loading animation during email verification
- ✅ Success animation with confetti-style emoji
- 🎊 Welcoming message for new users
- 🏠 Automatic redirect to explorer view
- 📊 Seamless data sync in the background

---

## 🛟 Need Help?

If you're still experiencing issues after following these steps:

1. **Check the app logs** - Look for messages starting with `🔐 Auth callback`
2. **Verify the scheme** - Run: `npx expo config | grep scheme`
3. **Test deep linking** - Try opening `fastshot://auth/callback` directly from Notes app
4. **Clear Supabase cache** - Log out, clear app data, try again

---

## 📝 Summary

**Required Supabase Settings:**
- **Site URL:** `fastshot://`
- **Redirect URLs:** `fastshot://auth/callback`

**App Configuration (already set):**
- Custom scheme: `fastshot` ✅ (line 8 in app.json)
- Callback route: `/app/auth/callback.tsx` ✅
- Redirect parameter: `emailRedirectTo: 'fastshot://auth/callback'` ✅ (line 198 in AuthContext.tsx)

Once you update the Supabase dashboard, **everything will work seamlessly** 🚀
