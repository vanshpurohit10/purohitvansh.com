// The Ask section. A question goes to a small Cloudflare Worker that asks Google's Gemini, with only
// the facts on this page as its brief (the API key lives in the Worker, never here).
// Each AI answer comes back with the Worker's signature and goes back with it as context:
// the Worker drops any answer without a valid one, so the history cannot be forged.
// If the Worker is down, slow or over its limit, the answer comes from the short list below, matched
// by the question's words. Everything shown is built from text nodes, never as HTML.
(() => {
  const EMAIL = "work.vanshpurohit@gmail.com";
  const LINKEDIN = "https://www.linkedin.com/in/purohitvansh/";
  const API = "https://purohitvansh-chat.purohitvansh-chat-worker.workers.dev";
  const TIMEOUT_MS = 15000;

  // each topic: the words that point to it (English and a little Hinglish), and the answer
  const TOPICS = [
    { id: "hello", words: ["hi", "hello", "hey", "namaste", "hii", "yo"],
      text: "Hello. Ask me about my studies, experience, skills, Sparky, or how to reach me." },
    { id: "about", words: ["who", "about", "introduce", "yourself", "himself", "vansh", "kaun", "naam", "name", "summary", "tell"],
      text: "I study wealth management in Mumbai and am working toward investment research. What interests me most is understanding a business through its numbers: equity research, fixed income, financial statements." },
    { id: "education", words: ["education", "study", "studies", "studying", "college", "degree", "bcom", "b.com", "commerce", "hrcce", "hr", "university", "padhai", "padhte", "course", "graduate", "graduation"],
      text: "A Bachelor of Commerce in Wealth Management at H.R. College of Commerce and Economics, Mumbai, from 2025 to 2028. I am also preparing for Level I of the CFA Program." },
    { id: "cfa", words: ["cfa", "chartered", "level", "exam", "examination"],
      text: "I am preparing for Level I of the CFA Program now, alongside my degree." },
    { id: "experience", words: ["experience", "done", "work", "working", "job", "role", "roles", "position", "club", "enactus", "kaam", "karte"],
      text: "I head the administration department of the Investment Club of H.R. College, since July 2026, and I have been a finance executive at Enactus H.R. College since May 2026." },
    { id: "skills", words: ["skills", "skill", "good", "know", "python", "tools", "abilities", "strengths", "technology", "ai"],
      text: "Investment research, equity research, valuation, portfolio management, wealth management and market research. Also Python, generative AI and prompt engineering." },
    { id: "interests", words: ["interest", "interests", "interested", "equity", "research", "markets", "market", "finance", "fixed", "income", "valuation", "statements"],
      text: "Understanding a business through its numbers: equity research, fixed income and financial statements." },
    { id: "sparky", words: ["sparky", "project", "projects", "built", "build", "building", "assistant", "voice", "app", "software", "jarvis", "mark"],
      text: "Sparky is a personal assistant for Windows that runs the computer by voice, in Hindi, English or both. I designed and built it independently, and it is launching soon." },
    { id: "internships", words: ["free", "available", "availability", "summer", "intern", "internship", "internships", "join", "hire", "hiring", "opportunity", "opportunities"],
      text: "I am open to internships in summer 2027, in wealth management, investment research or financial services in Mumbai." },
    { id: "contact", words: ["contact", "email", "mail", "reach", "connect", "sampark", "message", "linkedin"],
      text: `Email ${EMAIL}, or write to me on LinkedIn.` },
    { id: "location", words: ["where", "location", "based", "city", "mumbai", "live", "india", "kahan", "rehte"],
      text: "I am based in Mumbai." },
    { id: "instagram", words: ["instagram", "insta", "social"],
      text: "Sparky is on Instagram as @sparky.si." },
  ];
  const NOT_HERE = `That is not something this page covers. Ask about my studies, experience, skills or Sparky, or email me at ${EMAIL}.`;

  // words that turn up in many questions count for less, so the subject of the question wins
  const WEAK = new Set(["vansh", "who", "tell", "about", "yourself", "himself", "good", "know", "where", "level",
    "work", "build", "app", "mark", "ai", "market", "finance", "research", "live", "india", "mumbai", "name", "naam", "karte"]);

  // the topic whose words the question uses most; ties go to the earlier one
  function match(q) {
    const words = q.toLowerCase().replace(/[^a-z0-9.\s]/g, " ").split(/\s+/).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);
    let best = null, top = 0;
    for (const t of TOPICS) {
      if (t.id === "hello" && words.length > 3) continue;   // "hi, where do you study" is not a greeting
      let score = 0;
      for (const w of t.words) if (words.includes(w)) score += WEAK.has(w) ? 0.4 : 1;
      if (score > top) { top = score; best = t; }
    }
    return best;
  }

  // what becomes a link inside an answer: the first mention of each, a full address before the bare word
  const LINKS = [
    [`mailto:${EMAIL}`, /(work\.vanshpurohit@gmail\.com)/i],
    [LINKEDIN, /((?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/purohitvansh\/?)/i, /\b(linkedin)\b/i],
    ["sparky/", /((?:https?:\/\/)?(?:www\.)?purohitvansh\.com\/sparky\/?)/i, /(?:^|[^@\w])(sparky)\b(?!\.si)/i],
    ["https://www.instagram.com/sparky.si/", /(@sparky\.si)\b/i],
  ];

  const section = document.getElementById("ask");
  if (!section) return;
  const form = section.querySelector("form");
  const input = section.querySelector("input");
  const topics = section.querySelector(".topics");
  const answer = section.querySelector(".answer");
  const touch = window.matchMedia("(pointer: coarse)");

  function paragraph(text, kind) {
    const p = document.createElement("p");
    if (kind) p.className = kind;
    const found = [];
    for (const [href, ...ways] of LINKS) {
      for (const way of ways) {
        const m = way.exec(text);
        if (!m) continue;
        found.push({ href, label: m[1], at: m.index + m[0].length - m[1].length });
        break;
      }
    }
    found.sort((a, b) => a.at - b.at);
    let from = 0;
    for (const { href, label, at } of found) {
      const a = document.createElement("a");
      a.textContent = label;
      a.href = href;
      if (href.startsWith("https:")) { a.target = "_blank"; a.rel = "noreferrer"; }
      p.append(text.slice(from, at), a);
      from = at + label.length;
    }
    p.append(text.slice(from));
    return p;
  }

  function show(...paragraphs) {
    answer.replaceChildren(...paragraphs);
    answer.scrollIntoView({ block: "nearest" });   // moves the page only when the answer is out of sight
  }

  const history = [];   // [{role: "user"|"model", text, sig?}], the Worker keeps only the last five

  // {text, sig} from the Worker, {note} when today's limit is reached, or {} when there is no answer
  async function fromWorker() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-5) }), signal: ctrl.signal });
      const data = await r.json();
      if (r.ok && typeof data.text === "string" && data.text) return data;
      if (r.status === 429) return { note: data.text || "Today's question limit is reached." };
    } catch (e) { /* no connection, too slow or not JSON: answered from this page instead */ }
    finally { clearTimeout(timer); }
    return {};
  }

  let busy = false;
  async function ask(q) {
    busy = true;
    show(paragraph("Thinking\u2026", "wait"));
    history.push({ role: "user", text: q });
    const { text, sig, note } = await fromWorker();
    if (text) {
      history.push({ role: "model", text, sig });
      show(paragraph(text));
    } else {
      history.pop();
      const topic = match(q);
      show(paragraph(topic ? topic.text : NOT_HERE),
        paragraph(note ? `${note} This answer is from the page.` : "The AI is unavailable right now, so this answer is from the page.", "aside"));
    }
    busy = false;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return input.focus();
    if (busy) return;   // the question stays in the box until the last answer is in
    input.value = "";
    if (touch.matches) input.blur();   // puts the phone's keyboard away, so the answer can be seen
    ask(q);
  });
  topics.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && !busy) ask(b.textContent.trim());
  });

  // for checking from the console: window.__askAnswer("where do you study?")
  window.__askAnswer = (q) => { const t = match(q); return t ? t.id : "not here"; };
})();
