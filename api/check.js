export default async function handler(req, res) {
  // Разрешаем запросы с любой страницы (GitHub Pages и Vercel)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  // Отключаем строгую проверку сертификата Минцифры для Сбера
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

  const FORBIDDEN = /\b(доказан[оаы]?|истин[аеуой]|подтвержден[оаы]?)\b/giu;

  const HUMAN_OUTPUT_STYLE = `
КРИТИЧЕСКИ ВАЖНАЯ ИНСТРУКЦИЯ ПО ФОРМАТУ ОТВЕТА:
1. Внутри себя проведи полный строгий анализ текста по всем 8 Инвариантам Матрицы V1.2 и 15 Клеткам брака.
2. В ОТВЕТ ПОЛЬЗОВАТЕЛЮ НЕ ВЫВОДИ НИ ОДНОГО МАШИННОГО СИМВОЛА, ФОРМУЛЫ ИЛИ ТЕХНИЧЕСКОГО КОДА (запрещены символы Ω, σ, Ê, [t1, t2], названия падежей «Им.», «Род.», «Твор.», «Вин.», номера клеток вроде «Клетка 15» или «01 промах»).
3. Переведи результат своей внутренней проверки на ясный, живой, понятный любому человеку русский язык строго по следующей структуре:

ИТОГ ПРОВЕРКИ: [Надёжно — твёрдый факт / Черновик — можно обсуждать / Осторожно — ловушка или подмена]

РАЗБОР ПО 4 ЖИЗНЕННЫМ ОПОРАМ:
• Кто отвечает: [есть ли конкретный ответственный человек/сторона или ответственность размыта]
• На чём держится: [опирается на реальный факт или на домыслы и пустые слова]
• Чем подкреплено: [конкретное действие, ресурс, документ или просто голословное обещание]
• Срок и проверка: [понятно ли, когда и как проверить результат, или срок уходит в бесконечность]

В ЧЁМ ГЛАВНЫЙ СМЫСЛ И ПОДВОХ:
[2–3 простых, понятных человеку предложения: что на самом деле происходит в этом тексте, где спрятана ошибка или иллюзия и что нужно уточнить, чтобы тексту можно было доверять].
`;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const text = (body.text || "").trim();

    if (!text) {
      return res.status(400).json({ error: "Введите текст для разбора." });
    }

    const authKey = (process.env.GIGACHAT_KEY || "").trim();
    const core = (process.env.CORE_V12 || "").trim();
    const model = (process.env.GIGACHAT_MODEL || "GigaChat-Max").trim();

    if (!authKey || !core) {
      return res.status(500).json({ error: "Сервер не настроен: добавьте GIGACHAT_KEY и CORE_V12 в настройки Vercel." });
    }

    // 1. Получаем рабочий токен доступа от Сбера
    const rqUID = crypto.randomUUID();
    const authRes = await fetch("https://sberbank.ru", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
        "RqUID": rqUID,
        "Authorization": `Basic ${authKey}`
      },
      body: "scope=GIGACHAT_API_PERS"
    });

    if (!authRes.ok) {
      const errText = await authRes.text();
      return res.status(502).json({ error: `Ошибка авторизации GigaChat (${authRes.status}): ${errText}` });
    }

    const authData = await authRes.json();
    const accessToken = authData.access_token;

    // 2. Отправляем текст и Ядро V1.2 в модель GigaChat
    const chatRes = await fetch("https://sberbank.ru", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        model: model,
        temperature: 0.1,
        messages: [
          { role: "system", content: core + "\n\n" + HUMAN_OUTPUT_STYLE },
          { role: "user", content: "ПРОГОН: " + text }
        ]
      })
    });

    if (!chatRes.ok) {
      const errChat = await chatRes.text();
      return res.status(502).json({ error: `Ошибка ответа модели (${chatRes.status}): ${errChat}` });
    }

    const chatData = await chatRes.json();
    let result = chatData?.choices?.[0]?.message?.content || "Пустой ответ от модели.";
    result = result.replace(FORBIDDEN, "[СНЯТО: ЗАПРЕТ ПРОТОКОЛА]").trim();

    return res.status(200).json({ result });
  } catch (err) {
    return res.status(500).json({ error: "Сбой сервера: " + err.message });
  }
}
