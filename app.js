

"use strict";

/* =========================================
   PINSK AI — APP.JS
   ========================================= */

const $ = id => document.getElementById(id);

// Надёжная отправка запросов в Студии дизайна по Enter.
// Обработчик делегированный и работает даже после повторной отрисовки раздела.
if (!window.__pinskStudioEnterHandlerInstalled) {
  window.__pinskStudioEnterHandlerInstalled = true;
  document.addEventListener("keydown", event => {
    const target = event.target;
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.isComposing ||
      event.repeat ||
      !target ||
      !["studioWebsitePrompt", "studioImagePrompt"].includes(target.id)
    ) {
      return;
    }

    const form = target.closest("form");
    const submitButton = form?.querySelector('button[type="submit"]');
    if (!form || !submitButton) return;

    // Enter отправляет форму; Shift+Enter оставляет обычный перенос строки.
    event.preventDefault();
    if (submitButton.disabled) return;
    submitButton.click();
  }, true);
}

const OWNER_EMAIL = "artamonovzahar466@gmail.com";
const LIMITED_OWNER_EMAIL = "artomov.sergeij@gmail.com";

const STORAGE = {
  chats: "pinsk_chats",
  projects: "pinsk_projects",
  library: "pinsk_library",
  reasoning: "pinsk_reasoning",
  language: "pinsk_language"
};

function readStorage(key, fallback = []) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let chats = readStorage(STORAGE.chats);
let projects = readStorage(STORAGE.projects);
let library = readStorage(STORAGE.library);

let currentUser = null;
let cachedUser = (() => {
  try {
    const value = JSON.parse(localStorage.getItem("pinsk_user_cache") || "null");
    return value && typeof value.name === "string" ? value : null;
  } catch {
    return null;
  }
})();
let currentChatId = null;
let currentPage = "chat";
let usageData = null;
let isSending = false;
const APP_LANGUAGES = {
  "ru-RU": "Русский",
  "en-GB": "English (UK)",
  "kk-KZ": "Қазақша",
  "zh-CN": "中文（简体）",
  "az-AZ": "Azərbaycanca",
  "it-IT": "Italiano",
  "fr-FR": "Français",
  "es-ES": "Español",
  "de-DE": "Deutsch",
  "tr-TR": "Türkçe"
};
const APP_LANGUAGE_CODES = Object.keys(APP_LANGUAGES);

// Локальный словарь интерфейса: не обращается к Gemini и не расходует API-ключи.
const UI_TRANSLATIONS = {
  "Новый чат": ["New chat", "Жаңа чат", "新聊天", "Yeni sohbet", "Nuova chat", "Nouvelle discussion", "Nuevo chat", "Neuer Chat", "Yeni sohbet"],
  "Рабочее пространство": ["Workspace", "Жұмыс кеңістігі", "工作区", "İş alanı", "Spazio di lavoro", "Espace de travail", "Espacio de trabajo", "Arbeitsbereich", "Çalışma alanı"],
  "Чат": ["Chat", "Чат", "聊天", "Söhbət", "Chat", "Discussion", "Chat", "Chat", "Sohbet"],
  "Обзор": ["Overview", "Шолу", "概览", "İcmal", "Panoramica", "Vue d’ensemble", "Resumen", "Übersicht", "Genel bakış"],
  "Проекты": ["Projects", "Жобалар", "项目", "Layihələr", "Progetti", "Projets", "Proyectos", "Projekte", "Projeler"],
  "Библиотека": ["Library", "Кітапхана", "资料库", "Kitabxana", "Libreria", "Bibliothèque", "Biblioteca", "Bibliothek", "Kütüphane"],
  "Плагины": ["Plugins", "Плагиндер", "插件", "Pluginlər", "Plugin", "Extensions", "Complementos", "Plugins", "Eklentiler"],
  "Анализ данных": ["Data analysis", "Деректерді талдау", "数据分析", "Məlumat təhlili", "Analisi dei dati", "Analyse de données", "Análisis de datos", "Datenanalyse", "Veri analizi"],
  "Студия дизайна": ["Design Studio", "Дизайн студиясы", "设计工作室", "Dizayn studiyası", "Studio di design", "Studio de design", "Estudio de diseño", "Designstudio", "Tasarım stüdyosu"],
  "История": ["History", "Тарих", "历史", "Tarixçə", "Cronologia", "Historique", "Historial", "Verlauf", "Geçmiş"],
  "Ваш тариф": ["Your plan", "Сіздің тарифіңіз", "您的套餐", "Tarifiniz", "Il tuo piano", "Votre offre", "Tu plan", "Dein Tarif", "Planınız"],
  "Попробуйте возможности Pinsk PRO": ["Try Pinsk PRO", "Pinsk PRO мүмкіндіктерін қолданып көріңіз", "体验 Pinsk PRO", "Pinsk PRO imkanlarını sınayın", "Prova Pinsk PRO", "Essayez Pinsk PRO", "Prueba Pinsk PRO", "Probiere Pinsk PRO", "Pinsk PRO'yu deneyin"],
  "Улучшить тариф": ["Upgrade plan", "Тарифті жаңарту", "升级套餐", "Tarifi yüksəlt", "Passa al piano superiore", "Passer à l’offre supérieure", "Mejorar plan", "Tarif upgraden", "Planı yükselt"],
  "Бесплатный план": ["Free plan", "Тегін жоспар", "免费套餐", "Pulsuz plan", "Piano gratuito", "Offre gratuite", "Plan gratuito", "Kostenloser Tarif", "Ücretsiz plan"],
  "Настройки": ["Settings", "Параметрлер", "设置", "Parametrlər", "Impostazioni", "Paramètres", "Configuración", "Einstellungen", "Ayarlar"],
  "Чем могу помочь?": ["How can I help?", "Қалай көмектесе аламын?", "我能帮你什么？", "Necə kömək edə bilərəm?", "Come posso aiutarti?", "Comment puis-je aider ?", "¿Cómo puedo ayudarte?", "Wie kann ich helfen?", "Nasıl yardımcı olabilirim?"],
  "Я Pinsk — ваш интеллектуальный помощник.": ["I'm Pinsk — your AI assistant.", "Мен Pinsk — сіздің ақылды көмекшіңіз.", "我是 Pinsk，你的智能助手。", "Mən Pinsk — sizin ağıllı köməkçinizəm.", "Sono Pinsk, il tuo assistente intelligente.", "Je suis Pinsk, votre assistant intelligent.", "Soy Pinsk, tu asistente inteligente.", "Ich bin Pinsk – dein intelligenter Assistent.", "Ben Pinsk, akıllı asistanınızım."],
  "Написать текст": ["Write text", "Мәтін жазу", "撰写文本", "Mətn yaz", "Scrivi un testo", "Rédiger un texte", "Escribir texto", "Text schreiben", "Metin yaz"],
  "Письма, статьи и идеи": ["Emails, articles and ideas", "Хаттар, мақалалар және идеялар", "邮件、文章和创意", "Məktublar, məqalələr və ideyalar", "Email, articoli e idee", "E-mails, articles et idées", "Correos, artículos e ideas", "E-Mails, Artikel und Ideen", "E-postalar, makaleler ve fikirler"],
  "Объяснить тему": ["Explain a topic", "Тақырыпты түсіндіру", "解释主题", "Mövzunu izah et", "Spiega un argomento", "Expliquer un sujet", "Explicar un tema", "Thema erklären", "Konuyu açıkla"],
  "Понятные ответы": ["Clear answers", "Түсінікті жауаптар", "清晰的回答", "Aydın cavablar", "Risposte chiare", "Réponses claires", "Respuestas claras", "Klare Antworten", "Anlaşılır yanıtlar"],
  "Написать код": ["Write code", "Код жазу", "编写代码", "Kod yaz", "Scrivi codice", "Écrire du code", "Escribir código", "Code schreiben", "Kod yaz"],
  "Программирование": ["Programming", "Бағдарламалау", "编程", "Proqramlaşdırma", "Programmazione", "Programmation", "Programación", "Programmierung", "Programlama"],
  "Найти идею": ["Find an idea", "Идея табу", "寻找创意", "İdeya tap", "Trova un’idea", "Trouver une idée", "Encontrar una idea", "Idee finden", "Fikir bul"],
  "Творчество и проекты": ["Creativity and projects", "Шығармашылық және жобалар", "创意与项目", "Yaradıcılıq və layihələr", "Creatività e progetti", "Créativité et projets", "Creatividad y proyectos", "Kreativität und Projekte", "Yaratıcılık ve projeler"],
  "Файл": ["File", "Файл", "文件", "Fayl", "File", "Fichier", "Archivo", "Datei", "Dosya"],
  "Глубокое мышление": ["Deep thinking", "Терең ойлау", "深度思考", "Dərin düşünmə", "Ragionamento approfondito", "Réflexion approfondie", "Razonamiento profundo", "Tiefes Denken", "Derin düşünme"],
  "Спросите что-нибудь у Pinsk...": ["Ask Pinsk anything...", "Pinsk-тен кез келген нәрсені сұраңыз...", "向 Pinsk 提问...", "Pinsk-ə istədiyinizi soruşun...", "Chiedi qualcosa a Pinsk...", "Demandez quelque chose à Pinsk...", "Pregunta lo que quieras a Pinsk...", "Frag Pinsk etwas...", "Pinsk'e bir şey sorun..."],
  "Отправить": ["Send", "Жіберу", "发送", "Göndər", "Invia", "Envoyer", "Enviar", "Senden", "Gönder"],
  "Pinsk может допускать ошибки. Проверяйте важную информацию.": ["Pinsk can make mistakes. Check important information.", "Pinsk қателесуі мүмкін. Маңызды ақпаратты тексеріңіз.", "Pinsk 可能会出错。请核实重要信息。", "Pinsk səhv edə bilər. Vacib məlumatları yoxlayın.", "Pinsk può commettere errori. Verifica le informazioni importanti.", "Pinsk peut faire des erreurs. Vérifiez les informations importantes.", "Pinsk puede cometer errores. Verifica la información importante.", "Pinsk kann Fehler machen. Prüfe wichtige Informationen.", "Pinsk hata yapabilir. Önemli bilgileri kontrol edin."],
  "Настройки Pinsk": ["Pinsk settings", "Pinsk параметрлері", "Pinsk 设置", "Pinsk parametrləri", "Impostazioni Pinsk", "Paramètres Pinsk", "Configuración de Pinsk", "Pinsk-Einstellungen", "Pinsk ayarları"],
  "Язык ответов Pinsk": ["Pinsk response language", "Pinsk жауаптарының тілі", "Pinsk 回复语言", "Pinsk cavab dili", "Lingua delle risposte di Pinsk", "Langue des réponses de Pinsk", "Idioma de respuestas de Pinsk", "Sprache der Pinsk-Antworten", "Pinsk yanıt dili"],
  "Глубокое рассуждение": ["Deep reasoning", "Терең пайымдау", "深度推理", "Dərin mühakimə", "Ragionamento approfondito", "Raisonnement approfondi", "Razonamiento profundo", "Tiefes Schlussfolgern", "Derin akıl yürütme"],
  "Сохранить": ["Save", "Сақтау", "保存", "Yadda saxla", "Salva", "Enregistrer", "Guardar", "Speichern", "Kaydet"],
  "Настройки сохранены.": ["Settings saved.", "Параметрлер сақталды.", "设置已保存。", "Parametrlər saxlanıldı.", "Impostazioni salvate.", "Paramètres enregistrés.", "Configuración guardada.", "Einstellungen gespeichert.", "Ayarlar kaydedildi."],
  "＋ Новый чат": ["＋ New chat", "＋ Жаңа чат", "＋ 新聊天", "＋ Yeni söhbət", "＋ Nuova chat", "＋ Nouvelle discussion", "＋ Nuevo chat", "＋ Neuer Chat", "＋ Yeni sohbet"],
  "Перейти на PRO ↗": ["Upgrade to PRO ↗", "PRO нұсқасына өту ↗", "升级到 PRO ↗", "PRO-ya keç ↗", "Passa a PRO ↗", "Passer à PRO ↗", "Pasar a PRO ↗", "Zu PRO wechseln ↗", "PRO'ya geç ↗"],
  "Улучшить тариф ↗": ["Upgrade plan ↗", "Тарифті жаңарту ↗", "升级套餐 ↗", "Tarifi yüksəlt ↗", "Migliora il piano ↗", "Améliorer l’offre ↗", "Mejorar plan ↗", "Tarif upgraden ↗", "Planı yükselt ↗"],
  "Перейти на Pro": ["Upgrade to Pro", "Pro нұсқасына өту", "升级到 Pro", "Pro-ya keç", "Passa a Pro", "Passer à Pro", "Pasar a Pro", "Zu Pro wechseln", "Pro'ya geç"],
  "Тарифы": ["Plans", "Тарифтер", "套餐", "Tariflər", "Piani", "Offres", "Planes", "Tarife", "Planlar"],
  "Тариф": ["Plan", "Тариф", "套餐", "Tarif", "Piano", "Offre", "Plan", "Tarif", "Plan"],
  "Бесплатный план": ["Free plan", "Тегін жоспар", "免费套餐", "Pulsuz plan", "Piano gratuito", "Offre gratuite", "Plan gratuito", "Kostenloser Tarif", "Ücretsiz plan"],
  "Пользователь": ["User", "Пайдаланушы", "用户", "İstifadəçi", "Utente", "Utilisateur", "Usuario", "Benutzer", "Kullanıcı"],
  "Прикрепить файл": ["Attach file", "Файл тіркеу", "附加文件", "Fayl əlavə et", "Allega file", "Joindre un fichier", "Adjuntar archivo", "Datei anhängen", "Dosya ekle"],
  "Глубокое мышление": ["Deep thinking", "Терең ойлау", "深度思考", "Dərin düşünmə", "Pensiero approfondito", "Réflexion approfondie", "Pensamiento profundo", "Tiefes Denken", "Derin düşünme"],
  "Спросите что-нибудь у Pinsk...": ["Ask Pinsk anything...", "Pinsk-тен кез келген нәрсені сұраңыз...", "向 Pinsk 提问...", "Pinsk-ə istədiyinizi soruşun...", "Chiedi qualcosa a Pinsk...", "Demandez quelque chose à Pinsk...", "Pregunta lo que quieras a Pinsk...", "Frag Pinsk etwas...", "Pinsk'e bir şey sorun..."],
  "Библиотека": ["Library", "Кітапхана", "资料库", "Kitabxana", "Libreria", "Bibliothèque", "Biblioteca", "Bibliothek", "Kütüphane"],
  "Рабочее пространство": ["Workspace", "Жұмыс кеңістігі", "工作区", "İş sahəsi", "Spazio di lavoro", "Espace de travail", "Espacio de trabajo", "Arbeitsbereich", "Çalışma alanı"],
  "История": ["History", "Тарих", "历史", "Tarixçə", "Cronologia", "Historique", "Historial", "Verlauf", "Geçmiş"],
  "Создать": ["Create", "Жасау", "创建", "Yarat", "Crea", "Créer", "Crear", "Erstellen", "Oluştur"],
  "Отправить": ["Send", "Жіберу", "发送", "Göndər", "Invia", "Envoyer", "Enviar", "Senden", "Gönder"],
  "Сохранить": ["Save", "Сақтау", "保存", "Yadda saxla", "Salva", "Enregistrer", "Guardar", "Speichern", "Kaydet"],
  "Открыть": ["Open", "Ашу", "打开", "Aç", "Apri", "Ouvrir", "Abrir", "Öffnen", "Aç"],
  "Удалить": ["Delete", "Жою", "删除", "Sil", "Elimina", "Supprimer", "Eliminar", "Löschen", "Sil"],
  "Поиск": ["Search", "Іздеу", "搜索", "Axtarış", "Cerca", "Rechercher", "Buscar", "Suche", "Ara"],
  "Название": ["Title", "Атауы", "名称", "Ad", "Titolo", "Titre", "Título", "Titel", "Başlık"],
  "Описание": ["Description", "Сипаттама", "描述", "Təsvir", "Descrizione", "Description", "Descripción", "Beschreibung", "Açıklama"],
  "Настройки": ["Settings", "Параметрлер", "设置", "Parametrlər", "Impostazioni", "Paramètres", "Configuración", "Einstellungen", "Ayarlar"],
  "Язык ответов Pinsk": ["Pinsk response language", "Pinsk жауаптарының тілі", "Pinsk 回复语言", "Pinsk cavab dili", "Lingua delle risposte di Pinsk", "Langue des réponses de Pinsk", "Idioma de respuestas de Pinsk", "Sprache der Pinsk-Antworten", "Pinsk yanıt dili"],
  "Глубокое рассуждение": ["Deep reasoning", "Терең пайымдау", "深度推理", "Dərin mühakimə", "Ragionamento approfondito", "Raisonnement approfondi", "Razonamiento profundo", "Tiefes Schlussfolgern", "Derin akıl yürütme"],
  "Сначала опиши изображение.": ["Describe the image first.", "Алдымен суретті сипаттаңыз.", "请先描述图像。", "Əvvəlcə şəkli təsvir et.", "Descrivi prima l'immagine.", "Décrivez d'abord l'image.", "Describe primero la imagen.", "Beschreibe zuerst das Bild.", "Önce görseli açıkla."],
  "Опиши сайт, который нужно создать.": ["Describe the website you want to create.", "Жасалатын сайтты сипаттаңыз.", "描述要创建的网站。", "Yaradılacaq saytı təsvir et.", "Descrivi il sito da creare.", "Décrivez le site à créer.", "Describe el sitio que quieres crear.", "Beschreibe die zu erstellende Website.", "Oluşturulacak siteyi açıkla."],
  "Создание сайтов": ["Website creation", "Сайт жасау", "网站创建", "Sayt yaradılması", "Creazione di siti", "Création de sites", "Creación de sitios", "Website-Erstellung", "Web sitesi oluşturma"],
  "Генерация изображений": ["Image generation", "Сурет жасау", "图像生成", "Şəkil yaradılması", "Generazione immagini", "Génération d'images", "Generación de imágenes", "Bildgenerierung", "Görsel oluşturma"],
  "Анализ данных": ["Data analysis", "Деректерді талдау", "数据分析", "Məlumat təhlili", "Analisi dei dati", "Analyse de données", "Análisis de datos", "Datenanalyse", "Veri analizi"],
  "Студия дизайна": ["Design Studio", "Дизайн студиясы", "设计工作室", "Dizayn studiyası", "Studio di design", "Studio de design", "Estudio de diseño", "Designstudio", "Tasarım stüdyosu"],
  "Плагины": ["Plugins", "Плагиндер", "插件", "Pluginlər", "Plugin", "Extensions", "Complementos", "Plugins", "Eklentiler"]
};

const uiOriginalText = new WeakMap();
const uiOriginalAttributes = new WeakMap();

function translateUI() {
  const localeIndex = APP_LANGUAGE_CODES.indexOf(language);
  const excluded = "#messages, #messages *, .message-content, .user-message, pre, code, textarea, input";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest(excluded)) continue;
    if (!uiOriginalText.has(node)) uiOriginalText.set(node, node.nodeValue);
    const original = uiOriginalText.get(node);
    const trimmed = String(original || "").trim();
    const translations = UI_TRANSLATIONS[trimmed];
    const translated = localeIndex > 0 ? translations?.[localeIndex - 1] : null;
    const nextValue = translated ? String(original).replace(trimmed, translated) : original;
    if (node.nodeValue !== nextValue) node.nodeValue = nextValue;
  }
  document.querySelectorAll("[placeholder], [title], [aria-label]").forEach(element => {
    if (element.closest("#messages, #messages *, .message-content, .user-message, pre, code")) return;
    let originals = uiOriginalAttributes.get(element);
    if (!originals) { originals = {}; uiOriginalAttributes.set(element, originals); }
    for (const attr of ["placeholder", "title", "aria-label"]) {
      const value = element.getAttribute(attr);
      if (value == null) continue;
      if (!(attr in originals)) originals[attr] = value;
      const source = originals[attr];
      const translations = UI_TRANSLATIONS[String(source).trim()];
      const translated = localeIndex > 0 ? translations?.[localeIndex - 1] : null;
      const nextValue = translated || source;
      if (value !== nextValue) element.setAttribute(attr, nextValue);
    }
  });
  document.documentElement.lang = language;
}
let uiTranslationObserver = null;
function installUITranslations() {
  translateUI();
  if (uiTranslationObserver || !document.body) return;
  uiTranslationObserver = new MutationObserver(() => translateUI());
  uiTranslationObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
}
let language = localStorage.getItem(STORAGE.language) || "ru-RU";
if (language === "ru") language = "ru-RU";
if (language === "en") language = "en-GB";
if (!APP_LANGUAGE_CODES.includes(language)) language = "ru-RU";
let recognition = null;
let inlineVoiceActive = false;
let inlineVoiceFinalTranscript = "";
let voiceActive = false;
let voiceChatId = null;
let voiceBusy = false;
let voiceRecognitionStarting = false;
// Browser-native speech synthesis: no external service, API key, or server billing.
let selectedVoicePreset = localStorage.getItem("pinsk_voice_preset") || "young";
if (!["young", "male", "female", "default"].includes(selectedVoicePreset)) selectedVoicePreset = "young";
let voicePlaybackResolve = null;
let voiceBargeInRecognition = null;
let voicePendingUtterance = "";
let currentSpeechText = "";
const SUPPORTED_VOICE_LANGUAGES = APP_LANGUAGE_CODES;
let voiceLanguage = localStorage.getItem("pinsk_voice_language") || "ru-RU";
if (!SUPPORTED_VOICE_LANGUAGES.includes(voiceLanguage)) voiceLanguage = "ru-RU";
const VOICE_LANGUAGES = {
  "ru-RU": "Русский",
  "kk-KZ": "Казахский",
  "en-GB": "Английский (Великобритания)",
  "fr-FR": "Французский",
  "es-ES": "Испанский",
  "it-IT": "Итальянский",
  "az-AZ": "Азербайджанский",
  "zh-CN": "Китайский (упрощённый)",
  "de-DE": "Немецкий",
  "tr-TR": "Турецкий"
};
let selectedAnalysisFile = null;

let selectedFiles = [];
let temporaryUrls = [];
let studioFiles = { html: "", css: "", js: "" };
let studioActiveTab = "html";
let activeChatController = null;
let studioHistory = [];
let studioActiveMode = "image";
let studioWebsiteTask = null;
let studioCurrentVersionId = null;
let studioHistorySaveTimer = null;
let studioRefineCooldownUntil = 0;
let studioRefineCooldownInterval = null;
let studioCreateCooldownUntil = 0;
let studioCreateCooldownInterval = null;

function studioStorageKey() {
  const account = String(currentUser?.email || currentUser?.id || "guest").toLowerCase();
  return `pinsk_studio_state_${account}`;
}

function readStudioState() {
  try {
    return JSON.parse(localStorage.getItem(studioStorageKey()) || "null") || {};
  } catch {
    return {};
  }
}

function saveStudioState() {
  if (!currentUser) return;
  const editor = $("studioCodeEditor");
  if (editor && studioActiveTab) studioFiles[studioActiveTab] = editor.value;
  const state = {
    files: studioFiles,
    activeTab: studioActiveTab,
    activeMode: studioActiveMode,
    websitePrompt: $("studioWebsitePrompt")?.value ?? readStudioState().websitePrompt ?? "",
    imagePrompt: $("studioImagePrompt")?.value ?? readStudioState().imagePrompt ?? "",
    history: studioHistory.slice(0, 30),
    currentVersionId: studioCurrentVersionId,
    savedAt: Date.now()
  };
  try { localStorage.setItem(studioStorageKey(), JSON.stringify(state)); }
  catch (error) { console.warn("Не удалось сохранить Студию дизайна:", error); }
}

function saveStudioVersion(prompt, files) {
  const item = {
    id: makeId(),
    title: String(prompt || "Новый сайт").trim().slice(0, 90) || "Новый сайт",
    prompt: String(prompt || ""),
    files: { html: String(files.html || ""), css: String(files.css || ""), js: String(files.js || "") },
    createdAt: Date.now()
  };
  studioHistory = [item, ...studioHistory.filter(entry => entry.id !== item.id)].slice(0, 30);
  studioCurrentVersionId = item.id;
  saveStudioState();
  renderStudioHistory();

  // Локальная копия сохраняется сразу; серверная — дополнительно в Supabase.
  api("/api/design/history", {
    method: "POST",
    body: JSON.stringify(item)
  }).catch(error => {
    console.warn("Не удалось синхронизировать историю сайтов:", error.message);
  });
  saveWebsiteFilesToLibrary(item).catch(error => {
    console.warn("Не удалось автоматически сохранить файлы сайта в Библиотеку:", error.message);
  });
  return item;
}

function flushStudioHistorySave() {
  if (!studioHistorySaveTimer) return;
  clearTimeout(studioHistorySaveTimer);
  studioHistorySaveTimer = null;

  const item = studioHistory.find(entry => entry.id === studioCurrentVersionId);
  if (!item) return;
  api("/api/design/history", {
    method: "POST",
    body: JSON.stringify(item)
  }).catch(error => {
    console.warn("Не удалось сохранить изменения сайта на сервере:", error.message);
  });
}

function persistEditedStudioVersion() {
  const item = studioHistory.find(entry => entry.id === studioCurrentVersionId);
  if (!item) {
    saveStudioState();
    return;
  }

  item.files = {
    html: String(studioFiles.html || ""),
    css: String(studioFiles.css || ""),
    js: String(studioFiles.js || "")
  };
  item.updatedAt = Date.now();
  saveStudioState();

  if (studioHistorySaveTimer) clearTimeout(studioHistorySaveTimer);
  studioHistorySaveTimer = setTimeout(() => {
    studioHistorySaveTimer = null;
    api("/api/design/history", {
      method: "POST",
      body: JSON.stringify(item)
    }).catch(error => {
      console.warn("Не удалось сохранить изменения сайта на сервере:", error.message);
    });
    saveWebsiteFilesToLibrary(item).catch(error => {
      console.warn("Не удалось обновить файлы сайта в Библиотеке:", error.message);
    });
  }, 800);
}

function restoreStudioVersion(id) {
  const item = studioHistory.find(entry => entry.id === id);
  if (!item) return;
  studioFiles = { ...item.files };
  studioCurrentVersionId = item.id;
  studioActiveTab = "html";
  studioActiveMode = "website";
  if ($("studioWebsitePrompt")) $("studioWebsitePrompt").value = item.prompt || "";
  if ($("studioWebsitePanel")) $("studioWebsitePanel").hidden = false;
  if ($("studioImagePanel")) $("studioImagePanel").hidden = true;
  document.querySelectorAll("[data-studio-mode]").forEach(button => button.classList.toggle("active", button.dataset.studioMode === "website"));
  if ($("studioWorkspace")) $("studioWorkspace").hidden = false;
  if ($("studioCodeEditor")) $("studioCodeEditor").value = studioFiles.html;
  document.querySelectorAll("[data-studio-file]").forEach(button => button.classList.toggle("active", button.dataset.studioFile === "html"));
  updateStudioPreview();
  saveStudioState();
  toast("Проект восстановлен из истории Студии.");
}

/* =========================================
   ХРАНИЛИЩЕ
   ========================================= */

function saveLocal() {
  localStorage.setItem(STORAGE.chats, JSON.stringify(chats));
  // Server-backed files live in Supabase; do not duplicate large code/images in localStorage.
  localStorage.setItem(STORAGE.library, JSON.stringify(library.filter(item => !item.serverBacked)));
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function toast(message) {
  const element = $("toast");

  if (!element) {
    console.log(message);
    return;
  }

  element.textContent = message;
  element.classList.add("show");

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.classList.remove("show");
  }, 3000);
}

function makeId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function isOwner() {
  return String(currentUser?.role || "").toUpperCase() === "OWNER";
}

function isAdmin() {
  return Boolean(currentUser?.isAdmin);
}

/* =========================================
   МАТЕМАТИКА
   ========================================= */

function cleanMath(value) {
  let text = String(value ?? "");

  text = text.replace(/\\\[/g, "");
  text = text.replace(/\\\]/g, "");
  text = text.replace(/\\\(/g, "");
  text = text.replace(/\\\)/g, "");
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, "$1");
  text = text.replace(/\$([^$\n]+)\$/g, "$1");

  const replacements = [
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\div\b/g, "÷"],
    [/\\pm\b/g, "±"],
    [/\\neq\b/g, "≠"],
    [/\\leq\b/g, "≤"],
    [/\\le\b/g, "≤"],
    [/\\geq\b/g, "≥"],
    [/\\ge\b/g, "≥"],
    [/\\approx\b/g, "≈"],
    [/\\infty\b/g, "∞"],
    [/\\pi\b/g, "π"],
    [/\\sqrt\s*\{([^{}]+)\}/g, "√($1)"],
    [/\\degree\b/g, "°"],
    [/\\%/g, "%"]
  ];

  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement);
  }

  text = text.replace(/\\text\s*\{([^{}]*)\}/g, "$1");

  const superscripts = {
    "0": "⁰", "1": "¹", "2": "²", "3": "³",
    "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷",
    "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻",
    "=": "⁼", "(": "⁽", ")": "⁾"
  };

  text = text.replace(/\^\{([^{}]+)\}/g, (_, value) =>
    [...value].map(char => superscripts[char] || char).join("")
  );

  text = text.replace(/\^([0-9])/g, (_, value) =>
    superscripts[value] || value
  );

  const subscripts = {
    "0": "₀", "1": "₁", "2": "₂", "3": "₃",
    "4": "₄", "5": "₅", "6": "₆", "7": "₇",
    "8": "₈", "9": "₉", "+": "₊", "-": "₋"
  };

  text = text.replace(/_\{([^{}]+)\}/g, (_, value) =>
    [...value].map(char => subscripts[char] || char).join("")
  );

  text = text.replace(/_([0-9])/g, (_, value) =>
    subscripts[value] || value
  );

  text = text.replace(/\\(mathrm|mathbf|mathit|mathbb|left|right)\b/g, "");
  text = text.replace(/\\,/g, " ");
  text = text.replace(/\\;/g, " ");
  text = text.replace(/\\!/g, "");
  text = text.replace(/\\quad\b/g, " ");
  text = text.replace(/\\qquad\b/g, " ");

  return text;
}

/* =========================================
   MARKDOWN
   ========================================= */

function renderInlineMarkdown(value) {
  let text = escapeHTML(cleanMath(value));

  // Разрешаем только безопасные теги подчёркивания из ответа модели.
  // Остальной HTML остаётся экранированным.
  text = text.replace(/&lt;(\/?)u&gt;/gi, "<$1u>");

  // Сноски вида [да]^(п) превращаем в обычный текст с верхним индексом.
  text = text.replace(/\[([^\]\n]+)\]\^\(([^()\n]+)\)/g, "$1<sup>$2</sup>");

  // Отдельные обозначения вида ^(п) тоже показываем как верхний индекс.
  text = text.replace(/\^\(([^()\n]+)\)/g, "<sup>$1</sup>");

  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__(.+?)__/g, "<strong>$1</strong>");
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");
  text = text.replace(/(?<!_)_([^_\n]+)_(?!_)/g, "<em>$1</em>");
  text = text.replace(/~~(.+?)~~/g, "<del>$1</del>");

  return text;
}

function renderMarkdown(value) {
  const lines = String(value ?? "").replace(/\r\n/g, "\n").split("\n");

  let html = "";
  let paragraph = [];
  let listType = null;
  let codeLines = [];
  let inCode = false;
  let codeLanguage = "";

  function closeParagraph() {
    if (!paragraph.length) return;
    html += `<p>${paragraph.map(renderInlineMarkdown).join("<br>")}</p>`;
    paragraph = [];
  }

  function closeList() {
    if (!listType) return;
    html += listType === "ul" ? "</ul>" : "</ol>";
    listType = null;
  }

  function closeCode() {
    if (!inCode) return;

    html += `<pre><code class="language-${escapeHTML(codeLanguage)}">${escapeHTML(codeLines.join("\n"))}</code></pre>`;

    codeLines = [];
    codeLanguage = "";
    inCode = false;
  }

  for (const line of lines) {
    const fence = line.match(/^```([\w-]*)\s*$/);

    if (fence) {
      closeParagraph();
      closeList();

      if (inCode) {
        closeCode();
      } else {
        inCode = true;
        codeLanguage = fence[1] || "text";
      }

      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (!line.trim()) {
      closeParagraph();
      closeList();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);

    if (heading) {
      closeParagraph();
      closeList();

      const level = heading[1].length;
      html += `<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`;
      continue;
    }

    if (/^[-*_]{3,}$/.test(line.trim())) {
      closeParagraph();
      closeList();
      html += "<hr>";
      continue;
    }

    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);

    if (unordered || ordered) {
      closeParagraph();

      const nextType = unordered ? "ul" : "ol";

      if (listType !== nextType) {
        closeList();
        listType = nextType;
        html += nextType === "ul" ? "<ul>" : "<ol>";
      }

      html += `<li>${renderInlineMarkdown(unordered ? unordered[1] : ordered[1])}</li>`;
      continue;
    }

    closeList();
    paragraph.push(line);
  }

  closeParagraph();
  closeList();
  closeCode();

  return html || "";
}

/* =========================================
   API
   ========================================= */

async function api(url, options = {}) {
  let response;

  try {
    const headers = { ...(options.headers || {}) };

    if (!(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    } else {
      delete headers["Content-Type"];
    }

    response = await window.fetch.call(window, url, {
      ...options,
      credentials: "include",
      headers
    });

  } catch (error) {
    if (error?.name === "AbortError" || options.signal?.aborted) throw error;
    const connectionError = new Error("Не удалось подключиться к серверу.");
    connectionError.status = 0;
    throw connectionError;
  }

  const contentType = response.headers.get("content-type") || "";
  let data;

  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => ({}));
  } else {
    data = {
      error: await response.text().catch(() => "Неверный ответ сервера.")
    };
  }

  if (!response.ok) {
    const error = new Error(data.error || `Ошибка ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/* =========================================
   МОДАЛЬНЫЕ ОКНА
   ========================================= */

function showModal(content) {
  const backdrop = $("modalBackdrop");
  const modalContent = $("modalContent");

  if (!backdrop || !modalContent) {
    toast("Окно приложения не найдено.");
    return;
  }

  modalContent.innerHTML = content;
  backdrop.classList.add("active");
  $("modal")?.classList.add("active");
}

function closeModal() {
  $("modalBackdrop")?.classList.remove("active");
  $("modal")?.classList.remove("active");
}

/* =========================================
   АВТОРИЗАЦИЯ
   ========================================= */

function showEmailVerification(email) {
  const userEmail = String(email || "").trim().toLowerCase();

  showModal(`
    <div class="auth-box">
      <h2>Подтверждение email</h2>
      <p>
        Мы отправили письмо с кодом подтверждения на:
      </p>

      <p style="color:#b5a8ff;font-weight:600;overflow-wrap:anywhere;">
        ${escapeHTML(userEmail)}
      </p>

      <label>Шестизначный код</label>
      <input
        id="authVerificationCode"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
        placeholder="000000"
      >

      <button class="primary-button" id="verifyEmailButton">
        Подтвердить email
      </button>

      <p id="verificationError" class="error-text"></p>
      <p id="verificationNotice"></p>

      <button
        class="secondary-button"
        id="resendVerificationButton"
        style="width:100%;margin-top:8px;"
      >
        Отправить код повторно
      </button>

      <p class="auth-switch">
        <a href="#" id="backToLogin">Вернуться ко входу</a>
      </p>
    </div>
  `);

  const codeInput = $("authVerificationCode");
  const verifyButton = $("verifyEmailButton");
  const resendButton = $("resendVerificationButton");
  const errorElement = $("verificationError");
  const noticeElement = $("verificationNotice");

  codeInput?.focus();

  codeInput?.addEventListener("input", () => {
    codeInput.value = codeInput.value
      .replace(/\D/g, "")
      .slice(0, 6);
  });

  async function verifyCode() {
    if (!codeInput || !verifyButton || verifyButton.disabled) return;

    const code = codeInput.value.trim();

    errorElement.textContent = "";
    noticeElement.textContent = "";

    if (!/^\d{6}$/.test(code)) {
      errorElement.textContent = "Введи шестизначный код из письма.";
      return;
    }

    verifyButton.disabled = true;
    verifyButton.textContent = "Проверка...";

    try {
      const data = await api("/api/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({
          email: userEmail,
          code
        })
      });

      if (!data.user) {
        throw new Error("Сервер не вернул пользователя.");
      }

      currentUser = data.user;

      closeModal();
      updateProfile();

      await loadUsage();
      await loadHistory();

      renderPage("chat");

      toast("Email подтверждён! Добро пожаловать в Pinsk AI!");

    } catch (error) {
      errorElement.textContent = error.message;

      verifyButton.disabled = false;
      verifyButton.textContent = "Подтвердить email";
    }
  }

  async function resendCode() {
    if (!resendButton || resendButton.disabled) return;

    errorElement.textContent = "";
    noticeElement.textContent = "";

    resendButton.disabled = true;
    resendButton.textContent = "Отправка...";

    try {
      const data = await api("/api/auth/resend-code", {
        method: "POST",
        body: JSON.stringify({
          email: userEmail
        })
      });

      noticeElement.textContent =
        data.message || "Новый код отправлен на твою почту.";

    } catch (error) {
      errorElement.textContent = error.message;

    } finally {
      resendButton.disabled = false;
      resendButton.textContent = "Отправить код повторно";
    }
  }

  verifyButton?.addEventListener("click", verifyCode);
  resendButton?.addEventListener("click", resendCode);

  codeInput?.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      verifyCode();
    }
  });

  $("backToLogin")?.addEventListener("click", event => {
    event.preventDefault();
    showAuth("login");
  });
}

function showForgotPassword(prefillEmail = "") {
  showModal(`
    <div class="auth-box">
      <h2>Восстановление пароля</h2>
      <p>Укажи email аккаунта. Мы отправим шестизначный код подтверждения.</p>
      <label>Email</label>
      <input id="forgotEmail" type="email" value="${escapeHTML(prefillEmail)}" placeholder="example@mail.com">
      <button class="primary-button" id="forgotSendCode">Отправить код</button>
      <p id="forgotError" class="error-text" role="alert"></p>
      <p class="auth-switch"><a href="#" id="forgotBackLogin">Вернуться ко входу</a></p>
    </div>
  `);
  $("forgotBackLogin")?.addEventListener("click", event => { event.preventDefault(); showAuth("login"); });
  $("forgotEmail")?.addEventListener("keydown", event => { if (event.key === "Enter") $("forgotSendCode")?.click(); });
  $("forgotSendCode")?.addEventListener("click", async () => {
    const email = $("forgotEmail")?.value.trim().toLowerCase() || "";
    const error = $("forgotError");
    const button = $("forgotSendCode");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { error.textContent = "Введи правильный email."; return; }
    button.disabled = true; button.textContent = "Отправляем..."; error.textContent = "";
    try {
      const result = await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
      showResetCodeStep(email, result.message || "Если аккаунт существует, код отправлен на почту.");
    } catch (err) { error.textContent = err.message; button.disabled = false; button.textContent = "Отправить код"; }
  });
}

function showResetCodeStep(email, notice = "") {
  showModal(`
    <div class="auth-box">
      <h2>Проверь почту</h2>
      <p>${escapeHTML(notice)}</p>
      <label>Код из письма</label>
      <input id="resetCode" inputmode="numeric" maxlength="6" placeholder="123456">
      <button class="primary-button" id="verifyResetCode">Подтвердить код</button>
      <p id="resetCodeError" class="error-text" role="alert"></p>
      <p class="auth-switch"><a href="#" id="resetBackEmail">Изменить email</a></p>
    </div>
  `);
  $("resetBackEmail")?.addEventListener("click", event => { event.preventDefault(); showForgotPassword(email); });
  $("resetCode")?.addEventListener("keydown", event => { if (event.key === "Enter") $("verifyResetCode")?.click(); });
  $("verifyResetCode")?.addEventListener("click", async () => {
    const code = $("resetCode")?.value.trim() || "";
    const error = $("resetCodeError");
    const button = $("verifyResetCode");
    if (!/^\d{6}$/.test(code)) { error.textContent = "Введи шестизначный код."; return; }
    button.disabled = true; button.textContent = "Проверяем..."; error.textContent = "";
    try {
      const result = await api("/api/auth/verify-reset-code", { method: "POST", body: JSON.stringify({ email, code }) });
      showSetNewPassword(email, code, result.message || "Код подтверждён.");
    } catch (err) { error.textContent = err.message; button.disabled = false; button.textContent = "Подтвердить код"; }
  });
}

function showSetNewPassword(email, code, notice = "") {
  showModal(`
    <div class="auth-box">
      <h2>Новый пароль</h2>
      <p>${escapeHTML(notice)}</p>
      <label>Новый пароль</label>
      <input id="newPassword" type="password" minlength="8" maxlength="128" placeholder="Минимум 8 символов">
      <label>Повтори пароль</label>
      <input id="repeatNewPassword" type="password" minlength="8" maxlength="128" placeholder="Повтори новый пароль">
      <button class="primary-button" id="saveNewPassword">Сохранить пароль</button>
      <p id="newPasswordError" class="error-text" role="alert"></p>
    </div>
  `);
  ["newPassword", "repeatNewPassword"].forEach(id => $(id)?.addEventListener("keydown", event => { if (event.key === "Enter") $("saveNewPassword")?.click(); }));
  $("saveNewPassword")?.addEventListener("click", async () => {
    const password = $("newPassword")?.value || "";
    const passwordRepeat = $("repeatNewPassword")?.value || "";
    const error = $("newPasswordError");
    const button = $("saveNewPassword");
    if (password.length < 8 || password.length > 128) { error.textContent = "Пароль должен содержать от 8 до 128 символов."; return; }
    if (password !== passwordRepeat) { error.textContent = "Пароли не совпадают."; return; }
    button.disabled = true; button.textContent = "Сохраняем..."; error.textContent = "";
    try {
      await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ email, code, password, passwordRepeat }) });
      showAuth("login");
      if ($("authEmail")) $("authEmail").value = email;
      toast("Пароль успешно изменён. Теперь войди с новым паролем.");
    } catch (err) { error.textContent = err.message; button.disabled = false; button.textContent = "Сохранить пароль"; }
  });
}

function showSocialPasswordSetup(suggestedLogin = "") {
  // Предлагаем нейтральный случайный логин вместо технического Telegram/VK ID.
  const generatedLogin = "user" + String(Math.floor(100000 + Math.random() * 900000));
  showModal(`
    <div class="auth-box">
      <h2>Создай логин и пароль Pinsk</h2>
      <p>Telegram или VK подтвердил твой аккаунт. Придумай логин и пароль — в следующий раз входи без номера и кода.</p>
      <label>Логин Pinsk</label>
      <input id="socialLoginName" type="text" minlength="4" maxlength="24" autocomplete="username" value="${escapeHTML(generatedLogin)}" placeholder="Например, user482731">
      <label>Пароль</label>
      <input id="socialLoginPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="Минимум 8 символов">
      <label>Повтори пароль</label>
      <input id="socialLoginPasswordRepeat" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="Повтори пароль">
      <button class="primary-button" id="saveSocialPassword">Сохранить и продолжить</button>
      <p id="socialPasswordError" class="error-text" role="alert"></p>
    </div>
  `);
  const save = async () => {
    const loginName = $("socialLoginName")?.value.trim() || "";
    const password = $("socialLoginPassword")?.value || "";
    const repeat = $("socialLoginPasswordRepeat")?.value || "";
    const error = $("socialPasswordError");
    const button = $("saveSocialPassword");
    if (!/^[a-zA-Z0-9._-]{4,24}$/.test(loginName)) { error.textContent = "Логин: 4–24 символа, латинские буквы, цифры, точка, дефис или подчёркивание."; return; }
    if (password.length < 8 || password.length > 128) { error.textContent = "Пароль должен содержать от 8 до 128 символов."; return; }
    if (password !== repeat) { error.textContent = "Пароли не совпадают."; return; }
    button.disabled = true; button.textContent = "Сохраняем..."; error.textContent = "";
    try {
      const result = await api("/api/auth/social/set-password", { method: "POST", body: JSON.stringify({ loginName, password }) });
      currentUser = result.user;
      closeModal();
      updateProfile();
      await loadUsage();
      await loadHistory();
      renderPage("chat");
      toast("Логин и пароль сохранены. Теперь входи без номера и кода.");
    } catch (err) {
      error.textContent = err.message;
      button.disabled = false; button.textContent = "Сохранить и продолжить";
    }
  };
  $("saveSocialPassword")?.addEventListener("click", save);
  ["socialLoginName","socialLoginPassword","socialLoginPasswordRepeat"].forEach(id => $(id)?.addEventListener("keydown", e => { if (e.key === "Enter") save(); }));
}

function showAuth(mode = "login") {
  const register = mode === "register";

  showModal(`
    <div class="auth-box">
      <h2>${register ? "Регистрация Pinsk" : "Вход в Pinsk"}</h2>
      <p>${register ? "Создай свой аккаунт." : "Войди в свой аккаунт."}</p>

      ${register ? `
        <label>Имя</label>
        <input id="authName" maxlength="50" placeholder="Твоё имя">
      ` : ""}

      <label>${register ? "Email" : "Логин или email"}</label>
      <input id="authEmail" type="${register ? "email" : "text"}" autocomplete="username" placeholder="${register ? "example@mail.com" : "Логин или email"}">

      <label>Пароль</label>
      <input id="authPassword" type="password" placeholder="Пароль">

      <button class="primary-button" id="authSubmit">
        ${register ? "Зарегистрироваться" : "Войти"}
      </button>

      <div style="display:flex;align-items:center;gap:10px;margin:18px 0 12px;color:var(--muted,#999);font-size:12px">
        <span style="height:1px;background:var(--border,#333);flex:1"></span>
        ИЛИ ЧЕРЕЗ
        <span style="height:1px;background:var(--border,#333);flex:1"></span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px">
        <button type="button" id="pinskTelegramLogin" class="secondary-button" style="min-height:44px">Telegram</button>
        <button type="button" id="pinskVkLogin" class="secondary-button" style="min-height:44px">ВКонтакте</button>
      </div>
      <div id="pinskTelegramWidget" style="display:flex;justify-content:center;margin-bottom:12px"></div>
      <p id="authError" class="error-text"></p>

      ${!register ? '<p class="auth-switch"><a href="#" id="forgotPasswordLink">Забыли пароль?</a></p>' : ""}

      <p class="auth-switch">
        ${register ? "Уже есть аккаунт?" : "Нет аккаунта?"}
        <a href="#" id="authSwitch">${register ? "Войти" : "Регистрация"}</a>
      </p>
    </div>
  `);

  const socialError = message => {
    const target = $("authError");
    if (target) target.textContent = message || "Не удалось войти через соцсеть.";
  };

  $("pinskVkLogin")?.addEventListener("click", () => {
    window.location.href = "/api/auth/vk/start";
  });


  async function completeTelegramGatewayLogin(result) {
    if (!result.user) throw new Error("Не удалось создать сессию.");
    currentUser = result.user;
    if (result.needsPasswordSetup) {
      showSocialPasswordSetup(result.loginName || result.user.loginName || "");
      return;
    }
    closeModal();
    updateProfile();
    await loadUsage();
    await loadHistory();
    renderPage("chat");
    toast("Добро пожаловать в Pinsk!");
  }

  function showTelegramGatewayAuth() {
    showModal(`
      <div class="auth-box">
        <h2>Вход через Telegram</h2>
        <p id="telegramGatewayHint">Укажи номер телефона, который привязан к Telegram. Код придёт в официальный чат Telegram «Verification Codes».</p>
        <label>Номер телефона</label>
        <input id="telegramGatewayPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+79991234567">
        <label style="display:flex;align-items:flex-start;gap:8px;margin:12px 0">
          <input id="telegramGatewayConsent" type="checkbox" style="width:auto;margin-top:3px">
          <span>Я разрешаю Pinsk отправить мне код подтверждения на этот номер через Telegram.</span>
        </label>
        <button class="primary-button" id="telegramGatewaySend">Отправить код</button>
        <div id="telegramGatewayCodeArea" hidden>
          <label>Код из Telegram</label>
          <input id="telegramGatewayCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456">
          <button class="primary-button" id="telegramGatewayVerify">Подтвердить и войти</button>
        </div>
        <p id="telegramGatewayError" class="error-text" role="alert"></p>
        <p class="auth-switch"><a href="#" id="telegramGatewayBack">Назад ко входу</a></p>
      </div>
    `);
    let requestId = "";
    const sendButton = $("telegramGatewaySend");
    const verifyButton = $("telegramGatewayVerify");
    const error = $("telegramGatewayError");
    $("telegramGatewayBack")?.addEventListener("click", event => { event.preventDefault(); showAuth("login"); });
    sendButton?.addEventListener("click", async () => {
      const phone = $("telegramGatewayPhone")?.value.trim() || "";
      if (!$("telegramGatewayConsent")?.checked) { error.textContent = "Подтверди согласие на получение кода."; return; }
      sendButton.disabled = true; sendButton.textContent = "Отправляем..."; error.textContent = "";
      try {
        const data = await api("/api/auth/telegram-gateway/send", { method: "POST", body: JSON.stringify({ phone }) });
        requestId = data.requestId;
        $("telegramGatewayCodeArea").hidden = false;
        $("telegramGatewayHint").textContent = data.message || "Код отправлен в Telegram.";
        $("telegramGatewayPhone").disabled = true;
        $("telegramGatewayConsent").disabled = true;
        $("telegramGatewayCode")?.focus();
      } catch (err) {
        error.textContent = err.message;
        sendButton.disabled = false; sendButton.textContent = "Отправить код";
      }
    });
    verifyButton?.addEventListener("click", async () => {
      const code = $("telegramGatewayCode")?.value.trim() || "";
      if (!/^\d{4,8}$/.test(code)) { error.textContent = "Введи код из Telegram."; return; }
      verifyButton.disabled = true; verifyButton.textContent = "Проверяем..."; error.textContent = "";
      try {
        const result = await api("/api/auth/telegram-gateway/verify", { method: "POST", body: JSON.stringify({ requestId, code }) });
        await completeTelegramGatewayLogin(result);
      } catch (err) {
        error.textContent = err.message;
        verifyButton.disabled = false; verifyButton.textContent = "Подтвердить и войти";
      }
    });
    $("telegramGatewayCode")?.addEventListener("keydown", event => { if (event.key === "Enter") verifyButton?.click(); });
  }

  (async () => {
    try {
      const providers = await api("/api/auth/providers");
      const vkButton = $("pinskVkLogin");
      if (vkButton) vkButton.hidden = !providers.vk;
      const tgButton = $("pinskTelegramLogin");
      if (tgButton) tgButton.hidden = !providers.telegram;
    } catch {}
  })();

  $("pinskTelegramLogin")?.addEventListener("click", showTelegramGatewayAuth);

  $("authSwitch")?.addEventListener("click", event => {
    event.preventDefault();
    showAuth(register ? "login" : "register");
  });

  $("forgotPasswordLink")?.addEventListener("click", event => {
    event.preventDefault();
    showForgotPassword($("authEmail")?.value.trim() || "");
  });

  const submit = async () => {
    const name = $("authName")?.value.trim() || "";
    const email = $("authEmail")?.value.trim() || "";
    const password = $("authPassword")?.value || "";

    const error = $("authError");
    const button = $("authSubmit");

    if (button?.disabled) return;

    if (!email || !password || (register && !name)) {
      error.textContent = "Заполни все поля.";
      return;
    }

    if (password.length < 8) {
      error.textContent = "Пароль должен содержать минимум 8 символов.";
      return;
    }

    button.disabled = true;
    button.textContent = "Подождите...";

    error.textContent = "";

    try {
      const data = await api(
        register ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify(register
            ? { name, email, password }
            : { identifier: email, password })
        }
      );

      if (register && data.verificationRequired) {
        showEmailVerification(data.email || email);
        return;
      }

      if (!data.user) {
        throw new Error("Сервер не вернул пользователя.");
      }

      currentUser = data.user;

      closeModal();
      updateProfile();

      await loadUsage();
      await loadHistory();

      renderPage("chat");

      toast(
        currentUser.role === "OWNER"
          ? "Добро пожаловать, владелец Pinsk!"
          : "Добро пожаловать в Pinsk!"
      );

    } catch (err) {
      error.textContent = err.message;

      button.disabled = false;
      button.textContent = register
        ? "Зарегистрироваться"
        : "Войти";
    }
  };

  $("authSubmit")?.addEventListener("click", submit);

  ["authEmail", "authPassword", "authName"].forEach(id => {
    $(id)?.addEventListener("keydown", event => {
      if (event.key === "Enter") submit();
    });
  });
}

async function checkAuth() {
  try {
    const data = await api("/api/auth/me");

    currentUser = data.user || null;
    cachedUser = currentUser;
    if (currentUser) localStorage.setItem("pinsk_user_cache", JSON.stringify({
      name: currentUser.name,
      role: currentUser.role,
      email: currentUser.email
    }));
    updateProfile();

    return Boolean(currentUser);

  } catch (error) {
    console.error("Проверка авторизации:", error);

    if (error.status === 401) {
      currentUser = null;
      cachedUser = null;
      localStorage.removeItem("pinsk_user_cache");
      updateProfile();
      return false;
    }

    if (error.status === 403) {
      currentUser = null;
      cachedUser = null;
      localStorage.removeItem("pinsk_user_cache");
      updateProfile();
      toast(error.message);
      return false;
    }

    return "unavailable";
  }
}

async function logout() {
  try {
    await api("/api/auth/logout", {
      method: "POST"
    });

  } catch (error) {
    console.error(error);
  }

  clearSelectedFiles();

  currentUser = null;
  cachedUser = null;
  localStorage.removeItem("pinsk_user_cache");
  usageData = null;
  currentChatId = null;

  updateProfile();
  showAuth("login");
}

/* =========================================
   ПРОФИЛЬ И OWNER
   ========================================= */

function updateProfile() {
  const displayUser = currentUser || cachedUser;
  const name = displayUser?.name || "Гость";
  const role = String(displayUser?.role || "FREE").toUpperCase();

  if ($("profileName")) $("profileName").textContent = name;
  if ($("avatar")) $("avatar").textContent = name.charAt(0).toUpperCase();

  if ($("profileButton")) {
    $("profileButton").title = displayUser
      ? `${name} · ${role}`
      : "Войти";
  }

  const badge = document.querySelector(".free-badge");

  if (badge) {
    badge.textContent = role;
    badge.classList.toggle("owner-badge", role === "OWNER");
    badge.classList.toggle("pro-badge", role === "PRO");
  }

  const description = document.querySelector(".profile-info small");

  if (description) {
    description.textContent =
      role === "OWNER" ? "Владелец Pinsk AI" :
      role === "PRO" ? "Pinsk PRO" :
      "Бесплатный план";
  }

  if (isAdmin()) addAdminNavigation();
  else removeAdminNavigation();
}

function showProfile() {
  if (!currentUser) return showAuth("login");

  const role = String(currentUser.role || "FREE").toUpperCase();

  showModal(`
    <div class="profile-modal">
      <h2>Мой аккаунт</h2>
      <h3>${escapeHTML(currentUser.name)}</h3>
      ${currentUser.authProvider ? `<p>Способ входа: ${escapeHTML(currentUser.authProvider === "telegram_gateway" || currentUser.authProvider === "telegram" ? "Telegram" : currentUser.authProvider === "vk" ? "ВКонтакте" : currentUser.authProvider)}</p>` : (currentUser.email ? `<p>${escapeHTML(currentUser.email)}</p>` : "")}
      ${currentUser.loginName ? `<p>Логин Pinsk: <strong>${escapeHTML(currentUser.loginName)}</strong></p>` : ""}
      <p>Тариф: ${escapeHTML(role)}</p>
      ${role === "OWNER" ? "<p>Владелец Pinsk AI. Полный доступ без ограничений.</p>" : ""}
      <button class="secondary-button" id="profileEditName">Изменить имя</button>
      <button class="secondary-button" id="profilePlans">Тарифы</button>
      <button class="secondary-button" id="profileLogout">Выйти</button>
    </div>
  `);

  $("profileEditName").onclick = () => {
    showModal(`
      <div class="profile-modal">
        <h2>Изменить имя</h2>
        <label for="profileNewName">Новое имя</label>
        <input id="profileNewName" type="text" maxlength="50" minlength="2" value="${escapeHTML(currentUser.name)}" autocomplete="name">
        <button class="primary-button" id="profileSaveName" type="button">Сохранить</button>
      </div>
    `);
    $("profileSaveName").onclick = async () => {
      const button = $("profileSaveName");
      const name = String($("profileNewName")?.value || "").trim();
      if (name.length < 2 || name.length > 50) {
        toast("Имя должно содержать от 2 до 50 символов.");
        return;
      }
      button.disabled = true;
      try {
        const result = await api("/api/auth/update-name", {
          method: "POST",
          body: JSON.stringify({ name })
        });
        currentUser = result.user;
        cachedUser = result.user;
        localStorage.setItem("pinsk_user_cache", JSON.stringify({
          name: currentUser.name,
          role: currentUser.role,
          email: currentUser.email
        }));
        updateProfile();
        showProfile();
        toast("Имя успешно изменено.");
      } catch (error) {
        toast(error.message || "Не удалось изменить имя.");
        button.disabled = false;
      }
    };
    $("profileNewName")?.focus();
    $("profileNewName")?.select();
  };

  $("profilePlans").onclick = () => {
    closeModal();
    renderPage("plans");
  };

  $("profileLogout").onclick = logout;
}

/* =========================================
   ТАРИФЫ
   ========================================= */

function renderPlans() {
  const page = getPageView();
  if (!page) return;

  page.innerHTML = `
    <div class="page-content">
      <h2>Тарифы Pinsk</h2>
      <p>Выбери подходящий план для работы с Pinsk AI.</p>

      ${isOwner() ? `
        <div class="dashboard-card">
          <h3>OWNER — Владелец</h3>
          <h2>Без ограничений</h2>
          <p>Полный доступ ко всем функциям платформы.</p>
          <ul>
            <li>Безлимитные сообщения</li>
            <li>Безлимитные файлы и изображения</li>
            <li>Админ-панель и управление пользователями</li>
            <li>Все возможности годового Pinsk PRO</li>
            <li>Безлимитное создание сайтов</li>
            <li>Несколько вариантов дизайна</li>
            <li>Адаптация под все устройства</li>
            <li>Расширенные стили оформления</li>
          </ul>
        </div>
      ` : ""}

      <div class="dashboard-grid">
        <div class="dashboard-card">
          <h3>FREE</h3>
          <h2>Бесплатно</h2>
          <p>Для знакомства с Pinsk AI.</p>
          <ul>
            <li>500 сообщений в день</li>
            <li>5 изображений в день</li>
            <li>5 файлов в день</li>
            <li>3 созданных сайта в день</li>
            <li>Доработка созданных сайтов</li>
            <li>Голосовой режим</li>
            <li>История чатов</li>
            <li>Базовый ИИ-ассистент</li>
            <li>Файлы и Библиотека</li>
          </ul>
          <p><strong>Стоимость: 0 ₽</strong></p>
        </div>

        <div class="dashboard-card">
          <h3>Pinsk PRO</h3>
          <h2>2 990 ₸ / месяц</h2>
          <p>Для расширенной работы с ИИ.</p>
          <ul>
            <li>Безлимитные сообщения</li>
            <li>100 генераций изображений в день</li>
            <li>100 файлов в день</li>
            <li>20 созданных сайтов в день</li>
            <li>Доработка созданных сайтов</li>
            <li>Голосовой режим</li>
            <li>Файлы и Библиотека</li>
            <li>Глубокое рассуждение</li>
          </ul>
          <p><strong>549 ₽ в месяц</strong></p>
        </div>

        <div class="dashboard-card">
          <h3>Pinsk PRO — годовой</h3>
          <h2>5 490 ₽ / год</h2>
          <p>Расширенные возможности Студии дизайна и безлимитные ресурсы.</p>
          <ul>
            <li>Безлимитные сообщения, изображения и файлы</li>
            <li>Безлимитное создание сайтов</li>
            <li>Доработка созданных сайтов</li>
            <li>Несколько вариантов дизайна сайта</li>
            <li>Адаптация под компьютер, планшет и телефон</li>
            <li>Расширенные стили: 3D, Glassmorphism, минимализм и премиум</li>
            <li>Голосовой режим</li>
          </ul>
          <p><strong>5 490 ₽ в год</strong></p>
        </div>
      </div>

      <p class="muted-text">
        Подключение оплаты пока не настроено. Тарифы отображают запланированные возможности.
      </p>
    </div>
  `;
}

/* =========================================
   ИСПОЛЬЗОВАНИЕ
   ========================================= */

async function loadUsage() {
  if (!currentUser) return;

  try {
    usageData = await api("/api/usage");
    renderUsage();
  } catch (error) {
    console.error(error);
  }
}

function renderUsage() {
  if (!usageData) return;

  const used = usageData.used || {};
  const limits = usageData.limits || {};
  const element = $("usageInfo");

  if (!element) return;

  element.innerHTML = `
    <div>Сообщения: ${used.messages || 0} / ${limits.messages ?? "∞"}</div>
    <div>Изображения: ${used.images || 0} / ${limits.images ?? "∞"}</div>
    <div>Файлы: ${used.files || 0} / ${limits.files ?? "∞"}</div>
  `;
}

/* =========================================
   ВЛОЖЕНИЯ
   ========================================= */

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(1) + " МБ";
}

function isImageFile(file) {
  return /^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type);
}

function revokeTemporaryUrls() {
  temporaryUrls.forEach(url => URL.revokeObjectURL(url));
  temporaryUrls = [];
}

function clearSelectedFiles() {
  revokeTemporaryUrls();

  selectedFiles = [];

  if ($("fileInput")) $("fileInput").value = "";

  renderAttachmentPreview();
}

/* =========================================
   DRAG & DROP — ПЕРЕТАСКИВАНИЕ ФАЙЛОВ
   ========================================= */

function installDragAndDrop() {
  if ($("pinskDropOverlay")) return;

  let dragCounter = 0;

  const overlay = document.createElement("div");
  overlay.id = "pinskDropOverlay";
  overlay.setAttribute("aria-hidden", "true");

  overlay.innerHTML = `
    <div class="pinsk-drop-content">
      <div class="pinsk-drop-icon">📂</div>
      <h2>Перетащите файлы сюда</h2>
      <p>Отпустите мышь, чтобы прикрепить файлы к сообщению</p>
    </div>
  `;

  document.body.appendChild(overlay);

  function hasFiles(event) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  }

  function showOverlay() {
    if (currentPage !== "chat") return;

    overlay.classList.add("active");
    overlay.setAttribute("aria-hidden", "false");
  }

  function hideOverlay() {
    overlay.classList.remove("active");
    overlay.setAttribute("aria-hidden", "true");
  }

  document.addEventListener("dragenter", event => {
    if (!hasFiles(event)) return;

    event.preventDefault();
    dragCounter++;

    showOverlay();
  });

  document.addEventListener("dragover", event => {
    if (!hasFiles(event)) return;

    event.preventDefault();

    if (event.dataTransfer) {
      event.dataTransfer.dropEffect =
        currentPage === "chat" ? "copy" : "none";
    }

    showOverlay();
  });

  document.addEventListener("dragleave", event => {
    if (!hasFiles(event)) return;

    event.preventDefault();

    dragCounter = Math.max(0, dragCounter - 1);

    if (dragCounter === 0) {
      hideOverlay();
    }
  });

  document.addEventListener("drop", event => {
    if (!hasFiles(event)) return;

    event.preventDefault();
    event.stopPropagation();

    dragCounter = 0;
    hideOverlay();

    if (currentPage !== "chat") {
      toast("Перетащи файлы в окно чата.");
      return;
    }

    const files = event.dataTransfer?.files;

    if (!files || !files.length) return;

    const previousCount = selectedFiles.length;

    addSelectedFiles(files);

    const addedCount = selectedFiles.length - previousCount;

    if (addedCount > 0) {
      toast(
        addedCount === 1
          ? "Файл добавлен."
          : `Добавлено файлов: ${addedCount}`
      );
    }
  });

  window.addEventListener("dragend", () => {
    dragCounter = 0;
    hideOverlay();
  });

  window.addEventListener("blur", () => {
    dragCounter = 0;
    hideOverlay();
  });
}

function removeSelectedFile(index) {
  if (index < 0 || index >= selectedFiles.length) return;

  selectedFiles.splice(index, 1);
  renderAttachmentPreview();
}

function addSelectedFiles(files) {
  const incoming = Array.from(files || []);

  if (!incoming.length) return;

  const maxFiles = 5;
  const maxSize = 12 * 1024 * 1024;

  for (const file of incoming) {
    if (selectedFiles.length >= maxFiles) {
      toast("Можно прикрепить не более 5 файлов.");
      break;
    }

    if (file.size > maxSize) {
      toast(`Файл ${file.name} превышает 12 МБ.`);
      continue;
    }

    const alreadyAdded = selectedFiles.some(item =>
      item.name === file.name &&
      item.size === file.size &&
      item.lastModified === file.lastModified
    );

    if (alreadyAdded) continue;

    selectedFiles.push(file);
  }

  if ($("fileInput")) $("fileInput").value = "";

  renderAttachmentPreview();
}

function renderAttachmentPreview() {
  // Используем контейнер, который уже находится в HTML внутри формы.
  const container = $("selectedFiles");

  if (!container) return;

  // Освобождаем старые URL изображений перед повторной отрисовкой.
  revokeTemporaryUrls();

  container.innerHTML = "";

  if (!selectedFiles.length) {
    container.style.display = "none";
    return;
  }

  container.style.display = "flex";

  selectedFiles.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "pinsk-attachment-item";

    if (isImageFile(file)) {
      const image = document.createElement("img");
      image.className = "pinsk-attachment-thumb";

      const url = URL.createObjectURL(file);
      temporaryUrls.push(url);

      image.src = url;
      image.alt = file.name;

      item.appendChild(image);
    } else {
      const icon = document.createElement("div");
      icon.className = "pinsk-attachment-icon";
      icon.textContent = file.name.split(".").pop()?.toUpperCase() || "FILE";

      item.appendChild(icon);
    }

    const info = document.createElement("div");
    info.className = "pinsk-attachment-info";

    const name = document.createElement("div");
    name.className = "pinsk-attachment-name";
    name.textContent = file.name;

    const size = document.createElement("div");
    size.className = "pinsk-attachment-size";
    size.textContent = formatFileSize(file.size);

    info.append(name, size);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "pinsk-attachment-remove";
    remove.textContent = "×";
    remove.title = "Удалить файл";
    remove.setAttribute("aria-label", `Удалить файл ${file.name}`);

    remove.addEventListener("click", () => removeSelectedFile(index));

    item.append(info, remove);
    container.appendChild(item);
  });
}

/* =========================================
   ЧАТЫ
   ========================================= */

function newChat() {
  currentChatId = null;

  clearSelectedFiles();

  if ($("messages")) $("messages").innerHTML = "";
  if ($("prompt")) $("prompt").value = "";

  renderPage("chat");
  renderHistory();
}

function safeImageSource(source) {
  const value = String(source || "");

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(value)) {
    return value;
  }

  if (/^https:\/\/[^\s"'<>]+$/i.test(value)) {
    return value;
  }

  return "";
}

function getChatScrollContainer() {
  return $("workspace") || document.scrollingElement || document.documentElement;
}

function scrollChatToBottom(behavior = "smooth") {
  const container = getChatScrollContainer();
  if (!container) return;

  container.scrollTo({
    top: container.scrollHeight,
    behavior
  });
}

function updateScrollToBottomButton() {
  const button = $("scrollToBottomButton");
  const container = getChatScrollContainer();
  if (!button || !container) return;

  // Привязываем стрелку именно к верхнему краю текстового поля,
  // а не к окну браузера или всей панели инструментов.
  const prompt = $("prompt");
  const target = prompt || $("chatForm");
  if (target) {
    const rect = target.getBoundingClientRect();
    const shiftRight = window.matchMedia("(max-width: 700px)").matches ? 10 : 16;
    button.style.left = `${rect.left + rect.width / 2 + shiftRight}px`;
    button.style.right = "auto";
    // Нижний край стрелки находится немного выше верхнего края поля.
    button.style.bottom = `${Math.max(8, window.innerHeight - rect.top + 8)}px`;
  }

  const distanceToBottom =
    container.scrollHeight - container.scrollTop - container.clientHeight;
  const chatIsActive = currentPage === "chat";

  button.classList.toggle(
    "visible",
    chatIsActive && distanceToBottom > 220
  );
}

function stableArtifactHash(value) {
  let hash = 2166136261;
  const text = String(value || "");
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function autoSaveAssistantArtifacts(content, imageSource = "") {
  if (!currentUser) return;
  const chatKey = String(currentChatId || "general").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
  const source = String(content || "");
  const codePattern = /```([a-zA-Z0-9_+.-]*)\s*\n([\s\S]*?)```/g;
  let match;
  let blockIndex = 0;
  while ((match = codePattern.exec(source)) !== null) {
    const language = String(match[1] || "text").toLowerCase();
    const code = String(match[2] || "").replace(/\s+$/, "");
    if (!code.trim()) continue;
    blockIndex++;
    const extensionByLanguage = {
      html: "html", htm: "html", css: "css", javascript: "js", js: "js", jsx: "jsx",
      ts: "ts", typescript: "ts", tsx: "tsx", python: "py", py: "py", json: "json",
      xml: "xml", sql: "sql", bash: "sh", sh: "sh", shell: "sh", java: "java",
      c: "c", cpp: "cpp", csharp: "cs", cs: "cs", php: "php", ruby: "rb", go: "go",
      rust: "rs", markdown: "md", md: "md", yaml: "yml", yml: "yml", text: "txt", plaintext: "txt"
    };
    const ext = extensionByLanguage[language] || "txt";
    const hash = stableArtifactHash(`${language}\n${code}`);
    saveLibraryFile({
      id: `chat-code-${chatKey}-${hash}`,
      title: `Код ${blockIndex}.${ext}`,
      fileType: ext,
      mimeType: "text/plain",
      content: code,
      metadata: { source: "chat", chatId: String(currentChatId || ""), language }
    }).catch(error => console.warn("Автосохранение кода в Библиотеку не удалось:", error.message));
  }
  if (imageSource && /^data:image\//i.test(imageSource)) {
    const hash = stableArtifactHash(imageSource.slice(0, 4000) + imageSource.length);
    const mime = imageSource.match(/^data:(image\/[a-z0-9.+-]+);base64,/i)?.[1] || "image/png";
    const ext = mime.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
    saveLibraryFile({
      id: `chat-image-${chatKey}-${hash}`,
      title: `Изображение Pinsk.${ext}`,
      fileType: ext,
      mimeType: mime,
      content: imageSource,
      metadata: { source: "chat", chatId: String(currentChatId || "") }
    }).catch(error => console.warn("Автосохранение изображения в Библиотеку не удалось:", error.message));
  }
}

function renderMessage(role, content, options = {}) {
  const messages = $("messages");
  if (!messages) return;

  const isUser = role === "user";

  const item = document.createElement("div");
  item.className = isUser
    ? "message user-message"
    : "message assistant-message";

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = isUser ? "" : "P";

  const body = document.createElement("div");
  body.className = "message-content";

  const title = document.createElement("div");
  title.className = "message-author";
  title.textContent = isUser ? "Вы" : "Pinsk";

  body.appendChild(title);

  const text = document.createElement("div");
  text.className = "message-text";
  text.innerHTML = renderMarkdown(content || "");

  if (content) body.appendChild(text);

  const attachments = Array.isArray(options.attachments)
    ? options.attachments
    : [];

  if (attachments.length) {
    const attachmentList = document.createElement("div");
    attachmentList.className = "pinsk-message-attachments";

    attachments.forEach(file => {
      const chip = document.createElement("div");
      chip.className = "pinsk-message-file";
      chip.textContent = "📎 " + String(file.name || "Файл");
      attachmentList.appendChild(chip);
    });

    body.appendChild(attachmentList);
  }

  const imageSource = safeImageSource(options.image || options.imageUrl);
  if (!isUser) autoSaveAssistantArtifacts(content, imageSource);

  if (imageSource) {
    const imageBox = document.createElement("div");
    imageBox.className = "pinsk-generated-image";

    const image = document.createElement("img");
    image.src = imageSource;
    image.alt = "Изображение Pinsk AI";
    image.loading = "lazy";

    imageBox.appendChild(image);

    const download = document.createElement("a");
    download.href = imageSource;
    download.download = "pinsk-ai-image.png";
    download.className = "pinsk-image-download";
    download.textContent = "↓ Сохранить изображение";

    imageBox.appendChild(download);
    body.appendChild(imageBox);
  }

  if (isUser) item.append(body);
  else item.append(avatar, body);

  messages.appendChild(item);
  scrollChatToBottom("smooth");
  updateScrollToBottomButton();
}

async function loadHistory() {
  if (!currentUser) return;

  try {
    const result = await api("/api/history");
    chats = Array.isArray(result) ? result : [];
    saveLocal();
    renderHistory();
  } catch (error) {
    console.error("History:", error);
  }
}

function renderHistory() {
  const container = $("history");
  if (!container) return;

  container.innerHTML = "";

  chats.forEach(chat => {
    const button = document.createElement("button");
    button.className = "history-item";
    button.textContent = chat.title || "Новый чат";

    if (chat.id === currentChatId) button.classList.add("active");

    button.addEventListener("click", () => openChat(chat.id));
    container.appendChild(button);
  });
}

async function openChat(id) {
  if (!currentUser) return showAuth("login");

  try {
    const result = await api(`/api/history/${encodeURIComponent(id)}`);

    currentChatId = id;

    if ($("messages")) $("messages").innerHTML = "";

    const messages = Array.isArray(result)
      ? result
      : result.messages || [];

    messages.forEach(message => {
      let storedImage = null;
      let messageContent = message.content;

      if (message.role === "assistant" && typeof message.content === "string") {
        try {
          const parsed = JSON.parse(message.content);
          if (parsed && parsed.__pinskGeneratedImage === true) {
            storedImage = parsed.image || "";
            messageContent = parsed.text || "Изображение создано.";
          }
        } catch {}
      }

      renderMessage(message.role, messageContent, storedImage ? { image: storedImage } : {});
    });

    renderHistory();
    renderPage("chat");

  } catch (error) {
    toast(error.message);
  }
}

/* =========================================
   ОТПРАВКА СООБЩЕНИЙ
   ========================================= */

function setSendingState(value) {
  isSending = value;
  const sendButton = $("sendButton");
  const stopButton = $("stopGenerationButton");
  if (sendButton) {
    sendButton.disabled = false;
    sendButton.hidden = Boolean(value);
  }
  if (stopButton) {
    stopButton.disabled = false;
    stopButton.textContent = "■";
    stopButton.hidden = !value;
  }
}

function createLoadingMessage(text = "Pinsk думает...") {
  const loading = document.createElement("div");
  loading.className = "message assistant-message loading-message";

  const loadingText = document.createElement("div");
  loadingText.className = "message-content";
  loadingText.textContent = text;

  loading.appendChild(loadingText);
  $("messages")?.appendChild(loading);

  scrollChatToBottom("smooth");
  updateScrollToBottomButton();

  return loading;
}


function isImageGenerationRequest(value) {
  const text = String(value || "").trim();
  if (!text) return false;

  const ru = /\b(нарисуй|изобрази|сгенерируй|создай|сделай|нарисовать|сгенерировать)\b[\s\S]{0,100}\b(картин\w*|изображен\w*|иллюстрац\w*|рисунок\w*|арт\w*|фото\w*|обложк\w*|постер\w*)\b/i;
  const ruReverse = /\b(картин\w*|изображен\w*|иллюстрац\w*|рисунок\w*|арт\w*|обложк\w*|постер\w*)\b[\s\S]{0,70}\b(нарисуй|изобрази|сгенерируй|создай|сделай)\b/i;
  const en = /\b(draw|generate|create|make|paint|illustrate)\b[\s\S]{0,100}\b(image|picture|illustration|artwork|poster|cover|wallpaper|logo)\b/i;
  const enReverse = /\b(image|picture|illustration|artwork|poster|cover|wallpaper|logo)\b[\s\S]{0,70}\b(draw|generate|create|make|paint|illustrate)\b/i;
  // Прямые команды нарисовать или изобразить объект
  const directDrawing = /(?:^|[^\p{L}\p{N}_])(?:нарисуй|нарисовать|изобрази|изобразить|draw|paint|illustrate)(?=$|[^\p{L}\p{N}_])/iu;

  // Команды создания изображения
  const action = /(?:^|[^\p{L}\p{N}_])(?:сгенерируй|сгенерировать|создай|создать|сделай|сделать|generate|create|make)(?=$|[^\p{L}\p{N}_])/iu;

  // Упоминания изображения
  const image = /(?:^|[^\p{L}\p{N}_])(?:картин\p{L}*|изображен\p{L}*|иллюстрац\p{L}*|рисунк\p{L}*|арт\p{L}*|фото\p{L}*|обложк\p{L}*|постер\p{L}*|image|picture|illustration|artwork|poster|cover|wallpaper|logo)(?=$|[^\p{L}\p{N}_])/iu;

  return directDrawing.test(text) ||
    ru.test(text) || ruReverse.test(text) || en.test(text) || enReverse.test(text) ||
    (action.test(text) && image.test(text));
}


async function requestChatStream(formData, signal, onChunk) {
  const response = await window.fetch.call(window, "/api/chat", {
    method: "POST",
    body: formData,
    credentials: "include",
    signal,
    headers: { "Accept": "text/event-stream, application/json" }
  });

  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    const errorData = await response.json().catch(async () => ({
      error: await response.text().catch(() => "Ошибка сервера.")
    }));
    throw new Error(errorData.error || `Ошибка ${response.status}`);
  }

  // Быстрые локальные приветствия пока возвращаются обычным JSON.
  if (contentType.includes("application/json")) {
    const data = await response.json();
    if (data.answer) onChunk(data.answer);
    return data;
  }

  if (!response.body) throw new Error("Браузер не поддерживает потоковую передачу ответа.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;

  const processEvent = raw => {
    let eventName = "message";
    const dataLines = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload;
    try { payload = JSON.parse(dataLines.join("\n")); }
    catch { return; }

    if (eventName === "chunk" && typeof payload.text === "string") {
      onChunk(payload.text);
    } else if (eventName === "meta" && payload.conversationId) {
      currentChatId = payload.conversationId;
    } else if (eventName === "done") {
      result = payload;
    } else if (eventName === "error") {
      throw new Error(payload.error || "Ошибка потоковой генерации.");
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done }).replace(/\r\n/g, "\n");
    let boundary;
    while ((boundary = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      processEvent(raw);
    }
    if (done) break;
  }
  if (buffer.trim()) processEvent(buffer);
  if (!result) {
    const error = new Error("Поток завершился до получения полного ответа.");
    error.name = signal?.aborted ? "AbortError" : "StreamIncompleteError";
    throw error;
  }
  return result;
}

async function sendMessage(value, options = {}) {
  if (!currentUser) return showAuth("login");
  if (isSending) return;

  const message = String(value || "").trim();
  const files = [...selectedFiles];
  const generateImage = !files.length && isImageGenerationRequest(message);

  if (!message && !files.length) return;

  setSendingState(true);
  if (!options.voiceSession) activeChatController = new AbortController();

  if (currentPage === "chat" && $("welcome")) {
    $("welcome").style.display = "none";
  }

  if (options.voiceSession) {
    setVoiceStatus("Думаю над ответом...", "thinking");
  } else {
    renderMessage("user", message || "Проанализируй прикреплённые файлы.", {
      attachments: files.map(file => ({ name: file.name }))
    });
  }

  if ($("prompt")) $("prompt").value = "";

  const loading = options.voiceSession ? null : createLoadingMessage(
    generateImage ? "Pinsk создаёт изображение..." : "Pinsk думает..."
  );
  let streamedText = "";
  let streamedTextElement = null;

  try {
    if (generateImage) {
      // Изображения сохраняются как обычные сообщения текущего чата.
      currentChatId = currentChatId || makeId();

      const data = await api("/api/images/generate", {
        method: "POST",
        body: JSON.stringify({
          prompt: message,
          language,
          conversationId: currentChatId
        }),
        signal: activeChatController?.signal
      });

      loading?.remove();

      const image = data.image || data.imageUrl || data.url ||
        data.data?.[0]?.url || "";

      const answer = data.answer || data.text ||
        "Изображение создано.";

      if (!image) {
        throw new Error("Сервер не вернул изображение.");
      }

      renderMessage("assistant", answer, { image });

      await loadUsage();
      await loadHistory();

    } else {
      const formData = new FormData();

      formData.append("message", message || "Проанализируй прикреплённые файлы.");
      formData.append("language", language);
      formData.append("conversationId", options.voiceSession ? (voiceChatId || makeId()) : (currentChatId || makeId()));
      if (options.voiceSession) formData.append("voiceMode", "true");
      if (options.voiceSession) formData.append("voiceLanguage", voiceLanguage);

      files.forEach(file => {
        formData.append("files", file, file.name);
      });

      let data;
      if (options.voiceSession) {
        const voiceRequestController = new AbortController();
        const voiceRequestTimer = window.setTimeout(() => voiceRequestController.abort(), 90000);
        try {
          data = await api("/api/chat", {
            method: "POST",
            body: formData,
            signal: voiceRequestController.signal
          });
        } catch (requestError) {
          if (requestError.name === "AbortError") {
            throw new Error("Pinsk не получил ответ от ИИ за 90 секунд. Попробуй сказать ещё раз.");
          }
          throw requestError;
        } finally {
          window.clearTimeout(voiceRequestTimer);
        }
      } else {
        formData.append("stream", "true");
        loading?.remove();
        renderMessage("assistant", "");
        const messageNodes = $("messages")?.querySelectorAll(".assistant-message");
        const lastAssistantMessage = messageNodes?.[messageNodes.length - 1];
        streamedTextElement = lastAssistantMessage?.querySelector(".message-text") || null;
        if (!streamedTextElement && lastAssistantMessage) {
          streamedTextElement = document.createElement("div");
          streamedTextElement.className = "message-text";
          lastAssistantMessage.querySelector(".message-content")?.appendChild(streamedTextElement);
        }
        data = await requestChatStream(formData, activeChatController?.signal, chunk => {
          streamedText += chunk;
          if (streamedTextElement) streamedTextElement.innerHTML = renderMarkdown(streamedText);
          scrollChatToBottom("smooth");
        });
      }

      if (options.voiceSession) voiceChatId = data.conversationId || voiceChatId;
      else currentChatId = data.conversationId || currentChatId;

      loading?.remove();

      const answer = data.answer || streamedText || "Нет ответа.";

      if (options.voiceSession) {
        if (options.speak) await speakAnswer(answer);
      } else {
        if (!streamedText) renderMessage("assistant", answer);
        else autoSaveAssistantArtifacts(answer, "");
        if (options.speak) speakAnswer(answer);
      }

      await loadUsage();
      if (!options.voiceSession) await loadHistory();
    }

    if (files.length) clearSelectedFiles();

  } catch (error) {
    loading?.remove();
    if (error?.name === "AbortError" || activeChatController?.signal.aborted) {
      if (!options.voiceSession) {
        if (!streamedText) renderMessage("assistant", "Генерация остановлена. Можешь дописать запрос и отправить его снова.");
        loadHistory();
      } else setVoiceStatus("Запрос остановлен.", "idle");
    } else if (options.voiceSession) {
      setVoiceStatus("Ошибка голосового ответа: " + error.message, "error");
      toast(error.message);
    } else {
      renderMessage("assistant", "Не удалось выполнить запрос: " + error.message);
      toast(error.message);
    }

  } finally {
    if (!options.voiceSession) activeChatController = null;
    setSendingState(false);
    if (options.voiceSession) {
      voiceBusy = false;
      const interruptedText = voicePendingUtterance;
      voicePendingUtterance = "";
      if (interruptedText && voiceActive) {
        voiceBusy = true;
        Promise.resolve().then(() => sendMessage(interruptedText, { speak: true, voiceSession: true }));
      } else if (voiceActive) {
        startVoiceRecognition();
      }
    }
  }
}

/* =========================================
   ГЕНЕРАЦИЯ ИЗОБРАЖЕНИЙ
   ========================================= */

function installComposerControls() {
  const form = $("chatForm");
  if (!form) return;

  const attachButton = $("attachButton");
  const reasoningButton = $("reasoningButton");
  const voiceButton = $("voiceButton");
  const sendButton = $("sendButton");
  const composerTools = form.querySelector(".composer-tools");
  const composerLeft = form.querySelector(".composer-left");

  let stopButton = $("stopGenerationButton");
  if (!stopButton && composerTools) {
    stopButton = document.createElement("button");
    stopButton.type = "button";
    stopButton.id = "stopGenerationButton";
    stopButton.className = "send-button stop-generation-button";
    stopButton.title = "Остановить генерацию";
    stopButton.setAttribute("aria-label", "Остановить генерацию");
    stopButton.textContent = "■";
    stopButton.hidden = true;
    stopButton.addEventListener("click", () => {
      if (activeChatController && !activeChatController.signal.aborted) {
        stopButton.disabled = true;
        stopButton.textContent = "…";
        activeChatController.abort();
      }
    });
    if (sendButton && sendButton.parentElement === composerTools) composerTools.insertBefore(stopButton, sendButton);
    else composerTools.appendChild(stopButton);
  }
  if (stopButton) {
    stopButton.disabled = false;
    stopButton.textContent = "■";
    stopButton.hidden = !isSending;
  }
  if (sendButton) sendButton.hidden = isSending;

  if (attachButton) {
    attachButton.innerHTML = '<span class="paperclip-icon" aria-hidden="true">📎</span>';
    attachButton.title = "Прикрепить файл";
    attachButton.setAttribute("aria-label", "Прикрепить файл");
    attachButton.classList.add("paperclip-button");
  }

  if (reasoningButton) {
    reasoningButton.title = "Включить или выключить глубокое размышление";
    reasoningButton.classList.add("reasoning-compact");
  }

  if (voiceButton && composerTools) {
    voiceButton.textContent = "🎙";
    voiceButton.title = "Голосовой ввод";
    voiceButton.setAttribute("aria-label", "Голосовой ввод");
    voiceButton.classList.add("composer-mic-button");
    if (sendButton && voiceButton.parentElement !== composerTools) {
      composerTools.insertBefore(voiceButton, sendButton);
    }
  }

  // Микрофон и глубокое мышление остаются слева; стоп-кнопка занимает
  // место рядом с отправкой справа, а не вставляется перед микрофоном.
  if (sendButton && stopButton) {
    sendButton.insertAdjacentElement("afterend", stopButton);
  }

  if (composerLeft) composerLeft.classList.add("composer-left-compact");
  if (composerTools) composerTools.classList.add("composer-tools-compact");
}


/* =========================================
   СТРАНИЦЫ
   ========================================= */

function getPageView() {
  const workspace = $("workspace");
  if (!workspace) return null;

  let element = $("pageView");

  if (!element) {
    element = document.createElement("div");
    element.id = "pageView";
    element.className = "page-view";
    workspace.appendChild(element);
  }

  return element;
}

function renderPage(page) {
  if (currentPage === "studio" && page !== "studio") {
    saveStudioState();
    flushStudioHistorySave();
  }
  closeModal();

  if (currentPage === "voice" && page !== "voice") stopVoice();

  if (page === "admin" && !isAdmin()) {
    toast("Доступ к админ-панели разрешён только владельцу.");
    page = "chat";
  }
  if (page === "projects") page = "library";

  currentPage = page;

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const titles = {
    chat: "Pinsk AI",
    overview: "Обзор",
    library: "Библиотека",
    plugins: "Плагины",
    analysis: "Анализ данных",
    studio: "Студия дизайна",
    voice: "Голосовой режим",
    plans: "Тарифы",
    admin: "Админ-панель"
  };

  if ($("pageTitle")) $("pageTitle").textContent = titles[page] || "Pinsk AI";

  renderPageContent(page);
  translateUI();
  $("sidebar")?.classList.remove("open");
  updateScrollToBottomButton();
}

function renderPageContent(page) {
  const view = getPageView();
  if (!view) return;

  const welcome = $("welcome");
  const messages = $("messages");
  const composer = $("composerArea");

  if (page === "chat") {
    view.style.display = "none";

    if (welcome) welcome.style.display = currentChatId ? "none" : "";
    if (messages) messages.style.display = "flex";
    if (composer) {
      composer.style.display = "";
      composer.setAttribute("aria-hidden", "false");
    }

    return;
  }

  if (welcome) welcome.style.display = "none";
  if (messages) messages.style.display = "none";
  if (composer) {
    composer.style.display = "none";
    composer.setAttribute("aria-hidden", "true");
  }

  view.style.display = "block";

  if (page === "overview") {
    view.innerHTML = `
      <div class="page-content">
        <h2>Обзор Pinsk</h2>
        <div class="dashboard-grid">
          <div class="dashboard-card">
            <h3>Аккаунт</h3>
            <p>${escapeHTML(currentUser?.name || "Гость")}</p>
            <p>${escapeHTML(currentUser?.role || "FREE")}</p>
          </div>
          <div class="dashboard-card">
            <h3>Файлы в Библиотеке</h3>
            <p>${library.length}</p>
          </div>
          <div class="dashboard-card">
            <h3>Использование</h3>
            <div id="usageInfo">Загрузка...</div>
          </div>
        </div>
      </div>
    `;

    renderUsage();
    return;
  }

  if (page === "library") {
    view.innerHTML = `
      <div class="page-content">
        <h2>Библиотека</h2>
        <button class="primary-button" id="addLibraryItem">+ Добавить материал</button>
        <div id="libraryList"></div>
      </div>
    `;

    renderLibrary();
    loadLibraryFromServer();
    $("addLibraryItem")?.addEventListener("click", addLibraryItem);
    return;
  }

  if (page === "plugins") {
    renderPlugins();
    return;
  }

  if (page === "analysis") {
    renderAnalysis();
    return;
  }

  if (page === "studio") {
    renderStudio();
    return;
  }

  if (page === "voice") {
    view.innerHTML = `
      <div class="page-content voice-page">
        <div class="voice-heading">
          <div>
            <h2>Голосовой режим</h2>
            <p>Просто говори — Pinsk слушает и отвечает живым голосом.</p>
          </div>
          <div class="voice-live-indicator" id="voiceLiveIndicator"><span></span> Не подключён</div>
        </div>

        <section class="voice-card voice-card-focus">
          <div class="voice-orb" id="voiceOrb"><span>✦</span></div>
          <div class="voice-status" id="voiceStatus">Нажми «Начать разговор» и разреши доступ к микрофону.</div>
          <label class="voice-select-label" for="voiceLanguage">Язык разговора</label>
          <select id="voiceLanguage" class="voice-select">
            <option value="ru-RU">Русский</option>
            <option value="kk-KZ">Казахский</option>
            <option value="en-GB">Английский (Великобритания)</option>
            <option value="fr-FR">Французский</option>
            <option value="es-ES">Испанский</option>
            <option value="it-IT">Итальянский</option>
            <option value="az-AZ">Азербайджанский</option>
            <option value="zh-CN">Китайский</option>
          </select>
          <label class="voice-select-label" for="voicePreset">Тип голоса</label>
          <select id="voicePreset" class="voice-select">
            <option value="young">Молодой / естественный</option>
            <option value="male">Мужской</option>
            <option value="female">Женский</option>
            <option value="default">По умолчанию</option>
          </select>
          <div class="voice-hint">Голос выбирается из доступных в браузере или Windows. Для некоторых языков может понадобиться установить голос в системе. Внешний API-ключ не нужен.</div>
          <div class="voice-controls">
            <button class="primary-button voice-start-button" id="voiceStart">🎙 Начать разговор</button>
            <button class="secondary-button" id="voiceStop" disabled>Остановить</button>
          </div>
          <div class="voice-hint">Это режим разговора, а не чат: текст переписки не показывается и не зачитывается. После ответа микрофон включится снова.</div>
        </section>
      </div>
    `;

    const preset = $("voicePreset");
    if (preset) {
      preset.value = selectedVoicePreset;
      preset.addEventListener("change", () => {
        selectedVoicePreset = preset.value;
        localStorage.setItem("pinsk_voice_preset", selectedVoicePreset);
      });
    }
    const languageSelect = $("voiceLanguage");
    if (languageSelect) {
      languageSelect.value = voiceLanguage;
      languageSelect.addEventListener("change", () => {
        voiceLanguage = languageSelect.value;
        localStorage.setItem("pinsk_voice_language", voiceLanguage);
        if (voiceActive) {
          stopVoice();
          toast("Язык изменён. Нажми «Начать разговор», чтобы продолжить.");
        }
      });
    }
    $("voiceStart")?.addEventListener("click", startVoice);
    $("voiceStop")?.addEventListener("click", stopVoice);
    return;
  }

  if (page === "plans") {
    renderPlans();
    return;
  }

  if (page === "admin") {
    renderAdmin();
    return;
  }

  view.innerHTML = `
    <div class="page-content">
      <h2>Раздел не найден</h2>
    </div>
  `;
}

/* =========================================
   СТУДИЯ ДИЗАЙНА
   ========================================= */

function installStudioNavigation() {
  if (document.querySelector('[data-page="studio"]')) return;

  const nav = document.querySelector("#sidebar .navigation") ||
    document.querySelector(".navigation");
  if (!nav) return;

  const button = document.createElement("button");
  button.type = "button";
  button.dataset.page = "studio";
  button.className = "nav-item";
  button.innerHTML = '<span aria-hidden="true">✦</span><span>Студия дизайна</span>';
  nav.appendChild(button);
}

function renderStudio() {
  const view = getPageView();
  if (!view) return;
  const saved = readStudioState();
  if (saved.files && typeof saved.files === "object") studioFiles = {
    html: String(saved.files.html || ""), css: String(saved.files.css || ""), js: String(saved.files.js || "")
  };
  studioActiveTab = ["html", "css", "js"].includes(saved.activeTab) ? saved.activeTab : (studioActiveTab || "html");
  studioActiveMode = saved.activeMode === "website" ? "website" : "image";
  studioHistory = Array.isArray(saved.history) ? saved.history.slice(0, 30) : [];
  studioCurrentVersionId = saved.currentVersionId || studioHistory[0]?.id || null;
  const hasWebsite = Boolean(studioFiles.html || studioFiles.css || studioFiles.js);
  const canUseAnnualDesignFeatures =
    String(currentUser?.role || "").toUpperCase() === "PRO_ANNUAL" || isOwner();

  view.innerHTML = `
    <div class="page-content studio-page">
      <div class="studio-heading"><div><span class="studio-eyebrow">PINSK CREATIVE WORKSPACE</span><h2>Студия дизайна</h2><p>Создавай выразительные изображения, редактируй фотографии и собирай сайты в одном пространстве.</p></div><span class="studio-mark">P</span></div>
      <div class="studio-mode-tabs" role="tablist" aria-label="Инструменты студии">
        <button type="button" class="studio-mode-tab ${studioActiveMode === "image" ? "active" : ""}" data-studio-mode="image">✧ Генерация изображений</button>
        <button type="button" class="studio-mode-tab ${studioActiveMode === "website" ? "active" : ""}" data-studio-mode="website">⌘ Создание сайтов</button>
      </div>
      <section class="studio-panel" id="studioImagePanel" ${studioActiveMode !== "image" ? "hidden" : ""}>
        <div class="studio-panel-heading"><div><span class="studio-section-kicker">IMAGE LAB</span><h3>Генератор изображений</h3><p>От идеи до готового визуала: логотипы, постеры, обложки, иллюстрации и рекламные материалы.</p></div><span class="studio-panel-icon" aria-hidden="true">✦</span></div>
        <form id="studioImageForm" class="studio-prompt-form studio-image-create-form"><label for="studioImagePrompt">Что хочешь увидеть?</label><textarea id="studioImagePrompt" maxlength="2048" rows="4" placeholder="Опиши объект, стиль, настроение, освещение, цвета и детали композиции..."></textarea><div class="studio-prompt-hint"><span class="studio-hint-icon">✧</span><span>Подсказка: чем точнее описание стиля, света, ракурса и деталей, тем ближе результат к твоей задумке.</span></div><div class="studio-form-footer"><span>До 2048 символов</span><button class="primary-button studio-main-action" id="studioImageSubmit" type="submit">✦ Создать изображение</button></div></form>
        <div id="studioImageStatus" class="studio-status" role="status" aria-live="polite"></div><div id="studioImageResult" class="studio-image-result"></div>
        <section class="studio-ai-refine studio-image-edit-card">
          <div class="studio-edit-heading"><span class="studio-panel-icon" aria-hidden="true">◈</span><div><span class="studio-section-kicker">IMAGE EDITOR</span><strong>Pinsk AI — редактор изображений</strong><p>Меняй фон, добавляй детали и улучшай визуал, сохраняя то, что важно.</p></div></div>
          <form id="studioImageEditForm" class="studio-image-edit-form">
            <input id="studioImageEditFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
            <button class="secondary-button studio-upload-button" id="studioImageEditChoose" type="button"><span>＋</span> Загрузить изображение</button>
            <p id="studioImageEditSourceLabel" class="studio-source-label">Выбери файл или отправь сюда изображение из истории генерации.</p>
            <img id="studioImageEditPreview" class="studio-edit-preview" alt="Предпросмотр исходного изображения" hidden>
            <label for="studioImageEditPrompt">Что нужно изменить?</label>
            <textarea id="studioImageEditPrompt" maxlength="1500" rows="3" placeholder="Например: замени фон на мягкий закатный пейзаж, сохрани человека без изменений." required></textarea>
            <div class="studio-form-footer"><span>Опиши только те изменения, которые нужны</span><button class="primary-button studio-main-action" id="studioImageEditSubmit" type="submit">✦ Применить изменения</button></div>
          </form>
          <div id="studioImageEditStatus" class="studio-status" role="status" aria-live="polite"></div>
          <div id="studioImageEditResult" class="studio-image-result"></div>
        </section>
        <section class="studio-history-panel" id="studioImageHistoryPanel"><h3>История изображений</h3><p>Созданные и отредактированные изображения.</p><div id="studioImageHistoryList"></div></section>
      </section>
      <section class="studio-panel" id="studioWebsitePanel" ${studioActiveMode !== "website" ? "" : ""} ${studioActiveMode !== "website" ? "hidden" : ""}>
        <div class="studio-panel-heading"><div><h3>Конструктор сайтов</h3><p>Опиши сайт — Pinsk подготовит HTML, CSS и JavaScript, а ты сможешь изменить код и посмотреть результат.</p></div></div>
        <form id="studioWebsiteForm" class="studio-prompt-form"><label for="studioWebsitePrompt">Какой сайт или интерфейс создать?</label><textarea id="studioWebsitePrompt" maxlength="5000" rows="4" placeholder="Например: современный сайт кофейни с меню, фотографиями, ценами и формой бронирования..."></textarea>
          <div class="studio-form-footer"><span>Адаптивная версия для компьютера, планшета и телефона</span><button class="primary-button" id="studioWebsiteSubmit" type="submit">⌘ Сгенерировать сайт</button></div></form>
        <div id="studioWebsiteStatus" class="studio-status" role="status" aria-live="polite"></div>
        <section id="studioAiRefine" class="studio-ai-refine" ${hasWebsite ? "" : "hidden"} style="margin:16px 0;padding:16px;border:1px solid var(--border-color,rgba(255,255,255,.12));border-radius:14px;background:var(--panel-bg,rgba(255,255,255,.035))">
          <div style="display:flex;align-items:center;gap:9px;margin-bottom:8px"><strong>✦ Pinsk AI — доработка сайта</strong><span style="font-size:12px;opacity:.7">Изменяет текущий проект</span></div>
          <p style="margin:0 0 10px;opacity:.75;font-size:13px">Напиши, что изменить: например, «добавь анимацию», «сделай шапку компактнее» или «добавь корзину».</p>
          <form id="studioAiRefineForm" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
            <textarea id="studioAiRefinePrompt" maxlength="2000" rows="2" placeholder="Что нужно дополнить или изменить на сайте?" style="flex:1;min-width:220px;resize:vertical"></textarea>
            <button class="primary-button" id="studioAiRefineSubmit" type="submit">✦ Доработать сайт</button>
          </form>
          <div id="studioAiRefineStatus" class="studio-status" role="status" aria-live="polite"></div>
        </section>
        <div class="studio-workspace" id="studioWorkspace" ${hasWebsite ? "" : "hidden"}>
          <div class="studio-editor-column"><div class="studio-editor-top"><strong>Редактор кода</strong><div class="studio-file-tabs"><button type="button" data-studio-file="html">HTML</button><button type="button" data-studio-file="css">CSS</button><button type="button" data-studio-file="js">JS</button></div></div>
            <textarea id="studioCodeEditor" class="studio-code-editor" spellcheck="false" aria-label="Редактор кода"></textarea>
            <div class="studio-editor-actions"><button type="button" class="secondary-button" id="studioUpdatePreview">↻ Обновить просмотр</button><button type="button" class="secondary-button" id="studioDownloadCurrent">↓ Скачать файл</button></div><div class="studio-download-all"><button type="button" class="primary-button" id="studioDownloadAll">Скачать проект (HTML + CSS + JS)</button></div>
          </div>
          <div class="studio-preview-column"><div class="studio-preview-heading"><strong>Предпросмотр</strong><span>Изолированный режим</span></div><iframe id="studioPreview" title="Предпросмотр сайта" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"></iframe></div>
        </div>
      </section>
      <section class="studio-history-panel" id="studioHistoryPanel"><div class="studio-history-heading" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><h3>История создания сайтов</h3><button type="button" class="secondary-button" id="studioClearHistory">Очистить историю</button></div><p>Здесь сохраняются созданные версии. Можно вернуться к любой из них.</p><div id="studioHistoryList"></div></section>
    </div>`;

  if ($("studioWebsitePrompt")) $("studioWebsitePrompt").value = saved.websitePrompt || "";
  if ($("studioImagePrompt")) $("studioImagePrompt").value = saved.imagePrompt || "";
  if (studioWebsiteTask?.status === "running") {
    const button = $("studioWebsiteSubmit");
    if (button) { button.disabled = true; button.textContent = "Генерирую..."; }
    if ($("studioWebsiteStatus")) {
      const elapsed = Math.max(0, Math.floor((Date.now() - studioWebsiteTask.startedAt) / 1000));
      $("studioWebsiteStatus").textContent = `Pinsk продолжает создавать сайт в фоне. Прошло ${elapsed} сек.`;
    }
  } else if (studioWebsiteTask?.status === "done" && $("studioWebsiteStatus")) {
    $("studioWebsiteStatus").textContent = "Сайт готов. Проект сохранён в истории Студии.";
  } else if (studioWebsiteTask?.status === "error" && $("studioWebsiteStatus")) {
    $("studioWebsiteStatus").textContent = studioWebsiteTask.error || "Не удалось создать сайт.";
  }
  const modeButtons = view.querySelectorAll("[data-studio-mode]");
  const updateStudioModePanels = () => {
    $("studioImagePanel").hidden = studioActiveMode !== "image";
    $("studioWebsitePanel").hidden = studioActiveMode !== "website";
    if ($("studioHistoryPanel")) $("studioHistoryPanel").hidden = studioActiveMode !== "website";
    if ($("studioImageHistoryPanel")) $("studioImageHistoryPanel").hidden = studioActiveMode !== "image";
  };
  updateStudioModePanels();
  modeButtons.forEach(button => button.addEventListener("click", () => {
    studioActiveMode = button.dataset.studioMode;
    modeButtons.forEach(item => item.classList.toggle("active", item === button));
    updateStudioModePanels();
    saveStudioState();
  }));
  renderStudioImageHistory();
  $("studioImageForm")?.addEventListener("submit", generateStudioImage);
  $("studioImageEditForm")?.addEventListener("submit", editStudioImage);
  $("studioImageEditFile")?.addEventListener("change", previewStudioImageEdit);
  $("studioImageEditChoose")?.addEventListener("click", () => $("studioImageEditFile")?.click());
  $("studioWebsiteForm")?.addEventListener("submit", generateStudioWebsite);
  $("studioAiRefineForm")?.addEventListener("submit", refineStudioWebsite);
  ["studioWebsitePrompt", "studioImagePrompt", "studioAiRefinePrompt", "studioImageEditPrompt"].forEach(id => {
    const promptInput = $(id);
    promptInput?.addEventListener("input", saveStudioState);
    // Enter запускает отправку, Shift+Enter оставляет возможность переноса строки.
    promptInput?.addEventListener("keydown", event => {
      if (
        event.key !== "Enter" ||
        event.shiftKey ||
        event.isComposing ||
        event.repeat
      ) return;

      // Enter отправляет запрос, Shift+Enter оставляет перенос строки.
      event.preventDefault();
      const form = promptInput.form;
      if (!form) return;

      const submitButton = form.querySelector('button[type="submit"]');
      if (submitButton?.disabled) return;

      if (typeof form.requestSubmit === "function") {
        if (submitButton) form.requestSubmit(submitButton);
        else form.requestSubmit();
      } else if (submitButton) {
        submitButton.click();
      }
    });
    $(id)?.addEventListener("input", saveStudioState);
  });
  view.querySelectorAll("[data-studio-file]").forEach(button => button.addEventListener("click", () => setStudioEditorTab(button.dataset.studioFile)));
  if ($("studioCodeEditor")) {
    $("studioCodeEditor").value = studioFiles[studioActiveTab] || "";
    view.querySelectorAll("[data-studio-file]").forEach(button => button.classList.toggle("active", button.dataset.studioFile === studioActiveTab));
    $("studioCodeEditor").addEventListener("input", () => {
      studioFiles[studioActiveTab] = $("studioCodeEditor").value;
      persistEditedStudioVersion();
    });
  }
  if (hasWebsite) updateStudioPreview();
  $("studioUpdatePreview")?.addEventListener("click", updateStudioPreview);
  $("studioDownloadCurrent")?.addEventListener("click", downloadStudioCurrentFile);
  $("studioDownloadAll")?.addEventListener("click", downloadStudioProject);
  renderStudioHistory();
  renderStudioImageHistory();
  $("studioClearHistory")?.addEventListener("click", clearStudioHistory);
  saveStudioState();
  loadStudioHistoryFromServer();
  loadStudioRefineCooldown();
  loadStudioCreateCooldown();
}

async function loadStudioHistoryFromServer() {
  try {
    const data = await api("/api/design/history");
    const remote = Array.isArray(data.projects) ? data.projects.map(item => ({
      id: String(item.id),
      title: String(item.title || "Сайт"),
      prompt: String(item.prompt || ""),
      files: { html: String(item.html || ""), css: String(item.css || ""), js: String(item.js || "") },
      createdAt: Number(item.createdAt) || Date.now()
    })) : [];

    const merged = new Map();
    [...remote, ...studioHistory].forEach(item => {
      if (item?.id && item?.files?.html) merged.set(item.id, item);
    });
    studioHistory = Array.from(merged.values())
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 30);
    if (!studioCurrentVersionId || !studioHistory.some(item => item.id === studioCurrentVersionId)) {
      studioCurrentVersionId = studioHistory[0]?.id || null;
    }
    saveStudioState();
    renderStudioHistory();
  } catch (error) {
    console.warn("История сайтов пока доступна из локального сохранения:", error.message);
  }
}

async function clearStudioHistory() {
  if (!studioHistory.length) {
    toast("История сайтов уже пуста.");
    return;
  }
  if (!window.confirm("Удалить всю историю созданных сайтов? Это действие нельзя отменить.")) return;

  const button = $("studioClearHistory");
  if (button) {
    button.disabled = true;
    button.textContent = "Очищаю...";
  }

  try {
    await api("/api/design/history", { method: "DELETE" });
    studioHistory = [];
    studioCurrentVersionId = null;
    saveStudioState();
    renderStudioHistory();
    toast("История сайтов очищена.");
  } catch (error) {
    toast(error.message || "Не удалось очистить историю сайтов.");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Очистить историю";
    }
  }
}

function renderStudioHistory() {
  const list = $("studioHistoryList");
  if (!list) return;
  list.innerHTML = "";
  if (!studioHistory.length) {
    const empty = document.createElement("p"); empty.className = "studio-history-empty"; empty.textContent = "Пока нет сохранённых версий сайтов."; list.appendChild(empty); return;
  }
  studioHistory.forEach(item => {
    const row = document.createElement("div"); row.className = "studio-history-item";
    const info = document.createElement("div");
    const title = document.createElement("strong"); title.textContent = item.title || "Сайт";
    const date = document.createElement("small"); date.textContent = new Date(item.createdAt || Date.now()).toLocaleString();
    info.append(title, date);
    const open = document.createElement("button"); open.type = "button"; open.className = "secondary-button"; open.textContent = "Открыть"; open.addEventListener("click", () => restoreStudioVersion(item.id));
    row.append(info, open); list.appendChild(row);
  });
}

function renderStudioImageHistory() {
  const list = $("studioImageHistoryList");
  if (!list) return;
  const items = [...library].filter(item =>
    ["design-studio-image", "design-studio-image-edit"].includes(item.metadata?.source) &&
    String(item.content || "").startsWith("data:image/")
  ).sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  if (!items.length) {
    list.innerHTML = '<p class="studio-history-empty">Пока нет созданных изображений.</p>';
    return;
  }
  list.innerHTML = items.slice(0, 24).map(item => `
    <div class="studio-history-item" style="align-items:center;gap:12px">
      <img src="${item.content}" alt="${escapeHTML(item.title || "Изображение")}" style="width:76px;height:64px;object-fit:cover;border-radius:9px;flex:0 0 auto">
      <div style="min-width:0;flex:1"><strong>${escapeHTML(item.title || "Изображение")}</strong><small style="display:block;color:var(--muted)">${escapeHTML(String(item.metadata?.prompt || "").slice(0, 90))}</small></div>
      <button type="button" class="secondary-button" data-edit-history-image="${escapeHTML(item.id)}">Редактировать</button>
    </div>`).join("");
  list.querySelectorAll("[data-edit-history-image]").forEach(button => button.addEventListener("click", () => {
    const item = items.find(entry => String(entry.id) === button.dataset.editHistoryImage);
    if (item) useStudioImageForEditing(item.content, "pinsk-history-image.png");
  }));
}

async function generateStudioImage(event) {
  event.preventDefault();
  const prompt = $("studioImagePrompt")?.value.trim() || "";
  const status = $("studioImageStatus");
  const result = $("studioImageResult");
  const button = $("studioImageSubmit");

  if (!prompt) {
    status.textContent = "Сначала опиши изображение.";
    return;
  }

  button.disabled = true;
  button.textContent = "Создаю...";
  status.textContent = "Pinsk отправляет запрос на создание изображения...";
  result.innerHTML = "";

  const startedAt = Date.now();
  status.dataset.startedAt = String(startedAt);
  const statusTimer = setInterval(() => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainder = String(seconds % 60).padStart(2, "0");
    status.textContent = minutes
      ? `Pinsk создаёт изображение. Прошло ${minutes}:${remainder}.`
      : `Pinsk создаёт изображение. Прошло ${seconds} сек.`;
  }, 1000);

  try {
    const data = await api("/api/images/generate", {
      method: "POST",
      body: JSON.stringify({ prompt, language })
    });
    const source = safeImageSource(data.image || data.imageUrl || data.url);
    if (!source) throw new Error("Сервер не вернул изображение.");
    if (source.startsWith("data:image/")) {
      await saveLibraryFile({
        id: `studio-image-${stableArtifactHash(source.slice(0, 4000) + source.length)}`,
        title: `Изображение — ${prompt.slice(0, 50) || "Pinsk"}.png`,
        fileType: "png", mimeType: data.mimeType || "image/png", content: source,
        metadata: { source: "design-studio-image", prompt }
      });
      renderStudioImageHistory();
    }

    const image = document.createElement("img");
    image.src = source;
    image.alt = "Изображение, созданное в Студии дизайна Pinsk AI";
    image.loading = "lazy";
    result.appendChild(image);

    const download = document.createElement("a");
    download.href = source;
    download.download = "pinsk-studio-image.png";
    download.className = "secondary-button studio-image-download";
    download.textContent = "↓ Скачать изображение";
    result.appendChild(download);

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary-button studio-image-download";
    edit.textContent = "✦ Редактировать это изображение";
    edit.addEventListener("click", () => {
      useStudioImageForEditing(source, "pinsk-generated-image.png");
    });
    result.appendChild(edit);

    status.textContent = "Изображение готово.";
    if (data.usage) usageData = data.usage;
  } catch (error) {
    status.textContent = error.message || "Не удалось создать изображение.";
  } finally {
    clearInterval(statusTimer);
    delete status.dataset.startedAt;
    button.disabled = false;
    button.textContent = "✦ Создать изображение";
  }
}

async function generateStudioWebsite(event) {
  event.preventDefault();
  const prompt = $("studioWebsitePrompt")?.value.trim() || "";
  const status = $("studioWebsiteStatus");
  const button = $("studioWebsiteSubmit");
  if (!prompt) {
    if (status) status.textContent = "Опиши сайт, который нужно создать.";
    return;
  }
  if (studioWebsiteTask?.status === "running") {
    toast("Pinsk уже создаёт сайт. Дождись завершения текущей генерации.");
    return;
  }

  studioWebsiteTask = { id: makeId(), status: "running", prompt, startedAt: Date.now(), error: "" };
  if (button) { button.disabled = true; button.textContent = "Генерирую..."; }
  if (status) status.textContent = "Pinsk проектирует интерфейс и пишет код. Генерация продолжится, даже если ты перейдёшь в другой раздел.";
  saveStudioState();

  try {
    const data = await api("/api/design/generate", {
      method: "POST",
      body: JSON.stringify({
        prompt,
        language,

      })
    });

    const files = {
      html: String(data.html || ""),
      css: String(data.css || ""),
      js: String(data.js || "")
    };
    if (!files.html) throw new Error("ИИ не вернул HTML-код. Попробуй уточнить запрос.");

    // Сохраняем результат в глобальном состоянии независимо от открытой страницы.
    studioFiles = files;
    studioActiveTab = "html";
    studioActiveMode = "website";
    saveStudioVersion(prompt, files);
    studioWebsiteTask.status = "done";
    studioWebsiteTask.finishedAt = Date.now();
    await loadStudioCreateCooldown();
    saveStudioState();

    // Обновляем элементы только если пользователь всё ещё находится в Design Studio.
    if (currentPage === "studio") {
      const workspace = $("studioWorkspace");
      const editor = $("studioCodeEditor");
      if (workspace) workspace.hidden = false;
      if ($("studioAiRefine")) $("studioAiRefine").hidden = false;
      if (editor) editor.value = studioFiles.html;
      document.querySelectorAll("[data-studio-file]").forEach(tab => {
        tab.classList.toggle("active", tab.dataset.studioFile === "html");
      });
      updateStudioPreview();
      if ($("studioWebsiteStatus")) {
        $("studioWebsiteStatus").textContent = "Сайт создан. Проект сохранён в истории Студии. Можешь редактировать код, обновлять предпросмотр и скачивать файлы.";
      }
      if ($("studioWebsiteSubmit")) {
        $("studioWebsiteSubmit").disabled = false;
        $("studioWebsiteSubmit").textContent = "⌘ Сгенерировать сайт";
      }
    } else {
      toast("Сайт готов! Он сохранён в истории Студии дизайна.");
    }
  } catch (error) {
    if (Number(error.data?.retryAfter) > 0) {
      startStudioCreateCooldown(error.data.retryAfter);
    } else {
      await loadStudioCreateCooldown();
    }
    studioWebsiteTask.status = "error";
    studioWebsiteTask.error = error.message || "Не удалось создать сайт.";
    saveStudioState();
    if (currentPage === "studio" && $("studioWebsiteStatus")) {
      $("studioWebsiteStatus").textContent = studioWebsiteTask.error;
    } else {
      toast(studioWebsiteTask.error);
    }
  } finally {
    if (currentPage === "studio" && $("studioWebsiteSubmit")) {
      if (studioCreateCooldownUntil > Date.now()) {
        renderStudioCreateCooldown();
      } else {
        $("studioWebsiteSubmit").disabled = false;
        $("studioWebsiteSubmit").textContent = "⌘ Сгенерировать сайт";
      }
    }
  }
}


async function useStudioImageForEditing(source, filename = "pinsk-image.png") {
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error("Не удалось подготовить изображение для редактирования.");
    const blob = await response.blob();
    const file = new File([blob], filename, {
      type: blob.type || "image/png"
    });
    const transfer = new DataTransfer();
    transfer.items.add(file);

    const input = $("studioImageEditFile");
    if (!input) throw new Error("Поле загрузки изображения не найдено.");
    input.files = transfer.files;
    previewStudioImageEdit();
    if ($("studioImageEditSourceLabel")) $("studioImageEditSourceLabel").textContent = "Исходное изображение готово. Напиши, что нужно изменить.";

    $("studioImageEditForm")?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
    $("studioImageEditPrompt")?.focus();
    $("studioImageEditStatus").textContent = "Изображение выбрано. Теперь напиши, что нужно изменить.";
  } catch (error) {
    $("studioImageEditStatus").textContent =
      error.message || "Не удалось передать изображение в редактор.";
  }
}

function previewStudioImageEdit() {
  const file = $("studioImageEditFile")?.files?.[0];
  const preview = $("studioImageEditPreview");
  if (!preview) return;

  if (!file) {
    preview.removeAttribute("src");
    preview.hidden = true;
    preview.style.display = "none";
    return;
  }

  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
    $("studioImageEditStatus").textContent = "Выбери изображение PNG, JPG, WEBP или GIF.";
    preview.removeAttribute("src");
    preview.hidden = true;
    preview.style.display = "none";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    preview.src = String(reader.result || "");
    preview.hidden = false;
    preview.style.display = "block";
    if ($("studioImageEditSourceLabel")) $("studioImageEditSourceLabel").textContent = `Исходное изображение: ${file.name}`;
  };
  reader.onerror = () => {
    $("studioImageEditStatus").textContent = "Не удалось открыть выбранное изображение.";
  };
  reader.readAsDataURL(file);
}

async function editStudioImage(event) {
  event.preventDefault();

  const file = $("studioImageEditFile")?.files?.[0];
  const prompt = $("studioImageEditPrompt")?.value.trim() || "";
  const status = $("studioImageEditStatus");
  const result = $("studioImageEditResult");
  const button = $("studioImageEditSubmit");

  if (!file) {
    status.textContent = "Сначала выбери исходное изображение.";
    return;
  }
  if (!prompt) {
    status.textContent = "Напиши, что нужно изменить на изображении.";
    return;
  }

  const formData = new FormData();
  formData.append("image", file);
  formData.append("prompt", prompt);

  button.disabled = true;
  button.textContent = "Pinsk редактирует...";
  status.textContent = "Pinsk анализирует исходное изображение и применяет изменения...";
  result.innerHTML = "";

  try {
    const data = await api("/api/images/edit", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(300000)
    });

    const source = safeImageSource(data.image || "");
    if (!source) throw new Error("ИИ не вернул отредактированное изображение.");
    if (source.startsWith("data:image/")) {
      await saveLibraryFile({
        id: `studio-edited-image-${stableArtifactHash(source.slice(0, 4000) + source.length)}`,
        title: `Изменённое изображение — ${prompt.slice(0, 45) || "Pinsk"}.png`,
        fileType: "png", mimeType: "image/png", content: source,
        metadata: { source: "design-studio-image-edit", prompt }
      });
      renderStudioImageHistory();
    }

    const image = document.createElement("img");
    image.src = source;
    image.alt = "Изображение после редактирования Pinsk AI";
    image.loading = "lazy";
    result.appendChild(image);

    const download = document.createElement("a");
    download.href = source;
    download.download = "pinsk-edited-image.png";
    download.className = "secondary-button studio-image-download";
    download.textContent = "↓ Скачать результат";
    result.appendChild(download);

    const editAgain = document.createElement("button");
    editAgain.type = "button";
    editAgain.className = "secondary-button studio-image-download";
    editAgain.textContent = "✦ Изменить ещё раз";
    editAgain.addEventListener("click", () => {
      useStudioImageForEditing(source, "pinsk-edited-image.png");
    });
    result.appendChild(editAgain);

    status.textContent = data.text || "Готово! Изображение изменено.";
    if (data.usage) usageData = data.usage;
    $("studioImageEditPrompt").value = "";
    await loadUsage();
  } catch (error) {
    status.textContent = error?.name === "TimeoutError"
      ? "Редактирование заняло больше 5 минут. Попробуй ещё раз."
      : (error.message || "Не удалось отредактировать изображение.");
  } finally {
    button.disabled = false;
    button.textContent = "✦ Изменить изображение";
  }
}

function renderStudioCreateCooldown() {
  const button = $("studioWebsiteSubmit");
  if (!button) return;

  const remaining = Math.max(0, Math.ceil((studioCreateCooldownUntil - Date.now()) / 1000));
  if (remaining <= 0) {
    if (studioCreateCooldownInterval) {
      clearInterval(studioCreateCooldownInterval);
      studioCreateCooldownInterval = null;
    }
    studioCreateCooldownUntil = 0;
    if (studioWebsiteTask?.status !== "running") {
      button.disabled = false;
      button.textContent = "⌘ Сгенерировать сайт";
    }
    return;
  }

  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, "0");
  button.disabled = true;
  button.textContent = `⌘ Новый сайт через ${minutes}:${seconds}`;
}

function startStudioCreateCooldown(seconds) {
  const duration = Math.max(0, Number(seconds) || 0);
  studioCreateCooldownUntil = Date.now() + duration * 1000;
  if (studioCreateCooldownInterval) clearInterval(studioCreateCooldownInterval);
  renderStudioCreateCooldown();
  if (duration > 0) {
    studioCreateCooldownInterval = setInterval(renderStudioCreateCooldown, 1000);
  }
}

async function loadStudioCreateCooldown() {
  try {
    const data = await api("/api/design/create-cooldown");
    startStudioCreateCooldown(data.remainingSeconds);
  } catch (error) {
    console.warn("Не удалось загрузить таймер создания сайта:", error.message);
  }
}

function renderStudioRefineCooldown() {
  const button = $("studioAiRefineSubmit");
  if (!button) return;

  const remaining = Math.max(0, Math.ceil((studioRefineCooldownUntil - Date.now()) / 1000));
  if (remaining <= 0) {
    if (studioRefineCooldownInterval) {
      clearInterval(studioRefineCooldownInterval);
      studioRefineCooldownInterval = null;
    }
    studioRefineCooldownUntil = 0;
    button.disabled = false;
    button.textContent = "✦ Доработать сайт";
    return;
  }

  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, "0");
  button.disabled = true;
  button.textContent = `✦ Доработать через ${minutes}:${seconds}`;
}

function startStudioRefineCooldown(seconds) {
  const duration = Math.max(0, Number(seconds) || 0);
  studioRefineCooldownUntil = Date.now() + duration * 1000;
  if (studioRefineCooldownInterval) clearInterval(studioRefineCooldownInterval);
  renderStudioRefineCooldown();
  if (duration > 0) {
    studioRefineCooldownInterval = setInterval(renderStudioRefineCooldown, 1000);
  }
}

async function loadStudioRefineCooldown() {
  try {
    const data = await api("/api/design/refine-cooldown");
    startStudioRefineCooldown(data.remainingSeconds);
  } catch (error) {
    console.warn("Не удалось загрузить таймер доработки сайта:", error.message);
  }
}

async function refineStudioWebsite(event) {
  event.preventDefault();
  const prompt = $("studioAiRefinePrompt")?.value.trim() || "";
  const status = $("studioAiRefineStatus");
  const button = $("studioAiRefineSubmit");
  const editor = $("studioCodeEditor");
  if (editor) studioFiles[studioActiveTab] = editor.value;

  if (!prompt) {
    if (status) status.textContent = "Напиши, что нужно изменить на сайте.";
    return;
  }
  if (!studioFiles.html || !studioFiles.css) {
    if (status) status.textContent = "Сначала создай сайт, затем попроси Pinsk AI его доработать.";
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = "Pinsk дорабатывает...";
  }
  if (status) status.textContent = "Pinsk анализирует текущий HTML, CSS и JavaScript и вносит изменения...";
  saveStudioState();

  try {
    const data = await api("/api/design/refine", {
      method: "POST",
      body: JSON.stringify({
        prompt,
        language,
        html: studioFiles.html,
        css: studioFiles.css,
        js: studioFiles.js
      }),
      signal: AbortSignal.timeout(300000)
    });

    const files = {
      html: String(data.html || ""),
      css: String(data.css || ""),
      js: String(data.js || "")
    };
    if (!files.html || !files.css) {
      throw new Error("Pinsk AI вернул неполный код сайта. Попробуй уточнить задачу.");
    }

    studioFiles = files;
    studioActiveTab = "html";
    if (editor) editor.value = files.html;
    document.querySelectorAll("[data-studio-file]").forEach(tab => {
      tab.classList.toggle("active", tab.dataset.studioFile === "html");
    });
    saveStudioVersion(`Доработка: ${prompt}`, files);
    updateStudioPreview();
    if (status) status.textContent = "Готово! Изменения применены, предпросмотр обновлён, новая версия сохранена в истории.";
    if ($("studioAiRefinePrompt")) $("studioAiRefinePrompt").value = "";
  } catch (error) {
    if (status) {
      status.textContent = error?.name === "TimeoutError"
        ? "Доработка заняла больше 5 минут. Попробуй более короткую команду."
        : (error.message || "Не удалось доработать сайт.");
    }
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "✦ Доработать сайт";
    }
    await loadStudioRefineCooldown();
    saveStudioState();
  }
}

function setStudioEditorTab(file) {
  if (!Object.prototype.hasOwnProperty.call(studioFiles, file)) return;
  const editor = $("studioCodeEditor");
  if (editor && studioActiveTab) studioFiles[studioActiveTab] = editor.value;
  studioActiveTab = file;
  if (editor) editor.value = studioFiles[file] || "";
  document.querySelectorAll("[data-studio-file]").forEach(button => {
    button.classList.toggle("active", button.dataset.studioFile === file);
  });
  saveStudioState();
}

function buildStudioDocument() {
  let html = String(studioFiles.html || "");
  const css = `<style>\n${studioFiles.css || ""}\n</style>`;

  // Навигационный мост работает только внутри изолированного iframe.
  // Он перехватывает переходы к якорям и кнопку «Смотреть меню», чтобы
  // прокручивать страницу к секции меню, а не открывать мобильную навигацию.
  const navigationBridge = `<script>
  (() => {
    const normalize = value => String(value || "").toLowerCase().replace(/ё/g, "е").trim();
    const findMenuTarget = () => {
      const exactIds = ["menu", "food-menu", "menu-section", "our-menu", "меню"];
      for (const id of exactIds) {
        const target = document.getElementById(id);
        if (target) return target;
      }
      return Array.from(document.querySelectorAll("section, [id], [class]"))
        .find(node => {
          const label = normalize([node.id, node.className, node.getAttribute("aria-label"), node.innerText?.slice(0, 100)].join(" "));
          return /(^|[\s_-])menu([\s_-]|$)|меню/.test(label);
        }) || null;
    };
    const scrollToTarget = target => {
      if (!target) return false;
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      if (target.id) history.replaceState(null, "", "#" + encodeURIComponent(target.id));
      return true;
    };
    document.addEventListener("click", event => {
      const control = event.target.closest("a, button, [role=button]");
      if (!control) return;
      const label = normalize(control.innerText || control.getAttribute("aria-label") || control.title);
      const href = control.getAttribute("href") || "";
      if (href.startsWith("#")) {
        const id = decodeURIComponent(href.slice(1));
        const target = document.getElementById(id);
        if (target) {
          event.preventDefault();
          event.stopImmediatePropagation();
          scrollToTarget(target);
          return;
        }
      }
      if (/смотреть меню|посмотреть меню|view menu|see menu/.test(label)) {
        const target = findMenuTarget();
        if (target) {
          event.preventDefault();
          event.stopImmediatePropagation();
          scrollToTarget(target);
        }
      }
    }, true);
  })();
  <\/script>`;

  const js = `<script>\n${String(studioFiles.js || "").replace(/<\/script/gi, "<\\/script")}\n<\/script>`;

  if (/<\/head\s*>/i.test(html)) html = html.replace(/<\/head\s*>/i, css + "</head>");
  else html = css + html;

  if (/<\/body\s*>/i.test(html)) html = html.replace(/<\/body\s*>/i, navigationBridge + js + "</body>");
  else html += navigationBridge + js;
  return html;
}

function updateStudioPreview() {
  const editor = $("studioCodeEditor");
  if (editor) studioFiles[studioActiveTab] = editor.value;
  const frame = $("studioPreview");
  if (frame) frame.srcdoc = buildStudioDocument();
  saveStudioState();
}

function downloadStudioFile(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadStudioCurrentFile() {
  const editor = $("studioCodeEditor");
  if (editor) studioFiles[studioActiveTab] = editor.value;
  const extensions = { html: "html", css: "css", js: "js" };
  downloadStudioFile(`pinsk-project.${extensions[studioActiveTab]}`, studioFiles[studioActiveTab], "text/plain;charset=utf-8");
}

function downloadStudioProject() {
  const editor = $("studioCodeEditor");
  if (editor) studioFiles[studioActiveTab] = editor.value;
  downloadStudioFile("index.html", buildStudioDocument(), "text/html;charset=utf-8");
  downloadStudioFile("style.css", studioFiles.css, "text/css;charset=utf-8");
  downloadStudioFile("script.js", studioFiles.js, "text/javascript;charset=utf-8");
}

/* =========================================
   ПЛАГИНЫ
   ========================================= */

function openWebSearchPlugin() {
  showModal(`
    <div class="plugin-modal web-search-modal">
      <div class="plugin-modal__icon">🌐</div>
      <h2>Поиск в интернете</h2>
      <p class="plugin-modal__lead">Найди актуальную информацию в интернете. Pinsk покажет краткий ответ и ссылки на источники.</p>

      <form id="webSearchForm" class="web-search-form">
        <label for="webSearchQuery">Что будем искать?</label>
        <div class="web-search-input-row">
          <input
            id="webSearchQuery"
            name="query"
            type="search"
            maxlength="500"
            autocomplete="off"
            placeholder="Например: последние новости технологий"
            required
          >
          <button type="submit" class="primary-button" id="webSearchSubmit">Найти</button>
        </div>
      </form>

      <div id="webSearchStatus" class="web-search-status" role="status" aria-live="polite"></div>
      <section id="webSearchAnswer" class="web-search-answer" aria-live="polite"></section>
      <section id="webSearchResults" class="web-search-results"></section>
      <p class="plugin-modal__muted">Результаты предоставляются поисковым сервисом и могут требовать дополнительной проверки по первоисточнику.</p>
    </div>
  `);

  const form = $("webSearchForm");
  const input = $("webSearchQuery");
  const button = $("webSearchSubmit");
  const status = $("webSearchStatus");
  const answer = $("webSearchAnswer");
  const results = $("webSearchResults");

  input?.focus();

  form?.addEventListener("submit", async event => {
    event.preventDefault();

    const query = input?.value.trim() || "";
    if (!query) {
      status.textContent = "Введи поисковый запрос.";
      input?.focus();
      return;
    }

    if (query.length > 500) {
      status.textContent = "Запрос не должен превышать 500 символов.";
      return;
    }

    button.disabled = true;
    button.textContent = "Ищу...";
    status.textContent = "Ищем информацию в интернете...";
    answer.innerHTML = "";
    results.innerHTML = "";

    try {
      const data = await api("/api/search", {
        method: "POST",
        body: JSON.stringify({ query })
      });

      if (data.answer) {
        answer.innerHTML = `<h3>Краткий ответ</h3><div class="web-search-answer__text">${renderMarkdown(data.answer)}</div>`;
      }

      const items = Array.isArray(data.results) ? data.results : [];
      if (items.length) {
        results.innerHTML = `<h3>Источники (${items.length})</h3>`;

        items.forEach(item => {
          let url;
          try {
            url = new URL(String(item.url || ""));
          } catch {
            return;
          }

          if (!["http:", "https:"].includes(url.protocol)) return;

          const article = document.createElement("article");
          article.className = "web-search-result";

          const link = document.createElement("a");
          link.className = "web-search-result__title";
          link.href = url.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = String(item.title || item.domain || url.hostname);

          const domain = document.createElement("div");
          domain.className = "web-search-result__domain";
          domain.textContent = String(item.domain || url.hostname);

          const snippet = document.createElement("p");
          snippet.className = "web-search-result__snippet";
          snippet.textContent = String(item.snippet || "");

          article.append(link, domain);
          if (snippet.textContent) article.appendChild(snippet);
          results.appendChild(article);
        });
      }

      if (!data.answer && !items.length) {
        status.textContent = "По этому запросу ничего не найдено. Попробуй изменить формулировку.";
      } else {
        status.textContent = `Поиск завершён. Найдено источников: ${items.length}.`;

        // Сохраняем только завершённый и содержательный результат плагина,
        // а не статусы, ошибки или промежуточные сообщения.
        const sourceLines = items.map((item, index) => {
          let url;
          try { url = new URL(String(item.url || "")); } catch { return ""; }
          if (!["http:", "https:"].includes(url.protocol)) return "";
          const title = String(item.title || item.domain || url.hostname).replace(/[\r\n]+/g, " ").trim();
          const snippet = String(item.snippet || "").replace(/[\r\n]+/g, " ").trim();
          return `${index + 1}. [${title}](${url.href})${snippet ? `\n   ${snippet}` : ""}`;
        }).filter(Boolean);
        const savedContent = [
          `# Результат поиска: ${query}`,
          "",
          "## Краткий ответ",
          String(data.answer || "Краткий ответ не предоставлен."),
          "",
          `## Источники (${sourceLines.length})`,
          sourceLines.length ? sourceLines.join("\n\n") : "Источники не предоставлены."
        ].join("\n");
        const artifactId = `plugin-search-${stableArtifactHash(String(currentUser?.id || currentUser?.email || "user") + query + savedContent)}`;
        try {
          await saveLibraryFile({
            id: artifactId,
            title: `Поиск — ${query.slice(0, 120)}`,
            fileType: "plugin-result",
            mimeType: "text/markdown",
            content: savedContent,
            metadata: {
              source: "plugin",
              pluginId: "web-search",
              pluginName: "Поиск в интернете",
              query,
              sourceCount: sourceLines.length
            }
          });
          status.textContent += " Результат сохранён в Библиотеку.";
        } catch (saveError) {
          console.warn("Не удалось сохранить результат плагина в Библиотеку:", saveError);
          status.textContent += " Не удалось сохранить результат в Библиотеку.";
        }
      }

    } catch (error) {
      status.textContent = error.message || "Не удалось выполнить поиск.";
      if (error.data?.code === "SEARCH_NOT_CONFIGURED") {
        status.textContent = "Поиск пока не настроен на сервере. Владельцу нужно добавить TAVILY_API_KEY в переменные окружения Render.";
      }
    } finally {
      button.disabled = false;
      button.textContent = "Найти";
    }
  });
}

function openWorkspacePlugin() {
  showModal(`
    <div class="plugin-modal">
      <div class="plugin-modal__icon">📚</div>
      <h2>Библиотека файлов</h2>
      <p class="plugin-modal__lead">Все созданные сайты, фрагменты кода и материалы автоматически сохраняются в одном месте.</p>
      <div class="plugin-modal__actions">
        <button type="button" class="plugin-action-button" id="openPluginLibrary">
          <span class="plugin-action-button__icon">📚</span>
          <span><strong>Открыть Библиотеку</strong><small>Просматривай и скачивай сохранённые файлы</small></span>
          <span class="plugin-action-button__arrow">›</span>
        </button>
      </div>
    </div>
  `);
  $("openPluginLibrary")?.addEventListener("click", () => renderPage("library"));
}

async function renderPlugins() {
  const view = getPageView();
  if (!view || currentPage !== "plugins") return;

  view.innerHTML = `
    <div class="page-content plugins-page">
      <div class="plugins-heading">
        <div>
          <h2>Плагины Pinsk</h2>
          <p>Дополнительные инструменты и возможности рабочего пространства.</p>
        </div>
        <span class="plugins-heading__label">ИНСТРУМЕНТЫ</span>
      </div>
      <div id="pluginsList" class="plugin-grid">
        <div class="plugin-loading">Загружаем инструменты...</div>
      </div>
    </div>
  `;

  const container = $("pluginsList");
  if (!container) return;

  const fallbackPlugins = [
    {
      id: "web-search",
      name: "Поиск в интернете",
      description: "Ищи актуальную информацию в сети и изучай источники.",
      status: "not_connected",
      icon: "🌐",
      action: openWebSearchPlugin,
      statusText: "Требуется подключение"
    },
    {
      id: "data-analysis",
      name: "Анализ данных",
      description: "Загружай таблицы и текстовые файлы, задавай вопросы и получай выводы.",
      status: "available",
      icon: "📊",
      action: () => renderPage("analysis"),
      statusText: "Доступен"
    },
    {
      id: "workspace",
      name: "Рабочее пространство",
      description: "Управляй проектами и сохраняй полезные материалы в библиотеке.",
      status: "available",
      icon: "🗂️",
      action: openWorkspacePlugin,
      statusText: "Доступен"
    }
  ];

  let plugins = fallbackPlugins;

  try {
    const result = await api("/api/plugins");

    // Не перерисовываем плагины, если пользователь уже открыл другую страницу.
    if (currentPage !== "plugins" || $("pluginsList") !== container) return;

    const serverPlugins = Array.isArray(result?.plugins) ? result.plugins : [];
    const serverById = new Map(serverPlugins.map(plugin => [plugin.id, plugin]));

    plugins = fallbackPlugins.map(fallback => {
      const serverPlugin = serverById.get(fallback.id);
      if (!serverPlugin) return fallback;

      return {
        ...fallback,
        name: serverPlugin.name || fallback.name,
        description: serverPlugin.description || fallback.description,
        status: serverPlugin.status || fallback.status,
        statusText: serverPlugin.status === "available"
          ? "Доступен"
          : (fallback.id === "web-search" ? "Требуется подключение" : fallback.statusText)
      };
    });

  } catch (error) {
    console.warn("Не удалось загрузить каталог плагинов, используются локальные сведения:", error);
    if (currentPage !== "plugins" || $("pluginsList") !== container) return;
  }

  if (currentPage !== "plugins" || $("pluginsList") !== container) return;

  container.innerHTML = "";

  plugins.forEach(plugin => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "plugin-card";
    button.dataset.pluginId = plugin.id;
    button.setAttribute("aria-label", `${plugin.name}. ${plugin.description}`);

    const statusClass = plugin.status === "available"
      ? "plugin-status--available"
      : "plugin-status--pending";

    button.innerHTML = `
      <span class="plugin-card__topline">
        <span class="plugin-card__icon" aria-hidden="true">${plugin.icon}</span>
        <span class="plugin-card__arrow" aria-hidden="true">↗</span>
      </span>
      <span class="plugin-card__title">${escapeHTML(plugin.name)}</span>
      <span class="plugin-card__description">${escapeHTML(plugin.description)}</span>
      <span class="plugin-card__meta">
        <span class="plugin-status ${statusClass}"><span class="plugin-status__dot"></span>${escapeHTML(plugin.statusText)}</span>
        <span class="plugin-card__open">Открыть</span>
      </span>
    `;

    button.addEventListener("click", () => {
      if (currentPage !== "plugins") return;
      plugin.action();
    });

    container.appendChild(button);
  });
}

/* =========================================
   АНАЛИЗ ДАННЫХ
   ========================================= */

function renderAnalysis() {
  const view = getPageView();
  if (!view) return;

  view.innerHTML = `
    <div class="page-content">
      <h2>Анализ данных</h2>
      <p>Загрузи документ, таблицу, PDF, текстовый файл или изображение и задай вопрос по его содержимому.</p>

      <div class="dashboard-card">
        <label for="analysisFile">Выбрать файл</label>
        <input
          type="file"
          id="analysisFile"
          accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.json,.md,.html,.xml,.log,.png,.jpg,.jpeg,.jfif,.webp,.gif"
        >

        <p id="analysisFileName">Файл не выбран.</p>

        <label for="analysisQuestion">Что нужно проанализировать?</label>
        <textarea
          id="analysisQuestion"
          rows="4"
          placeholder="Например: найди закономерности, посчитай итоги и сделай выводы."
        ></textarea>

        <button class="primary-button" id="runAnalysis">
          Проанализировать
        </button>

        <div id="analysisResult" class="analysis-result"></div>
      </div>
    </div>
  `;

  $("analysisFile")?.addEventListener("change", event => {
    selectedAnalysisFile = event.target.files?.[0] || null;

    $("analysisFileName").textContent = selectedAnalysisFile
      ? `Выбран файл: ${selectedAnalysisFile.name}`
      : "Файл не выбран.";
  });

  $("runAnalysis")?.addEventListener("click", runAnalysis);
}

async function runAnalysis() {
  if (!currentUser) return showAuth("login");

  const file = selectedAnalysisFile;
  const question = $("analysisQuestion")?.value.trim() ||
    "Проанализируй данные и сделай выводы.";

  const result = $("analysisResult");
  const button = $("runAnalysis");

  if (!file) {
    toast("Сначала выбери файл.");
    return;
  }

  const allowed = /\.(pdf|docx|xlsx|xls|csv|txt|json|md|html|xml|log|png|jpg|jpeg|jfif|webp|gif)$/i.test(file.name);

  if (!allowed) {
    toast("Формат файла не поддерживается.");
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    toast("Размер файла не должен превышать 12 МБ.");
    return;
  }

  button.disabled = true;
  button.textContent = "Анализирую...";
  result.textContent = "Pinsk анализирует файл...";

  try {
    const formData = new FormData();
    formData.append("file", file, file.name);
    formData.append("question", question);

    const data = await api("/api/analysis", {
      method: "POST",
      body: formData
    });

    const answer = String(data.answer || "Нет результата.");
    result.innerHTML = renderMarkdown(answer);
    const analysisTitle = `Анализ — ${String(file.name || "файл").replace(/[\\/:*?"<>|]/g, "_").slice(0, 90)}`;
    await saveLibraryFile({
      id: `analysis-${stableArtifactHash(String(currentUser?.id || currentUser?.email || "user") + file.name + question + answer)}`,
      title: analysisTitle,
      fileType: "analysis",
      mimeType: "text/markdown",
      content: `# ${analysisTitle}\n\n**Исходный файл:** ${file.name}\n\n**Запрос:** ${question}\n\n## Результат\n\n${answer}`,
      metadata: { source: "data-analysis", originalFileName: file.name, question }
    });
    toast("Результат анализа сохранён в Библиотеке.");

  } catch (error) {
    result.textContent = "Ошибка анализа: " + error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Проанализировать";
  }
}

/* =========================================
   ПРОЕКТЫ
   ========================================= */

function renderProjects() {
  const container = $("projectsList");
  if (!container) return;

  container.innerHTML = projects.length
    ? projects.map(project => `
      <div class="dashboard-card">
        <h3>${escapeHTML(project.name)}</h3>
        <p>${escapeHTML(project.description || "")}</p>
        <button class="secondary-button" data-delete-project="${escapeHTML(project.id)}">
          Удалить
        </button>
      </div>
    `).join("")
    : "<p>Пока нет проектов.</p>";

  container.querySelectorAll("[data-delete-project]").forEach(button => {
    button.addEventListener("click", () => {
      projects = projects.filter(item => item.id !== button.dataset.deleteProject);
      saveLocal();
      renderProjects();
    });
  });
}

function createProject() {
  showModal(`
    <h2>Новый проект</h2>
    <input id="projectName" placeholder="Название">
    <textarea id="projectDescription" placeholder="Описание"></textarea>
    <button class="primary-button" id="saveProject">Создать</button>
  `);

  $("saveProject").onclick = () => {
    const name = $("projectName").value.trim();
    const description = $("projectDescription").value.trim();

    if (!name) return toast("Введи название проекта.");

    projects.push({ id: makeId(), name, description });
    saveLocal();
    closeModal();
    renderProjects();
    toast("Проект создан.");
  };
}

/* =========================================
   БИБЛИОТЕКА
   ========================================= */

async function loadLibraryFromServer() {
  if (!currentUser) return;
  try {
    const data = await api("/api/library/files");
    const remote = Array.isArray(data.files) ? data.files.map(item => ({ ...item, serverBacked: true })) : [];
    const byId = new Map(remote.map(item => [String(item.id), item]));
    // Older manually-created local notes are migrated to Supabase automatically.
    const legacyLocal = library.filter(item => !item.serverBacked && !byId.has(String(item.id)));
    library = [...byId.values(), ...legacyLocal];
    if (currentPage === "library") renderLibrary();
    if (currentPage === "studio") renderStudioImageHistory();
    for (const item of legacyLocal) {
      await saveLibraryFile({ ...item, fileType: item.fileType || "txt", mimeType: item.mimeType || "text/plain" });
    }
  } catch (error) {
    console.warn("Не удалось загрузить Библиотеку с сервера:", error.message);
    renderLibrary();
  }
}

async function saveLibraryFile(file) {
  if (!currentUser || !file) return;
  const payload = {
    id: String(file.id || makeId()),
    title: String(file.title || "Новый файл").slice(0, 180),
    fileType: String(file.fileType || "text"),
    mimeType: String(file.mimeType || "text/plain"),
    content: String(file.content ?? ""),
    metadata: file.metadata && typeof file.metadata === "object" ? file.metadata : {}
  };
  const result = await api("/api/library/files", { method: "POST", body: JSON.stringify(payload) });
  const saved = { ...payload, id: result.id || payload.id, serverBacked: true, updatedAt: Date.now() };
  const index = library.findIndex(item => String(item.id) === saved.id);
  if (index >= 0) library[index] = saved;
  else library.unshift(saved);
  saveLocal();
  if (currentPage === "library") renderLibrary();
  if (currentPage === "studio") renderStudioImageHistory();
  return saved;
}

async function saveWebsiteFilesToLibrary(item) {
  if (!item?.id || !item?.files) return;
  const title = String(item.title || "Созданный сайт").trim();
  const bundle = {
    html: String(item.files.html || ""),
    css: String(item.files.css || ""),
    js: String(item.files.js || "")
  };
  return saveLibraryFile({
    id: `studio-${item.id}-bundle`,
    title: title,
    fileType: "website",
    mimeType: "application/vnd.pinsk.website+json",
    content: JSON.stringify(bundle),
    metadata: {
      source: "design-studio",
      siteId: String(item.id),
      siteTitle: title,
      bundle: true,
      fileCount: [bundle.html, bundle.css, bundle.js].filter(Boolean).length,
      prompt: String(item.prompt || "")
    }
  });
}

function openLibraryFile(fileId) {
  const item = library.find(entry => String(entry.id) === String(fileId));
  if (!item) return;
  if (item.metadata?.source === "design-studio" && item.metadata?.bundle) {
    return openLibraryWebsite(item.metadata.siteId);
  }
  if (String(item.mimeType || "").startsWith("image/") && String(item.content || "").startsWith("data:image/")) {
    showModal(`
      <h2>${escapeHTML(item.title || "Изображение")}</h2>
      <img src="${item.content}" alt="${escapeHTML(item.title || "Изображение")}" style="display:block;max-width:100%;max-height:65vh;object-fit:contain;margin:12px auto;border-radius:10px">
      <button class="primary-button" id="downloadOpenedLibraryFile" type="button">Скачать изображение</button>
    `);
    $("downloadOpenedLibraryFile")?.addEventListener("click", () => downloadLibraryFile(item));
    return;
  }
  showModal(`
    <h2>${escapeHTML(item.title || "Файл")}</h2>
    <textarea id="openedLibraryFileContent" style="width:100%;min-height:55vh;font:12px/1.55 Consolas,monospace;white-space:pre;resize:vertical">${escapeHTML(item.content || "")}</textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="primary-button" id="saveOpenedLibraryFile" type="button">Сохранить изменения</button>
      <button class="secondary-button" id="downloadOpenedLibraryFile" type="button">Скачать</button>
    </div>
  `);
  $("saveOpenedLibraryFile")?.addEventListener("click", async () => {
    const updated = { ...item, content: $("openedLibraryFileContent")?.value || "" };
    try {
      await saveLibraryFile(updated);
      closeModal();
      toast("Изменения файла сохранены.");
    } catch (error) { toast("Не удалось сохранить файл: " + error.message); }
  });
  $("downloadOpenedLibraryFile")?.addEventListener("click", () => downloadLibraryFile(item));
}

async function openLibraryWebsite(siteId) {
  try {
    const data = await api("/api/design/history");
    const item = (Array.isArray(data.projects) ? data.projects : []).find(entry => String(entry.id) === String(siteId));
    if (!item) throw new Error("Сохранённый сайт не найден в истории Студии.");
    const normalized = {
      id: String(item.id), title: String(item.title || "Сайт"), prompt: String(item.prompt || ""),
      files: { html: String(item.html || ""), css: String(item.css || ""), js: String(item.js || "") },
      createdAt: Number(item.createdAt) || Date.now()
    };
    studioHistory = [normalized, ...studioHistory.filter(entry => String(entry.id) !== normalized.id)];
    restoreStudioVersion(normalized.id);
    renderPage("studio");
  } catch (error) {
    toast("Не удалось открыть сайт: " + error.message);
  }
}

async function downloadLibraryFile(item) {
  let blob;
  if (String(item.content || "").startsWith("data:")) {
    blob = await fetch(item.content).then(response => response.blob());
  } else {
    blob = new Blob([String(item.content || "")], { type: item.mimeType || "text/plain;charset=utf-8" });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = String(item.title || "file.txt").replace(/[\\/:*?"<>|]/g, "_");
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function renderLibrary() {
  const container = $("libraryList");
  if (!container) return;
  const sorted = [...library].sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  const siteGroups = new Map();
  const entries = [];
  for (const item of sorted) {
    if (item.metadata?.source === "design-studio" && item.metadata?.siteId) {
      const siteId = String(item.metadata.siteId);
      if (!siteGroups.has(siteId)) siteGroups.set(siteId, []);
      siteGroups.get(siteId).push(item);
    } else entries.push({ kind: "file", item });
  }
  for (const [siteId, items] of siteGroups) {
    const bundle = items.find(item => item.metadata?.bundle) || items[0];
    let bundleData = {};
    try { bundleData = JSON.parse(bundle.content || "{}"); } catch {}
    const fileCount = [bundleData.html, bundleData.css, bundleData.js].filter(Boolean).length || items.length;
    entries.push({ kind: "site", siteId, items, bundle, fileCount, title: bundle.metadata?.siteTitle || bundle.title || "Созданный сайт", updatedAt: Math.max(...items.map(item => Number(item.updatedAt || item.createdAt || 0))) });
  }
  entries.sort((a, b) => Number(b.updatedAt || b.item?.updatedAt || b.item?.createdAt || 0) - Number(a.updatedAt || a.item?.updatedAt || a.item?.createdAt || 0));

  container.innerHTML = entries.length ? entries.map(entry => {
    if (entry.kind === "site") return `
      <div class="dashboard-card" data-library-site="${escapeHTML(entry.siteId)}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <h3 style="margin:0">${escapeHTML(entry.title)}</h3>
          <small style="color:var(--muted)">САЙТ · ${entry.fileCount} файла</small>
        </div>
        <p style="margin:7px 0 12px;color:var(--muted)">HTML · CSS · JavaScript в одном проекте</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="secondary-button" data-open-library-site="${escapeHTML(entry.siteId)}" type="button">Открыть сайт</button>
          <button class="secondary-button" data-download-library-site="${escapeHTML(entry.siteId)}" type="button">Скачать комплект</button>
          <button class="secondary-button" data-delete-library-site="${escapeHTML(entry.siteId)}" type="button">Удалить</button>
        </div>
      </div>`;
    const item = entry.item;
    return `
      <div class="dashboard-card" data-library-item="${escapeHTML(item.id)}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <h3 style="margin:0">${escapeHTML(item.title || "Файл без названия")}</h3>
          <small style="color:var(--muted)">${escapeHTML(String(item.fileType || "Текст").toUpperCase())}</small>
        </div>
        ${String(item.mimeType || "").startsWith("image/") && String(item.content || "").startsWith("data:image/")
          ? `<img src="${item.content}" alt="${escapeHTML(item.title)}" style="display:block;max-width:100%;max-height:180px;object-fit:contain;border-radius:10px;margin-top:10px">`
          : `<p style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:90px;overflow:hidden">${escapeHTML(String(item.content || "Нет содержимого").slice(0, 420))}</p>`}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="secondary-button" data-open-library-file="${escapeHTML(item.id)}" type="button">Открыть</button>
          <button class="secondary-button" data-download-library="${escapeHTML(item.id)}" type="button">Скачать</button>
          <button class="secondary-button" data-delete-library="${escapeHTML(item.id)}" type="button">Удалить</button>
        </div>
      </div>`;
  }).join("") : "<p>Библиотека пуста. Созданные сайты, изображения и результаты анализа будут появляться здесь автоматически.</p>";

  container.querySelectorAll("[data-open-library-site]").forEach(button => button.addEventListener("click", () => openLibraryWebsite(button.dataset.openLibrarySite)));
  container.querySelectorAll("[data-download-library-site]").forEach(button => button.addEventListener("click", () => {
    const items = siteGroups.get(button.dataset.downloadLibrarySite) || [];
    const bundleItem = items.find(item => item.metadata?.bundle);
    let bundle = {};
    if (bundleItem) { try { bundle = JSON.parse(bundleItem.content || "{}"); } catch {} }
    else for (const item of items) {
      const ext = String(item.fileType || "").toLowerCase();
      if (["html", "css", "js"].includes(ext)) bundle[ext] = item.content || "";
    }
    downloadLibraryFile({ title: `${items[0]?.metadata?.siteTitle || "pinsk-site"}.pinsk-site.json`, mimeType: "application/json", content: JSON.stringify(bundle, null, 2) });
  }));
  container.querySelectorAll("[data-delete-library-site]").forEach(button => button.addEventListener("click", async () => {
    const items = siteGroups.get(button.dataset.deleteLibrarySite) || [];
    try {
      await Promise.all(items.filter(item => item.serverBacked).map(item => api(`/api/library/files/${encodeURIComponent(item.id)}`, { method: "DELETE" })));
      const ids = new Set(items.map(item => String(item.id)));
      library = library.filter(item => !ids.has(String(item.id)));
      saveLocal(); renderLibrary();
    } catch (error) { toast("Не удалось удалить сайт: " + error.message); }
  }));
  container.querySelectorAll("[data-open-library-file]").forEach(button => button.addEventListener("click", () => openLibraryFile(button.dataset.openLibraryFile)));
  container.querySelectorAll("[data-download-library]").forEach(button => button.addEventListener("click", () => {
    const item = library.find(entry => String(entry.id) === button.dataset.downloadLibrary);
    if (item) downloadLibraryFile(item);
  }));
  container.querySelectorAll("[data-delete-library]").forEach(button => button.addEventListener("click", async () => {
    const id = button.dataset.deleteLibrary;
    try {
      if (library.some(item => String(item.id) === id && item.serverBacked)) await api(`/api/library/files/${encodeURIComponent(id)}`, { method: "DELETE" });
      library = library.filter(item => String(item.id) !== id); saveLocal(); renderLibrary();
    } catch (error) { toast("Не удалось удалить файл: " + error.message); }
  }));
}

function addLibraryItem() {
  showModal(`
    <h2>Добавить материал</h2>
    <input id="libraryTitle" placeholder="Название">
    <textarea id="libraryContent" placeholder="Текст"></textarea>
    <button class="primary-button" id="saveLibrary">Сохранить</button>
  `);

  $("saveLibrary").onclick = () => {
    const title = $("libraryTitle").value.trim();
    const content = $("libraryContent").value.trim();

    if (!title || !content) return toast("Заполни оба поля.");

    const item = { id: makeId(), title, content, fileType: "txt", mimeType: "text/plain", serverBacked: false };
    library.push(item);
    saveLibraryFile(item).catch(error => console.warn("Не удалось сохранить материал в Supabase:", error.message));
    saveLocal();
    closeModal();
    renderLibrary();
    toast("Материал сохранён.");
  };
}

/* =========================================
   АДМИН-ПАНЕЛЬ
   ========================================= */

function addAdminNavigation() {
  if (!isAdmin()) return;
  if (document.querySelector('[data-page="admin"]')) return;

  const nav = document.querySelector("#sidebar .navigation") ||
    document.querySelector(".navigation");

  if (!nav) {
    console.warn("Pinsk: не найдена навигация.");
    return;
  }

  const button = document.createElement("button");
  button.type = "button";
  button.dataset.page = "admin";
  button.className = "nav-item";
  button.textContent = "⚙ Админ-панель";

  button.addEventListener("click", () => renderPage("admin"));
  nav.appendChild(button);
}

function removeAdminNavigation() {
  document.querySelector('[data-page="admin"]')?.remove();
}

async function renderAdmin() {
  const view = getPageView();
  if (!view) return;

  if (!isAdmin()) {
    view.innerHTML = `
      <div class="page-content">
        <h2>Доступ запрещён</h2>
        <p>Этот раздел доступен только владельцу Pinsk AI.</p>
      </div>
    `;
    return;
  }

  view.innerHTML = `
    <div class="page-content admin-page">
      <h2>Админ-панель Pinsk</h2>
      <div class="dashboard-grid" id="adminStats">Загрузка...</div>
      <h3>Пользователи</h3>
      <input id="adminSearch" placeholder="Поиск пользователей">
      <button class="secondary-button" id="adminRefresh">Обновить</button>
      <div id="adminUsersList">Загрузка...</div>
      <h3>История входов и безопасность</h3>
      <p>IP, примерное местоположение и время входа. Данные видны только владельцу.</p>
      <div id="adminSecurityLogins">Загрузка...</div>
    </div>
  `;

  $("adminSearch")?.addEventListener("input", () => {
    clearTimeout(renderAdmin.timer);
    renderAdmin.timer = setTimeout(loadAdminUsers, 300);
  });

  $("adminRefresh")?.addEventListener("click", async () => {
    await loadAdminStats();
    await loadAdminUsers();
    await loadAdminSecurityLogins();
  });

  await loadAdminStats();
  await loadAdminUsers();
  await loadAdminSecurityLogins();
}

async function loadAdminStats() {
  try {
    const stats = await api("/api/admin/stats");
    const container = $("adminStats");
    if (!container) return;

    container.innerHTML = `
      <div class="dashboard-card"><h3>Пользователи</h3><h2>${Number(stats.total || 0)}</h2></div>
      <div class="dashboard-card"><h3>FREE</h3><h2>${Number(stats.free || 0)}</h2></div>
      <div class="dashboard-card"><h3>PRO</h3><h2>${Number(stats.pro || 0)}</h2></div>
      <div class="dashboard-card"><h3>OWNER</h3><h2>${Number(stats.owners || 0)}</h2></div>
      <div class="dashboard-card"><h3>Заблокировано</h3><h2>${Number(stats.blocked || 0)}</h2></div>
    `;
  } catch (error) {
    if ($("adminStats")) $("adminStats").textContent = error.message;
  }
}

async function loadAdminUsers() {
  const container = $("adminUsersList");
  if (!container) return;

  try {
    const search = $("adminSearch")?.value || "";

    const result = await api(
      "/api/admin/users?search=" + encodeURIComponent(search)
    );

    const users = Array.isArray(result) ? result : result.users || [];

    if (!users.length) {
      container.innerHTML = "<p>Пользователи не найдены.</p>";
      return;
    }

    container.innerHTML = users.map(user => `
      <div class="dashboard-card">
        <h3>${escapeHTML(user.name)}</h3>
        <p>${escapeHTML(user.email)}</p>
        <p>Тариф: ${escapeHTML(user.role)}</p>
        <p>Статус: ${user.is_blocked ? "Заблокирован" : "Активен"}</p>
      </div>
    `).join("");

  } catch (error) {
    container.textContent = error.message;
  }
}

async function loadAdminSecurityLogins() {
  const container = $("adminSecurityLogins");
  if (!container) return;
  try {
    const entries = await api("/api/admin/security-logins");
    if (!Array.isArray(entries) || !entries.length) {
      container.innerHTML = "<p>Пока нет записей о входах.</p>";
      return;
    }
    container.innerHTML = entries.map(entry => {
      const location = [entry.city, entry.country].filter(Boolean).map(escapeHTML).join(", ");
      const date = entry.created_at ? new Date(entry.created_at).toLocaleString() : "—";
      return `
        <div class="dashboard-card">
          <h3>${escapeHTML(entry.name || "Пользователь")}</h3>
          <p>${escapeHTML(entry.email || "")}</p>
          <p><strong>IP:</strong> ${escapeHTML(entry.ip_address || "—")}</p>
          <p><strong>Местоположение:</strong> ${location || "Не определено"}</p>
          <p><strong>Способ входа:</strong> ${escapeHTML(entry.login_method || "—")}</p>
          <p><strong>Дата:</strong> ${escapeHTML(date)}</p>
        </div>
      `;
    }).join("");
  } catch (error) {
    container.textContent = error.message;
  }
}

/* =========================================
   ГОЛОС
   ========================================= */

function setVoiceStatus(message, state = "idle") {
  const status = $("voiceStatus");
  if (status) status.textContent = message;
  const orb = $("voiceOrb");
  if (orb) orb.className = "voice-orb" + (state === "listening" ? " is-listening" : state === "speaking" ? " is-speaking" : state === "thinking" ? " is-thinking" : "");
  const indicator = $("voiceLiveIndicator");
  if (indicator) {
    indicator.className = "voice-live-indicator" + (state === "listening" || state === "speaking" ? " is-live" : "");
    const label = state === "listening" ? " Слушает" : state === "speaking" ? " Говорит" : state === "thinking" ? " Думает" : state === "error" ? " Ошибка" : " Не подключён";
    indicator.innerHTML = `<span></span>${label}`;
  }
  const start = $("voiceStart");
  const stop = $("voiceStop");
  if (start) start.disabled = voiceActive;
  if (stop) stop.disabled = !voiceActive;
}

function getSelectedSpeechVoice(lang) {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const prefix = String(lang || "ru-RU").toLowerCase();
  const matching = voices.filter(voice => (voice.lang || "").toLowerCase() === prefix);
  const regional = matching.length ? matching : voices.filter(voice =>
    (voice.lang || "").toLowerCase().startsWith(prefix.slice(0, 2))
  );
  // Never silently use a Russian/English system voice for another language.
  // If Windows/Chrome has no matching voice, leave voice unset; utterance.lang
  // below lets the browser choose a compatible engine for the selected locale.
  const pool = regional;
  const patterns = {
    female: /female|woman|жен|milena|алена|яна|ирина|svetlana|katya|anna/i,
    male: /male|man|муж|dmitri|дмит|александр|alex|pavel|paul|george/i,
    young: /natural|neural|premium|online|google|microsoft/i
  };
  if (selectedVoicePreset !== "default") {
    const found = pool.find(voice => patterns[selectedVoicePreset]?.test(voice.name));
    if (found) return found;
  }
  return pool.find(voice => voice.default) || pool[0] || null;
}

function normalizeVoiceText(value) {
  return String(value || "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function stopVoiceBargeInRecognition() {
  const instance = voiceBargeInRecognition;
  voiceBargeInRecognition = null;
  if (instance) {
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    try { instance.abort(); } catch (_) { try { instance.stop(); } catch (_) {} }
  }
}

function startVoiceBargeInRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!voiceActive || !SpeechRecognition || voiceBargeInRecognition) return;
  try {
    const instance = new SpeechRecognition();
    voiceBargeInRecognition = instance;
    instance.lang = voiceLanguage;
    instance.continuous = false;
    instance.interimResults = false;
    instance.maxAlternatives = 1;
    instance.onresult = event => {
      const transcript = String(event.results?.[0]?.[0]?.transcript || "").trim();
      if (!transcript) return;
      const said = normalizeVoiceText(transcript);
      const speaking = normalizeVoiceText(currentSpeechText);
      // Ignore recognition of the assistant's own loudspeaker output where it matches the text being spoken.
      if (said.length > 3 && speaking && (speaking.includes(said) || said.includes(speaking.slice(0, Math.min(24, speaking.length))))) return;
      voicePendingUtterance = transcript;
      setVoiceStatus("Ты меня перебил. Слушаю тебя...", "listening");
      stopVoiceBargeInRecognition();
      if (voicePlaybackResolve) voicePlaybackResolve();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
    instance.onerror = () => { if (voiceBargeInRecognition === instance) voiceBargeInRecognition = null; };
    instance.onend = () => { if (voiceBargeInRecognition === instance) voiceBargeInRecognition = null; };
    instance.start();
  } catch (error) {
    voiceBargeInRecognition = null;
    console.warn("Voice barge-in unavailable:", error);
  }
}

function speakAnswer(text) {
  return new Promise(async (resolve, reject) => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      reject(new Error("В этом браузере нет встроенной озвучки. Открой Pinsk в Chrome или Edge."));
      return;
    }

    const cleanText = cleanMath(String(text || ""))
      .replace(/```[\s\S]*?```/g, " Блок кода. ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[#*_`~$]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 7000);

    if (!cleanText) { resolve(); return; }

    const synth = window.speechSynthesis;
    synth.cancel();
    // Split long answers into short utterances; this avoids common Chromium TTS stalls.
    const chunks = [];
    let rest = cleanText;
    while (rest.length > 2200) {
      let cut = rest.lastIndexOf(". ", 2200);
      if (cut < 900) cut = rest.lastIndexOf(" ", 2200);
      if (cut < 1) cut = 2200;
      chunks.push(rest.slice(0, cut + (rest[cut] === "." ? 1 : 0)).trim());
      rest = rest.slice(cut + (rest[cut] === "." ? 1 : 0)).trim();
    }
    if (rest) chunks.push(rest);

    let finished = false;
    const finishAll = error => {
      if (finished) return;
      finished = true;
      voicePlaybackResolve = null;
      currentSpeechText = "";
      stopVoiceBargeInRecognition();
      if (error) reject(error); else resolve();
    };
    voicePlaybackResolve = () => {
      synth.cancel();
      finishAll();
    };

    try {
      // Voices may load asynchronously in Chrome; allow the browser a short moment.
      let voices = synth.getVoices();
      if (!voices.length) {
        await new Promise(done => {
          let settled = false;
          const finish = () => { if (settled) return; settled = true; done(); };
          synth.addEventListener?.("voiceschanged", finish, { once: true });
          window.setTimeout(finish, 1200);
        });
      }
      const lang = voiceLanguage;
      const voice = getSelectedSpeechVoice(lang);

      for (const chunk of chunks) {
        if (finished) return;
        await new Promise((done, fail) => {
          const utterance = new SpeechSynthesisUtterance(chunk);
          let settled = false;
          const timer = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            synth.cancel();
            fail(new Error("Браузер не завершил озвучивание. Попробуй ещё раз или выбери другой голос в настройках системы."));
          }, Math.max(30000, chunk.length * 90));
          const settle = error => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            if (error) fail(error); else done();
          };
          utterance.lang = lang;
          if (voice) utterance.voice = voice;
          utterance.rate = selectedVoicePreset === "young" ? 1.02 : 1;
          utterance.pitch = selectedVoicePreset === "female" ? 1.12 : selectedVoicePreset === "young" ? 1.04 : 0.94;
          utterance.onstart = () => {
            currentSpeechText = cleanText;
            setVoiceStatus("Говорю тебе... Можешь перебить меня голосом.", "speaking");
            startVoiceBargeInRecognition();
          };
          utterance.onend = () => settle();
          utterance.onerror = event => {
            if (event.error === "canceled" || event.error === "interrupted") settle();
            else settle(new Error("Браузер не смог озвучить ответ: " + (event.error || "неизвестная ошибка")));
          };
          synth.speak(utterance);
        });
      }
      finishAll();
    } catch (error) {
      finishAll(error);
    }
  });
}

function updateInlineVoiceButton(recording) {
  const button = $("voiceButton");
  if (!button) return;
  button.classList.toggle("recording", recording);
  button.textContent = recording ? "■" : "🎙";
  button.title = recording ? "Остановить диктовку" : "Начать голосовой ввод";
  button.setAttribute("aria-label", button.title);
}

function startInlineVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    toast("Распознавание речи не поддерживается. Открой Pinsk в Chrome или Edge.");
    return;
  }
  if (!currentUser) return showAuth("login");
  if (recognition || inlineVoiceActive) return;
  try {
    const instance = new SpeechRecognition();
    recognition = instance;
    inlineVoiceActive = true;
    inlineVoiceFinalTranscript = "";
    instance.lang = language;
    instance.continuous = true;
    instance.interimResults = true;
    updateInlineVoiceButton(true);

    instance.onstart = () => updateInlineVoiceButton(true);
    instance.onresult = event => {
      let interimTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript || "";
        if (event.results[i].isFinal) inlineVoiceFinalTranscript += transcript;
        else interimTranscript += transcript;
      }
      const prompt = $("prompt");
      if (prompt) {
        prompt.value = (inlineVoiceFinalTranscript + interimTranscript).trimStart();
        prompt.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    instance.onerror = event => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        toast("Разреши доступ к микрофону в браузере.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        toast("Не удалось распознать речь.");
      }
    };
    instance.onend = () => {
      if (recognition === instance) recognition = null;
      inlineVoiceActive = false;
      updateInlineVoiceButton(false);
    };
    instance.start();
  } catch (error) {
    recognition = null;
    inlineVoiceActive = false;
    updateInlineVoiceButton(false);
    console.error("Inline voice:", error);
    toast("Не удалось запустить микрофон.");
  }
}

function stopInlineVoice() {
  inlineVoiceActive = false;
  const instance = recognition;
  if (instance) {
    recognition = null;
    try { instance.stop(); } catch (_) {}
  }
  updateInlineVoiceButton(false);
}

function startVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!voiceActive || voiceBusy || recognition || voiceRecognitionStarting || !SpeechRecognition) return;
  try {
    voiceRecognitionStarting = true;
    const instance = new SpeechRecognition();
    recognition = instance;
    instance.lang = voiceLanguage;
    instance.continuous = false;
    instance.interimResults = true;
    let finalTranscript = "";
    instance.onstart = () => {
      voiceRecognitionStarting = false;
      setVoiceStatus("Слушаю тебя...", "listening");
    };
    instance.onresult = event => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += transcript;
        else interim += transcript;
      }
      if (interim) setVoiceStatus("Слышу: " + interim, "listening");
      if (finalTranscript.trim()) {
        const spoken = finalTranscript.trim();
        voiceBusy = true;
        try { instance.stop(); } catch (_) {}
        sendMessage(spoken, { speak: true, voiceSession: true });
      }
    };
    instance.onerror = event => {
      console.error("Voice recognition:", event.error);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        voiceActive = false;
        setVoiceStatus("Разреши доступ к микрофону в настройках браузера.", "error");
        toast("Разреши доступ к микрофону в браузере.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setVoiceStatus("Не удалось распознать речь. Попробуй ещё раз.", "error");
      }
    };
    instance.onend = () => {
      if (recognition === instance) recognition = null;
      voiceRecognitionStarting = false;
      if (voiceActive && !voiceBusy) startVoiceRecognition();
    };
    instance.start();
  } catch (error) {
    recognition = null;
    voiceRecognitionStarting = false;
    console.error("Voice start:", error);
    setVoiceStatus("Не удалось запустить микрофон. Проверь разрешения браузера.", "error");
  }
}

function startVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    toast("Распознавание речи не поддерживается. Открой Pinsk в Chrome или Edge.");
    setVoiceStatus("Этот браузер не поддерживает распознавание речи. Попробуй Chrome или Edge.", "error");
    return;
  }
  if (!currentUser) return showAuth("login");
  if (voiceActive) return;
  voiceActive = true;
  voiceBusy = false;
  setVoiceStatus("Подключаю микрофон...", "thinking");
  startVoiceRecognition();
}

function stopVoice() {
  voiceActive = false;
  voiceBusy = false;
  voiceRecognitionStarting = false;
  if (recognition) {
    const activeRecognition = recognition;
    recognition = null;
    try {
      activeRecognition.onresult = null;
      activeRecognition.onerror = null;
      activeRecognition.onstart = null;
      activeRecognition.onend = null;
      activeRecognition.stop();
    } catch (error) {
      console.warn(error);
    }
  }
  voicePendingUtterance = "";
  stopVoiceBargeInRecognition();
  if (voicePlaybackResolve) voicePlaybackResolve();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  setVoiceStatus("Разговор остановлен. Нажми «Начать разговор», чтобы продолжить.", "idle");
}

function installVoiceButton() {
  const form = $("chatForm");
  const prompt = $("prompt");

  if (!form || !prompt || $("voiceButton")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.id = "voiceButton";
  button.className = "voice-inline-button";
  button.title = "Голосовой режим";
  button.setAttribute("aria-label", "Голосовой режим");
  button.textContent = "🎙 Голосовой режим";

  button.addEventListener("click", () => {
    if (inlineVoiceActive) stopInlineVoice();
    else startInlineVoice();
  });

  const sendButton = $("sendButton");

  if (sendButton && sendButton.parentElement === form) {
    form.insertBefore(button, sendButton);
  } else {
    form.appendChild(button);
  }
}

/* =========================================
   НАСТРОЙКИ
   ========================================= */

function showSettings() {
  showModal(`
    <h2>Настройки Pinsk</h2>

    <label>Язык ответов Pinsk</label>
    <select id="languageSelect">
      ${APP_LANGUAGE_CODES.map(code => `<option value="${code}" ${language === code ? "selected" : ""}>${APP_LANGUAGES[code]}</option>`).join("")}
    </select>
    <p class="settings-hint">Выбранный язык применяется к элементам интерфейса и ответам Pinsk. Перевод интерфейса работает локально и не зависит от Gemini.</p>

    <label>
      <input type="checkbox" id="reasoningToggle"
        ${localStorage.getItem(STORAGE.reasoning) === "true" ? "checked" : ""}>
      Глубокое рассуждение
    </label>

    <button class="primary-button" id="saveSettings">Сохранить</button>
  `);

  $("saveSettings").onclick = () => {
    language = $("languageSelect").value;
    localStorage.setItem(STORAGE.language, language);
    voiceLanguage = language;
    localStorage.setItem("pinsk_voice_language", voiceLanguage);

    localStorage.setItem(
      STORAGE.reasoning,
      String($("reasoningToggle").checked)
    );

    closeModal();
    translateUI();
    toast("Настройки сохранены.");
  };
}

/* =========================================
   СОБЫТИЯ
   ========================================= */

function initEvents() {
  $("chatForm")?.addEventListener("submit", event => {
    event.preventDefault();
    sendMessage($("prompt")?.value || "");
  });

  $("prompt")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("chatForm")?.requestSubmit();
    }
  });

  $("newChat")?.addEventListener("click", newChat);
  $("profileButton")?.addEventListener("click", showProfile);
  $("upgradeButton")?.addEventListener("click", () => renderPage("plans"));
  $("topUpgrade")?.addEventListener("click", () => renderPage("plans"));
  $("settingsButton")?.addEventListener("click", showSettings);
  $("modalClose")?.addEventListener("click", closeModal);

  $("modalBackdrop")?.addEventListener("click", event => {
    if (event.target === $("modalBackdrop")) closeModal();
  });

  document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => renderPage(button.dataset.page));
  });

  $("welcome")?.addEventListener("click", event => {
    const item = event.target.closest("[data-prompt]");
    if (item) sendMessage(item.dataset.prompt);
  });

  $("reasoningButton")?.addEventListener("click", () => {
    const enabled = localStorage.getItem(STORAGE.reasoning) !== "true";

    localStorage.setItem(STORAGE.reasoning, String(enabled));
    $("reasoningButton")?.classList.toggle("active", enabled);

    toast(enabled
      ? "Глубокое мышление включено."
      : "Глубокое мышление выключено."
    );
  });

  $("attachButton")?.addEventListener("click", () => {
    $("fileInput")?.click();
  });

  $("fileInput")?.addEventListener("change", event => {
    addSelectedFiles(event.target.files);
  });

  // Вставка скриншотов и изображений из буфера обмена через Ctrl+V.
  document.addEventListener("paste", event => {
    if (currentPage !== "chat") return;
    const prompt = $("prompt");
    if (!prompt || document.activeElement !== prompt) return;
    const items = Array.from(event.clipboardData?.items || []);
    const pastedImages = items
      .filter(item => item.kind === "file" && item.type.startsWith("image/") &&
        ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(item.type.toLowerCase()))
      .map((item, index) => {
        const blob = item.getAsFile();
        if (!blob) return null;
        const extension = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
        return new File([blob], "clipboard-" + Date.now() + "-" + index + "." + extension, {
          type: blob.type || "image/png",
          lastModified: Date.now()
        });
      })
      .filter(Boolean);
    if (!pastedImages.length) return;
    event.preventDefault();
    addSelectedFiles(pastedImages);
    toast(pastedImages.length === 1
      ? "Скриншот добавлен. Можешь отправить его в Pinsk."
      : "Изображения добавлены. Можешь отправить их в Pinsk.");
  });

  $("mobileMenu")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("open");
  });

  // На телефонах надёжно обрабатываем выбор раздела из открытой боковой панели.
  $("sidebar")?.addEventListener("click", event => {
    if (window.innerWidth > 760) return;
    const item = event.target.closest(".nav-item[data-page]");
    if (item) {
      event.preventDefault();
      event.stopImmediatePropagation();
      renderPage(item.dataset.page);
      $("sidebar")?.classList.remove("open");
      return;
    }
    if (event.target.closest("#newChat, #profileButton, .nav-item[href]")) {
      $("sidebar")?.classList.remove("open");
    }
  }, true);
}

/* =========================================
   СТИЛИ
   ========================================= */

function installPinskUiFixes() {
  if ($("pinskUiFixes")) return;

  const style = document.createElement("style");
  style.id = "pinskUiFixes";

  style.textContent = `
    /* Экран Drag & Drop — скрыт до перетаскивания */
    #pinskDropOverlay {
      display: none !important;
      position: fixed;
      inset: 0;
      z-index: 99999;
      align-items: center;
      justify-content: center;
      background: rgba(12, 10, 22, .82);
      backdrop-filter: blur(7px);
      pointer-events: none;
    }

    #pinskDropOverlay.active {
      display: flex !important;
    }

    .pinsk-drop-content {
      width: min(500px, calc(100% - 40px));
      padding: 45px 25px;
      text-align: center;
      border: 2px dashed #9b88ff;
      border-radius: 22px;
      background: #211d32;
      box-shadow: 0 0 50px #8b78ff35;
    }

    .pinsk-drop-icon {
      font-size: 58px;
      margin-bottom: 15px;
    }

    .pinsk-drop-content h2 {
      margin: 0 0 12px;
      color: #fff;
      font-size: 23px;
    }

    .pinsk-drop-content p {
      margin: 0;
      color: #c2badb;
      font-size: 14px;
    }

    .auth-box label,
    .profile-modal label {
      display: block;
      margin: 14px 0 7px;
      color: #d8d5e8;
      font-weight: 600;
    }

    .auth-box input,
    .profile-modal input,
    .modal input:not([type="checkbox"]),
    .modal select,
    .modal textarea {
      display: block;
      width: 100%;
      min-height: 42px;
      margin: 7px 0 13px;
      padding: 11px 13px;
      color: #f2f2f5;
      background: #111116;
      border: 1px solid #3b3949;
      border-radius: 9px;
      outline: none;
    }

    .auth-box input:focus,
    .modal input:focus,
    .modal select:focus,
    .modal textarea:focus {
      border-color: #8b78ff;
      box-shadow: 0 0 0 2px #8b78ff26;
    }

    .primary-button,
    .secondary-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 40px;
      padding: 10px 15px;
      border-radius: 9px;
      font: inherit;
      font-weight: 650;
      cursor: pointer;
      transition: background .2s, border-color .2s, transform .2s;
    }

    .primary-button {
      color: #fff !important;
      background: #7865e8 !important;
      border: 1px solid #8b78ff !important;
    }

    .primary-button:hover {
      background: #8b78ff !important;
    }

    .secondary-button {
      color: #e8e4ff !important;
      background: #292638 !important;
      border: 1px solid #514875 !important;
    }

    .secondary-button:hover {
      background: #39324f !important;
      border-color: #8b78ff !important;
    }

    .primary-button:disabled,
    .secondary-button:disabled {
      opacity: .6;
      cursor: not-allowed;
    }

    .auth-box .primary-button {
      width: 100%;
      margin-top: 8px;
    }

    .auth-switch a {
      color: #b5a8ff;
    }

    .error-text {
      color: #ff8b9b !important;
    }

    .modal-backdrop.active {
      display: flex;
    }

    .message-text p {
      margin: 0 0 10px;
    }

    .message-text p:last-child {
      margin-bottom: 0;
    }

    .message-text pre {
      overflow-x: auto;
      padding: 12px;
      border-radius: 9px;
      background: #111116;
    }

    .message-text code {
      overflow-wrap: anywhere;
    }

    .message-text ul,
    .message-text ol {
      padding-left: 22px;
      margin: 8px 0;
    }

    .message-text h1,
    .message-text h2,
    .message-text h3 {
      margin: 12px 0 8px;
    }

    .message-text hr {
      border: 0;
      border-top: 1px solid #393644;
      margin: 12px 0;
    }

    .owner-badge {
      color: #f0d28b;
    }

    .voice-inline-button {
      width: 42px;
      height: 42px;
      flex: 0 0 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid #514875;
      border-radius: 12px;
      color: #e8e4ff;
      background: #292638;
      font-size: 19px;
      cursor: pointer;
      margin: 0 6px;
    }

    .voice-inline-button:hover {
      background: #39324f;
      border-color: #8b78ff;
    }

    .voice-inline-button.recording {
      background: #713b55;
      border-color: #ff759d;
      animation: pinskPulse 1.2s infinite;
    }

    @keyframes pinskPulse {
      50% { box-shadow: 0 0 0 5px #ff759d33; }
    }

    /* Кнопка прокрутки к последнему сообщению — стиль Pinsk AI */
    .pinsk-scroll-bottom {
      position: fixed;
      z-index: 1200;
      left: 50%;
      right: auto;
      bottom: 124px;
      width: 40px;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: 1px solid #514875;
      border-radius: 50%;
      color: #f4f0ff;
      background: rgba(38, 34, 55, .96);
      box-shadow: 0 6px 22px #00000055;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translate(-50%, 8px);
      transition: opacity .18s ease, transform .18s ease, visibility .18s ease, background .18s ease;
      backdrop-filter: blur(10px);
    }

    .pinsk-scroll-bottom.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translate(-50%, 0);
    }

    .pinsk-scroll-bottom:hover {
      background: #39324f;
      border-color: #8b78ff;
    }

    .pinsk-scroll-bottom svg {
      width: 21px;
      height: 21px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .pinsk-scroll-bottom:focus-visible {
      outline: 3px solid #a99aff;
      outline-offset: 3px;
    }

    .analysis-result {
      margin-top: 18px;
      line-height: 1.65;
      overflow-wrap: anywhere;
    }

    .analysis-result pre {
      overflow-x: auto;
      padding: 12px;
      background: #111116;
      border-radius: 9px;
    }

    .plugin-status {
      color: #b5a8ff;
      font-size: 13px;
    }

    /* Карточки плагинов */
    .plugins-page {
      max-width: 1120px;
    }

    .plugins-heading {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 18px;
      margin-bottom: 24px;
    }

    .plugins-heading h2 {
      margin: 0 0 8px;
    }

    .plugins-heading p {
      margin: 0;
      color: #aaa5b8;
      line-height: 1.55;
    }

    .plugins-heading__label {
      flex: 0 0 auto;
      padding: 7px 10px;
      border: 1px solid #514875;
      border-radius: 999px;
      color: #c9bfff;
      background: #292638;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: .09em;
    }

    .plugin-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 245px), 1fr));
      gap: 16px;
    }

    .plugin-card {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      min-width: 0;
      min-height: 225px;
      padding: 19px;
      border: 1px solid #393447;
      border-radius: 17px;
      color: #f2efff;
      background: linear-gradient(145deg, #242130, #191722);
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease, background .18s ease;
    }

    .plugin-card:hover {
      transform: translateY(-3px);
      border-color: #8170dc;
      background: linear-gradient(145deg, #2b263d, #1d1a29);
      box-shadow: 0 12px 30px #08061055;
    }

    .plugin-card:focus-visible {
      outline: 3px solid #a99aff;
      outline-offset: 3px;
    }

    .plugin-card__topline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
    }

    .plugin-card__icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 49px;
      height: 49px;
      border: 1px solid #514875;
      border-radius: 14px;
      background: #302a45;
      font-size: 25px;
    }

    .plugin-card__arrow {
      color: #9588c5;
      font-size: 21px;
      transition: transform .18s ease;
    }

    .plugin-card:hover .plugin-card__arrow {
      transform: translate(2px, -2px);
    }

    .plugin-card__title {
      display: block;
      margin-bottom: 8px;
      color: #fff;
      font-size: 16px;
      font-weight: 750;
    }

    .plugin-card__description {
      display: block;
      flex: 1;
      color: #aaa5b8;
      font-size: 13px;
      line-height: 1.55;
    }

    .plugin-card__meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 20px;
      padding-top: 13px;
      border-top: 1px solid #393447;
    }

    .plugin-status {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      color: #b5a8ff;
      font-size: 11px;
      font-weight: 650;
    }

    .plugin-status__dot {
      width: 7px;
      height: 7px;
      flex: 0 0 7px;
      border-radius: 50%;
      background: #d9a85b;
    }

    .plugin-status--available {
      color: #8eddb1;
    }

    .plugin-status--available .plugin-status__dot {
      background: #62cf91;
      box-shadow: 0 0 9px #62cf9166;
    }

    .plugin-status--pending {
      color: #e5bd79;
    }

    .plugin-card__open {
      color: #c5baff;
      font-size: 12px;
      font-weight: 700;
    }

    .plugin-loading {
      grid-column: 1 / -1;
      padding: 22px;
      border: 1px solid #393447;
      border-radius: 14px;
      color: #aaa5b8;
      background: #1d1a27;
    }

    .plugin-modal {
      max-width: 520px;
    }

    .plugin-modal__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 54px;
      height: 54px;
      margin-bottom: 14px;
      border: 1px solid #514875;
      border-radius: 16px;
      background: #302a45;
      font-size: 27px;
    }

    .plugin-modal h2 {
      margin: 0 0 9px;
    }

    .plugin-modal__lead {
      color: #c7c1d7;
      line-height: 1.55;
    }

    .plugin-notice {
      margin: 17px 0;
      padding: 15px;
      border: 1px solid #514875;
      border-radius: 12px;
      background: #242033;
      color: #e9e4f7;
      line-height: 1.55;
    }

    .plugin-notice p {
      margin: 9px 0 0;
      color: #b9b2ca;
      font-size: 13px;
    }

    .plugin-modal__muted {
      color: #9690a4;
      font-size: 12px;
      line-height: 1.5;
    }

    .plugin-modal__actions {
      display: grid;
      gap: 10px;
      margin-top: 18px;
    }

    /* Интерфейс интернет-поиска */
    .web-search-modal {
      width: min(680px, 100%);
      max-width: 680px;
    }

    .web-search-form {
      margin-top: 18px;
    }

    .web-search-form label {
      display: block;
      margin-bottom: 8px;
      color: #d8d5e8;
      font-size: 13px;
      font-weight: 650;
    }

    .web-search-input-row {
      display: flex;
      align-items: stretch;
      gap: 9px;
    }

    .web-search-input-row input {
      flex: 1;
      min-width: 0;
      margin: 0 !important;
    }

    .web-search-input-row button {
      flex: 0 0 auto;
      min-width: 88px;
    }

    .web-search-status {
      margin-top: 13px;
      color: #bdb5d1;
      font-size: 13px;
      line-height: 1.5;
    }

    .web-search-answer {
      margin-top: 16px;
      padding: 14px;
      border: 1px solid #514875;
      border-radius: 12px;
      background: #242033;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .web-search-answer:empty,
    .web-search-results:empty {
      display: none;
    }

    .web-search-answer h3,
    .web-search-results h3 {
      margin: 0 0 9px;
      color: #f2efff;
      font-size: 15px;
    }

    .web-search-answer__text p {
      margin: 0 0 9px;
    }

    .web-search-answer__text p:last-child {
      margin-bottom: 0;
    }

    .web-search-results {
      margin-top: 17px;
    }

    .web-search-result {
      margin-top: 9px;
      padding: 13px;
      border: 1px solid #393447;
      border-radius: 11px;
      background: #1d1a27;
    }

    .web-search-result__title {
      color: #c8bdff;
      font-weight: 700;
      line-height: 1.45;
      text-decoration: none;
      overflow-wrap: anywhere;
    }

    .web-search-result__title:hover {
      text-decoration: underline;
    }

    .web-search-result__domain {
      margin-top: 4px;
      color: #8eddb1;
      font-size: 11px;
      overflow-wrap: anywhere;
    }

    .web-search-result__snippet {
      margin: 8px 0 0;
      color: #b9b2ca;
      font-size: 12px;
      line-height: 1.55;
    }

    @media (max-width: 520px) {
      .web-search-input-row {
        flex-direction: column;
      }

      .web-search-input-row button {
        width: 100%;
      }
    }

    .plugin-action-button {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 13px;
      border: 1px solid #454052;
      border-radius: 12px;
      color: #f2efff;
      background: #211e2c;
      text-align: left;
      cursor: pointer;
      transition: border-color .18s ease, background .18s ease;
    }

    .plugin-action-button:hover,
    .plugin-action-button:focus-visible {
      border-color: #8b78ff;
      background: #302a45;
      outline: none;
    }

    .plugin-action-button__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 42px;
      height: 42px;
      flex: 0 0 42px;
      border-radius: 11px;
      background: #39324f;
      font-size: 21px;
    }

    .plugin-action-button strong,
    .plugin-action-button small {
      display: block;
    }

    .plugin-action-button small {
      margin-top: 4px;
      color: #aaa5b8;
      font-size: 11px;
    }

    .plugin-action-button__arrow {
      margin-left: auto;
      color: #b5a8ff;
      font-size: 24px;
    }

    .page-content textarea {
      display: block;
      width: 100%;
      min-height: 100px;
      margin: 10px 0;
      padding: 12px;
      color: #f2f2f5;
      background: #111116;
      border: 1px solid #3b3949;
      border-radius: 9px;
      resize: vertical;
    }

    .page-content input[type="file"] {
      display: block;
      margin: 12px 0;
      color: #f2f2f5;
    }

    /* Приветственный экран */
    #welcome .suggestions {
      display: none !important;
    }

    /* Две компактные строки инструментов: режимы имеют одинаковый размер. */
    .composer-control-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 7px;
      width: min(100%, 420px);
      min-width: 0;
      margin: 0 auto;
    }

    .composer-control-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: center;
      gap: 8px;
      width: 100%;
      min-width: 0;
    }

    .composer-control-row > * {
      width: 100%;
      min-width: 0;
      min-height: 36px;
      height: 36px;
      margin: 0;
      justify-content: center;
      white-space: nowrap;
      font-size: 12px;
      padding: 6px 9px;
      box-sizing: border-box;
    }

    .composer-control-row .tool-button,
    .composer-control-row .pinsk-image-mode,
    .composer-control-row .voice-inline-button {
      width: 100%;
      min-height: 36px;
      height: 36px;
      box-sizing: border-box;
    }

    .composer-control-row .voice-inline-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 8px 12px;
      border: 1px solid #514875;
      border-radius: 11px;
      color: #ded8ff;
      background: #292638;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      transition: .2s;
    }

    .composer-control-row .voice-inline-button:hover,
    .composer-control-row .voice-inline-button.recording {
      background: #51418c;
      border-color: #9c89ff;
      color: #fff;
    }

    /* Кнопка генерации */
    .pinsk-image-mode {
      min-height: 40px;
      padding: 8px 12px;
      flex: 0 0 auto;
      border: 1px solid #514875;
      border-radius: 11px;
      color: #ded8ff;
      background: #292638;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      transition: .2s;
    }

    .pinsk-image-mode:hover,
    .pinsk-image-mode.active {
      background: #51418c;
      border-color: #9c89ff;
      color: #fff;
    }

    /* Предпросмотр вложений */
    #selectedFiles {
      display: none;
      flex-wrap: wrap;
      gap: 9px;
      width: 100%;
      padding: 10px 0;
    }

    .pinsk-attachment-item {
      position: relative;
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 150px;
      max-width: 230px;
      padding: 9px;
      border: 1px solid #454052;
      border-radius: 12px;
      background: #211f2b;
      color: #f1eff8;
    }

    .pinsk-attachment-thumb {
      width: 46px;
      height: 46px;
      flex: 0 0 46px;
      border-radius: 8px;
      object-fit: cover;
    }

    .pinsk-attachment-icon {
      width: 46px;
      height: 46px;
      flex: 0 0 46px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      background: #39324f;
      color: #d9ceff;
      font-size: 11px;
      font-weight: 700;
    }

    .pinsk-attachment-info {
      min-width: 0;
      padding-right: 14px;
    }

    .pinsk-attachment-name {
      overflow: hidden;
      max-width: 135px;
      font-size: 12px;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pinsk-attachment-size {
      margin-top: 4px;
      color: #aaa5b8;
      font-size: 11px;
    }

    .pinsk-attachment-remove {
      position: absolute;
      top: 3px;
      right: 5px;
      width: 22px;
      height: 22px;
      border: 0;
      border-radius: 50%;
      color: #fff;
      background: #51475e;
      cursor: pointer;
      font-size: 17px;
      line-height: 20px;
    }

    .pinsk-attachment-remove:hover {
      background: #a34461;
    }

    /* Вложения внутри сообщений */
    .pinsk-message-attachments {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-top: 9px;
    }

    .pinsk-message-file {
      padding: 7px 10px;
      border: 1px solid #514875;
      border-radius: 9px;
      background: #292638;
      color: #e8e4ff;
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    /* Сгенерированные изображения */
    .pinsk-generated-image {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      margin-top: 12px;
    }

    .pinsk-generated-image img {
      display: block;
      width: 100%;
      max-width: 640px;
      max-height: 650px;
      object-fit: contain;
      border-radius: 14px;
      background: #17151f;
    }

    .pinsk-image-download {
      display: inline-flex;
      align-items: center;
      padding: 9px 13px;
      border: 1px solid #514875;
      border-radius: 9px;
      color: #e8e4ff;
      background: #292638;
      text-decoration: none;
      font-size: 13px;
    }

    .pinsk-image-download:hover {
      background: #39324f;
    }

    .loading-message {
      opacity: .75;
    }

    /* Мобильная версия */
    @media (max-width: 760px) {
      #selectedFiles {
        gap: 6px;
        padding: 8px 0;
      }

      .pinsk-attachment-item {
        min-width: 0;
        max-width: calc(50% - 4px);
        flex: 1 1 calc(50% - 4px);
      }

      .pinsk-attachment-name {
        max-width: 100px;
      }

      .pinsk-image-mode {
        min-height: 38px;
        padding: 7px 9px;
        font-size: 11px;
      }

      .pinsk-generated-image img {
        max-height: 480px;
      }

      .message-content {
        min-width: 0;
        max-width: 100%;
      }

      .message-text {
        overflow-wrap: anywhere;
      }

      #chatForm {
        gap: 5px;
      }

      #prompt {
        min-width: 0;
      }

      .pinsk-scroll-bottom {
        left: 50%;
        right: auto;
        bottom: 108px;
        width: 38px;
        height: 38px;
      }

      .voice-inline-button {
        width: 38px;
        height: 38px;
        flex-basis: 38px;
        margin: 0 2px;
      }
    }
    /* Компактное отдельное окно ввода: убираем широкую тёмную полосу вокруг него. */
    .composer-area,
    #composerArea,
    .composer-container {
      width: min(700px, calc(100% - 32px)) !important;
      max-width: 700px !important;
      margin-left: auto !important;
      margin-right: auto !important;
      background: transparent !important;
      border: 0 !important;
      box-shadow: none !important;
    }

    .composer-area .composer,
    #composerArea .composer,
    .composer-container .composer,
    #chatForm {
      width: 100% !important;
      max-width: 700px !important;
      margin-left: auto !important;
      margin-right: auto !important;
      box-sizing: border-box !important;
    }

    @media (max-width: 600px) {
      .composer-area,
      #composerArea,
      .composer-container {
        width: calc(100% - 20px) !important;
        max-width: none !important;
      }
    }

    /* ПЛАВАЮЩЕЕ ПОЛЕ ВВОДА: внешний footer остаётся прозрачным,
       а сама форма становится отдельной узкой карточкой по центру. */
    .main:has(#composerArea) > #composerArea,
    .main:has(.composer-area) > .composer-area {
      display: block !important;
      flex: 0 0 auto !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 8px 20px 18px !important;
      background: transparent !important;
      border: 0 !important;
      border-top: 0 !important;
      box-shadow: none !important;
      box-sizing: border-box !important;
    }

    .main:has(#composerArea) > #composerArea > #chatForm,
    .main:has(.composer-area) > .composer-area > .composer {
      display: flex !important;
      width: min(760px, 100%) !important;
      max-width: 760px !important;
      margin: 0 auto !important;
      padding: 13px 15px 11px !important;
      border: 1px solid #41404e !important;
      border-radius: 23px !important;
      background: #1d1d25 !important;
      box-shadow: 0 12px 38px #00000038 !important;
      box-sizing: border-box !important;
    }

    .main:has(#composerArea) > #composerArea > #chatForm:focus-within,
    .main:has(.composer-area) > .composer-area > .composer:focus-within {
      border-color: #7868c3 !important;
      box-shadow: 0 0 0 3px #7868c31c, 0 14px 42px #00000045 !important;
    }

    .main:has(#composerArea) > #composerArea > .disclaimer,
    .main:has(.composer-area) > .composer-area > .disclaimer {
      width: min(760px, 100%) !important;
      max-width: 760px !important;
      margin: 8px auto 0 !important;
      background: transparent !important;
    }

    @media (max-width: 600px) {
      .main:has(#composerArea) > #composerArea,
      .main:has(.composer-area) > .composer-area {
        padding: 8px 10px 13px !important;
      }

      .main:has(#composerArea) > #composerArea > #chatForm,
      .main:has(.composer-area) > .composer-area > .composer {
        width: 100% !important;
        border-radius: 20px !important;
      }
    }
  `;

  document.head.appendChild(style);

  // Кнопка быстрого перехода к последнему сообщению.
  if (!$("scrollToBottomButton")) {
    const button = document.createElement("button");
    button.id = "scrollToBottomButton";
    button.type = "button";
    button.className = "pinsk-scroll-bottom";
    button.setAttribute("aria-label", "Перейти к последнему сообщению");
    button.title = "К последнему сообщению";
    button.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 4v15M5.5 12.5 12 19l6.5-6.5" />
      </svg>
    `;
    button.addEventListener("click", () => {
      scrollChatToBottom("smooth");
    });
    document.body.appendChild(button);
  }

  const scrollContainer = getChatScrollContainer();
  if (scrollContainer && !scrollContainer.dataset.pinskScrollBound) {
    scrollContainer.dataset.pinskScrollBound = "true";
    scrollContainer.addEventListener("scroll", updateScrollToBottomButton, { passive: true });
  }

  window.addEventListener("resize", updateScrollToBottomButton, { passive: true });
  updateScrollToBottomButton();
}

/* =========================================
   ЗАПУСК
   ========================================= */

async function init() {
  console.log("Pinsk AI: запуск...");

  installPinskUiFixes();
  installUITranslations();

  // Создаём единственный экран Drag & Drop.
  installDragAndDrop();
  installStudioNavigation();

  initEvents();
  installVoiceButton();
  installComposerControls();
  renderAttachmentPreview();

  // Мгновенно восстанавливаем только отображаемое имя из локального кэша.
  // Доступ к API и права всё равно подтверждаются серверной сессией.
  updateProfile();
  document.body.classList.add("pinsk-auth-ready");

  // Показываем интерфейс сразу: локальная история уже доступна из localStorage.
  renderHistory();
  renderPage("chat");
  document.body.classList.add("pinsk-ready");

  // Проверяем сессию в фоне, не блокируя отображение чата.
  const authResult = await checkAuth();

  if (authResult === true) {
    document.body.classList.add("pinsk-auth-ready");
    if (new URLSearchParams(location.search).get("social_setup") === "1") {
      history.replaceState({}, "", location.pathname);
      showSocialPasswordSetup(currentUser?.loginName || "");
    }
    // Синхронизируем историю и лимиты параллельно, не задерживая интерфейс.
    Promise.all([loadUsage(), loadHistory()]).catch(error => {
      console.error("Синхронизация аккаунта:", error);
    });

  } else if (authResult === false) {
    document.body.classList.add("pinsk-auth-ready");
    showAuth("login");

  } else {
    document.body.classList.add("pinsk-auth-ready");
    updateProfile();
    toast("Сервер временно недоступен. Попробуй обновить страницу.");
  }

  try {
    const status = await api("/api/status");
    console.log("Pinsk server:", status);
  } catch (error) {
    console.error("Pinsk server:", error);
  }

  console.log("Pinsk AI: готов.");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
