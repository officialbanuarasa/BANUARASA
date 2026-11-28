/**
 * ============================================================================
 * HmacAuthService.gs
 * Server-to-Server HMAC-SHA256 Signature & Replay Attack Protection
 * Matches /server/lib/hmac.ts canonical payload format byte-for-byte
 *
 * Script Properties Required:
 * - HMAC_SHARED_SECRET : Matches GAS_HMAC_SECRET on Vercel / API Gateway
 * ============================================================================
 */

var HMAC_SKEW_WINDOW_MS = 5 * 60 * 1000; // 5 menit

function bytesToHexLower_(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    var h = v.toString(16);
    if (h.length === 1) h = "0" + h;
    out.push(h);
  }
  return out.join("");
}

function sha256HexGAS_(text) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ""),
    Utilities.Charset.UTF_8
  );
  return bytesToHexLower_(digest);
}

function hmacSha256HexGAS_(secret, message) {
  var sigBytes = Utilities.computeHmacSha256Signature(
    String(message || ""),
    String(secret || ""),
    Utilities.Charset.UTF_8
  );
  return bytesToHexLower_(sigBytes);
}

function timingSafeEqualsHexGAS_(a, b) {
  var s1 = String(a || "").trim().toLowerCase();
  var s2 = String(b || "").trim().toLowerCase();
  if (!s1 || !s2 || s1.length !== s2.length) return false;
  var diff = 0;
  for (var i = 0; i < s1.length; i++) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

function canonicalizeValueGAS_(val) {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) {
    return val.map(function(item) {
      return canonicalizeValueGAS_(item);
    });
  }
  if (typeof val === "object") {
    var keys = Object.keys(val).sort();
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (val[k] !== undefined) {
        out[k] = canonicalizeValueGAS_(val[k]);
      }
    }
    return out;
  }
  return val;
}

function canonicalJsonGAS_(val) {
  return JSON.stringify(canonicalizeValueGAS_(val || {}));
}

function buildCanonicalSigningStringGAS_(method, action, timestamp, nonce, payload) {
  var payloadHash = sha256HexGAS_(canonicalJsonGAS_(payload || {}));
  return [
    String(method || "POST").trim().toUpperCase(),
    String(action || "").trim(),
    String(timestamp || "").trim(),
    String(nonce || "").trim(),
    payloadHash
  ].join("\n");
}

function getConfiguredHmacSecretGAS_() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty("HMAC_SHARED_SECRET") || "").trim();
  } catch (e) {
    return "";
  }
}

function isAndMarkNonceUsedGAS_(nonce, action) {
  var cleanNonce = String(nonce || "").trim();
  if (cleanNonce.length < 16) return true;

  var cache = CacheService.getScriptCache();
  var cacheKey = "hmac_nonce_" + sha256HexGAS_(cleanNonce).slice(0, 32);
  if (cache.get(cacheKey)) {
    return true; // Already used
  }

  // Also verify against API_IDEMPOTENCY sheet if initialized
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var idemSheet = ss ? ss.getSheetByName("API_IDEMPOTENCY") : null;
    if (idemSheet) {
      var rows = idemSheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0] || "") === cleanNonce) {
          cache.put(cacheKey, "1", 360);
          return true;
        }
      }
      var nowIso = new Date().toISOString();
      var expIso = new Date(Date.now() + HMAC_SKEW_WINDOW_MS).toISOString();
      idemSheet.appendRow([cleanNonce, cleanNonce, action || "GAS_POST", "VERIFIED", "", expIso, nowIso]);
    }
  } catch (e) {
    Logger.log("[HmacAuthService] Nonce sheet check warning: " + e.message);
  }

  cache.put(cacheKey, "1", 360);
  return false;
}

function verifyHmacGasRequest_(body) {
  var secret = getConfiguredHmacSecretGAS_();
  if (!secret) {
    // Reject if HMAC_SHARED_SECRET is unset on sensitive endpoints unless running manual GAS editor tests
    throw new Error("HMAC_SHARED_SECRET belum dikonfigurasi pada Google Apps Script Properties.");
  }

  var auth = (body && body.auth) ? body.auth : {};
  var action = String((body && body.action) || "").trim();
  var payload = (body && body.data !== undefined) ? body.data : {};
  var timestamp = Number(auth.timestamp);
  var nonce = String(auth.nonce || "").trim();
  var signature = String(auth.signature || "").trim();

  if (!timestamp || !isFinite(timestamp)) {
    throw new Error("HMAC rejected: timestamp tidak valid.");
  }

  var nowMs = Date.now();
  if (Math.abs(nowMs - timestamp) > HMAC_SKEW_WINDOW_MS) {
    throw new Error("HMAC rejected: timestamp kedaluwarsa (melebihi batas 5 menit).");
  }

  if (nonce.length < 16) {
    throw new Error("HMAC rejected: nonce tidak valid.");
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var expectedString = buildCanonicalSigningStringGAS_("POST", action, String(auth.timestamp), nonce, payload);
    var expectedSig = hmacSha256HexGAS_(secret, expectedString);

    if (!timingSafeEqualsHexGAS_(expectedSig, signature)) {
      throw new Error("HMAC rejected: signature HMAC-SHA256 tidak valid.");
    }

    if (isAndMarkNonceUsedGAS_(nonce, action)) {
      throw new Error("HMAC rejected: nonce telah digunakan (replay attack ditolak).");
    }
  } finally {
    lock.releaseLock();
  }

  return true;
}

function handleSendOtpEmailGAS_(payload) {
  payload = payload || {};
  var recipient = String(payload.recipient || "").trim();
  var subject = String(payload.subject || "Kode Verifikasi OTP Banuarasa").trim();
  var textBody = String(payload.textBody || "");
  var htmlBody = String(payload.htmlBody || "");

  if (!recipient || recipient.indexOf("@") === -1) {
    throw new Error("Alamat email penerima OTP tidak valid.");
  }

  MailApp.sendEmail({
    to: recipient,
    subject: subject,
    body: textBody,
    htmlBody: htmlBody || undefined
  });

  return { sent: true, recipient: recipient, sentAt: new Date().toISOString() };
}
