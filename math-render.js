/* =========================================================
   SMARTMATE AI - MATH + MARKDOWN RENDERER (KaTeX)
   Put this file next to index.html and script.js.
   It replaces renderMarkdown() from script.js, so script.js
   does not need any change.

   What it does:
   1. Keeps line breaks (one step per line, not one big paragraph)
   2. Shows LaTeX maths like ChatGPT:
        $...$   inline maths
        $$...$$ big centred maths, matrices, boxed answers
        \( ... \)  and  \[ ... \]  also work
   3. Makes the voice reader skip the formulas
========================================================= */

"use strict";

(function () {

    // ---------- small style for maths ----------

    const style = document.createElement("style");

    style.textContent = `
        .message .katex {
            font-size: 1.1em;
        }

        .message .katex-display {
            margin: 14px 0;
            padding: 6px 0;
            max-width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
        }

        .message .katex-display > .katex {
            max-width: 100%;
        }

        .message-content p {
            margin: 8px 0;
        }
    `;

    document.head.appendChild(style);

    // ---------- helpers ----------

    const originalRenderMarkdown = window.renderMarkdown;

    const mathCache = new Map();

    function escapeText(text) {
        return String(text).replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    // Turns one LaTeX formula into HTML. Results are cached so the
    // same formula is not drawn again for every streamed word.
    function renderFormula(tex, display) {
        const key = (display ? "D:" : "I:") + tex;

        if (mathCache.has(key)) return mathCache.get(key);

        let html;

        try {
            html = window.katex.renderToString(tex, {
                displayMode: display,
                throwOnError: false,
                strict: "ignore",
                trust: false
            });
        } catch (error) {
            html = escapeText(tex);
        }

        if (mathCache.size > 500) mathCache.clear();

        mathCache.set(key, html);

        return html;
    }

    // ---------- main renderer ----------

    function renderMarkdownWithMath(text) {
        const source = String(text ?? "");

        // If the libraries did not load, use the old renderer.
        if (!window.marked || !window.DOMPurify) {
            return typeof originalRenderMarkdown === "function"
                ? originalRenderMarkdown(source)
                : escapeText(source).replace(/\n/g, "<br>");
        }

        try {
            const codeItems = [];
            const mathItems = [];

            let work = source;

            // 1. Protect code, so a $ inside code is not treated as maths.
            work = work.replace(
                /```[\s\S]*?(?:```|$)|`[^`\n]+`/g,
                match => {
                    codeItems.push(match);
                    return "zzcodezz" + (codeItems.length - 1) + "zz";
                }
            );

            // 2. Big maths:  $$ ... $$   and   \[ ... \]
            work = work.replace(
                /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g,
                (match, first, second) => {
                    mathItems.push({
                        tex: String(first ?? second).trim(),
                        display: true,
                        raw: match
                    });

                    return "\n\nzzmathzz" + (mathItems.length - 1) + "zz\n\n";
                }
            );

            // 2b. A line that starts with \boxed{ or \begin{ but has no $$ around
            //     it (the AI forgot them). Draw it as big maths and close any
            //     missing } so it does not show as raw code.
            work = work.replace(
                /(^|\n)[ \t]*(\\(?:boxed|begin)\{[^\n]*(?:\n(?![ \t]*\n)[^\n]*)*)/g,
                (match, before, block) => {
                    let tex = block.trim();

                    // Count braces, ignoring escaped ones like \{ and \}
                    const plain = tex.replace(/\\[{}]/g, "");
                    const opens = (plain.match(/\{/g) || []).length;
                    const closes = (plain.match(/\}/g) || []).length;

                    if (opens > closes) tex += "}".repeat(opens - closes);

                    mathItems.push({ tex, display: true, raw: block });

                    return before + "\n\nzzmathzz" + (mathItems.length - 1) + "zz\n\n";
                }
            );

            // 3. Maths inside a sentence:  \( ... \)
            work = work.replace(
                /\\\(([\s\S]+?)\\\)/g,
                (match, tex) => {
                    mathItems.push({
                        tex: tex.trim(),
                        display: false,
                        raw: match
                    });

                    return "zzmathzz" + (mathItems.length - 1) + "zz";
                }
            );

            // 4. Maths inside a sentence:  $ ... $
            //    (prices like "$5 and $10" are left alone)
            work = work.replace(
                /(^|[^\\$])\$([^\n$]+?)\$(?![\d$])/g,
                (match, before, tex) => {
                    const trimmed = tex.trim();

                    if (!trimmed) return match;

                    // "$ x $" with spaces inside counts as maths only when it
                    // looks like LaTeX, so prices like "$5 and $ 10" stay text.
                    if (tex !== trimmed && !/[\\^_{}=]/.test(tex)) {
                        return match;
                    }

                    mathItems.push({
                        tex: trimmed,
                        display: false,
                        raw: match.slice(before.length)
                    });

                    return before + "zzmathzz" + (mathItems.length - 1) + "zz";
                }
            );

            // 5. Put the code back.
            work = work.replace(
                /zzcodezz(\d+)zz/g,
                (match, index) => codeItems[Number(index)] ?? match
            );

            // 6. Markdown. breaks:true keeps every line break.
            let html = window.DOMPurify.sanitize(
                window.marked.parse(work, { breaks: true, gfm: true })
            );

            // 7. Put the drawn maths back.
            html = html.replace(
                /zzmathzz(\d+)zz/g,
                (match, index) => {
                    const item = mathItems[Number(index)];

                    if (!item) return match;

                    if (!window.katex) return escapeText(item.raw);

                    return renderFormula(item.tex, item.display);
                }
            );

            return html;

        } catch (error) {
            console.warn("Math render error:", error);

            return typeof originalRenderMarkdown === "function"
                ? originalRenderMarkdown(source)
                : escapeText(source).replace(/\n/g, "<br>");
        }
    }

    // script.js calls renderMarkdown() by name, so replacing it is enough.
    window.renderMarkdown = renderMarkdownWithMath;

    // ---------- voice: do not read formulas aloud ----------

    const originalSpeakText = window.speakText;

    if (typeof originalSpeakText === "function") {
        window.speakText = function (text) {
            const spoken = String(text ?? "")
                .replace(/\$\$[\s\S]*?\$\$/g, " formula ")
                .replace(/\\\[[\s\S]*?\\\]/g, " formula ")
                .replace(/\\\([\s\S]*?\\\)/g, " formula ")
                .replace(/\$[^\n$]+\$/g, " formula ");

            return originalSpeakText(spoken);
        };
    }

    // If chat messages were drawn before this file loaded, draw them again.
    try {
        const appBox = document.getElementById("app-container");

        if (
            appBox &&
            !appBox.hidden &&
            typeof window.renderMessages === "function"
        ) {
            window.renderMessages();
        }
    } catch (error) {
        console.warn("Re-render skipped:", error);
    }

    console.log("SmartMate math renderer ready.");

})();
