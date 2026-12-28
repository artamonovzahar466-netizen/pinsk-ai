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
  const vkRedirect = baseUrl + "/api/auth/vk/callback";

  app.get("/api/auth/providers", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME),
      telegramUsername: process.env.TELEGRAM_BOT_USERNAME || "",
      vk: Boolean(process.env.VK_ID_CLIENT_ID && process.env.VK_ID_SERVICE_TOKEN)
    });
  });

  async function finishSocial(provider, providerId, profile, req, res) {
    const found = await pool.query(
      `SELECT u.* FROM social_identities s JOIN users u ON u.id=s.user_id
       WHERE s.provider=$1 AND s.provider_user_id=$2 LIMIT 1`,
      [provider, String(providerId)]
    );
    let user = found.rows[0];
    if (user) {
      if (Number(user.is_blocked) === 1) return res.status(403).json({ error: "Аккаунт заблокирован администратором." });
      await issueSession(user, res, req, provider);
      return req._socialRedirect ? res.redirect("/") : res.json({ success: true, user: publicUser(user) });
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
    const password = crypto.randomBytes(48).toString("hex");
    const userId = crypto.randomUUID();
    const role = internalEmail === ownerEmail || internalEmail === limitedOwnerEmail ? "OWNER" : "FREE";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(`
        INSERT INTO users (id,name,email,password_hash,role)
        VALUES ($1,$2,$3,$4,$5)
        RETURNING id,name,email,role,created_at,is_blocked
      `, [userId, displayName, internalEmail, makePasswordHash(password), role]);
      await client.query(
        "INSERT INTO social_identities (provider,provider_user_id,user_id) VALUES ($1,$2,$3)",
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
    return req._socialRedirect ? res.redirect("/") : res.json({ success: true, user: publicUser(user) });
  }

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

  app.get("/api/auth/vk/start", (req, res) => {
    const clientId = process.env.VK_ID_CLIENT_ID;
    const serviceToken = process.env.VK_ID_SERVICE_TOKEN;
    if (!clientId || !serviceToken) return res.status(503).send("Вход через VK ID ещё не настроен.");
    const state = crypto.randomBytes(24).toString("hex");
    const verifier = base64url(crypto.randomBytes(48));
    const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
    const payload = JSON.stringify({ state, verifier, created: Date.now() });
    res.cookie("pinsk_vk_oauth", payload, {
      httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/vk", maxAge: 10 * 60 * 1000
    });
    const url = new URL("https://id.vk.ru/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", vkRedirect);
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("scope", "vkid.personal_info email");
    return res.redirect(url.toString());
  });

  app.get("/api/auth/vk/callback", async (req, res) => {
    try {
      const raw = readCookie(req, "pinsk_vk_oauth");
      res.clearCookie("pinsk_vk_oauth", { path: "/api/auth/vk", secure: true, sameSite: "lax" });
      const saved = raw ? JSON.parse(raw) : null;
      if (!saved || Date.now() - Number(saved.created) > 10 * 60 * 1000 || String(req.query.state || "") !== saved.state) {
        return res.redirect("/?social_error=vk_state");
      }
      if (req.query.error || !req.query.code || !req.query.device_id) return res.redirect("/?social_error=vk_cancelled");
      const form = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.VK_ID_CLIENT_ID,
        redirect_uri: vkRedirect,
        code_verifier: saved.verifier,
        state: saved.state,
        device_id: String(req.query.device_id)
      });
      form.set("code", String(req.query.code));
      form.set("service_token", process.env.VK_ID_SERVICE_TOKEN);
      const tokenResponse = await fetch("https://id.vk.ru/oauth2/auth", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || !tokens.access_token) throw new Error(tokens.error_description || tokens.error || "VK token exchange failed");
      const infoResponse = await fetch("https://id.vk.ru/oauth2/user_info?client_id=" + encodeURIComponent(process.env.VK_ID_CLIENT_ID), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ access_token: tokens.access_token })
      });
      const info = await infoResponse.json();
      if (!infoResponse.ok || info.error) throw new Error(info.error_description || info.error || "VK profile request failed");
      const profile = info.user || info;
      const providerId = profile.user_id || profile.id;
      if (!providerId) throw new Error("VK did not return user id");
      req._socialRedirect = true;
      return await finishSocial("vk", providerId, {
        name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "VK",
        email: profile.email || ""
      }, req, res);
    } catch (error) {
      console.error("VK auth error:", error.message);
      return res.redirect("/?social_error=vk_failed");
    }
  });
}

module.exports = { registerSocialAuthRoutes };
