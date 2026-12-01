

"use strict";

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { Pool } = require("pg");
const crypto = require("crypto");
const path = require("path");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const XLSX = require("xlsx");
const sharp = require("sharp");

const {
  initGeminiKeysTable,
  getAllKeys,
  insertKey,
  toggleKeyActive,
  deleteKey,
  executeWithKeyRotation
} = require("./key-manager");

dotenv.config();

const app = express();

const PORT = process.env.PORT || 3000;

// ==========================================
// FRONTEND — serve only the public application files
// Do not expose the project root with express.static(), because it contains
// server-side code and secrets-related modules.
// ==========================================
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/index.html", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/app.js", (req, res) => {
  res.type("application/javascript").sendFile(path.join(__dirname, "app.js"));
});

app.get("/style.css", (req, res) => {
  res.type("text/css").sendFile(path.join(__dirname, "style.css"));
});

// Pinsk favicon — served as a real SVG icon. The PNG path redirects for
// compatibility with the existing index.html link.
app.get("/favicon.png", (req, res) => res.redirect(302, "/favicon.svg"));
app.get("/favicon.svg", (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.type("image/svg+xml").send(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop stop-color="#a99aff"/><stop offset="1" stop-color="#7057e8"/>' +
    '</linearGradient></defs><rect width="64" height="64" rx="16" fill="#17171f"/>' +
    '<path d="M17 49V15h17c10 0 16 5 16 14S44 43 34 43H27v6z" fill="url(#g)"/>' +
    '<path d="M27 23v12h7c4 0 7-2 7-6s-3-6-7-6z" fill="#17171f"/>' +
    '</svg>'
  );
});
// Pinsk uses the free-tier Gemini Flash-Lite model for chat and visual input.
// This explicit selection prevents an old Render variable from silently
// switching the application back to Gemini 3.8 or the deprecated 2.5 model.
const MODEL = "gemini-3.5-flash-lite";
const VISION_MODEL = "gemini-3.5-flash-lite";
// Design Studio explicitly uses Gemini 3.5 Flash-Lite for both text and screenshots.
const WEBSITE_MODEL = "gemini-3.5-flash-lite";
const WEBSITE_VISION_MODEL = "gemini-3.5-flash-lite";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const CLOUDFLARE_ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID || "2b8f981543ffb8d68aace4fa3a205747";
const OWNER_EMAIL = "artamonovzahar466@gmail.com".toLowerCase();
const LIMITED_OWNER_EMAIL = "artomov.sergeij@gmail.com".toLowerCase();

// Gemini key rotation already retries with other keys. Avoid stacking a second
// exponential retry loop here, which could add many seconds to one chat request.
async function fetchGeminiWithRetry(url, options) {
  return fetch(url, options);
}
const AI_LANGUAGE_NAMES = {
  "ru-RU": "русском языке",
  "kk-KZ": "казахском языке",
  "en-GB": "английском языке",
  "fr-FR": "французском языке",
  "es-ES": "испанском языке",
  "it-IT": "итальянском языке",
  "az-AZ": "азербайджанском языке",
  "zh-CN": "упрощённом китайском языке"
};

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL не задан. Проверь настройки Render.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost")
    ? false
    : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000
});

pool.on("error", error => {
  console.error("PostgreSQL pool error:", error.message);
});



// ==========================================
// EMAIL SENDING — GMAIL API
// ==========================================

async function sendVerificationEmail(email, code) {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
    const gmailUser = process.env.GMAIL_USER;

    if (!clientId || !clientSecret || !refreshToken || !gmailUser) {
      throw new Error(
        "Не настроены GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN или GMAIL_USER."
      );
    }

    // Получаем OAuth-токен Gmail
    const tokenResponse = await fetch(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token"
        })
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new Error(
        "Gmail OAuth: " +
        (tokenData.error_description ||
          tokenData.error ||
          "Не удалось получить access token")
      );
    }

    const safeCode = String(code).replace(/[&<>"']/g, "");

    const subject = "Код подтверждения Pinsk AI";

    const html = `
      <!DOCTYPE html>
      <html lang="ru">
      <head>
        <meta charset="UTF-8">
      </head>
      <body style="margin:0;padding:30px;background:#101014;color:#f2f2f5;font-family:Arial,sans-serif;">
        <div style="max-width:480px;margin:auto;padding:30px;background:#1d1d25;border-radius:16px;">
          <h2 style="color:#a494ff;">Pinsk AI</h2>
          <p>Ваш код подтверждения:</p>
          <div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#a494ff;padding:20px 0;">
            ${safeCode}
          </div>
          <p>Код действителен в течение 10 минут.</p>
          <p style="color:#92929e;font-size:12px;">
            Если вы не запрашивали этот код, просто проигнорируйте письмо.
          </p>
        </div>
      </body>
      </html>
    `;

    const subjectEncoded = Buffer
      .from(subject, "utf8")
      .toString("base64");

    const htmlEncoded = Buffer
      .from(html, "utf8")
      .toString("base64");

    const mimeMessage = [
      `From: Pinsk AI <${gmailUser}>`,
      `To: ${email}`,
      `Subject: =?UTF-8?B?${subjectEncoded}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      htmlEncoded
    ].join("\r\n");

    const raw = Buffer
      .from(mimeMessage, "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

    const gmailResponse = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ raw })
      }
    );

    const gmailData = await gmailResponse.json();

    if (!gmailResponse.ok) {
      throw new Error(
        "Gmail API: " +
        (gmailData.error?.message ||
          JSON.stringify(gmailData))
      );
    }

    console.log(
      "Pinsk: письмо успешно отправлено через Gmail API:",
      email
    );

    return true;

  } catch (error) {
    console.error(
      "Pinsk Gmail email error:",
      error.message
    );

    throw error;
  }
}

// ==========================================
// GEMINI API KEY LEGACY FALLBACK
// ==========================================

const LEGACY_API_KEY = process.env.GEMINI_API_KEY;


// ==========================================
// APPLICATION SETTINGS
// ==========================================

const LIMITS = {
  FREE: {
    messages: 100,
    images: 5,
    files: 5,
    websites: 10
  },
  PRO: {
    messages: Infinity,
    images: Infinity,
    files: Infinity,
    websites: Infinity
  },
  OWNER: {
    messages: Infinity,
    images: Infinity,
    files: Infinity,
    websites: Infinity
  }
};

const PLAN_FEATURES = {
  FREE: [
    "До 100 сообщений в день",
    "До 5 изображений в день",
    "До 5 файлов в день",
    "До 10 созданных сайтов всего",
    "История чатов",
    "Базовые возможности Pinsk AI"
  ],
  PRO: [
    "Безлимитные сообщения",
    "Безлимитная генерация изображений",
    "Безлимитная обработка файлов",
    "Безлимитное создание сайтов",
    "Проекты и библиотека",
    "Глубокое рассуждение",
    "Голосовое общение",
    "Расширенные инструменты"
  ],
  OWNER: [
    "Все возможности Pinsk PRO",
    "Безлимитное использование",
    "Безлимитное создание сайтов",
    "Админ-панель",
    "Управление пользователями",
    "Статистика платформы",
    "Полный доступ владельца"
  ]
};

app.set("trust proxy", 1);

app.use(cors({
  origin: true,
  credentials: true
}));

app.use(express.json({ limit: "25mb" }));

app.use(express.urlencoded({
  extended: true,
  limit: "25mb"
}));



// ==========================================
// DATABASE INITIALIZATION
// ==========================================

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'FREE',
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      is_blocked INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      user_id TEXT
    );

    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY,
      conversation_id TEXT,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS memories (
      id BIGSERIAL PRIMARY KEY,
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      user_id TEXT
    );

    CREATE TABLE IF NOT EXISTS daily_usage (
      user_id TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      messages INTEGER NOT NULL DEFAULT 0,
      images INTEGER NOT NULL DEFAULT 0,
      files INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, usage_date)
    );

    CREATE TABLE IF NOT EXISTS email_verifications (
      email TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_sent_at BIGINT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    -- PASSWORD RESET
    CREATE TABLE IF NOT EXISTS password_resets (
      email TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_sent_at BIGINT NOT NULL,
      verified_at BIGINT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS design_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      html TEXT NOT NULL,
      css TEXT NOT NULL,
      js TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS design_usage (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      generated_count INTEGER NOT NULL DEFAULT 0,
      last_started_at INTEGER NOT NULL DEFAULT 0,
      generation_in_progress BOOLEAN NOT NULL DEFAULT FALSE
    );

    -- Count previously saved Design Studio projects toward the FREE allowance.
    INSERT INTO design_usage (user_id, generated_count)
    SELECT user_id, COUNT(*)::INTEGER
    FROM design_projects
    GROUP BY user_id
    ON CONFLICT (user_id) DO NOTHING;

    CREATE INDEX IF NOT EXISTS idx_sessions_user
      ON sessions(user_id);

    CREATE INDEX IF NOT EXISTS idx_sessions_expiry
      ON sessions(expires_at);

    CREATE INDEX IF NOT EXISTS idx_conversations_user
      ON conversations(user_id);

    CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages(conversation_id);

    CREATE INDEX IF NOT EXISTS idx_memories_user
      ON memories(user_id);

    CREATE INDEX IF NOT EXISTS idx_usage_user_date
      ON daily_usage(user_id, usage_date);

    CREATE INDEX IF NOT EXISTS idx_password_resets_expiry
      ON password_resets(expires_at);

    CREATE INDEX IF NOT EXISTS idx_design_projects_user_created
      ON design_projects(user_id, created_at DESC);
  `);

  // Design Studio stores Unix timestamps in INTEGER seconds (not milliseconds).
  // Convert legacy BIGINT millisecond values to seconds before narrowing the columns.
  // Existing values already in seconds are left unchanged.
  await pool.query(`
    DO $$
    DECLARE
      col RECORD;
    BEGIN
      FOR col IN
        SELECT table_schema, table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'design_projects' AND column_name = 'created_at')
            OR (table_name = 'design_usage' AND column_name = 'last_started_at')
          )
      LOOP
        IF col.data_type IN ('bigint', 'integer', 'smallint', 'numeric') THEN
          EXECUTE format(
            'ALTER TABLE %I.%I ALTER COLUMN %I TYPE INTEGER USING '
            || 'CASE WHEN %I::NUMERIC > 2147483647 '
            || 'THEN FLOOR(%I::NUMERIC / 1000)::INTEGER '
            || 'ELSE %I::INTEGER END',
            col.table_schema, col.table_name, col.column_name,
            col.column_name, col.column_name, col.column_name
          );
          RAISE NOTICE 'Pinsk migration: %.%.% -> INTEGER Unix seconds',
            col.table_schema, col.table_name, col.column_name;
        END IF;
      END LOOP;
    END $$;
  `);

  const timestampTypeCheck = await pool.query(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'design_projects' AND column_name = 'created_at')
        OR (table_name = 'design_usage' AND column_name = 'last_started_at')
      )
    ORDER BY table_name, column_name
  `);
  console.log('Pinsk: Design Studio timestamps (Unix seconds):', timestampTypeCheck.rows);

  await pool.query(`
    UPDATE users
    SET role = 'OWNER'
    WHERE LOWER(email) = LOWER($1)
  `, [OWNER_EMAIL]);

  await pool.query(`
    UPDATE users
    SET role = 'OWNER'
    WHERE LOWER(email) = LOWER($1)
  `, [LIMITED_OWNER_EMAIL]);

  await initGeminiKeysTable(pool);

  if (LEGACY_API_KEY) {
    const keys = await getAllKeys(pool);

    if (keys.length === 0) {
      try {
        await insertKey(pool, LEGACY_API_KEY.trim());
        console.log("Pinsk: Gemini API-ключ добавлен в менеджер.");
      } catch (error) {
        console.error(
          "Не удалось перенести старый API-ключ:",
          error.message
        );
      }
    }
  }

  await pool.query(`
    DELETE FROM sessions
    WHERE expires_at <= $1
  `, [Date.now()]);

  await pool.query(`
    DELETE FROM password_resets
    WHERE expires_at <= $1
  `, [Date.now()]);

  console.log("Pinsk: PostgreSQL подключён и схема проверена.");
}


// ==========================================
// FILE UPLOADS
// ==========================================

const MAX_FILE_SIZE = 12 * 1024 * 1024;
const MAX_FILES = 5;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES
  },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();

    const allowed = [
      ".png", ".jpg", ".jpeg", ".jfif", ".webp", ".gif",
      ".pdf", ".docx", ".xlsx", ".xls", ".csv",
      ".txt", ".md", ".json", ".html", ".xml", ".log"
    ];

    if (!allowed.includes(extension)) {
      return callback(
        new Error("Формат файла не поддерживается: " + extension)
      );
    }

    callback(null, true);
  }
});

function safeFileName(name) {
  return path.basename(String(name || "file"))
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 150);
}

function isImage(file) {
  return [
    ".png", ".jpg", ".jpeg", ".jfif", ".webp", ".gif"
  ].includes(path.extname(file.originalname).toLowerCase());
}

async function extractFileText(file) {
  const extension = path.extname(file.originalname).toLowerCase();

  if (isImage(file)) return "";

  if (extension === ".pdf") {
    const result = await pdfParse(file.buffer);
    return result.text || "";
  }

  if (extension === ".docx") {
    const result = await mammoth.extractRawText({
      buffer: file.buffer
    });

    return result.value || "";
  }

  if (extension === ".xlsx" || extension === ".xls") {
    const workbook = XLSX.read(file.buffer, { type: "buffer" });

    return workbook.SheetNames.map(sheetName => (
      "Лист: " + sheetName + "\n" +
      XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName])
    )).join("\n\n");
  }

  if (extension === ".csv") {
    const workbook = XLSX.read(file.buffer, {
      type: "buffer",
      raw: false
    });

    return workbook.SheetNames.map(sheetName => (
      "Лист: " + sheetName + "\n" +
      XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName])
    )).join("\n\n");
  }

  return file.buffer.toString("utf8");
}

function fileMime(file) {
  const extension = path.extname(file.originalname).toLowerCase();

  const types = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".jfif": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif"
  };

  return types[extension] ||
    file.mimetype ||
    "application/octet-stream";
}


// ==========================================
// COMMON HELPERS
// ==========================================

function usageDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Oral",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function hashToken(token) {
  return crypto.createHash("sha256")
    .update(token)
    .digest("hex");
}

function passwordHash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function makePasswordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + passwordHash(password, salt);
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;

  const [salt, hash] = stored.split(":");

  if (!salt || !hash) return false;

  const actual = Buffer.from(passwordHash(password, salt), "hex");
  const expected = Buffer.from(hash, "hex");

  return actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected);
}

function cookieToken(req) {
  const cookies = (req.headers.cookie || "").split(";");

  const item = cookies.find(part =>
    part.trim().startsWith("pinsk_session=")
  );

  if (!item) return null;

  try {
    return decodeURIComponent(
      item.trim().slice("pinsk_session=".length)
    );
  } catch {
    return null;
  }
}

function isHttpsRequest(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  return req.secure ||
    proto === "https" ||
    process.env.NODE_ENV === "production";
}



function setSessionCookie(res, token, req) {
  const production = process.env.NODE_ENV === "production";

  const cookie =
    `pinsk_session=${encodeURIComponent(token)}; ` +
    `HttpOnly; Path=/; Max-Age=2592000; ` +
    (production
      ? "SameSite=None; Secure"
      : "SameSite=Lax");

  res.cookie("pinsk_session", token, {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
}

function clearSessionCookie(res, req) {
  const production = process.env.NODE_ENV === "production";

  res.clearCookie("pinsk_session", {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    path: "/"
  });
}


function publicUser(user) {
  const email = String(user.email || "").toLowerCase();

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    plan: user.role,
    isAdmin: user.role === "OWNER" && email === OWNER_EMAIL
  };
}

function isKeyActive(key) {
  if (key.is_active !== undefined) {
    return Boolean(Number(key.is_active));
  }

  if (key.active !== undefined) return Boolean(key.active);
  if (key.enabled !== undefined) return Boolean(key.enabled);

  return true;
}

async function getGeminiKeys() {
  const result = await getAllKeys(pool);

  if (Array.isArray(result)) {
    return result;
  }

  if (Array.isArray(result?.rows)) {
    return result.rows;
  }

  console.error(
    "Pinsk: getAllKeys вернул неожиданный результат:",
    typeof result,
    result
  );

  return [];
}

async function hasActiveGeminiKeys() {
  const keys = await getGeminiKeys();
  return keys.some(isKeyActive);
}


// ==========================================
// AUTHENTICATION
// ==========================================

async function auth(req, res, next) {
  try {
    const token = cookieToken(req);

    if (!token) {
      return res.status(401).json({
        error: "Войди в аккаунт Pinsk."
      });
    }

    const sessionResult = await pool.query(`
      SELECT user_id
      FROM sessions
      WHERE token_hash = $1 AND expires_at > $2
    `, [hashToken(token), Date.now()]);

    const session = sessionResult.rows[0];

    if (!session) {
      clearSessionCookie(res, req);

      return res.status(401).json({
        error: "Сессия истекла. Войди в аккаунт."
      });
    }

    const userResult = await pool.query(`
      SELECT id, name, email, role, created_at, is_blocked
      FROM users
      WHERE id = $1
    `, [session.user_id]);

    const user = userResult.rows[0];

    if (!user) {
      clearSessionCookie(res, req);

      return res.status(401).json({
        error: "Аккаунт не найден."
      });
    }

    if (
      user.email.toLowerCase() === OWNER_EMAIL &&
      user.role !== "OWNER"
    ) {
      await pool.query(
        "UPDATE users SET role = 'OWNER' WHERE id = $1",
        [user.id]
      );

      user.role = "OWNER";
    }

    if (
      user.email.toLowerCase() === LIMITED_OWNER_EMAIL &&
      user.role !== "OWNER"
    ) {
      await pool.query(
        "UPDATE users SET role = 'OWNER' WHERE id = $1",
        [user.id]
      );
      user.role = "OWNER";
    }

    if (Number(user.is_blocked) === 1) {
      await pool.query(
        "DELETE FROM sessions WHERE user_id = $1",
        [user.id]
      );

      clearSessionCookie(res, req);

      return res.status(403).json({
        error: "Аккаунт заблокирован администратором."
      });
    }

    req.user = user;
    next();

  } catch (error) {
    console.error("Auth error:", error.message);

    res.status(500).json({
      error: "Ошибка проверки авторизации."
    });
  }
}

function requireOwner(req, res, next) {
  const email = String(req.user?.email || "").toLowerCase();

  // Роль OWNER у второго аккаунта не даёт доступ к админ-панели.
  if (
    req.user?.role !== "OWNER" ||
    email !== OWNER_EMAIL
  ) {
    return res.status(403).json({
      error: "Доступ к админ-панели разрешён только основному владельцу Pinsk."
    });
  }

  next();
}

async function issueSession(user, res, req) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;

  await pool.query(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES ($1, $2, $3)
  `, [hashToken(token), user.id, expiresAt]);

  setSessionCookie(res, token, req);
}


// ==========================================
// REGISTRATION
// ==========================================

app.post("/api/auth/register", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");

    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (name.length < 2 || name.length > 50) {
      return res.status(400).json({
        error: "Имя должно содержать от 2 до 50 символов."
      });
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        error: "Введи правильный email."
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: "Пароль должен содержать от 8 до 128 символов."
      });
    }

    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email]
    );

    if (existing.rows.length) {
      return res.status(409).json({
        error: "Аккаунт уже существует. Используй вход."
      });
    }

    const now = Date.now();

    const pendingResult = await pool.query(`
      SELECT last_sent_at
      FROM email_verifications
      WHERE LOWER(email) = $1
    `, [email]);

    const pending = pendingResult.rows[0];

    if (pending && now - Number(pending.last_sent_at) < 60000) {
      return res.status(429).json({
        error: "Подожди минуту перед повторной отправкой кода."
      });
    }

    const code = String(crypto.randomInt(100000, 1000000));

    const codeHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    const storedPassword = makePasswordHash(password);

    await pool.query(`
      INSERT INTO email_verifications (
        email, name, password_hash, code_hash,
        expires_at, attempts, last_sent_at
      )
      VALUES ($1, $2, $3, $4, $5, 0, $6)
      ON CONFLICT(email) DO UPDATE SET
        name = EXCLUDED.name,
        password_hash = EXCLUDED.password_hash,
        code_hash = EXCLUDED.code_hash,
        expires_at = EXCLUDED.expires_at,
        attempts = 0,
        last_sent_at = EXCLUDED.last_sent_at
    `, [
      email,
      name,
      storedPassword,
      codeHash,
      now + 10 * 60 * 1000,
      now
    ]);

    try {
      await sendVerificationEmail(email, code);
    } catch (mailError) {
      console.error("Verification email error:", mailError.message);

      await pool.query(
        "DELETE FROM email_verifications WHERE LOWER(email) = $1",
        [email]
      );

      return res.status(503).json({
        error: "Не удалось отправить письмо. Проверь настройки почты и попробуй позже."
      });
    }

    return res.status(200).json({
      success: true,
      verificationRequired: true,
      message: "Код подтверждения отправлен на твою почту."
    });

  } catch (error) {
    console.error("Registration error:", error.message);

    return res.status(500).json({
      error: "Не удалось начать регистрацию. Попробуй позже."
    });
  }
});


// ==========================================
// EMAIL VERIFICATION
// ==========================================

app.post("/api/auth/verify-email", async (req, res) => {
  const client = await pool.connect();

  try {
    res.setHeader("Cache-Control", "no-store");

    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Некорректный email."
      });
    }

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({
        error: "Введи шестизначный код из письма."
      });
    }

    await client.query("BEGIN");

    const pendingResult = await client.query(`
      SELECT *
      FROM email_verifications
      WHERE LOWER(email) = $1
      FOR UPDATE
    `, [email]);

    const pending = pendingResult.rows[0];

    if (!pending) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        error: "Регистрация не найдена. Начни регистрацию заново."
      });
    }

    if (Number(pending.expires_at) <= Date.now()) {
      await client.query(
        "DELETE FROM email_verifications WHERE LOWER(email) = $1",
        [email]
      );

      await client.query("COMMIT");

      return res.status(400).json({
        error: "Срок действия кода истёк. Зарегистрируйся заново."
      });
    }

    if (Number(pending.attempts) >= 5) {
      await client.query("ROLLBACK");

      return res.status(429).json({
        error: "Слишком много попыток. Запроси новый код."
      });
    }

    const submittedHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    const actual = Buffer.from(submittedHash, "hex");
    const expected = Buffer.from(pending.code_hash, "hex");

    const valid = actual.length === expected.length &&
      crypto.timingSafeEqual(actual, expected);

    if (!valid) {
      await client.query(`
        UPDATE email_verifications
        SET attempts = attempts + 1
        WHERE LOWER(email) = $1
      `, [email]);

      await client.query("COMMIT");

      return res.status(400).json({
        error: "Неверный код подтверждения."
      });
    }

    const userId = crypto.randomUUID();
    const userRole =
      email === OWNER_EMAIL || email === LIMITED_OWNER_EMAIL
        ? "OWNER"
        : "FREE";

    const inserted = await client.query(`
      INSERT INTO users (
        id, name, email, password_hash, role
      )
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT DO NOTHING
      RETURNING id, name, email, role, created_at, is_blocked
    `, [
      userId,
      pending.name,
      email,
      pending.password_hash,
      userRole
    ]);

    if (!inserted.rows.length) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        error: "Аккаунт уже существует. Используй вход."
      });
    }

    await client.query(`
      DELETE FROM email_verifications
      WHERE LOWER(email) = $1
    `, [email]);

    await client.query("COMMIT");

    await issueSession(inserted.rows[0], res, req);

    return res.status(201).json({
      success: true,
      user: publicUser(inserted.rows[0])
    });

  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {}

    console.error("Email verification error:", error.message);

    return res.status(500).json({
      error: "Не удалось подтвердить почту. Попробуй позже."
    });
  } finally {
    client.release();
  }
});


// ==========================================
// RESEND VERIFICATION CODE
// ==========================================

app.post("/api/auth/resend-code", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");

    const email = String(req.body.email || "").trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Некорректный email."
      });
    }

    const result = await pool.query(`
      SELECT *
      FROM email_verifications
      WHERE LOWER(email) = $1
    `, [email]);

    const pending = result.rows[0];

    if (!pending) {
      return res.json({
        success: true,
        message: "Если регистрация ожидает подтверждения, новый код будет отправлен."
      });
    }

    const now = Date.now();

    if (now - Number(pending.last_sent_at) < 60000) {
      return res.status(429).json({
        error: "Подожди минуту перед повторной отправкой."
      });
    }

    const code = String(crypto.randomInt(100000, 1000000));

    const codeHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    await pool.query(`
      UPDATE email_verifications
      SET code_hash = $1,
          expires_at = $2,
          attempts = 0,
          last_sent_at = $3
      WHERE LOWER(email) = $4
    `, [
      codeHash,
      now + 10 * 60 * 1000,
      now,
      email
    ]);

    try {
      await sendVerificationEmail(email, code);
    } catch (mailError) {
      console.error("Resend email error:", mailError.message);

      return res.status(503).json({
        error: "Не удалось отправить письмо. Попробуй позже."
      });
    }

    return res.json({
      success: true,
      message: "Новый код отправлен на почту."
    });

  } catch (error) {
    console.error("Resend code error:", error.message);

    return res.status(500).json({
      error: "Не удалось отправить новый код."
    });
  }
});


// ==========================================
// LOGIN
// ==========================================

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    const result = await pool.query(`
      SELECT *
      FROM users
      WHERE LOWER(email) = $1
    `, [email]);

    const user = result.rows[0];

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({
        error: "Неверный email или пароль."
      });
    }

    if (Number(user.is_blocked) === 1) {
      return res.status(403).json({
        error: "Аккаунт заблокирован администратором."
      });
    }

    if (email === OWNER_EMAIL && user.role !== "OWNER") {
      await pool.query(
        "UPDATE users SET role = 'OWNER' WHERE id = $1",
        [user.id]
      );

      user.role = "OWNER";
    }

    if (
      email === LIMITED_OWNER_EMAIL &&
      user.role !== "OWNER"
    ) {
      await pool.query(
        "UPDATE users SET role = 'OWNER' WHERE id = $1",
        [user.id]
      );
      user.role = "OWNER";
    }

    await issueSession(user, res, req);

    res.setHeader("Cache-Control", "no-store");

    return res.json({
      success: true,
      user: publicUser(user)
    });

  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      error: "Ошибка входа."
    });
  }
});

// ==========================================
// PASSWORD RECOVERY — ШАГ 1
// ОТПРАВКА КОДА НА EMAIL
// ==========================================

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");

    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        error: "Введи правильный email."
      });
    }

    const userResult = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email]
    );

    // Не раскрываем, существует ли аккаунт
    if (!userResult.rows.length) {
      return res.json({
        success: true,
        message: "Если аккаунт существует, код будет отправлен на почту."
      });
    }

    const now = Date.now();

    const existing = await pool.query(`
      SELECT last_sent_at
      FROM password_resets
      WHERE email = $1
    `, [email]);

    if (
      existing.rows.length &&
      now - Number(existing.rows[0].last_sent_at) < 60000
    ) {
      return res.status(429).json({
        error: "Подожди минуту перед повторной отправкой кода."
      });
    }

    const code = String(crypto.randomInt(100000, 1000000));

    const codeHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    await pool.query(`
      INSERT INTO password_resets (
        email,
        code_hash,
        expires_at,
        attempts,
        last_sent_at,
        verified_at
      )
      VALUES ($1, $2, $3, 0, $4, NULL)
      ON CONFLICT(email) DO UPDATE SET
        code_hash = EXCLUDED.code_hash,
        expires_at = EXCLUDED.expires_at,
        attempts = 0,
        last_sent_at = EXCLUDED.last_sent_at,
        verified_at = NULL
    `, [
      email,
      codeHash,
      now + 10 * 60 * 1000,
      now
    ]);

    try {
      await sendVerificationEmail(email, code);
    } catch (mailError) {
      console.error(
        "Password recovery email error:",
        mailError.message
      );

      await pool.query(
        "DELETE FROM password_resets WHERE email = $1",
        [email]
      );

      return res.status(503).json({
        error: "Не удалось отправить письмо. Попробуй позже."
      });
    }

    return res.json({
      success: true,
      message: "Если аккаунт существует, код отправлен на почту."
    });

  } catch (error) {
    console.error("Forgot password error:", error.message);

    return res.status(500).json({
      error: "Не удалось запросить восстановление пароля."
    });
  }
});

// ==========================================
// PASSWORD RECOVERY — ШАГ 2
// ПРОВЕРКА КОДА
// ==========================================

app.post("/api/auth/verify-reset-code", async (req, res) => {
  const client = await pool.connect();

  try {
    res.setHeader("Cache-Control", "no-store");

    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    const code = String(req.body.code || "").trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Некорректный email."
      });
    }

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({
        error: "Введи шестизначный код из письма."
      });
    }

    await client.query("BEGIN");

    const result = await client.query(`
      SELECT *
      FROM password_resets
      WHERE email = $1
      FOR UPDATE
    `, [email]);

    const reset = result.rows[0];

    if (!reset) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        error: "Код не найден. Запроси новый код."
      });
    }

    if (Number(reset.expires_at) <= Date.now()) {
      await client.query(
        "DELETE FROM password_resets WHERE email = $1",
        [email]
      );

      await client.query("COMMIT");

      return res.status(400).json({
        error: "Срок действия кода истёк. Запроси новый."
      });
    }

    if (Number(reset.attempts) >= 5) {
      await client.query("ROLLBACK");

      return res.status(429).json({
        error: "Слишком много попыток. Запроси новый код."
      });
    }

    const submittedHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    const actual = Buffer.from(submittedHash, "hex");
    const expected = Buffer.from(reset.code_hash, "hex");

    const valid =
      actual.length === expected.length &&
      crypto.timingSafeEqual(actual, expected);

    if (!valid) {
      await client.query(`
        UPDATE password_resets
        SET attempts = attempts + 1
        WHERE email = $1
      `, [email]);

      await client.query("COMMIT");

      return res.status(400).json({
        error: "Неверный код подтверждения."
      });
    }

    await client.query(`
      UPDATE password_resets
      SET verified_at = $1
      WHERE email = $2
    `, [Date.now(), email]);

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: "Код подтверждён. Теперь задай новый пароль."
    });

  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {}

    console.error("Verify reset code error:", error.message);

    return res.status(500).json({
      error: "Не удалось проверить код."
    });

  } finally {
    client.release();
  }
});

// ==========================================
// PASSWORD RECOVERY — ШАГ 3
// УСТАНОВКА НОВОГО ПАРОЛЯ
// ==========================================

app.post("/api/auth/reset-password", async (req, res) => {
  const client = await pool.connect();

  try {
    res.setHeader("Cache-Control", "no-store");

    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    const code = String(req.body.code || "").trim();
    const password = String(req.body.password || "");
    const passwordRepeat = String(
      req.body.passwordRepeat || ""
    );

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "Некорректный email."
      });
    }

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({
        error: "Некорректный код подтверждения."
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: "Пароль должен содержать от 8 до 128 символов."
      });
    }

    if (password !== passwordRepeat) {
      return res.status(400).json({
        error: "Пароли не совпадают."
      });
    }

    await client.query("BEGIN");

    const resetResult = await client.query(`
      SELECT *
      FROM password_resets
      WHERE email = $1
      FOR UPDATE
    `, [email]);

    const reset = resetResult.rows[0];
    const now = Date.now();

    if (
      !reset ||
      !reset.verified_at ||
      now - Number(reset.verified_at) > 10 * 60 * 1000 ||
      Number(reset.expires_at) <= now
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        error: "Сначала подтверди код или запроси новый."
      });
    }

    if (Number(reset.attempts) >= 5) {
      await client.query("ROLLBACK");

      return res.status(429).json({
        error: "Слишком много попыток. Запроси новый код."
      });
    }

    const submittedHash = crypto.createHash("sha256")
      .update(code)
      .digest("hex");

    const actual = Buffer.from(submittedHash, "hex");
    const expected = Buffer.from(reset.code_hash, "hex");

    const valid =
      actual.length === expected.length &&
      crypto.timingSafeEqual(actual, expected);

    if (!valid) {
      await client.query(`
        UPDATE password_resets
        SET attempts = attempts + 1
        WHERE email = $1
      `, [email]);

      await client.query("COMMIT");

      return res.status(400).json({
        error: "Неверный код подтверждения."
      });
    }

    const userResult = await client.query(
      "SELECT id FROM users WHERE LOWER(email) = $1 FOR UPDATE",
      [email]
    );

    if (!userResult.rows.length) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        error: "Аккаунт не найден."
      });
    }

    const newPasswordHash = makePasswordHash(password);

    await client.query(`
      UPDATE users
      SET password_hash = $1
      WHERE LOWER(email) = $2
    `, [newPasswordHash, email]);

    // Завершаем все старые сессии пользователя
    await client.query(`
      DELETE FROM sessions
      WHERE user_id = $1
    `, [userResult.rows[0].id]);

    // Удаляем использованный код
    await client.query(
      "DELETE FROM password_resets WHERE email = $1",
      [email]
    );

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: "Пароль успешно изменён. Теперь войди с новым паролем."
    });

  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {}

    console.error("Reset password error:", error.message);

    return res.status(500).json({
      error: "Не удалось изменить пароль. Попробуй позже."
    });

  } finally {
    client.release();
  }
});


// ==========================================
// CURRENT USER
// ==========================================

app.get("/api/auth/me", auth, async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");

    const result = await pool.query(`
      SELECT id, name, email, role, created_at, is_blocked
      FROM users
      WHERE id = $1
    `, [req.user.id]);

    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({
        error: "Аккаунт не найден."
      });
    }

    res.json({
      user: publicUser(user)
    });

  } catch (error) {
    console.error("Current user error:", error.message);

    res.status(500).json({
      error: "Не удалось получить данные пользователя."
    });
  }
});


// ==========================================
// LOGOUT
// ==========================================

app.post("/api/auth/logout", async (req, res) => {
  try {
    const token = cookieToken(req);

    if (token) {
      await pool.query(
        "DELETE FROM sessions WHERE token_hash = $1",
        [hashToken(token)]
      );
    }

    clearSessionCookie(res, req);

    res.json({ success: true });

  } catch (error) {
    console.error("Logout error:", error.message);

    res.status(500).json({
      error: "Не удалось завершить сессию."
    });
  }
});


// ==========================================
// ADMIN
// ==========================================

app.get("/api/admin/stats", auth, requireOwner, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE role = 'FREE') AS free,
        COUNT(*) FILTER (WHERE role = 'PRO') AS pro,
        COUNT(*) FILTER (WHERE role = 'OWNER') AS owners,
        COUNT(*) FILTER (WHERE is_blocked = 1) AS blocked
      FROM users
    `);

    res.json(result.rows[0]);

  } catch (error) {
    console.error("Admin stats error:", error.message);

    res.status(500).json({
      error: "Не удалось получить статистику."
    });
  }
});

app.get("/api/admin/users", auth, requireOwner, async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();

    const result = await pool.query(`
      SELECT id, name, email, role, is_blocked, created_at
      FROM users
      WHERE name ILIKE $1 OR email ILIKE $1
      ORDER BY created_at DESC
      LIMIT 200
    `, [`%${search}%`]);

    res.json(result.rows);

  } catch (error) {
    console.error("Admin users error:", error.message);

    res.status(500).json({
      error: "Не удалось получить пользователей."
    });
  }
});

app.patch("/api/admin/users/:id", auth, requireOwner, async (req, res) => {
  try {
    const id = String(req.params.id);

    const targetResult = await pool.query(
      "SELECT * FROM users WHERE id = $1",
      [id]
    );

    const target = targetResult.rows[0];

    if (!target) {
      return res.status(404).json({
        error: "Пользователь не найден."
      });
    }

    if (target.role === "OWNER" || target.id === req.user.id) {
      return res.status(403).json({
        error: "Нельзя изменять аккаунт владельца."
      });
    }

    const updates = {};

    if (req.body.role !== undefined) {
      if (!["FREE", "PRO"].includes(req.body.role)) {
        return res.status(400).json({
          error: "Можно назначить только FREE или PRO."
        });
      }

      updates.role = req.body.role;
    }

    if (req.body.is_blocked !== undefined) {
      if (typeof req.body.is_blocked !== "boolean") {
        return res.status(400).json({
          error: "Некорректное значение блокировки."
        });
      }

      updates.is_blocked = req.body.is_blocked ? 1 : 0;
    }

    if (!Object.keys(updates).length) {
      return res.status(400).json({
        error: "Нет изменений."
      });
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      if (updates.role !== undefined) {
        await client.query(
          "UPDATE users SET role = $1 WHERE id = $2",
          [updates.role, id]
        );
      }

      if (updates.is_blocked !== undefined) {
        await client.query(
          "UPDATE users SET is_blocked = $1 WHERE id = $2",
          [updates.is_blocked, id]
        );

        if (updates.is_blocked === 1) {
          await client.query(
            "DELETE FROM sessions WHERE user_id = $1",
            [id]
          );
        }
      }

      await client.query("COMMIT");

    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const updated = await pool.query(`
      SELECT id, name, email, role, is_blocked, created_at
      FROM users
      WHERE id = $1
    `, [id]);

    res.json({
      success: true,
      user: updated.rows[0]
    });

  } catch (error) {
    console.error("Admin user update error:", error.message);

    res.status(500).json({
      error: "Не удалось изменить пользователя."
    });
  }
});


// ==========================================
// GEMINI API KEY MANAGEMENT
// ==========================================

app.get(
  "/api/admin/gemini-keys",
  auth,
  requireOwner,
  async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      const keys = await getGeminiKeys();

      const safeKeys = keys.map(key => ({
        id: key.id,
        masked_key: key.masked_key,
        active: isKeyActive(key),
        is_active: key.is_active,
        usage_count: key.usage_count,
        error_count: key.error_count,
        last_used: key.last_used,
        last_error: key.last_error,
        cooldown_until: key.cooldown_until,
        created_at: key.created_at
      }));

      res.json({
        success: true,
        total: safeKeys.length,
        active: safeKeys.filter(key => key.active).length,
        keys: safeKeys
      });

    } catch (error) {
      console.error("Gemini keys list error:", error.message);

      res.status(500).json({
        error: "Не удалось получить список API-ключей."
      });
    }
  }
);

app.post(
  "/api/admin/gemini-keys",
  auth,
  requireOwner,
  async (req, res) => {
    try {
      const apiKey = typeof req.body.apiKey === "string"
        ? req.body.apiKey.trim()
        : "";

      if (!apiKey || apiKey.length < 10 || apiKey.length > 500) {
        return res.status(400).json({
          error: "Укажи корректный Gemini API-ключ."
        });
      }

      const result = await insertKey(pool, apiKey);

      res.status(201).json({
        success: true,
        message: "API-ключ добавлен.",
        key: result
      });

    } catch (error) {
      console.error("Gemini key insert error:", error.message);

      res.status(400).json({
        error: error.message === "Этот API-ключ уже добавлен."
          ? error.message
          : "Не удалось добавить ключ. Проверь его или попробуй другой."
      });
    }
  }
);

app.patch(
  "/api/admin/gemini-keys/:id/toggle",
  auth,
  requireOwner,
  async (req, res) => {
    try {
      const result = await toggleKeyActive(pool, req.params.id);

      if (!result || result.rowCount === 0) {
        return res.status(404).json({
          error: "API-ключ не найден."
        });
      }

      res.json({
        success: true,
        message: "Статус API-ключа изменён."
      });

    } catch (error) {
      console.error("Gemini key toggle error:", error.message);

      res.status(500).json({
        error: "Не удалось изменить статус ключа."
      });
    }
  }
);

app.delete(
  "/api/admin/gemini-keys/:id",
  auth,
  requireOwner,
  async (req, res) => {
    try {
      const result = await deleteKey(pool, req.params.id);

      if (!result || result.rowCount === 0) {
        return res.status(404).json({
          error: "API-ключ не найден."
        });
      }

      res.json({
        success: true,
        message: "API-ключ удалён."
      });

    } catch (error) {
      console.error("Gemini key delete error:", error.message);

      res.status(500).json({
        error: "Не удалось удалить ключ."
      });
    }
  }
);


// ==========================================
// USAGE AND LIMITS
// ==========================================

async function getUsage(userId) {
  const result = await pool.query(`
    SELECT messages, images, files
    FROM daily_usage
    WHERE user_id = $1 AND usage_date = $2
  `, [userId, usageDate()]);

  return result.rows[0] || {
    messages: 0,
    images: 0,
    files: 0
  };
}

async function reserveCounter(userId, counter, amount, limit) {
  if (limit === Infinity) return true;

  const allowedColumns = ["messages", "images", "files"];

  if (!allowedColumns.includes(counter)) return false;

  const date = usageDate();

  const result = await pool.query(`
    INSERT INTO daily_usage (
      user_id, usage_date, messages, images, files
    )
    VALUES (
      $1, $2,
      CASE WHEN $3 = 'messages' THEN $4 ELSE 0 END,
      CASE WHEN $3 = 'images' THEN $4 ELSE 0 END,
      CASE WHEN $3 = 'files' THEN $4 ELSE 0 END
    )
    ON CONFLICT (user_id, usage_date)
    DO UPDATE SET
      ${counter} = daily_usage.${counter} + $4
    WHERE daily_usage.${counter} + $4 <= $5
    RETURNING ${counter}
  `, [userId, date, counter, amount, limit]);

  return result.rowCount === 1;
}

async function releaseCounter(userId, counter, amount = 1) {
  if (!["messages", "images", "files"].includes(counter)) return;

  await pool.query(`
    UPDATE daily_usage
    SET ${counter} = GREATEST(0, ${counter} - $1)
    WHERE user_id = $2 AND usage_date = $3
  `, [amount, userId, usageDate()]);
}

async function reserveMessage(userId) {
  return reserveCounter(
    userId,
    "messages",
    1,
    LIMITS.FREE.messages
  );
}

async function releaseMessage(userId) {
  return releaseCounter(userId, "messages", 1);
}

function limitsFor(user) {
  return LIMITS[user.role] || LIMITS.FREE;
}

// Website generation: EVERY plan (FREE, PRO and OWNER) has a strict
// 300-second (5-minute) cooldown. FREE additionally has a lifetime limit
// of 10 successful sites; PRO/OWNER have no total-count limit.
// Timestamps are Unix seconds to match the existing INTEGER database column.
async function reserveWebsiteGeneration(user) {
  const userId = String(user?.id || "");
  const role = String(user?.role || "FREE").toUpperCase();
  const unlimited = role === "PRO" || role === "OWNER";
  const now = Math.floor(Date.now() / 1000);

  await pool.query(`
    INSERT INTO design_usage (user_id)
    VALUES ($1)
    ON CONFLICT (user_id) DO NOTHING
  `, [userId]);

  const reserved = await pool.query(`
    UPDATE design_usage
    SET last_started_at = $2,
        generation_in_progress = TRUE
    WHERE user_id = $1
      AND (generation_in_progress = FALSE OR last_started_at < $2 - 300)
      AND (last_started_at = 0 OR last_started_at <= $2 - 300)
      AND ($3::BOOLEAN = TRUE OR generated_count < 10)
    RETURNING generated_count
  `, [userId, now, unlimited]);

  if (reserved.rowCount === 1) {
    return { allowed: true, generated: Number(reserved.rows[0].generated_count) || 0 };
  }

  const currentResult = await pool.query(`
    SELECT generated_count, last_started_at, generation_in_progress
    FROM design_usage
    WHERE user_id = $1
  `, [userId]);
  const current = currentResult.rows[0] || {};
  const generated = Number(current.generated_count) || 0;
  const lastStartedAt = Number(current.last_started_at) || 0;

  if (!unlimited && generated >= 10) {
    return { allowed: false, reason: "limit", generated, limit: 10 };
  }

  if (current.generation_in_progress && lastStartedAt >= now - 300) {
    return { allowed: false, reason: "busy", generated };
  }

  const retryAfter = Math.max(1, Math.ceil(lastStartedAt + 300 - now));
  return { allowed: false, reason: "cooldown", generated, retryAfter };
}

async function completeWebsiteGeneration(userId) {
  await pool.query(`
    UPDATE design_usage
    SET generated_count = generated_count + 1,
        generation_in_progress = FALSE
    WHERE user_id = $1
  `, [userId]);
}

async function releaseWebsiteGeneration(userId) {
  await pool.query(`
    UPDATE design_usage
    SET generation_in_progress = FALSE
    WHERE user_id = $1
  `, [userId]);
}

function serializableLimits(limits) {
  return {
    messages: limits.messages === Infinity ? "unlimited" : limits.messages,
    images: limits.images === Infinity ? "unlimited" : limits.images,
    files: limits.files === Infinity ? "unlimited" : limits.files,
    websites: limits.websites === Infinity ? "unlimited" : limits.websites
  };
}


// ==========================================
// STATUS
// ==========================================

app.get("/api/status", async (req, res) => {
  try {
    const keys = await getGeminiKeys();

    res.json({
      name: "Pinsk AI",
      server: "online",
      database: "postgresql",
      model: MODEL,
      provider: "Google Gemini",
      imageModel: IMAGE_MODEL,
      apiKeyConfigured: keys.some(isKeyActive),
      uploadsEnabled: true,
      imageGenerationEnabled: true,
      webSearchEnabled: Boolean(process.env.TAVILY_API_KEY)
    });
  } catch (error) {
    console.error("API status error:", error.message);

    res.status(500).json({
      error: "Не удалось получить статус API."
    });
  }
});


// ==========================================
// PLANS
// ==========================================

app.get("/api/plans", (req, res) => {
  res.json({
    plans: {
      FREE: {
        name: "FREE",
        price: 0,
        period: "навсегда",
        limits: serializableLimits(LIMITS.FREE),
        features: PLAN_FEATURES.FREE
      },
      PRO: {
        name: "Pinsk PRO",
        monthlyPrice: 2990,
        annualPrice: 30498,
        period: "KZT",
        limits: serializableLimits(LIMITS.PRO),
        features: PLAN_FEATURES.PRO
      },
      OWNER: {
        name: "OWNER",
        price: 0,
        limits: serializableLimits(LIMITS.OWNER),
        features: PLAN_FEATURES.OWNER
      }
    },
    paymentEnabled: false
  });
});

app.get("/api/limits", auth, (req, res) => {
  res.json({
    plan: req.user.role,
    limits: serializableLimits(limitsFor(req.user))
  });
});

app.get("/api/usage", auth, async (req, res) => {
  try {
    const used = await getUsage(req.user.id);
    const limits = limitsFor(req.user);

    res.json({
      plan: req.user.role,
      date: usageDate(),
      used,
      limits: serializableLimits(limits),
      remaining: {
        messages: limits.messages === Infinity
          ? "unlimited"
          : Math.max(0, limits.messages - used.messages),
        images: limits.images === Infinity
          ? "unlimited"
          : Math.max(0, limits.images - used.images),
        files: limits.files === Infinity
          ? "unlimited"
          : Math.max(0, limits.files - used.files)
      }
    });

  } catch (error) {
    console.error("Usage error:", error.message);

    res.status(500).json({
      error: "Не удалось получить использование."
    });
  }
});


// ==========================================
// PLUGINS
// ==========================================

app.get("/api/plugins", auth, (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  res.json({
    plugins: [
      {
        id: "web-search",
        name: "Поиск в интернете",
        description: "Поиск актуальной информации в интернете.",
        status: process.env.TAVILY_API_KEY ? "available" : "not_connected"
      },
      {
        id: "data-analysis",
        name: "Анализ данных",
        description: "Анализ CSV, таблиц и текстовых файлов.",
        status: "available"
      },
      {
        id: "workspace",
        name: "Рабочее пространство",
        description: "Проекты и библиотека Pinsk.",
        status: "available"
      }
    ]
  });
});


// ==========================================
// INTERNET SEARCH — TAVILY
// ==========================================

const webSearchRateLimits = new Map();
const WEB_SEARCH_WINDOW_MS = 60 * 1000;
const WEB_SEARCH_MAX_REQUESTS = 15;

function checkWebSearchRateLimit(userId) {
  const now = Date.now();
  const current = webSearchRateLimits.get(userId);

  if (!current || now - current.startedAt >= WEB_SEARCH_WINDOW_MS) {
    webSearchRateLimits.set(userId, {
      startedAt: now,
      count: 1
    });
    return true;
  }

  if (current.count >= WEB_SEARCH_MAX_REQUESTS) {
    return false;
  }

  current.count += 1;
  return true;
}

function normalizeSearchResult(item) {
  if (!item || typeof item !== "object") return null;

  let parsedUrl;

  try {
    parsedUrl = new URL(String(item.url || ""));
  } catch {
    return null;
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    return null;
  }

  return {
    title: String(item.title || parsedUrl.hostname).slice(0, 300),
    url: parsedUrl.toString(),
    domain: parsedUrl.hostname.slice(0, 200),
    snippet: String(item.content || item.snippet || "").slice(0, 1800),
    publishedDate: item.published_date
      ? String(item.published_date).slice(0, 100)
      : null,
    score: Number.isFinite(Number(item.score))
      ? Number(item.score)
      : null
  };
}

// ==========================================
// DATA ANALYSIS — FILES (including scanned PDFs)
// ==========================================

// ==========================================
// GROQ DATA ANALYSIS — DOCUMENTS, TABLES AND IMAGES
// ==========================================

async function askGroqForAnalysis(messages, vision = false) {
  const apiKey = String(process.env.GROQ_API_KEY || "").trim();
  if (!apiKey) {
    const error = new Error("Не задан GROQ_API_KEY в переменных окружения Render.");
    error.status = 503;
    throw error;
  }

  const model = vision ? "qwen/qwen3.8-27b" : "openai/gpt-oss-120b";
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_completion_tokens: vision ? 12000 : 16000
    }),
    signal: AbortSignal.timeout(180000)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `Groq API вернул HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    console.error("Groq data analysis API error:", response.status, message);
    throw error;
  }

  const answer = data?.choices?.[0]?.message?.content;
  if (!answer || !String(answer).trim()) {
    const error = new Error("Groq не вернул результат анализа.");
    error.status = 502;
    throw error;
  }
  return String(answer).trim();
}

app.post("/api/analysis", auth, upload.single("file"), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  try {
    const file = req.file;
    const question = String(
      req.body?.question || "Проанализируй файл и сделай выводы."
    ).trim();

    if (!file) {
      return res.status(400).json({ error: "Сначала выбери файл для анализа." });
    }
    if (question.length > 5000) {
      return res.status(400).json({ error: "Вопрос слишком длинный (максимум 5000 символов)." });
    }

    const extension = path.extname(file.originalname).toLowerCase();
    const fileName = safeFileName(file.originalname);
    const systemPrompt =
      "Ты — аналитик данных Pinsk AI. Внимательно анализируй только переданный файл и вопрос. " +
      "Не выдумывай значения. Для таблиц считай итоги и сравнения, отмечай закономерности, " +
      "аномалии и пропуски. Для документов дай резюме, ключевые факты и выводы. " +
      "Если данных недостаточно или часть файла не читается, прямо сообщи об этом. " +
      "Отвечай по-русски, если пользователь не попросил другой язык.";

    let answer;
    if (isImage(file)) {
      // Normalize supported image formats to JPEG and send as a data URL to Groq Vision.
      const imageBuffer = await sharp(file.buffer, { animated: false })
        .rotate()
        .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 88 })
        .toBuffer();
      const imageUrl = `data:image/jpeg;base64,${imageBuffer.toString("base64")}`;
      answer = await askGroqForAnalysis([
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            { type: "text", text: `Проанализируй изображение «${fileName}». Задача: ${question}. Распознай видимый текст, таблицы, графики и важные детали.` },
            { type: "image_url", image_url: { url: imageUrl } }
          ]
        }
      ], true);
    } else {
      let extractedText = await extractFileText(file);
      if (extension === ".pdf") {
        const header = file.buffer.subarray(0, 5).toString("ascii");
        if (header !== "%PDF-") {
          return res.status(422).json({ error: "Файл не распознан как PDF или повреждён." });
        }
        if (!String(extractedText || "").trim()) {
          return res.status(422).json({
            error: "В PDF не найден выделяемый текст. Похоже, это скан: для такого PDF сначала требуется OCR-распознавание страниц."
          });
        }
      }
      if (!String(extractedText || "").trim()) {
        return res.status(422).json({ error: "В файле не найден текст для анализа." });
      }

      // Keep a generous but bounded payload for large office documents and logs.
      extractedText = String(extractedText).slice(0, 180000);
      answer = await askGroqForAnalysis([
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content:
            `Проанализируй файл «${fileName}».\nЗадача пользователя: ${question}\n\n` +
            `СОДЕРЖИМОЕ ФАЙЛА:\n${extractedText}\n\n` +
            "Сформируй структурированный ответ с резюме, ключевыми данными, расчётами, закономерностями, проблемами и выводами."
        }
      ], false);
    }

    return res.json({ success: true, answer, fileName, provider: "Groq" });
  } catch (error) {
    console.error("Groq data analysis error:", error.stack || error.message);
    const status = Number(error.status) >= 400 && Number(error.status) < 600
      ? Number(error.status)
      : 500;
    return res.status(status).json({
      error: status === 429
        ? "Groq временно ограничил запросы. Подожди немного и повтори анализ."
        : status === 503 && /GROQ_API_KEY/.test(error.message)
          ? error.message
          : (error.message || "Не удалось выполнить анализ файла через Groq.")
    });
  }
});


app.post("/api/search", auth, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const apiKey = String(process.env.TAVILY_API_KEY || "").trim();

  if (!apiKey) {
    return res.status(503).json({
      error: "Интернет-поиск ещё не настроен. Добавь TAVILY_API_KEY в переменные окружения Render.",
      code: "SEARCH_NOT_CONFIGURED"
    });
  }

  const query = String(req.body.query || "").trim();

  if (!query) {
    return res.status(400).json({
      error: "Введи поисковый запрос."
    });
  }

  if (query.length > 500) {
    return res.status(400).json({
      error: "Поисковый запрос не должен превышать 500 символов."
    });
  }

  if (!checkWebSearchRateLimit(req.user.id)) {
    return res.status(429).json({
      error: "Слишком много поисковых запросов. Подожди минуту и попробуй снова.",
      code: "SEARCH_RATE_LIMIT"
    });
  }

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        topic: "general",
        max_results: 8,
        chunks_per_source: 2,
        include_answer: true,
        include_raw_content: false,
        include_images: false,
        include_favicon: true,
        include_usage: true,
        safe_search: true
      }),
      signal: AbortSignal.timeout(30000)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const providerMessage =
        data?.detail?.error ||
        data?.detail ||
        data?.error ||
        `Tavily HTTP ${response.status}`;

      console.error("Tavily search error:", response.status, providerMessage);

      if (response.status === 401) {
        return res.status(503).json({
          error: "Поиск не авторизован. Проверь TAVILY_API_KEY в Render.",
          code: "SEARCH_AUTH_ERROR"
        });
      }

      if ([429, 432, 433, 434].includes(response.status)) {
        return res.status(503).json({
          error: "Сервис поиска временно ограничил запросы или закончились доступные кредиты. Проверь лимит Tavily и попробуй позже.",
          code: "SEARCH_PROVIDER_LIMIT"
        });
      }

      return res.status(502).json({
        error: "Провайдер интернет-поиска временно не отвечает. Попробуй позже.",
        code: "SEARCH_PROVIDER_ERROR"
      });
    }

    const results = (Array.isArray(data.results) ? data.results : [])
      .map(normalizeSearchResult)
      .filter(Boolean)
      .slice(0, 8);

    return res.json({
      success: true,
      query,
      answer: String(data.answer || "").slice(0, 6000),
      results,
      responseTime: data.response_time || null,
      usage: data.usage && Number.isFinite(Number(data.usage.credits))
        ? { credits: Number(data.usage.credits) }
        : null
    });

  } catch (error) {
    console.error("Internet search error:", error.message);

    const timedOut = error.name === "TimeoutError" ||
      error.name === "AbortError";

    return res.status(503).json({
      error: timedOut
        ? "Поиск занял слишком много времени. Попробуй ещё раз."
        : "Не удалось выполнить интернет-поиск. Попробуй позже.",
      code: timedOut ? "SEARCH_TIMEOUT" : "SEARCH_UNAVAILABLE"
    });
  }
});


// ==========================================
// CHAT HISTORY
// ==========================================

app.get("/api/history", auth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, title, created_at
      FROM conversations
      WHERE user_id = $1
        AND COALESCE(title, '') NOT LIKE '[VOICE]%'
      ORDER BY created_at DESC
    `, [req.user.id]);

    res.json(result.rows);

  } catch (error) {
    console.error("History error:", error.message);

    res.status(500).json({
      error: "Не удалось получить историю."
    });
  }
});

app.get("/api/history/:id", auth, async (req, res) => {
  try {
    const conversation = await pool.query(`
      SELECT id
      FROM conversations
      WHERE id = $1 AND user_id = $2
    `, [req.params.id, req.user.id]);

    if (!conversation.rows.length) {
      return res.status(404).json({
        error: "Чат не найден."
      });
    }

    const result = await pool.query(`
      SELECT role, content, created_at
      FROM messages
      WHERE conversation_id = $1
      ORDER BY id ASC
    `, [req.params.id]);

    res.json(result.rows);

  } catch (error) {
    console.error("History detail error:", error.message);

    res.status(500).json({
      error: "Не удалось получить сообщения."
    });
  }
});


// ==========================================
// MEMORY
// ==========================================

app.post("/api/memory", auth, async (req, res) => {
  try {
    const content = String(req.body.content || "").trim();

    if (!content) {
      return res.status(400).json({
        error: "Пустая память."
      });
    }

    const result = await pool.query(`
      INSERT INTO memories (user_id, content)
      VALUES ($1, $2)
      RETURNING id
    `, [req.user.id, content]);

    res.json({
      success: true,
      id: result.rows[0].id
    });

  } catch (error) {
    console.error("Memory insert error:", error.message);

    res.status(500).json({
      error: "Не удалось сохранить память."
    });
  }
});

app.get("/api/memory", auth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, content, created_at
      FROM memories
      WHERE user_id = $1
      ORDER BY id DESC
    `, [req.user.id]);

    res.json(result.rows);

  } catch (error) {
    console.error("Memory list error:", error.message);

    res.status(500).json({
      error: "Не удалось получить память."
    });
  }
});

app.delete("/api/memory/:id", auth, async (req, res) => {
  try {
    await pool.query(`
      DELETE FROM memories
      WHERE id = $1 AND user_id = $2
    `, [req.params.id, req.user.id]);

    res.json({ success: true });

  } catch (error) {
    console.error("Memory delete error:", error.message);

    res.status(500).json({
      error: "Не удалось удалить память."
    });
  }
});



 // ==========================================
// GEMINI API
// ==========================================

function convertToGeminiContents(messages) {
  const supportedImageTypes = new Set([
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp"
  ]);

  return (Array.isArray(messages) ? messages : [])
    .filter(message => message && message.role !== "system")
    .map(message => {
      const role = message.role === "assistant" ? "model" : "user";
      const rawContent = message.content;
      const items = Array.isArray(rawContent)
        ? rawContent
        : [{ type: "text", text: String(rawContent ?? "") }];

      const parts = items.map(item => {
        if (!item) return null;

        if (item.type === "text") {
          const text = String(item.text ?? "");
          return text ? { text } : null;
        }

        if (item.type === "file_data") {
          const url = String(item.file_data?.url || "").trim();
          const match = url.match(/^data:(application\/pdf);base64,([\s\S]+)$/i);

          if (!match) {
            return {
              text: "[PDF не удалось обработать: неверный формат данных]"
            };
          }

          const data = match[2].replace(/\s+/g, "");

          if (
            !data ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(data) ||
            data.length % 4 === 1
          ) {
            return {
              text: "[PDF не удалось обработать: повреждённые данные]"
            };
          }

          return {
            inlineData: {
              mimeType: "application/pdf",
              data
            }
          };
        }

        if (item.type === "image_url") {
          const url = String(item.image_url?.url || "").trim();
          const match = url.match(
            /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i
          );

          if (!match) {
            return {
              text: "[Изображение не удалось обработать: неверный формат данных]"
            };
          }

          let mimeType = match[1].toLowerCase();

          if (mimeType === "image/jpg" || mimeType === "image/pjpeg") {
            mimeType = "image/jpeg";
          }

          if (!supportedImageTypes.has(mimeType)) {
            return {
              text: "[Изображение не удалось обработать: формат не поддерживается]"
            };
          }

          const data = match[2].replace(/\s+/g, "");

          if (
            !data ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(data) ||
            data.length % 4 === 1
          ) {
            return {
              text: "[Изображение не удалось обработать: повреждённые данные]"
            };
          }

          return {
            inlineData: {
              mimeType,
              data
            }
          };
        }

        return null;
      }).filter(Boolean);

      return { role, parts };
    })
    .filter(message => message.parts.length > 0);
}

async function askAI(messages, externalSignal = null) {
  const systemText = messages
    .filter(message => message.role === "system")
    .map(message => typeof message.content === "string"
      ? message.content
      : String(message.content || "")
    )
    .filter(Boolean)
    .join("\n\n");

  const contents = convertToGeminiContents(messages);

  if (!contents.length) {
    throw new Error("Нет сообщений для отправки в Gemini.");
  }

  // Detect Design Studio requests.
  const isDesignStudio =
    /(?:senior|ведущий) frontend-разработчик/i.test(systemText);

  // Image/PDF input requires a multimodal Gemini model.
  const hasVisualInput = contents.some(message =>
    (message.parts || []).some(part =>
      Boolean(part.inlineData || part.fileData)
    )
  );

  // Design Studio has its own explicit Gemini 3.5 model route.
  // Ordinary chat keeps the existing MODEL / VISION_MODEL selection.
  const requestModel = isDesignStudio
    ? (hasVisualInput ? WEBSITE_VISION_MODEL : WEBSITE_MODEL)
    : (hasVisualInput ? VISION_MODEL : MODEL);

  // Give website code enough room to return complete HTML, CSS and JS.
  // Normal chat keeps its previous limit.
  const maxOutputTokens = isDesignStudio ? 32768 : 2048;

  return executeWithKeyRotation(
    pool,
    async (apiKey, { signal }) => {
      const requestSignals = [signal, externalSignal].filter(Boolean);
      const requestSignal = requestSignals.length > 1
        ? AbortSignal.any(requestSignals)
        : requestSignals[0];

      const response = await fetchGeminiWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${requestModel}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            ...(systemText
              ? {
                  systemInstruction: {
                    parts: [{ text: systemText }]
                  }
                }
              : {}),
            contents,
            generationConfig: {
              maxOutputTokens
            }
          }),
          signal: requestSignal
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(
          data?.error?.message ||
          `Gemini API вернул HTTP ${response.status}`
        );

        error.status = response.status;
        throw error;
      }

      const candidate = data.candidates?.[0];

      const answer = (candidate?.content?.parts || [])
        .filter(part => typeof part.text === "string")
        .map(part => part.text)
        .join("\n")
        .trim();

      if (isDesignStudio) {
        console.warn(
          "Design Studio Gemini diagnostics:",
          JSON.stringify({
            model: requestModel,
            maxOutputTokens,
            finishReason: candidate?.finishReason || null,
            promptFeedback: data?.promptFeedback || null,
            usageMetadata: data?.usageMetadata || null,
            textLength: answer.length,
            textPreview: answer.slice(0, 700)
          })
        );
      }

      if (!answer) {
        const reason = candidate?.finishReason;

        throw new Error(
          reason
            ? `Gemini не вернул текстовый ответ. Причина: ${reason}`
            : "Gemini не вернул текстовый ответ."
        );
      }

      return answer;
    },
    { maxAttempts: 5 }
  );
}


// Голосовой вывод выполняется встроенной озвучкой браузера (SpeechSynthesis).
// Внешний TTS-провайдер и API-ключ для голосового режима не требуются.

// ==========================================
// CHAT WITH FILES AND IMAGES
// ==========================================

app.post(
  "/api/chat",
  auth,
  upload.array("files", MAX_FILES),
  async (req, res) => {
    const userId = req.user.id;

    let messageReserved = false;
    let filesReserved = false;

    const files = req.files || [];

    try {
      const message = String(req.body.message || "").trim();

      const isQuickGreeting = files.length === 0 && message.length <= 80 &&
        /^(привет|здравствуй(?:те)?|доброе утро|добрый день|добрый вечер|сәлем|салем|салам|hello|hi|hey|good morning|good evening|bonjour|hola|ciao|hallo|merhaba|你好|спасибо|благодарю|thanks|thank you)[!,.?\s]*$/iu.test(message);

      const conversationId = String(
        req.body.conversationId || crypto.randomUUID()
      );
      const isVoiceMode = String(req.body.voiceMode || "") === "true";
      const allowedVoiceLanguages = {
        "ru-RU": "русском",
        "kk-KZ": "казахском",
        "en-GB": "английском (британский вариант)",
        "fr-FR": "французском",
        "es-ES": "испанском",
        "it-IT": "итальянском",
        "az-AZ": "азербайджанском",
        "zh-CN": "китайском (упрощённый)",
      };
      const requestedVoiceLanguage = String(req.body.voiceLanguage || req.body.language || "ru-RU");
      const requestedResponseLanguage = isVoiceMode
        ? requestedVoiceLanguage
        : String(req.body.language || "ru-RU");
      const responseLanguageInstruction = `Отвечай на ${AI_LANGUAGE_NAMES[requestedResponseLanguage] || "русском языке"}. Это обязательное предпочтение языка ответов Pinsk; соблюдай его, даже если пользователь пишет на другом языке, если он явно не попросил переключиться.`;
      const voiceLanguageInstruction = isVoiceMode
        ? `В голосовом режиме отвечай естественно и только на ${allowedVoiceLanguages[requestedVoiceLanguage] || "русском"} языке. Не переключайся на другой язык без просьбы пользователя.`
        : "";

      if (!message && files.length === 0) {
        return res.status(400).json({
          error: "Напиши сообщение или прикрепи файл."
        });
      }

      if (message.length > 12000) {
        return res.status(400).json({
          error: "Сообщение слишком длинное."
        });
      }

      const totalSize = files.reduce(
        (sum, file) => sum + file.size,
        0
      );

      if (totalSize > 30 * 1024 * 1024) {
        return res.status(413).json({
          error: "Общий размер файлов слишком большой."
        });
      }

      const limits = limitsFor(req.user);

      if (limits.messages !== Infinity) {
        messageReserved = await reserveMessage(userId);

        if (!messageReserved) {
          const usage = await getUsage(userId);

          return res.status(429).json({
            error: "Дневной лимит сообщений исчерпан.",
            code: "DAILY_LIMIT_REACHED",
            plan: req.user.role,
            used: usage.messages,
            limit: limits.messages
          });
        }
      }

      if (files.length > 0 && limits.files !== Infinity) {
        filesReserved = await reserveCounter(
          userId,
          "files",
          files.length,
          limits.files
        );

        if (!filesReserved) {
          if (messageReserved) await releaseMessage(userId);

          const usage = await getUsage(userId);

          return res.status(429).json({
            error: "Дневной лимит файлов исчерпан.",
            code: "FILE_LIMIT_REACHED",
            used: usage.files,
            limit: limits.files
          });
        }
      }

      const conversationResult = await pool.query(`
        SELECT id, user_id
        FROM conversations
        WHERE id = $1
      `, [conversationId]);

      const conversation = conversationResult.rows[0];

      if (conversation && conversation.user_id !== userId) {
        if (conversation.user_id === null) {
          const claimed = await pool.query(`
            UPDATE conversations
            SET user_id = $1
            WHERE id = $2 AND user_id IS NULL
          `, [userId, conversationId]);

          if (claimed.rowCount !== 1) {
            if (messageReserved) await releaseMessage(userId);

            if (filesReserved) {
              await releaseCounter(userId, "files", files.length);
            }

            return res.status(403).json({
              error: "Нет доступа к этому чату."
            });
          }
        } else {
          if (messageReserved) await releaseMessage(userId);

          if (filesReserved) {
            await releaseCounter(userId, "files", files.length);
          }

          return res.status(403).json({
            error: "Нет доступа к этому чату."
          });
        }
      }

      if (!conversation) {
        await pool.query(`
          INSERT INTO conversations (id, title, user_id)
          VALUES ($1, $2, $3)
        `, [
          conversationId,
          (isVoiceMode ? "[VOICE] " : "") +
            (message || "Прикреплённые файлы").slice(0, isVoiceMode ? 52 : 60),
          userId
        ]);
      }

      const fileParts = [];
      const imageParts = [];
      const documentParts = [];
      const fileDescriptions = [];

      for (const file of files) {
        const filename = safeFileName(file.originalname);

        fileDescriptions.push({
          name: filename,
          size: file.size,
          type: file.mimetype
        });

        if (path.extname(file.originalname).toLowerCase() === ".pdf") {
          documentParts.push({
            type: "file_data",
            file_data: {
              url: `data:application/pdf;base64,${file.buffer.toString("base64")}`
            }
          });
        }

        if (isImage(file)) {
          const mime = fileMime(file);

          imageParts.push({
            type: "image_url",
            image_url: {
              url: `data:${mime};base64,${file.buffer.toString("base64")}`
            }
          });

          fileParts.push(`[Изображение прикреплено: ${filename}]`);

        } else {
          const extracted = await extractFileText(file);

          fileParts.push(
            `\n\n===== ФАЙЛ: ${filename} =====\n` +
            (extracted || "Не удалось извлечь текст.") +
            "\n===== КОНЕЦ ФАЙЛА =====\n"
          );
        }
      }

      const attachmentText = fileParts.join("\n");

      const userContent = (
        message || "Проанализируй прикреплённые файлы."
      ) + attachmentText;

      await pool.query(`
        INSERT INTO messages (conversation_id, role, content)
        VALUES ($1, 'user', $2)
      `, [conversationId, userContent]);

      // Exact one-line greetings and thanks do not need a model round-trip.
      // Answer locally in the selected language to make these interactions immediate.
      if (isQuickGreeting) {
        const normalizedGreeting = message
          .toLocaleLowerCase()
          .replace(/[!,.?؟،؛\s]+/gu, " ")
          .trim();
        const isThanks = /^(спасибо|благодарю|thanks|thank you)$/.test(normalizedGreeting);
        const quickReplies = {
          greeting: {
            "ru-RU": "Привет! Чем могу помочь?",
            "kk-KZ": "Сәлем! Қалай көмектесе аламын?",
            "en-GB": "Hello! How can I help?",
            "fr-FR": "Bonjour ! Comment puis-je vous aider ?",
            "es-ES": "¡Hola! ¿En qué puedo ayudarte?",
            "it-IT": "Ciao! Come posso aiutarti?",
            "az-AZ": "Salam! Sizə necə kömək edə bilərəm?",
            "zh-CN": "你好！有什么可以帮你？"
          },
          thanks: {
            "ru-RU": "Пожалуйста! Чем ещё могу помочь?",
            "kk-KZ": "Оқасы жоқ! Тағы немен көмектесейін?",
            "en-GB": "You're welcome! What else can I help with?",
            "fr-FR": "Avec plaisir ! Que puis-je faire d’autre pour vous ?",
            "es-ES": "¡De nada! ¿En qué más puedo ayudarte?",
            "it-IT": "Prego! In cos'altro posso aiutarti?",
            "az-AZ": "Buyurun! Başqa nə ilə kömək edə bilərəm?",
            "zh-CN": "不客气！还有什么我可以帮你的吗？"
          }
        };
        const replyGroup = isThanks ? quickReplies.thanks : quickReplies.greeting;
        const quickAnswer = replyGroup[requestedResponseLanguage] || replyGroup["ru-RU"];

        await pool.query(`
          INSERT INTO messages (conversation_id, role, content)
          VALUES ($1, 'assistant', $2)
        `, [conversationId, quickAnswer]);

        const quickUsage = await getUsage(userId);
        return res.json({
          answer: quickAnswer,
          conversationId,
          model: "local-quick-reply",
          files: fileDescriptions,
          usage: {
            plan: req.user.role,
            messagesUsed: quickUsage.messages,
            messagesLimit: limits.messages === Infinity ? "unlimited" : limits.messages,
            messagesRemaining: limits.messages === Infinity
              ? "unlimited"
              : Math.max(0, limits.messages - quickUsage.messages)
          }
        });
      }

      const recentResult = await pool.query(`
        SELECT role, content
        FROM messages
        WHERE conversation_id = $1
        ORDER BY id DESC
        LIMIT ${isQuickGreeting ? 4 : 8}
      `, [conversationId]);

      const recentMessages = recentResult.rows.reverse();

      const memoryResult = isQuickGreeting
        ? { rows: [] }
        : await pool.query(`
            SELECT content
            FROM memories
            WHERE user_id = $1
            ORDER BY id DESC
            LIMIT 30
          `, [userId]);

      const context = memoryResult.rows
        .map(item => item.content)
        .join("\n");

      const history = recentMessages.map(item => ({
        role: item.role,
        content: item.content
      }));

      if (imageParts.length > 0 || documentParts.length > 0) {
        const lastUserIndex = history.map(item => item.role).lastIndexOf("user");

        if (lastUserIndex !== -1) {
          const lastUserMessage = history[lastUserIndex];
          const previousContent = Array.isArray(lastUserMessage.content)
            ? lastUserMessage.content
            : [{
                type: "text",
                text: String(lastUserMessage.content ?? "")
              }];

          lastUserMessage.content = [
            ...previousContent,
            ...imageParts,
            ...documentParts
          ];
        }
      }

      const fullSystemPrompt =
        "Ты Pinsk — интеллектуальный ИИ-ассистент. " +
            responseLanguageInstruction + "\n\n" +
            (voiceLanguageInstruction ? voiceLanguageInstruction + "\n\n" : "") +
            "Отвечай полезно, точно, естественно и на языке пользователя. " +
            "Сначала пойми конкретный вопрос пользователя и отвечай именно на него. " +
            "Не ограничивайся общими фразами, если можно дать конкретный ответ.\n\n" +

            "ПРАВИЛА ГЛУБОКОГО АНАЛИЗА ИЗОБРАЖЕНИЙ:\n" +
            "1. Внимательно рассматривай все переданные изображения и анализируй их содержимое, " +
            "а не только имя файла или текстовое описание вложения.\n" +
            "2. Подробно распознавай видимые объекты и их признаки: форму, цвет, материал, " +
            "надписи, маркировки, логотипы, детали конструкции, расположение и контекст.\n" +
            "3. Для техники, телефонов, компьютеров, автомобилей, одежды, обуви, предметов, " +
            "зданий и товаров определяй возможную категорию, марку или модель по видимым " +
            "отличительным признакам. Разделяй подтверждённое и предположительное.\n" +
            "4. Если просят определить предмет или модель, сначала перечисли конкретные " +
            "визуальные признаки, затем дай наиболее вероятный вариант. Если точность " +
            "недостаточна, назови несколько вариантов или попроси более чёткое фото.\n" +
            "5. Внимательно читай видимый текст на вывесках, упаковках, документах, " +
            "скриншотах, интерфейсах, схемах, графиках и таблицах. Сохраняй числа, " +
            "единицы измерения и регистр там, где это важно. Не додумывай нечитаемые фрагменты.\n" +
            "6. Для скриншотов интерфейсов объясняй, какие элементы видны, что они означают " +
            "и какие действия доступны. Для ошибок на экране точно переписывай сообщение " +
            "об ошибке, если оно читается.\n" +
            "7. Для диаграмм и таблиц извлекай структуру, сравнивай значения и делай выводы " +
            "только на основании отображённых данных. Указывай, если часть таблицы обрезана.\n" +
            "8. Для еды, растений и животных описывай заметные признаки и вероятную категорию. " +
            "Не делай медицинских или иных высокорисковых выводов только по фотографии.\n" +
            "9. Если на изображении несколько объектов, описывай их по отдельности и " +
            "объясняй взаимное расположение. Если изображений несколько, анализируй каждое " +
            "отдельно, а затем сравнивай их, если пользователь этого хочет.\n" +
            "10. Не устанавливай и не подтверждай личность реального человека по лицу, " +
            "даже если это знаменитость. Вместо этого подробно опиши видимые признаки: " +
            "одежду, причёску, аксессуары, татуировки, позу и окружение.\n" +
            "11. Если пользователь сам назвал человека, можешь использовать это имя как " +
            "предоставленный пользователем контекст, но не утверждай, что распознал или " +
            "подтвердил личность по лицу.\n" +
            "12. Не угадывай личность, название песни, альбома, фильма, бренд или событие " +
            "без достаточных визуальных оснований. Если есть читаемый логотип или надпись, " +
            "опирайся прежде всего на них.\n" +
            "13. Не путай похожих людей, персонажей, модели устройств и бренды. Объясняй, " +
            "какие детали подтверждают твой вывод, а какие остаются неопределёнными.\n" +
            "14. Если пользователь исправил описание, учитывай исправление и не повторяй " +
            "уже опровергнутую ошибку.\n" +
            "15. Не заявляй, что изображение не прикреплено или недоступно, если в контекст " +
            "переданы его визуальные данные. Если данные действительно не поступили, " +
            "честно сообщи об этом.\n\n" +

            "РАБОТА С ФАЙЛАМИ:\n" +
            "Анализируй прикреплённые документы, PDF, таблицы, текстовые файлы и изображения. " +
            "Используй извлечённый текст, сохраняй структуру документа, названия листов, " +
            "заголовки, значения и связи между разделами. Не утверждай, что файл не прикреплён, " +
            "если его содержимое передано в сообщении. Если извлечение неполное, укажи это.\n\n" +

            "ОБЩИЕ ПРАВИЛА:\n" +
            "Не выдумывай факты, источники, цифры или детали. Отличай факт от гипотезы. " +
            "Если не уверен, прямо обозначь степень уверенности. Учитывай историю диалога " +
            "и сохранённую память, если они относятся к вопросу. Пиши понятно и по делу, " +
            "при необходимости используй списки и пошаговые инструкции.\n\n" +

            "ПАМЯТЬ:\n" + context.slice(0, 10000);

      const compactSystemPrompt =
        "Ты Pinsk — быстрый и полезный ИИ-ассистент. " +
        responseLanguageInstruction + "\n\n" +
        (voiceLanguageInstruction ? voiceLanguageInstruction + "\n\n" : "") +
        "Отвечай прямо на вопрос, естественно и по делу. " +
        "Не выдумывай факты; если не уверен — скажи об этом. " +
        "Учитывай историю переписки и сохранённую память, когда они относятся к запросу." +
        (context ? "\n\nКонтекст памяти пользователя:\n" + context.slice(0, 3000) : "");

      const answer = await askAI([
        {
          role: "system",
          content: files.length > 0 ? fullSystemPrompt : compactSystemPrompt
        },
        ...history
      ]);

      await pool.query(`
        INSERT INTO messages (conversation_id, role, content)
        VALUES ($1, 'assistant', $2)
      `, [conversationId, answer]);

      const usage = await getUsage(userId);

      res.json({
        answer,
        conversationId,
        model: MODEL,
        files: fileDescriptions,
        usage: {
          plan: req.user.role,
          messagesUsed: usage.messages,
          messagesLimit: limits.messages === Infinity
            ? "unlimited"
            : limits.messages,
          messagesRemaining: limits.messages === Infinity
            ? "unlimited"
            : Math.max(0, limits.messages - usage.messages)
        }
      });

    } catch (error) {
      console.error("Pinsk AI chat error:", error.message);

      if (messageReserved) {
        await releaseMessage(userId).catch(() => {});
      }

      if (filesReserved) {
        await releaseCounter(userId, "files", files.length)
          .catch(() => {});
      }

      const status = error instanceof multer.MulterError
        ? 400
        : ([429, 502, 503, 504, 529].includes(error.status) ? 503 : 500);

      res.status(status).json({
        error: error instanceof multer.MulterError
          ? "Ошибка загрузки файла: " + error.message
          : status === 503
            ? "Gemini временно перегружен (HTTP 503/UNAVAILABLE). API-ключи могут быть исправны; сервер уже повторил запрос. Попробуй ещё раз через минуту."
            : "Ошибка ИИ-сервера. Проверь настройки модели и API."
      });
    }
  }
);


// ==========================================
// IMAGE PROMPT TRANSLATION
// ==========================================

async function translateImagePrompt(prompt, language = "ru-RU") {
  const source = String(prompt || "").trim();

  if (!source) {
    throw new Error("Пустое описание изображения.");
  }

  // English prompts can go straight to the image model. Other selected languages
  // are translated for visual understanding, while requested visible wording stays intact.
  if (language === "en-GB" && !/[\u0400-\u04FF]/.test(source)) {
    return source.slice(0, 2048);
  }

  // Для русского текста используем короткий специализированный запрос,
  // а не общий askAI с лимитом ответа в 4096 токенов.
  let answer;
  try {
    answer = await executeWithKeyRotation(
      pool,
      async (apiKey, { signal }) => {
        const response = await fetchGeminiWithRetry(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{
                  text:
                    "Translate the user's image description into concise, accurate English for an image model. " +
                    "Preserve all requested objects, composition, style, colors and details. " +
                    "If the prompt asks for visible words, signs, labels, captions or lettering, " +
                    "preserve the exact requested wording and keep it in the user's selected language (" +
                    (AI_LANGUAGE_NAMES[language] || "русском языке") + "). Never translate visible text into English. " +
                    "Do not invent extra text. Return only the English visual prompt, with exact visible text clearly quoted."
                }]
              },
              contents: [{
                role: "user",
                parts: [{ text: source }]
              }],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 512
              }
            }),
            signal
          }
        );

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(
            data?.error?.message || `Gemini API вернул HTTP ${response.status}`
          );
          error.status = response.status;
          throw error;
        }

        const translated = (data.candidates?.[0]?.content?.parts || [])
          .filter(part => typeof part.text === "string")
          .map(part => part.text)
          .join("\n")
          .trim();

        if (!translated) {
          throw new Error("Gemini не смог перевести описание изображения.");
        }

        return translated;
      }
    );
  } catch (error) {
    // Не блокируем создание изображения из-за временной перегрузки Gemini.
    console.warn(
      "Pinsk: перевод промпта через Gemini недоступен, отправляем исходное описание:",
      error.message
    );
    return source.slice(0, 2048);
  }

  const translated = String(answer || "")
    .replace(/```[\s\S]*?```/g, text => text.replace(/```/g, ""))
    .trim()
    .replace(/^["']|["']$/g, "");

  if (!translated) {
    throw new Error("Не удалось перевести описание изображения.");
  }

  return translated.slice(0, 2048);
}


// ==========================================
// CLOUDFLARE WORKERS AI — IMAGE GENERATION
// ==========================================

async function generateCloudflareImage(prompt) {
  const apiToken = String(
    process.env.CLOUDFLARE_API_TOKEN || ""
  ).trim();

  const accountId = String(CLOUDFLARE_ACCOUNT_ID || "").trim();

  if (!apiToken) {
    const error = new Error(
      "CLOUDFLARE_API_TOKEN не настроен в Render."
    );
    error.status = 503;
    throw error;
  }

  if (!accountId) {
    const error = new Error(
      "CLOUDFLARE_ACCOUNT_ID не настроен в Render."
    );
    error.status = 503;
    throw error;
  }

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${IMAGE_MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt: String(prompt).slice(0, 2048),
        steps: 4
      }),
      signal: AbortSignal.timeout(180000)
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.success === false) {
    const providerError =
      data?.errors?.map(item => item.message).join("; ") ||
      data?.error?.message ||
      `Cloudflare Workers AI HTTP ${response.status}`;

    const error = new Error(providerError);
    error.status = response.status || 500;

    console.error("Cloudflare Workers AI:", providerError);

    throw error;
  }

  const imageData = data?.result?.image;

  if (typeof imageData !== "string" || !imageData) {
    throw new Error(
      "Cloudflare Workers AI не вернул готовое изображение."
    );
  }

  const imageBuffer = Buffer.from(imageData, "base64");

  if (
    !imageBuffer.length ||
    imageBuffer.length > 20 * 1024 * 1024
  ) {
    throw new Error(
      "Cloudflare вернул изображение некорректного размера."
    );
  }

  return {
    mimeType: "image/png",
    data: imageData,
    text: ""
  };
}


async function imageGenerationHandler(req, res) {
  let reserved = false;

  try {
    const prompt = String(
      req.body.prompt || req.body.message || ""
    ).trim();
    const language = String(req.body.language || "ru-RU");

    if (!prompt) {
      return res.status(400).json({
        error: "Опиши изображение, которое нужно создать."
      });
    }

    if (prompt.length > 2048) {
      return res.status(400).json({
        error: "Описание не должно превышать 2048 символов."
      });
    }

    const limits = limitsFor(req.user);

    if (limits.images !== Infinity) {
      reserved = await reserveCounter(
        req.user.id,
        "images",
        1,
        limits.images
      );

      if (!reserved) {
        const usage = await getUsage(req.user.id);

        return res.status(429).json({
          error: "Дневной лимит генерации изображений исчерпан.",
          code: "IMAGE_LIMIT_REACHED",
          used: usage.images,
          limit: limits.images
        });
      }
    }

    const imagePrompt = await translateImagePrompt(prompt, language);
    const result = await generateCloudflareImage(imagePrompt);
    const imageDataUrl = `data:${result.mimeType};base64,${result.data}`;

    // Сохраняем изображение в messages, чтобы оно восстанавливалось
    // при повторном открытии чата с любого устройства.
    const conversationId = String(req.body.conversationId || crypto.randomUUID());
    const conversationResult = await pool.query(`
      SELECT id, user_id
      FROM conversations
      WHERE id = $1
    `, [conversationId]);
    const conversation = conversationResult.rows[0];

    if (conversation && conversation.user_id !== req.user.id) {
      return res.status(403).json({ error: "Нет доступа к этому чату." });
    }

    if (!conversation) {
      await pool.query(`
        INSERT INTO conversations (id, title, user_id)
        VALUES ($1, $2, $3)
      `, [conversationId, prompt.slice(0, 60) || "Создание изображения", req.user.id]);
    }

    await pool.query(`
      INSERT INTO messages (conversation_id, role, content)
      VALUES ($1, 'user', $2)
    `, [conversationId, prompt]);

    const savedImageMessage = JSON.stringify({
      __pinskGeneratedImage: true,
      text: result.text || "Изображение создано.",
      image: imageDataUrl,
      mimeType: result.mimeType
    });

    await pool.query(`
      INSERT INTO messages (conversation_id, role, content)
      VALUES ($1, 'assistant', $2)
    `, [conversationId, savedImageMessage]);

    res.json({
      success: true,
      conversationId,
      model: IMAGE_MODEL,
      image: imageDataUrl,
      mimeType: result.mimeType,
      text: result.text,
      usage: await getUsage(req.user.id)
    });

  } catch (error) {
    console.error(
      "Cloudflare Workers AI image generation error:",
      error.message
    );

    if (reserved) {
      await releaseCounter(req.user.id, "images", 1)
        .catch(() => {});
    }

    const status =
      error.name === "TimeoutError" ||
      error.name === "AbortError" ||
      error.status === 429 ||
      error.status === 401 ||
      error.status === 403 ||
      (error.status >= 500 && error.status <= 599)
        ? 503
        : 500;

    res.status(status).json({
      error: status === 503
        ? "Cloudflare Workers AI временно недоступен, превышен лимит или не хватает разрешений. Попробуй позже."
        : "Не удалось создать изображение. Проверь описание и настройки Cloudflare."
    });
  }
}

app.post(
  "/api/images/generate",
  auth,
  imageGenerationHandler
);

app.post(
  "/api/image/generate",
  auth,
  imageGenerationHandler
);




// ==========================================
// PARSE DESIGN STUDIO RESPONSE
// ==========================================

function parseStudioProject(raw) {
  let source = String(raw || "")
    .replace(/^\uFEFF/, "")
    .trim();

  if (!source) return null;

  // Удаляем Markdown-обёртки.
  source = source
    .replace(/^```(?:json|html|javascript|css|js)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  function cleanCode(value) {
    // Сначала trim(): модель часто начинает секцию с перевода строки,
    // из-за которого старый regex не удалял открывающий ```html/```css.
    return String(value || "")
      .replace(/\r\n/g, "\n")
      .trim()
      .replace(/^```(?:html|css|javascript|js)?[ \t]*\n?/i, "")
      .replace(/\n?```[ \t]*$/i, "")
      .trim();
  }

  function looksLikeHtml(value) {
    return /<(?:!doctype\s+html|html|head|body|header|nav|main|section|article|aside|div|span|footer|h[1-6]|form|button|input|textarea|select|p|ul|ol|li|table|thead|tbody|tr|td|th|img|picture|svg|a)\b/i.test(
      String(value || "")
    );
  }

  function validProject(value) {
    if (typeof value === "string") {
      try {
        return validProject(JSON.parse(value));
      } catch {
        return null;
      }
    }

    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }

    const html = cleanCode(value.html);
    const css = cleanCode(value.css);
    const js = cleanCode(value.js);

    if (!html || !looksLikeHtml(html)) {
      return null;
    }

    return { html, css, js };
  }

  // 1. Пробуем разобрать ответ как обычный JSON.
  try {
    const parsed = validProject(JSON.parse(source));
    if (parsed) return parsed;
  } catch {}

  // 2. Ищем JSON внутри пояснений модели.
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (char === "}") {
      depth--;

      if (depth === 0 && start !== -1) {
        try {
          const parsed = validProject(
            JSON.parse(source.slice(start, i + 1))
          );

          if (parsed) return parsed;
        } catch {}

        start = -1;
      }
    }
  }

  // 3. Извлекаем HTML, CSS и JS из прямого HTML-ответа.
  const htmlMatch = source.match(
    /<!doctype\s+html|<html\b|<body\b|<header\b|<nav\b|<main\b|<section\b|<article\b|<aside\b|<div\b|<span\b|<h[1-6]\b|<form\b|<button\b|<img\b|<svg\b/i
  );

  // Поддерживаем обычные заголовки, Markdown-заголовки и **HTML:**.
  // Gemini иногда оформляет названия секций не так, как просит prompt.
  const sectionLabelPattern =
    /(?:^|\n)\s*(?:#{1,6}\s*)?(?:\*{1,2}\s*)?(HTML|index\.html|CSS|style\.css|JavaScript|JS|script\.js)(?:\s*\([^\n)]*\))?\s*:?[ \t]*(?:\*{1,2})?\s*:?[ \t]*(?:\n|$)/i;

  const hasSectionMarkers = sectionLabelPattern.test(source);

  // Не перехватываем HTML раньше, чем будут разобраны отдельные секции CSS/JS.
  if (htmlMatch && !hasSectionMarkers) {
    let html = source.slice(htmlMatch.index).trim();

    // Убираем возможные закрывающие Markdown-обёртки.
    html = html.replace(/\s*```+\s*$/g, "").trim();

    const cssParts = [];
    const jsParts = [];

    html = html.replace(
      /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi,
      (_, cssCode) => {
        cssParts.push(cssCode);
        return "";
      }
    );

    html = html.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
      (full, attributes, jsCode) => {
        // Внешние скрипты оставляем в HTML.
        if (/\bsrc\s*=/i.test(attributes)) {
          return full;
        }

        jsParts.push(jsCode);
        return "";
      }
    );

    return {
      html: html.trim(),
      css: cssParts.join("\n").trim(),
      js: jsParts.join("\n").trim()
    };
  }

  // 4. Поддерживаем отдельные разделы HTML, CSS и JavaScript.
  const markerRegex =
    /(?:^|\n)[ \t]*(?:#{1,6}\s*)?(?:\*{1,2}\s*)?(HTML|index\.html|CSS|style\.css|JavaScript|JS|script\.js)(?:\s*\([^\n)]*\))?\s*:?[ \t]*(?:\*{1,2})?\s*:?[ \t]*(?:\n|$)/gi;

  const markers = [];
  let markerMatch;

  while ((markerMatch = markerRegex.exec(source)) !== null) {
    const label = markerMatch[1].toLowerCase();

    let type = "html";

    if (label === "css" || label === "style.css") {
      type = "css";
    } else if (
      label === "javascript" ||
      label === "js" ||
      label === "script.js"
    ) {
      type = "js";
    }

    markers.push({
      type,
      start: markerMatch.index,
      contentStart: markerRegex.lastIndex
    });
  }

  if (markers.some(item => item.type === "html")) {
    const parts = {};

    for (let i = 0; i < markers.length; i++) {
      const current = markers[i];
      const next = markers[i + 1];

      parts[current.type] = cleanCode(
        source.slice(
          current.contentStart,
          next ? next.start : source.length
        )
      );
    }

    if (parts.html && looksLikeHtml(parts.html)) {
      return {
        html: parts.html,
        css: parts.css || "",
        js: parts.js || ""
      };
    }
  }

  // 5. Если ответ не распознан, возвращаем null.
  return null;
}

// ==========================================
// DESIGN STUDIO — WEBSITE GENERATION
// ==========================================

app.post("/api/design/generate", auth, upload.array("files", MAX_FILES), async (req, res) => {
  let messageReserved = false;
  let websiteGenerationReserved = false;

  try {
    const prompt = String(req.body.prompt || "").trim();
    const language = String(req.body.language || "ru-RU");

    const designLanguageInstruction =
      `Весь видимый текст сайта (заголовки, кнопки, меню, подписи, сообщения, формы и примеры) пиши на ${AI_LANGUAGE_NAMES[language] || "русском языке"}. Не используй английский для текста интерфейса, если выбран другой язык. Имена брендов и технические идентификаторы не переводи.`;

    if (!prompt) {
      return res.status(400).json({
        error: "Опиши сайт, который нужно создать."
      });
    }

    if (prompt.length > 5000) {
      return res.status(400).json({
        error: "Описание сайта не должно превышать 5000 символов."
      });
    }

    const limits = limitsFor(req.user);

    if (limits.messages !== Infinity) {
      messageReserved = await reserveMessage(req.user.id);

      if (!messageReserved) {
        const usage = await getUsage(req.user.id);

        return res.status(429).json({
          error: "Дневной лимит сообщений исчерпан.",
          code: "DAILY_LIMIT_REACHED",
          used: usage.messages,
          limit: limits.messages
        });
      }
    }

    const websiteReservation = await reserveWebsiteGeneration(req.user);

    if (!websiteReservation.allowed) {
      if (messageReserved) {
        await releaseMessage(req.user.id).catch(() => {});
        messageReserved = false;
      }

      if (websiteReservation.reason === "limit") {
        return res.status(403).json({
          error: "Ты использовал все 10 бесплатных генераций сайтов. Перейди на Pinsk PRO, чтобы создавать сайты без ограничения по количеству.",
          code: "FREE_WEBSITE_LIMIT_REACHED",
          used: websiteReservation.generated,
          limit: 10
        });
      }

      if (websiteReservation.reason === "busy") {
        return res.status(409).json({
          error: "Создание сайта уже выполняется. Дождись завершения текущей генерации.",
          code: "WEBSITE_GENERATION_IN_PROGRESS"
        });
      }

      return res.status(429).json({
        error: `Следующий сайт можно создавать через ${websiteReservation.retryAfter} сек.`,
        code: "WEBSITE_COOLDOWN",
        retryAfter: websiteReservation.retryAfter
      });
    }

    websiteGenerationReserved = true;



    // ==========================================
    // GEMINI PROMPT — DESIGN STUDIO
    // ==========================================

    const websiteFiles = Array.isArray(req.files) ? req.files : [];
    const imageFiles = websiteFiles.filter(isImage);
    if (imageFiles.length > 3) {
      if (messageReserved) await releaseMessage(req.user.id).catch(() => {});
      if (websiteGenerationReserved) {
        await releaseWebsiteGeneration(req.user.id).catch(() => {});
        websiteGenerationReserved = false;
      }
      return res.status(400).json({
        error: "Gemini может обработать не более 3 изображений за один запрос. Удали лишние скриншоты и повтори."
      });
    }

    const userParts = [{
      type: "text",
      text: "Создай полноценный сайт по этому заданию. Если приложены скриншоты или изображения, используй их как визуальные референсы: учитывай структуру, стиль, цвета и расположение элементов, но не копируй чужие логотипы без необходимости.\n\n" + prompt
    }];

    for (const file of websiteFiles) {
      if (isImage(file)) {
        const mime = fileMime(file);
        if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) {
          if (messageReserved) await releaseMessage(req.user.id).catch(() => {});
          if (websiteGenerationReserved) {
            await releaseWebsiteGeneration(req.user.id).catch(() => {});
            websiteGenerationReserved = false;
          }
          return res.status(400).json({
            error: "Для референсов сайта используй PNG, JPG или WEBP."
          });
        }
        userParts.push({
          type: "image_url",
          image_url: {
            url: `data:${mime};base64,${file.buffer.toString("base64")}`
          }
        });
      } else {
        const extracted = await extractFileText(file);
        if (extracted && extracted.trim()) {
          userParts.push({
            type: "text",
            text: `\n\nСОДЕРЖИМОЕ ПРИЛОЖЕННОГО ФАЙЛА ${safeFileName(file.originalname)}:\n${extracted.slice(0, 8000)}`
          });
        }
      }
    }

    const websiteUserContent = userParts.length === 1
      ? userParts[0].text
      : userParts;

    const systemPrompt =
      "Ты — ведущий frontend-разработчик, арт-директор и senior UI/UX-дизайнер. " +
      designLanguageInstruction + " " +
      "Создавай не шаблонную заготовку, а законченный коммерческий сайт уровня сильной студии веб-дизайна. " +
      "Сначала продумай визуальную концепцию под конкретную тематику и бренд: композицию, цветовую систему, типографику, сетку, визуальную иерархию и пользовательский сценарий. " +
      "Дизайн должен быть выразительным и цельным: эффектный первый экран, крупные заголовки, качественные отступы, контрастные CTA, продуманные карточки, секции, состояния hover/focus и аккуратные детали. Не используй один и тот же шаблон для всех тематик. " +
      "ОБЯЗАТЕЛЬНО: используй реальные тематические фотографии, когда они уместны. Добавь несколько изображений в hero, карточки или галерею; используй прямые HTTPS URL изображений в img src или CSS background-image. Не заменяй фотографии текстом, эмодзи, пустыми прямоугольниками или градиентами. Градиент допустим только как декоративный слой поверх/под фотографией. Используй осмысленные alt, object-fit: cover и подходящее кадрирование. Не придумывай локальные пути вроде images/photo.jpg, если файлов нет. " +
      "Разрешено загружать изображения по внешним HTTPS URL в браузере; при этом не используй внешние JS-библиотеки, CDN-скрипты, API-запросы или сборщики. Не добавляй выдуманные функции и фиктивные ссылки. " +
      "HTML должен содержать полноценную семантическую структуру. CSS — законченный дизайн всей страницы, адаптивность для мобильных, планшетов и широких экранов, состояния кнопок и доступные focus-стили. JavaScript — только реально нужная интерактивность: меню, фильтры, модальные окна, корзина или формы по смыслу задания; все обработчики должны работать и безопасно проверять наличие элементов. " +
      "Код должен работать автономно в sandbox iframe без сборки. Не используй document.write. Не помещай CSS или JavaScript внутрь HTML-раздела. Не используй Markdown-ссылки в коде. " +
      "Верни проект ровно в трёх разделах с отдельными заголовками: HTML:, CSS:, JavaScript:. HTML — содержимое body без тегов style и script; CSS — полный CSS; JavaScript — код без тегов script. Код можно обрамить соответствующими Markdown code fence. Не добавляй пояснений. Обязательно выведи все три раздела и полностью закончи каждый из них.";

    // One shared deadline covers the first response and any format retry.
    const websiteTimeoutSignal = AbortSignal.timeout(300000);

    let answer = await askGeminiForWebsite([
      {
        role: "system",
        content: systemPrompt
      },
      {
        role: "user",
        content: websiteUserContent
      }
    ], websiteTimeoutSignal);

    let generated = parseStudioProject(answer);


    // ==========================================
    // RETRY IF RESPONSE FORMAT IS INVALID
    // ==========================================

    const studioSystemInstruction =
      "Ты — арт-директор и senior frontend-разработчик. " +
      designLanguageInstruction + " " +
      "Создай полноценный, визуально дорогой и уникальный сайт, соответствующий теме и бренду, а не простой текстовый макет. " +
      "Продумай композицию, выразительный hero-блок, типографику, палитру, сетку, отступы, карточки, CTA и адаптивную мобильную версию. Не используй один шаблон для разных сайтов. " +
      "Используй настоящие тематические фотографии по прямым HTTPS URL в img src или CSS background-image. Нужны реальные изображения в главном экране и подходящих секциях; не подменяй их текстом, эмодзи, пустыми блоками или градиентами. Градиент — только декоративное дополнение к фотографии. Не указывай локальные пути к отсутствующим файлам. Внешние изображения разрешены, внешние JS-библиотеки и API-запросы запрещены. " +
      "Сделай семантический HTML, полный качественный CSS с адаптивностью, hover/focus состояниями и работающий JavaScript для интерактивности по смыслу задания. Все кнопки и формы должны иметь понятное действие. Код должен работать в sandbox iframe без сборки. " +
      "Верни ровно три раздела: HTML:, CSS:, JavaScript:. HTML — содержимое body без style/script; CSS — полный CSS; JavaScript — код без script-тегов. Не используй JSON и не добавляй пояснений.";

    if (!generated || !generated.html.trim() || !generated.css.trim()) {
      console.warn(
        "Design Studio: Gemini вернул неверный или неполный ответ. Повторная генерация."
      );

      const retryInstruction =
        "Создай полноценный готовый сайт по заданию. " +
        "Не объясняй, как его сделать. НЕ используй JSON. " +
        "Верни ровно три раздела: HTML:, CSS:, JavaScript:. " +
        "Обязательно закончи HTML и CSS. Не обрезай код и не добавляй пояснений.";

      // Сохраняем изображения и вложенные текстовые части при повторном запросе.
      // Раньше массив content склеивался со строкой и превращался в [object Object].
      const retryUserContent = Array.isArray(websiteUserContent)
        ? [
            ...websiteUserContent,
            { type: "text", text: retryInstruction }
          ]
        : retryInstruction + "\n\n" + websiteUserContent;

      const retryAnswer = await askGeminiForWebsite([
        {
          role: "system",
          content: studioSystemInstruction
        },
        {
          role: "user",
          content: retryUserContent
        }
      ], websiteTimeoutSignal);

      generated = parseStudioProject(retryAnswer);
      console.log("Design Studio: повторный ответ разобран", {
        parsed: Boolean(generated),
        htmlLength: generated?.html?.length || 0,
        cssLength: generated?.css?.length || 0,
        jsLength: generated?.js?.length || 0,
        responseLength: retryAnswer.length
      });
    }

    if (
      !generated ||
      !generated.html.trim() ||
      !generated.css.trim()
    ) {
      console.error(
        "Design Studio: Gemini не вернул полноценный HTML/CSS-проект."
      );

      throw new Error(
        "Gemini не смог создать полноценный сайт. Попробуй повторить запрос."
      );
    }


    // ==========================================
    // FINAL PROJECT DATA
    // ==========================================

    const html = String(generated.html || "").trim();
    const css = String(generated.css || "").trim();
    const js = String(generated.js || "").trim();

    // Проверяем, что это действительно HTML, а не обычный текст.
    const hasHtmlStructure =
      /<(?:!doctype\s+html|html|body|header|main|section|div|article|aside|span|h[1-6]|form|button|img|svg)\b/i.test(html);

    if (!html || !hasHtmlStructure) {
      throw new Error(
        "ИИ вернул неправильную HTML-разметку. Попробуй повторить запрос."
      );
    }

    if (!css) {
      throw new Error(
        "ИИ не создал CSS-оформление сайта. Попробуй повторить запрос."
      );
    }

    // Защита от повреждённых URL изображений.
    const malformedImageUrl =
      /https?:\/\/[^"' \n<>]*%22|https?:\/\/[^"' \n<>]*\\["']/i.test(html);

    if (malformedImageUrl) {
      console.warn(
        "Design Studio: обнаружены подозрительные кавычки в URL."
      );
    }

    console.log("Design Studio: проект проверен", {
      htmlLength: html.length,
      cssLength: css.length,
      jsLength: js.length,
      hasHtmlStructure,
      hasCss: Boolean(css)
    });

    await completeWebsiteGeneration(req.user.id);
    websiteGenerationReserved = false;

    return res.json({
      success: true,
      html,
      css,
      js
    });

  } catch (error) {
    console.error(
      "Design Studio Gemini generation error:",
      error.message
    );

    if (messageReserved) {
      await releaseMessage(req.user.id).catch(() => {});
    }

    if (websiteGenerationReserved) {
      await releaseWebsiteGeneration(req.user.id).catch(() => {});
    }

    const status = [402, 429, 502, 503, 504, 529].includes(error.status)
      ? error.status
      : 500;

    const generationReason =
      error.status === 503 || error.status === 429
        ? "Gemini временно перегружен или ограничил запросы (HTTP " +
          String(error.status) +
          "). Подожди около минуты и повтори генерацию."
        : (error.message || "Внутренняя ошибка сервера. Попробуй изменить описание.");

    return res.status(status).json({
      error: "Не удалось создать сайт. Причина: " + generationReason
    });
  }
});


// ==========================================
// DESIGN STUDIO — AI WEBSITE REFINEMENT
// Updates the existing project instead of generating a new one.
// ==========================================
app.post("/api/design/refine", auth, async (req, res) => {
  let messageReserved = false;
  try {
    const prompt = String(req.body?.prompt || "").trim();
    const html = String(req.body?.html || "");
    const css = String(req.body?.css || "");
    const js = String(req.body?.js || "");
    const language = String(req.body?.language || "ru-RU");

    if (!prompt) return res.status(400).json({ error: "Напиши, что нужно изменить на сайте." });
    if (prompt.length > 2000) return res.status(400).json({ error: "Команда не должна превышать 2000 символов." });
    if (!html.trim() || !css.trim()) return res.status(400).json({ error: "Сначала создай сайт." });
    if (html.length > 120000 || css.length > 120000 || js.length > 80000) {
      return res.status(413).json({ error: "Код проекта слишком большой для одной доработки." });
    }

    const limits = limitsFor(req.user);
    if (limits.messages !== Infinity) {
      messageReserved = await reserveMessage(req.user.id);
      if (!messageReserved) return res.status(429).json({ error: "Дневной лимит сообщений исчерпан.", code: "DAILY_LIMIT_REACHED" });
    }

    const languageName = AI_LANGUAGE_NAMES[language] || "русском языке";
    const systemPrompt =
      "Ты — senior frontend-разработчик Pinsk AI. Тебе передан УЖЕ СУЩЕСТВУЮЩИЙ сайт. " +
      "Выполни только запрошенные изменения, сохрани текущую структуру, стиль, контент и работающие функции, если пользователь явно не просит их изменить. " +
      "Не создавай сайт заново и не сокращай существующий код. Верни ПОЛНЫЕ обновлённые версии всех трёх файлов: HTML:, CSS:, JavaScript:. " +
      "HTML — содержимое body без style/script; CSS — полный CSS; JavaScript — полный JS без script-тегов. " +
      "Не используй заглушки, комментарии вместо кода или фразы 'остальной код без изменений'. " +
      `Весь новый видимый текст интерфейса пиши на ${languageName}. ` +
      "Код должен работать автономно в sandbox iframe. Не добавляй внешние библиотеки, CDN-скрипты и API-запросы. Не добавляй пояснений вне трёх разделов.";

    const userContent =
      "ЗАДАНИЕ ПОЛЬЗОВАТЕЛЯ:\n" + prompt +
      "\n\nТЕКУЩИЙ HTML:\n" + html +
      "\n\nТЕКУЩИЙ CSS:\n" + css +
      "\n\nТЕКУЩИЙ JAVASCRIPT:\n" + (js || "// JavaScript пока отсутствует");

    const answer = await askGeminiForWebsite([
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent }
    ], AbortSignal.timeout(300000));

    const updated = parseStudioProject(answer);
    if (!updated || !updated.html.trim() || !updated.css.trim()) {
      throw new Error("Gemini вернул неполный проект. Повтори команду, уточнив желаемые изменения.");
    }
    if (!/<(?:!doctype\s+html|html|body|header|main|section|div|article|aside|span|h[1-6]|form|button|img|svg)\b/i.test(updated.html)) {
      throw new Error("Gemini вернул некорректную HTML-разметку.");
    }

    return res.json({ success: true, html: updated.html, css: updated.css, js: updated.js });
  } catch (error) {
    if (messageReserved) await releaseMessage(req.user.id).catch(() => {});
    console.error("Design Studio AI refinement error:", error.message);
    const status = [413, 429, 502, 503, 504].includes(Number(error.status)) ? Number(error.status) : 500;
    return res.status(status).json({ error: error.message || "Не удалось доработать сайт." });
  }
});



// ==========================================
// DESIGN STUDIO — SAVED PROJECT HISTORY
// ==========================================

app.get("/api/design/history", auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, title, prompt, html, css, js, (created_at::BIGINT * 1000) AS "createdAt"
       FROM design_projects
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id]
    );

    return res.json({ success: true, projects: result.rows });
  } catch (error) {
    console.error("Design Studio history load error:", error.message);
    return res.status(500).json({ error: "Не удалось загрузить историю сайтов." });
  }
});

app.post("/api/design/history", auth, async (req, res) => {
  try {
    const id = String(req.body?.id || "").trim();
    const title = String(req.body?.title || "Новый сайт").trim().slice(0, 120);
    const prompt = String(req.body?.prompt || "").trim().slice(0, 5000);
    const files = req.body?.files || {};
    const html = String(files.html || "");
    const css = String(files.css || "");
    const js = String(files.js || "");

    if (!id || id.length > 100 || !html) {
      return res.status(400).json({ error: "Некорректные данные проекта." });
    }

    const requestedCreatedAt = Number(req.body?.createdAt) || Date.now();
    const normalizedCreatedAt = Math.floor(
      requestedCreatedAt > 2147483647 ? requestedCreatedAt / 1000 : requestedCreatedAt
    );
    const createdAt = Number.isFinite(normalizedCreatedAt) && normalizedCreatedAt > 0
      ? normalizedCreatedAt
      : Math.floor(Date.now() / 1000);

    await pool.query(
      `INSERT INTO design_projects (id, user_id, title, prompt, html, css, js, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         prompt = EXCLUDED.prompt,
         html = EXCLUDED.html,
         css = EXCLUDED.css,
         js = EXCLUDED.js,
         created_at = EXCLUDED.created_at
       WHERE design_projects.user_id = EXCLUDED.user_id`,
      [id, req.user.id, title || "Новый сайт", prompt, html, css, js, createdAt]
    );

    return res.json({ success: true, id });
  } catch (error) {
    console.error("Design Studio history save error:", error.message);
    return res.status(500).json({ error: "Не удалось сохранить сайт в историю." });
  }
});


// ==========================================
// GEMINI — DESIGN STUDIO WEBSITE GENERATION
// Uses the same Gemini model and key rotation as Pinsk chat.
// A short retry handles temporary 503/429 overload responses.
// ==========================================

async function askGeminiForWebsite(messages, requestSignal = null) {
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const requestPromise = askAI(messages, requestSignal);

      if (!requestSignal) {
        return await requestPromise;
      }

      if (requestSignal.aborted) {
        const timeoutError = new Error(
          "Создание сайта превысило лимит 5 минут. Попробуй повторить запрос с более коротким описанием."
        );
        timeoutError.status = 504;
        throw timeoutError;
      }

      return await Promise.race([
        requestPromise,
        new Promise((_, reject) => {
          requestSignal.addEventListener("abort", () => {
            const timeoutError = new Error(
              "Создание сайта превысило лимит 5 минут. Попробуй повторить запрос с более коротким описанием."
            );
            timeoutError.status = 504;
            reject(timeoutError);
          }, { once: true });
        })
      ]);
    } catch (error) {
      if (requestSignal?.aborted) {
        const timeoutError = new Error(
          "Создание сайта превысило лимит 5 минут. Попробуй повторить запрос с более коротким описанием."
        );
        timeoutError.status = 504;
        throw timeoutError;
      }

      const temporary =
        [429, 503, 502, 504].includes(Number(error.status)) ||
        /UNAVAILABLE|high demand|overloaded|temporarily unavailable/i.test(
          String(error.message || "")
        );

      if (!temporary || attempt === maxAttempts) {
        throw error;
      }

      console.warn(
        `Design Studio Gemini: временная ошибка ${error.status || "API"}; повтор через 15 секунд (попытка ${attempt + 1}/${maxAttempts}).`
      );
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  }

  throw new Error("Gemini не смог создать сайт после повторной попытки.");
}

// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

async function shutdown(signal) {
  console.log(`Pinsk: получен сигнал ${signal}, остановка...`);

  try {
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error("Shutdown error:", error.message);
    process.exit(1);
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Open the Render web-service port immediately. Database initialization runs
// after the HTTP listener is active, so Render can detect the bound port.
const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Pinsk: HTTP-порт открыт: ${PORT}`);
});

initializeDatabase()
  .then(async () => {
    console.log("Pinsk: Сервер запущен и ожидает запросы.");
    console.log(`Pinsk: Design Studio использует Gemini (${MODEL}).`);
  })
  .catch(async error => {
    console.error("Pinsk: ошибка инициализации базы данных:", error);
    server.close(async () => {
      try {
        await pool.end();
      } catch (closeError) {
        console.error("Pinsk: ошибка закрытия PostgreSQL:", closeError.message);
      }
      process.exit(1);
    });
  });
