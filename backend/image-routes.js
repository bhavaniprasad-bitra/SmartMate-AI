"use strict";

// =========================================================
// SMARTMATE AI - IMAGE GENERATION + GRAPH PROMPT
// Put this file in the same folder as server.js (backend).
// apply-patch.js connects it to server.js automatically.
// =========================================================

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ---------------------------------------------------------
// 1. EXTRA INSTRUCTIONS FOR THE AI (GRAPHS / CHARTS / DIAGRAMS)
// ---------------------------------------------------------

const GRAPH_PROMPT = `

GRAPHS, CHARTS AND DIAGRAMS (VERY IMPORTANT):

The app can draw graphs for the student. To draw, write a fenced
code block. The app turns the block into a clean picture. NEVER
draw a graph with text characters (ASCII art) and never say that
you cannot draw.

G1. Whenever the user asks for a graph, plot, curve, chart or
    sketch, or a question needs a graph, ALWAYS write a block. After
    the block, explain the graph in the student's language in a few
    lines (shape, intercepts, maximum/minimum, asymptotes).

G2. Graph of functions. Use a block with the word graph and JSON:

\`\`\`graph
{"smartmate":"graph","title":"y = x^2 and y = 2x + 3",
 "xlabel":"x","ylabel":"y","xmin":-5,"xmax":5,
 "functions":[{"expr":"x^2","label":"y = x^2"},
              {"expr":"2*x+3","label":"y = 2x + 3"}],
 "points":[{"x":3,"y":9,"label":"(3, 9)"}],
 "vlines":[{"x":0,"label":"x = 0"}],
 "hlines":[{"y":0}],
 "areas":[{"expr":"x^2","from":0,"to":2,"label":"Area"}]}
\`\`\`

    Only "smartmate" and "functions" (or parametric / polar) are
    required. Leave out ymin and ymax to let the app choose them, or
    give both when you know the range. Use "xunit":"pi" with
    xmin/xmax like "-2*pi" and "2*pi" for sin / cos / tan graphs.

G3. Circles, ellipses, spirals and other parametric curves:
    "parametric":[{"x":"3*cos(t)","y":"2*sin(t)","tmin":0,"tmax":6.2832,"label":"ellipse"}]
    Polar curves: "polar":[{"r":"1+cos(t)","tmin":0,"tmax":6.2832}]

G4. Expression rules (the app calculates them): write * for every
    multiplication, ^ for powers, sqrt(x), abs(x), exp(x), sin(x),
    cos(x), tan(x) in radians, asin, acos, atan, sinh, cosh, tanh,
    log(x) is the natural log, log10(x), pi, e. For a piecewise or
    step function use sign(), floor() or abs(), for example
    sign(sin(x)) for a square wave. Never write LaTeX, "y =",
    or words inside "expr".

G5. Data charts (bar, line, pie, scatter) use a block like this:

\`\`\`chart
{"smartmate":"chart","kind":"bar","title":"Marks","xlabel":"Subject","ylabel":"Marks",
 "labels":["Maths","Physics","Chemistry"],
 "series":[{"name":"Term 1","values":[72,65,80]},{"name":"Term 2","values":[78,70,85]}]}
\`\`\`

    kind is "bar", "line", "pie" or "scatter". For a line or scatter
    graph with numeric x values use points instead of values:
    "series":[{"name":"V-I","points":[[0,0],[1,2],[2,4]]}].
    Add "step":true to a line series for a stepped / digital signal.
    For a pie chart use "labels" and one series of "values".

G6. Everything else (circuit diagrams, free-body diagrams, geometry,
    trees, linked lists, flowcharts, block diagrams, logic gates,
    state machines, ray diagrams): write ONE complete SVG inside a
    block with the word svg:

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400">...</svg>
\`\`\`

    Use viewBox="0 0 600 400", dark strokes (#111 or #1e3a8a) on a
    transparent background, stroke-width 2, font-size 14, clear text
    labels, and no scripts or external images. Keep shapes simple,
    aligned and not overlapping, and close every tag.

G7. If a question in an uploaded image or PDF contains a graph or
    figure, redraw it with a block using only the values you can
    read. If a value is unclear, say which one, and do not guess.

G8. Put only valid JSON inside graph and chart blocks: double
    quotes, no comments, no trailing commas.

G9. Never say that you drew something unless you wrote the block.
    Never write image links or markdown images. Real pictures and
    photos (for example "create an image of a sunset") are made by
    the app itself, so you do not draw those.
`;

// ---------------------------------------------------------
// 2. IMAGE GENERATION
// ---------------------------------------------------------

const MAX_PROMPT_LENGTH = 1000;

// Small quality hint. For groups it asks for a wide shot so that
// everybody fits in the picture (not a face close-up).
function qualitySuffix(prompt) {
    let suffix = ", high quality, sharp focus";

    if (/\b(two|three|four|couple|both|friends|family|group|people|persons?)\b/i.test(prompt)) {
        suffix += ", wide shot, everyone fully visible";
    }

    return suffix;
}

// "bike" means motorcycle here (unless the user says bicycle / cycle),
// and "member" is turned into "person" so the model does not guess.
function normalizeWords(text) {
    let t = String(text || "");

    if (!/\b(bicycle|bicycles|cycle|cycles|cycling|cyclist|pedal)\b/i.test(t)) {
        t = t.replace(/\bbikes?\b/gi, m => /s$/i.test(m) ? "motorcycles" : "motorcycle");
    }

    return t
        .replace(/\bmembers\b/gi, "people")
        .replace(/\bmember\b/gi, "person");
}

// Only Telugu / Hindi / Tenglish requests are sent to the AI for
// translation. Normal English requests are used exactly as written.
const TENGLISH_WORDS =
    /\b(nenu|naaku|neeku|nuvvu|nee|kavali|kavalsindi|chey|cheyi|cheyyi|cheyyandi|cheyyara|ivvu|ivvandi|oka|ela|enti|baaga|chala|veyyi|vesey|chupinchu|chupinchandi|cheppu|ledu|undi|unnayi|bomma|chitram|kosam|tho|lo|ki|ni)\b/i;

function needsTranslation(text) {
    return /[^\x00-\x7F]/.test(text) || TENGLISH_WORDS.test(text);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const LIMIT_WINDOW_MS = 10 * 60 * 1000;
const LIMIT_MAX_IMAGES = 8;

const imageLimits = new Map();

// Basic safety filter. SmartMate is used by students, so explicit
// sexual, gore and child-unsafe prompts are blocked on the server.
const BLOCKED_PROMPT = new RegExp(
    "\\b(" + [
        "nude", "nudes", "naked", "nsfw", "porn", "porno", "pornographic",
        "sex", "sexy", "sexual", "erotic", "xxx", "nipple", "nipples",
        "boobs", "breasts", "genitals", "penis", "vagina", "undress",
        "topless", "bikini", "lingerie", "fetish", "hentai",
        "gore", "gory", "dismember", "dismembered", "beheading",
        "decapitated", "suicide", "self-harm"
    ].join("|") + ")\\b",
    "i"
);

function checkImageLimit(userId) {
    const now = Date.now();
    const record = imageLimits.get(userId);

    if (!record || now - record.startedAt > LIMIT_WINDOW_MS) {
        imageLimits.set(userId, { count: 1, startedAt: now });
        return true;
    }

    if (record.count >= LIMIT_MAX_IMAGES) return false;

    record.count++;
    return true;
}

function detectImage(buffer, fallbackMime) {
    if (buffer.length > 12) {
        if (buffer[0] === 0x89 && buffer[1] === 0x50) {
            return { ext: "png", mime: "image/png" };
        }

        if (buffer[0] === 0xff && buffer[1] === 0xd8) {
            return { ext: "jpg", mime: "image/jpeg" };
        }

        if (
            buffer.slice(0, 4).toString() === "RIFF" &&
            buffer.slice(8, 12).toString() === "WEBP"
        ) {
            return { ext: "webp", mime: "image/webp" };
        }
    }

    if (/png/i.test(fallbackMime || "")) {
        return { ext: "png", mime: "image/png" };
    }

    return null;
}

async function fetchWithTimeout(url, options, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);

    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal
        });
    } finally {
        clearTimeout(timer);
    }
}

module.exports = {
    GRAPH_PROMPT,

    register(app, ctx) {
        const {
            requireAuth,
            dataFolder,
            geminiKey,
            geminiTextModel,
            ollamaUrl,
            ollamaModel
        } = ctx;

        const imagesFolder = path.join(dataFolder, "generated");

        if (!fs.existsSync(imagesFolder)) {
            fs.mkdirSync(imagesFolder, { recursive: true });
        }

        const imageModels = (
            process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image"
        )
            .split(",")
            .map(item => item.trim())
            .filter(Boolean);

        const fallbackOn =
            (process.env.IMAGE_FALLBACK || "on").toLowerCase() !== "off";

        // -------------------------------------------------
        // Turns "sunset beach chitram veyyi" into a clean
        // English image prompt (best effort).
        // -------------------------------------------------
        const TRANSLATE_INSTRUCTION =
                "Rewrite the user's image request (it may be English, Telugu, " +
                "Hindi or Tenglish) as ONE clear English image prompt, maximum " +
                "45 words. Keep EXACTLY what the user asked: the same subjects, " +
                "the same number of people, the same actions and objects. Make " +
                "the arrangement explicit (who is in front, who is behind, who " +
                "is doing what). Do NOT add new people, objects, places, time " +
                "of day, weather, colors or background that the user did not " +
                "mention. The word bike means motorcycle unless the user says " +
                "bicycle. Output only the prompt, nothing else.";

        // Asks the AI (Gemini, or the local model) to rewrite a text.
        // Returns "" when both fail.
        async function rewriteWithModel(instruction, userPrompt) {
            if (geminiKey) {
                try {
                    const response = await fetchWithTimeout(
                        "https://generativelanguage.googleapis.com/v1beta/models/" +
                        encodeURIComponent(geminiTextModel || "gemini-2.5-flash") +
                        ":generateContent",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "x-goog-api-key": geminiKey
                            },
                            body: JSON.stringify({
                                systemInstruction: { parts: [{ text: instruction }] },
                                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                                generationConfig: {
                                    temperature: 0.4,
                                    ...(/^gemini-2\.5-flash/.test(geminiTextModel || "gemini-2.5-flash")
                                        ? { thinkingConfig: { thinkingBudget: 0 } }
                                        : {})
                                }
                            })
                        },
                        15000
                    );

                    if (response.ok) {
                        const data = await response.json();
                        const parts =
                            data.candidates &&
                            data.candidates[0] &&
                            data.candidates[0].content &&
                            data.candidates[0].content.parts;

                        const text = Array.isArray(parts)
                            ? parts.map(p => p.text || "").join("").trim()
                            : "";

                        if (text) return text.slice(0, 600);
                    }
                } catch (error) {
                    console.error("[SmartMate] Prompt rewrite (Gemini):", error.message);
                }
            }

            try {
                const response = await fetchWithTimeout(
                    ollamaUrl,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            model: ollamaModel,
                            stream: false,
                            messages: [
                                { role: "system", content: instruction },
                                { role: "user", content: userPrompt }
                            ],
                            options: { temperature: 0.3, num_predict: 140 }
                        })
                    },
                    25000
                );

                if (response.ok) {
                    const data = await response.json();
                    const text =
                        data && data.message && typeof data.message.content === "string"
                            ? data.message.content.trim()
                            : "";

                    if (text) return text.slice(0, 600);
                }
            } catch (error) {
                console.error("[SmartMate] Prompt rewrite (Ollama):", error.message);
            }

            return "";
        }

        async function improvePrompt(userPrompt) {
            const out = await rewriteWithModel(TRANSLATE_INSTRUCTION, userPrompt);

            return out || userPrompt.slice(0, 600);
        }

        // -------------------------------------------------
        // Provider 1: Gemini image model (needs a key; image
        // models may need billing enabled on the Google account)
        // -------------------------------------------------
        async function generateWithGemini(prompt) {
            let lastError = null;

            for (const model of imageModels) {
                try {
                    const response = await fetchWithTimeout(
                        "https://generativelanguage.googleapis.com/v1beta/models/" +
                        encodeURIComponent(model) +
                        ":generateContent",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "x-goog-api-key": geminiKey
                            },
                            body: JSON.stringify({
                                contents: [{ parts: [{ text: prompt }] }],
                                generationConfig: { responseModalities: ["IMAGE"] }
                            })
                        },
                        90000
                    );

                    if (!response.ok) {
                        const details = await response.text();
                        throw new Error(
                            "Gemini image HTTP " + response.status + ": " +
                            details.slice(0, 200)
                        );
                    }

                    const data = await response.json();

                    const parts =
                        data.candidates &&
                        data.candidates[0] &&
                        data.candidates[0].content &&
                        data.candidates[0].content.parts;

                    const imagePart = Array.isArray(parts)
                        ? parts.find(p => p.inlineData || p.inline_data)
                        : null;

                    const inline = imagePart
                        ? (imagePart.inlineData || imagePart.inline_data)
                        : null;

                    if (!inline || !inline.data) {
                        throw new Error("Gemini returned no image (blocked or empty).");
                    }

                    const buffer = Buffer.from(inline.data, "base64");

                    return {
                        buffer,
                        mime: inline.mimeType || inline.mime_type || "image/png",
                        provider: model
                    };
                } catch (error) {
                    lastError = error;
                    console.error("[SmartMate] Image error (" + model + "):", error.message);
                }
            }

            throw lastError || new Error("No Gemini image model configured.");
        }

        // -------------------------------------------------
        // Provider 2: free fallback (Pollinations, no key).
        // Third-party service: speed and availability can change.
        // -------------------------------------------------
        async function generateWithPollinations(prompt) {
            const url =
                "https://image.pollinations.ai/prompt/" +
                encodeURIComponent(prompt.slice(0, 500)) +
                "?width=1024&height=1024&nologo=true&model=" +
                encodeURIComponent(
                    (process.env.POLLINATIONS_MODEL || "flux").trim()
                ) +
                "&seed=" +
                crypto.randomInt(1, 1000000);

            // Optional free token (auth.pollinations.ai): higher limits and
            // no watermark. Put POLLINATIONS_TOKEN=... in the backend .env
            const token = (process.env.POLLINATIONS_TOKEN || "").trim();

            const response = await fetchWithTimeout(
                url,
                token ? { headers: { Authorization: "Bearer " + token } } : {},
                90000
            );

            if (!response.ok) {
                throw new Error("Pollinations HTTP " + response.status);
            }

            const type = response.headers.get("content-type") || "";

            if (!/^image\//i.test(type)) {
                throw new Error("Pollinations returned no image.");
            }

            return {
                buffer: Buffer.from(await response.arrayBuffer()),
                mime: type,
                provider: "pollinations"
            };
        }

        // -------------------------------------------------
        // Image jobs.
        // POST /api/image/generate answers at once with a jobId and
        // the browser asks GET /api/image/job/:jobId every few seconds.
        // (A Cloudflare link cuts a request after about 100 seconds,
        // and a picture can take longer than that.)
        // -------------------------------------------------
        const jobs = new Map();

        function pruneJobs() {
            const now = Date.now();

            for (const [id, job] of jobs) {
                if (now - job.createdAt > 30 * 60 * 1000) jobs.delete(id);
            }
        }

        // Used when the AI cannot merge a follow-up ("this image on side view")
        function mergeSimple(previous, change) {
            const rest = change
                .replace(/\b(this|that|the same|same|above|previous|last|ee|aa|ide)\s+(image|picture|photo|pic)\b/gi, " ")
                .replace(/\b(please|give me|show me|make it|make|generate|create|draw|can you|could you|i want|i need)\b/gi, " ")
                .replace(/\b(image|picture|photo|pic)\b/gi, " ")
                .replace(/\s+/g, " ")
                .replace(/^[,.\s]+|[,.\s]+$/g, "");

            return rest ? previous + ", " + rest : previous;
        }

        async function buildPrompt(userPrompt, previous) {
            const cleaned = normalizeWords(userPrompt);

            if (previous) {
                const merged = await rewriteWithModel(
                    "An image was already made from this description: \"" +
                    previous.replace(/"/g, "'") +
                    "\". The user now asks for a change. Write ONE new English " +
                    "image prompt (maximum 50 words) that keeps the same subjects, " +
                    "number of people, vehicle and scene, and applies ONLY the " +
                    "requested change (for example a different camera angle). Do " +
                    "not add anything else. The word bike means motorcycle. " +
                    "Output only the prompt, nothing else.",
                    cleaned
                );

                return (merged || mergeSimple(previous, cleaned)).slice(0, 600);
            }

            return needsTranslation(userPrompt)
                ? await improvePrompt(cleaned)
                : cleaned;
        }

        async function runImageJob(jobId, userId, userPrompt, previous) {
            const job = jobs.get(jobId);

            if (!job) return;

            const fail = (message, detail) => {
                job.status = "error";
                job.message = message;
                job.detail = detail || "";
            };

            try {
                const englishPrompt = await buildPrompt(userPrompt, previous);

                if (BLOCKED_PROMPT.test(englishPrompt)) {
                    return fail(
                        "Sorry bro, ee type image nenu create cheyyalenu. Vere idea try chey."
                    );
                }

                let result = null;
                const errors = [];

                const finalPrompt =
                    englishPrompt.slice(0, 420) + qualitySuffix(englishPrompt);

                if (geminiKey) {
                    try {
                        result = await generateWithGemini(finalPrompt);
                    } catch (error) {
                        errors.push(error.message);
                    }
                }

                if (!result && fallbackOn) {
                    // The free service is sometimes busy: try twice.
                    for (let attempt = 0; attempt < 2 && !result; attempt++) {
                        try {
                            if (attempt > 0) await sleep(4000);

                            result = await generateWithPollinations(finalPrompt);
                        } catch (error) {
                            errors.push(error.message);
                            console.error(
                                "[SmartMate] Image fallback error (try " + (attempt + 1) + "):",
                                error.message
                            );
                        }
                    }
                }

                if (!result) {
                    const quota = errors.some(e => /429|RESOURCE_EXHAUSTED|quota/i.test(e));

                    return fail(
                        quota
                            ? "Image generation limit ayipoyindi. Konchem sepu aagi malli try chey."
                            : "Image create avvaledu. Konchem sepu tarvata malli try chey.",
                        errors.join(" | ").slice(0, 160)
                    );
                }

                const kind = detectImage(result.buffer, result.mime);

                if (!kind) {
                    return fail("Image create avvaledu. Malli try chey.", "not an image");
                }

                const userFolder = path.join(imagesFolder, userId);
                fs.mkdirSync(userFolder, { recursive: true });

                const id = crypto.randomUUID();

                fs.writeFileSync(
                    path.join(userFolder, id + "." + kind.ext),
                    result.buffer
                );

                console.log(
                    "[SmartMate] Image created with " + result.provider +
                    " (" + Math.round(result.buffer.length / 1024) + " KB)."
                );

                job.id = id;
                job.url = "/api/image/" + id;
                job.prompt = englishPrompt;
                job.provider = result.provider;
                job.status = "done";
            } catch (error) {
                console.error("Image job error:", error);

                fail(
                    "Image create avvaledu. Malli try chey.",
                    String(error && error.message || "").slice(0, 120)
                );
            }
        }

        // -------------------------------------------------
        // POST /api/image/generate  -> { success, jobId }
        // -------------------------------------------------
        app.post("/api/image/generate", requireAuth, (req, res) => {
            try {
                const userPrompt = String((req.body && req.body.prompt) || "")
                    .replace(/\s+/g, " ")
                    .trim();

                const previous = String((req.body && req.body.previousPrompt) || "")
                    .replace(/\s+/g, " ")
                    .trim()
                    .slice(0, 600);

                if (userPrompt.length < 3) {
                    return res.status(400).json({
                        success: false,
                        message: "Please describe the image you want."
                    });
                }

                if (userPrompt.length > MAX_PROMPT_LENGTH) {
                    return res.status(400).json({
                        success: false,
                        message: "Image description is too long."
                    });
                }

                if (BLOCKED_PROMPT.test(userPrompt) || BLOCKED_PROMPT.test(previous)) {
                    return res.status(400).json({
                        success: false,
                        message:
                            "Sorry bro, ee type image nenu create cheyyalenu. Vere idea try chey."
                    });
                }

                if (!checkImageLimit(req.user.id)) {
                    return res.status(429).json({
                        success: false,
                        message:
                            "Chala images create chesav. 10 nimishala tarvata malli try chey."
                    });
                }

                pruneJobs();

                const jobId = crypto.randomUUID();

                jobs.set(jobId, {
                    userId: req.user.id,
                    status: "pending",
                    createdAt: Date.now()
                });

                runImageJob(jobId, req.user.id, userPrompt, previous)
                    .catch(error => console.error("Image job crash:", error));

                return res.status(202).json({ success: true, jobId });
            } catch (error) {
                console.error("Image generate error:", error);

                return res.status(500).json({
                    success: false,
                    message: "Image create avvaledu. Malli try chey."
                });
            }
        });

        // -------------------------------------------------
        // GET /api/image/job/:jobId  (only the owner can ask)
        // -------------------------------------------------
        app.get("/api/image/job/:jobId", requireAuth, (req, res) => {
            const job = /^[a-f0-9-]{36}$/i.test(req.params.jobId)
                ? jobs.get(req.params.jobId)
                : null;

            if (!job || job.userId !== req.user.id) {
                return res.status(404).json({
                    success: false,
                    message: "Image job not found."
                });
            }

            if (job.status === "pending") {
                return res.json({ success: true, status: "pending" });
            }

            if (job.status === "done") {
                return res.json({
                    success: true,
                    status: "done",
                    id: job.id,
                    url: job.url,
                    prompt: job.prompt,
                    provider: job.provider
                });
            }

            return res.json({
                success: true,
                status: "error",
                message: job.message,
                detail: job.detail
            });
        });

        // -------------------------------------------------
        // GET /api/image/:id  (only the owner can open it)
        // -------------------------------------------------
        app.get("/api/image/:id", requireAuth, (req, res) => {
            const id = req.params.id;

            if (!/^[a-f0-9-]{36}$/i.test(id)) {
                return res.status(400).end();
            }

            const userFolder = path.join(imagesFolder, req.user.id);

            for (const ext of ["png", "jpg", "webp"]) {
                const file = path.join(userFolder, id + "." + ext);

                if (fs.existsSync(file)) {
                    res.setHeader("Cache-Control", "private, max-age=31536000");
                    res.setHeader("X-Content-Type-Options", "nosniff");
                    return res.sendFile(file);
                }
            }

            return res.status(404).end();
        });
    }
};
