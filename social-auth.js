"use strict";

const crypto = require("crypto");

function readCookie(req, name) {
  const raw = String(req.headers.cookie || "");
  const part = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  if (!part) return "";
  try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }
}

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64").replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}

function safeEqualHex(a, b) {
  try {
    const aa = Buffer.from(String(a), "hex");
    const bb = Buffer.from(String(b), "hex");
    return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
  } catch { return false; }
}

async function registerSocialAuthRoutes(app, pool, helpers) {
  const { issueSession, makePasswordHash, publicUser, ownerEmail, limitedOwnerEmail } = helpers;
  const configuredBaseUrl = String(process.env.APP_BASE_URL || "https://pinsk-ai.onrender.com");
  const baseUrl = configuredBaseUrl.endsWith("/") ? configuredBaseUrl.slice(0, -1) : configuredBaseUrl;

  app.get("/api/auth/providers", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      telegram: Boolean(process.env.TELEGRAM_GATEWAY_TOKEN)
    });
  });

  async function finishSocial(provider, providerId, profile, req, res) {
    const found = await pool.query(
      `SELECT u.*, s.password_configured FROM social_identities s JOIN users u ON u.id=s.user_id
       WHERE s.provider=$1 AND s.provider_user_id=$2 LIMIT 1`,
      [provider, String(providerId)]
    );
    let user = found.rows[0];
    if (user) {
      if (Number(user.is_blocked) === 1) return res.status(403).json({ error: "Аккаунт заблокирован администратором." });
      await issueSession(user, res, req, provider);
      const configured = Boolean(user.password_configured);
      if (req._socialRedirect) return res.redirect(configured ? "/" : "/?social_setup=1");
      return res.json({ success: true, user: publicUser(user), needsPasswordSetup: !configured, loginName: user.login_name || "" });
    }

    const suppliedEmail = String(profile.email || "").trim().toLowerCase();
    if (suppliedEmail && suppliedEmail.includes("@") && suppliedEmail.length <= 254) {
      const existing = await pool.query("SELECT id FROM users WHERE LOWER(email)=$1", [suppliedEmail]);
      if (existing.rows.length) {
        return res.status(409).json({
          error: "Этот email уже используется. Войди через существующий аккаунт Pinsk, чтобы не создать второй профиль."
        });
      }
    }

    const displayName = String(profile.name || profile.first_name || provider).trim().slice(0, 50) || provider;
    const internalEmail = suppliedEmail || (provider + "_" + String(providerId) + "@social.pinsk.invalid");
    const userId = crypto.randomUUID();
    const loginName = provider === "telegram_gateway"
      ? ("tg_" + crypto.createHash("sha256").update(String(providerId)).digest("hex").slice(0, 10))
      : ("vk_" + String(providerId).replace(/[^a-zA-Z0-9]/g, "").slice(0, 18));
    const role = internalEmail === ownerEmail || internalEmail === limitedOwnerEmail ? "OWNER" : "FREE";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(`
        INSERT INTO users (id,name,email,password_hash,role,login_name)
        VALUES ($1,$2,$3,$4,$5,$6)
        RETURNING id,name,email,login_name,role,created_at,is_blocked
      `, [userId, displayName, internalEmail, makePasswordHash(crypto.randomBytes(48).toString("hex")), role, loginName]);
      await client.query(
        "INSERT INTO social_identities (provider,provider_user_id,user_id,password_configured) VALUES ($1,$2,$3,FALSE)",
        [provider, String(providerId), userId]
      );
      await client.query("COMMIT");
      user = inserted.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") {
        const raced = await pool.query(
          "SELECT u.* FROM social_identities s JOIN users u ON u.id=s.user_id WHERE s.provider=$1 AND s.provider_user_id=$2",
          [provider, String(providerId)]
        );
        user = raced.rows[0];
      } else throw error;
    } finally {
      client.release();
    }
    if (!user) return res.status(500).json({ error: "Не удалось создать аккаунт." });
    await issueSession(user, res, req, provider);
    return req._socialRedirect ? res.redirect("/?social_setup=1") : res.json({ success: true, user: publicUser(user), needsPasswordSetup: true, loginName: user.login_name || loginName });
  }


  // Telegram Gateway phone verification (no bot / no Telegram Login Widget).
  let gatewayTableReady = false;
  async function reserveGatewayCodeRequest(phone) {
    const recipientHash = crypto.createHash("sha256").update("phone:" + String(phone).trim()).digest("hex");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [recipientHash]);
      await client.query("DELETE FROM auth_code_requests WHERE created_at < NOW() - INTERVAL '1 hour'");
      const count = await client.query(
        "SELECT COUNT(*)::int AS count FROM auth_code_requests WHERE recipient_hash=$1 AND created_at > NOW() - INTERVAL '1 hour'",
        [recipientHash]
      );
      if (Number(count.rows[0]?.count || 0) >= 5) {
        await client.query("ROLLBACK");
        return false;
      }
      await client.query("INSERT INTO auth_code_requests(recipient_hash) VALUES($1)", [recipientHash]);
      await client.query("COMMIT");
      return true;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      client.release();
    }
  }

  async function ensureGatewayTable() {
    if (gatewayTableReady) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS auth_code_requests (
        id BIGSERIAL PRIMARY KEY,
        recipient_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_auth_code_requests_recipient_created
        ON auth_code_requests(recipient_hash, created_at DESC);
      CREATE TABLE IF NOT EXISTS telegram_gateway_verifications (
        request_id TEXT PRIMARY KEY,
        phone_number TEXT NOT NULL,
        ip_address TEXT NOT NULL DEFAULT '',
        expires_at BIGINT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_telegram_gateway_verifications_expiry
        ON telegram_gateway_verifications(expires_at);
    `);
    await pool.query("ALTER TABLE telegram_gateway_verifications ADD COLUMN IF NOT EXISTS ip_address TEXT NOT NULL DEFAULT ''");
    gatewayTableReady = true;
  }

  async function gatewayRequest(method, body) {
    const token = process.env.TELEGRAM_GATEWAY_TOKEN;
    if (!token) throw new Error("Telegram Gateway не настроен на сервере.");
    const response = await fetch("https://gatewayapi.telegram.org/" + method, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      const code = String(data.error || "GATEWAY_REQUEST_FAILED");
      const messages = {
        ACCESS_TOKEN_INVALID: "Токен Telegram Gateway недействителен. Проверь TELEGRAM_GATEWAY_TOKEN в Render.",
        PHONE_NUMBER_INVALID: "Номер телефона указан неверно. Используй международный формат, например +79991234567.",
        USER_NOT_FOUND: "Этот номер не может получать коды через Telegram.",
        BALANCE_TOO_LOW: "На балансе Telegram Gateway недостаточно средств."
      };
      throw new Error(messages[code] || ("Telegram Gateway: " + code));
    }
    return data.result || {};
  }

  app.post("/api/auth/telegram-gateway/send", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      await ensureGatewayTable();
      const phone = String(req.body.phone || "").replace(/[\s().-]/g, "");
      if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        return res.status(400).json({ error: "Введи номер в международном формате, например +79991234567." });
      }
      const recent = await pool.query(
        "SELECT created_at FROM telegram_gateway_verifications WHERE phone_number=$1 AND created_at > NOW() - INTERVAL '60 seconds' LIMIT 1",
        [phone]
      );
      if (recent.rows.length) return res.status(429).json({ error: "Подожди минуту перед повторной отправкой кода." });
      if (!(await reserveGatewayCodeRequest(phone))) {
        return res.status(429).json({ error: "Лимит исчерпан: не более 5 запросов кода за час. Попробуй позже." });
      }
      const ip = String(req.ip || req.socket?.remoteAddress || "").slice(0, 100);

      const result = await gatewayRequest("sendVerificationMessage", {
        phone_number: phone, code_length: 6, ttl: 600, payload: "pinsk-auth"
      });
      if (!result.request_id) throw new Error("Telegram Gateway не вернул идентификатор запроса.");
      await pool.query(
        "INSERT INTO telegram_gateway_verifications(request_id,phone_number,ip_address,expires_at) VALUES($1,$2,$3,$4)",
        [String(result.request_id), phone, ip, Date.now() + 10 * 60 * 1000]
      );
      return res.json({ success: true, requestId: String(result.request_id), message: "Код отправлен в Telegram, в чат «Verification Codes»." });
    } catch (error) {
      console.error("Telegram Gateway send error:", error.message);
      return res.status(400).json({ error: error.message || "Не удалось отправить код через Telegram." });
    }
  });

  app.post("/api/auth/telegram-gateway/verify", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      await ensureGatewayTable();
      const requestId = String(req.body.requestId || "").trim();
      const code = String(req.body.code || "").trim();
      if (!requestId || !/^\d{4,8}$/.test(code)) {
        return res.status(400).json({ error: "Введи код из Telegram." });
      }
      const pendingResult = await pool.query(
        "SELECT * FROM telegram_gateway_verifications WHERE request_id=$1",
        [requestId]
      );
      const pending = pendingResult.rows[0];
      if (!pending || Number(pending.expires_at) <= Date.now()) {
        if (pending) await pool.query("DELETE FROM telegram_gateway_verifications WHERE request_id=$1", [requestId]);
        return res.status(400).json({ error: "Срок действия кода истёк. Запроси новый." });
      }
      if (Number(pending.attempts) >= 5) return res.status(429).json({ error: "Слишком много попыток. Запроси новый код." });

      const result = await gatewayRequest("checkVerificationStatus", { request_id: requestId, code });
      const status = result.verification_status && result.verification_status.status;
      if (status !== "code_valid") {
        await pool.query("UPDATE telegram_gateway_verifications SET attempts=attempts+1 WHERE request_id=$1", [requestId]);
        const message = status === "code_max_attempts_exceeded" ? "Превышено число попыток. Запроси новый код."
          : status === "expired" ? "Срок действия кода истёк. Запроси новый."
          : "Неверный код. Проверь его и попробуй ещё раз.";
        return res.status(400).json({ error: message });
      }
      await pool.query("DELETE FROM telegram_gateway_verifications WHERE request_id=$1", [requestId]);
      return await finishSocial("telegram_gateway", pending.phone_number, { name: "Пользователь Telegram" }, req, res);
    } catch (error) {
      console.error("Telegram Gateway verify error:", error.message);
      return res.status(400).json({ error: error.message || "Не удалось проверить код Telegram." });
    }
  });

  app.post("/api/auth/telegram", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return res.status(503).json({ error: "Вход через Telegram ещё не настроен." });
      const data = { ...req.body };
      const receivedHash = String(data.hash || "");
      delete data.hash;
      const authDate = Number(data.auth_date || 0);
      if (!receivedHash || !authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
        return res.status(401).json({ error: "Данные Telegram устарели или недействительны." });
      }
      const checkString = Object.keys(data).sort().map(key => key + "=" + String(data[key])).join("\n");
      const secret = crypto.createHash("sha256").update(token).digest();
      const expected = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
      if (!safeEqualHex(expected, receivedHash)) return res.status(401).json({ error: "Не удалось подтвердить аккаунт Telegram." });
      if (!/^[0-9]+$/.test(String(data.id || ""))) return res.status(400).json({ error: "Некорректный Telegram ID." });
      return await finishSocial("telegram", data.id, {
        name: [data.first_name, data.last_name].filter(Boolean).join(" ") || data.username || "Telegram",
      }, req, res);
    } catch (error) {
      console.error("Telegram auth error:", error.message);
      return res.status(500).json({ error: "Ошибка входа через Telegram." });
    }
  });


}

module.exports = { registerSocialAuthRoutes };
