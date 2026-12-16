# CHATEAMS — Real-Time Unified Workspace (Chats · Calls · Notes · Tasks)

100% Real-Time, Zero-Demo production build connected to Firebase project **`chateams1811`** (Cloud Firestore + Google Sign-In + WebRTC Voice/Video Signaling).

## Highlights
- **Zero Demo Data**: Clean real-time state powered by Google Sign-In (`ChateamsAuth` native Android 1-tap Credential Manager + Web Google popup/redirect fallback).
- **Real-Time Chats & 24h Stories**: Live Cloud Firestore rooms (`chats/{roomId}/messages`), 16 exclusive CHATEAMS Editorial Ink Art Stickers & Mini-Reactions, Telegram-style typing & recording glow, voice notes, photos/videos, and scheduled messages.
- **Live Voice, HD Video & Group Calls**: Editorial Sunlit Gold call screen + WebRTC `RTCPeerConnection` SDP/ICE signaling over Cloud Firestore `calls` collection.
- **Notes, Tasks & Calendar**: Live Firestore sync across Notebooks, Tags, Checklist/Sketch/Web-Clipper, Tasks, and Calendar Events.
- **Sunlit Editorial Gold + Warm Obsidian Theme**: App-Wide & Notes-Only 22-Font WYSIWYG picker, theme-matched Sound pickers, and JSON Backup Export.

## Deploy to GitHub Pages / Build Android APK
1. Extract this ZIP and push all files to the `main` branch of `chateams18112026/CHATEAMS`.
2. **GitHub Pages**: Enable Pages from `main` / root — `index.html` runs live immediately.
3. **Android APK**: GitHub Actions workflow `.github/workflows/build-apk.yml` automatically builds the signed Capacitor Android APK (`com.chateams.app`) on push.
