# ⚡ Quick Fix: Email Verification Redirect

## The Problem
Email confirmation links redirect to `http://localhost:3000` instead of opening the app.

## The Solution (2 minutes)

### Go to Supabase Dashboard → Authentication → URL Configuration

1. **Site URL**
   ```
   fastshot://
   ```

2. **Redirect URLs** (click + to add)
   ```
   fastshot://auth/callback
   ```

3. **Click "Save"**

### Wait 2 minutes, then test with a new signup

---

## Visual Guide

```
┌─────────────────────────────────────────┐
│  Supabase Dashboard                     │
│  → Authentication                       │
│  → URL Configuration                    │
│                                         │
│  Site URL:                              │
│  ┌─────────────────────────────────┐   │
│  │ fastshot://                      │   │
│  └─────────────────────────────────┘   │
│                                         │
│  Redirect URLs:                         │
│  ┌─────────────────────────────────┐   │
│  │ fastshot://auth/callback    [+] │   │
│  └─────────────────────────────────┘   │
│                                         │
│         [ Save Configuration ]          │
└─────────────────────────────────────────┘
```

---

## Testing

1. **Sign up** with a test email
2. **Check email** inbox
3. **Tap "Verify App"** button
4. **App opens automatically** ✨
5. **Confirmation screen appears** → **Redirects to explorer** 🎉

---

## ✅ What's Already Configured (No Action Needed)

Your app is already set up correctly:
- ✅ Custom scheme: `fastshot://` (app.json line 8)
- ✅ Callback route: `/app/auth/callback.tsx`
- ✅ Sign-up redirect: `emailRedirectTo: 'fastshot://auth/callback'` (AuthContext.tsx line 198)

**Only the Supabase dashboard needs updating!**
