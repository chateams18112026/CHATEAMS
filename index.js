const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();

function emailToKey(email) {
  return String(email || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
}

// 1. Deliver due scheduled messages server-side every minute
exports.deliverScheduledMessages = onSchedule("every 1 minutes", async () => {
  const now = admin.firestore.Timestamp.now();
  const snap = await db
    .collection("scheduledMessages")
    .where("status", "==", "pending")
    .where("deliverAt", "<=", now)
    .limit(100)
    .get();

  if (snap.empty) return;

  for (const doc of snap.docs) {
    const d = doc.data();
    const senderKey = emailToKey(d.senderEmail);
    const recipientKey = emailToKey(d.recipientEmail);

    // Enforce recipient block server-side
    const peerContact = await db
      .collection("users")
      .doc(recipientKey)
      .collection("contacts")
      .doc(senderKey)
      .get();

    if (peerContact.exists && peerContact.data().blocked === true) {
      await doc.ref.update({
        status: "blocked",
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      continue;
    }

    const msgPayload = {
      senderEmail: d.senderEmail,
      senderName: d.senderName || d.senderEmail,
      recipientKey,
      text: d.text || "",
      time: new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: d.timeZone || "Asia/Kolkata",
      }),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdMs: Date.now(),
      noteRefId: d.noteRefId || null,
      reactions: [],
    };
    if (d.disappearing) {
      const expMs = Date.now() + 24 * 60 * 60 * 1000;
      msgPayload.disappearing = true;
      msgPayload.expiresAtMs = expMs;
      msgPayload.expiresAt = admin.firestore.Timestamp.fromMillis(expMs);
    }

    const batch = db.batch();
    const newMsgRef = db.collection("chats").doc(d.roomId).collection("messages").doc();
    batch.set(newMsgRef, msgPayload);
    batch.update(doc.ref, {
      status: "sent",
      sentAt: admin.firestore.FieldValue.serverTimestamp(),
      deliveredMessageId: newMsgRef.id,
    });
    await batch.commit();
  }
});

// 2. Delete expired disappearing messages server-side every 15 minutes
exports.cleanupDisappearingMessages = onSchedule("every 15 minutes", async () => {
  const now = admin.firestore.Timestamp.now();
  const snap = await db
    .collectionGroup("messages")
    .where("expiresAt", "<=", now)
    .limit(250)
    .get();

  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
});


const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const crypto = require("crypto");

const TURN_SECRET = defineSecret("TURN_SECRET");
const TURN_URLS = defineSecret("TURN_URLS"); // e.g. "turn:turn.yourdomain.com:3478?transport=udp,turns:turn.yourdomain.com:5349?transport=tcp"

// 3. Issue short-lived (10-minute) TURN credentials to authenticated CHATEAMS users
exports.getTurnCredentials = onRequest(
  { cors: true, secrets: [TURN_SECRET, TURN_URLS] },
  async (req, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      if (!match) {
        return res.status(401).json({ error: "Missing Firebase Auth token" });
      }
      const decoded = await admin.auth().verifyIdToken(match[1]);
      const ttlSeconds = 600; // 10 minutes
      const expiryUnix = Math.floor(Date.now() / 1000) + ttlSeconds;
      const username = `${expiryUnix}:${decoded.uid}`;
      const secretVal = TURN_SECRET.value();
      const urlsVal = TURN_URLS.value();

      const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
      if (secretVal && urlsVal) {
        const credential = crypto
          .createHmac("sha1", secretVal)
          .update(username)
          .digest("base64");
        const urls = urlsVal.split(",").map((u) => u.trim()).filter(Boolean);
        if (urls.length) {
          iceServers.push({ urls, username, credential });
        }
      }
      return res.json({ iceServers, ttlSeconds, expiresAt: expiryUnix });
    } catch (err) {
      return res.status(401).json({ error: "Invalid auth token" });
    }
  }
);


const { onDocumentCreated } = require("firebase-functions/v2/firestore");

async function sendFcmToUser(userKey, notification, data = {}, isCall = false) {
  const tokenSnap = await db.collection("users").doc(userKey).collection("fcmTokens").get();
  if (tokenSnap.empty) return;

  const docs = tokenSnap.docs;
  const tokens = docs.map((d) => d.data().token).filter(Boolean);
  if (!tokens.length) return;

  const resp = await admin.messaging().sendEachForMulticast({
    tokens,
    notification,
    data,
    android: {
      priority: "high",
      ttl: isCall ? 30000 : 3600000,
      notification: {
        channelId: isCall ? "chateams_calls" : "chateams_messages",
        sound: "default",
      },
    },
  });

  // Remove invalid/unregistered tokens
  const batch = db.batch();
  let deletes = 0;
  resp.responses.forEach((r, idx) => {
    if (!r.success && r.error && (
      r.error.code === "messaging/registration-token-not-registered" ||
      r.error.code === "messaging/invalid-registration-token"
    )) {
      batch.delete(docs[idx].ref);
      deletes++;
    }
  });
  if (deletes > 0) await batch.commit();
}

// 4. FCM push when a new chat message arrives (works when app is closed)
exports.pushOnNewMessage = onDocumentCreated("chats/{roomId}/messages/{msgId}", async (event) => {
  const d = event.data && event.data.data();
  if (!d || !d.recipientKey) return;
  const senderKey = emailToKey(d.senderEmail);
  if (senderKey === d.recipientKey) return;

  const preview = d.text
    ? String(d.text).slice(0, 120)
    : d.mediaType === "photo" ? "Sent a photo"
    : d.mediaType === "video" ? "Sent a video"
    : d.mediaType === "voice" ? "Sent a voice note"
    : (d.type === "sticker" || d.mediaType === "sticker") ? (d.stickerLabel ? `Sticker: ${d.stickerLabel}` : "Sent a sticker")
    : d.mediaType === "inkart" ? "Sent a CHATEAMS Ink Art sticker"
    : "New message";

  await sendFcmToUser(
    d.recipientKey,
    { title: d.senderName || d.senderEmail || "CHATEAMS", body: preview },
    { type: "chat_message", roomId: event.params.roomId, senderEmail: d.senderEmail || "" },
    false
  );
});

// 5. High-priority FCM push when an incoming voice/video call starts (works when app is closed)
exports.pushOnIncomingCall = onDocumentCreated("calls/{callId}", async (event) => {
  const d = event.data && event.data.data();
  if (!d || d.status !== "ringing" || !d.calleeEmail) return;
  const calleeKey = emailToKey(d.calleeEmail);
  const callLabel = d.type === "video" ? "Incoming HD Video Call" : "Incoming Voice Call";

  await sendFcmToUser(
    calleeKey,
    { title: d.callerName || d.callerEmail || "CHATEAMS Call", body: callLabel },
    { type: "incoming_call", callId: event.params.callId, callType: d.type || "voice", callerEmail: d.callerEmail || "" },
    true
  );
});

// 6. Auto-delete Dustbin notes after 30 days server-side
exports.cleanupExpiredDustbinNotes = onSchedule("every 24 hours", async () => {
  const now = admin.firestore.Timestamp.now();
  const snap = await db
    .collectionGroup("notes")
    .where("deleteAfter", "<=", now)
    .limit(250)
    .get();

  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
});
