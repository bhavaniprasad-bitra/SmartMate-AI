 /* =========================================================
   SMARTMATE AI - STUDY TOOLS
   Put this file in the same folder as server.js (backend)
   or next to index.html. The server adds it to the page
   automatically, so index.html and script.js are NOT edited.

   What it adds above the message box:
   1. Level picker   : 10th Class / Intermediate / B.Tech / M.Tech
   2. Subject picker : Maths, Physics, DBMS, Java, DLD ...
   3. One-tap study buttons:
        Quiz, Important Qs, Summary, Flashcards,
        Explain simply, Practice
   The level and subject are sent with every question, so
   SmartMate explains at the right depth for the right subject.
========================================================= */

"use strict";

(function () {

    // These lists must match the lists in server.js.
    const LEVELS = ["10th Class", "Intermediate", "B.Tech", "M.Tech"];

    const SUBJECTS = [
        "Maths", "Physics", "Chemistry", "Biology", "English",
        "Social Studies", "BEEE", "C Programming", "C++", "Java", "Python",
        "HTML/CSS/Web", "Data Structures", "DLD", "DBMS",
        "Operating Systems", "Computer Networks", "Computer Architecture",
        "Electronics", "Mechanical", "Civil", "Other"
    ];

    const KEY_LEVEL = "smartmate_student_level";
    const KEY_SUBJECT = "smartmate_student_subject";

    function load(key) {
        try {
            return localStorage.getItem(key) || "";
        } catch (error) {
            return "";
        }
    }

    function save(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            // Storage can be blocked. The app still works without it.
        }
    }

    // ---------- the study buttons ----------

    const CHIPS = [
        {
            label: "📝 Quiz",
            make: about =>
                "Create a 10-question multiple choice quiz on: " + about +
                ". Give 4 options (A, B, C, D) for each question and put " +
                "the answer key with a one-line reason at the end."
        },
        {
            label: "❓ Important Qs",
            make: about =>
                "List the most important exam questions on: " + about +
                ", grouped as 2-mark, 5-mark and 10-mark questions."
        },
        {
            label: "📚 Summary",
            make: about =>
                "Give a short revision summary of: " + about +
                " with key points, definitions and formulas."
        },
        {
            label: "🧠 Flashcards",
            make: about =>
                "Make 10 flashcards (Q and A) on: " + about + "."
        },
        {
            label: "👶 Explain simply",
            make: about =>
                "Explain this in very simple words with a real-life " +
                "example, step by step: " + about
        },
        {
            label: "🏋️ Practice",
            make: about =>
                "Give me 5 practice problems on: " + about +
                ", from easy to hard, without answers. End by saying " +
                "that I can ask for the answers."
        }
    ];

    // ---------- styles ----------

    const style = document.createElement("style");

    style.textContent = `
        .study-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            padding: 9px 12px;
            background: #0e1726;
            border-top: 1px solid rgba(148, 163, 184, 0.1);
        }

        .study-bar select {
            flex: 1 1 140px;
            min-width: 0;
            max-width: 220px;
            padding: 8px 10px;
            background: #0b1220;
            color: #e2e8f0;
            border: 1px solid #29374d;
            border-radius: 10px;
            font-size: 12px;
            outline: none;
            cursor: pointer;
        }

        .study-bar select:focus {
            border-color: #38bdf8;
        }

        .study-chips {
            display: flex;
            flex: 1 1 100%;
            gap: 6px;
            overflow-x: auto;
            padding-bottom: 2px;
        }

        .study-chip {
            flex-shrink: 0;
            padding: 7px 13px;
            background: #16253a;
            color: #bae6fd;
            border: 1px solid rgba(56, 189, 248, 0.25);
            border-radius: 999px;
            font-size: 12px;
            white-space: nowrap;
            cursor: pointer;
            transition: background 0.2s, border-color 0.2s, transform 0.15s;
        }

        .study-chip:hover {
            background: #1d3049;
            border-color: #38bdf8;
        }

        .study-chip:active {
            transform: scale(0.96);
        }

        body.light-theme .study-bar {
            background: #f1f5f9;
            border-top-color: #e2e8f0;
        }

        body.light-theme .study-bar select {
            background: #ffffff;
            color: #0f172a;
            border-color: #cbd5e1;
        }

        body.light-theme .study-chip {
            background: #e0f2fe;
            color: #0369a1;
            border-color: #bae6fd;
        }

        body.light-theme .study-chip:hover {
            background: #bae6fd;
        }
    `;

    document.head.appendChild(style);

    // ---------- build the bar ----------

    function makeSelect(id, firstLabel, values, savedValue) {
        const select = document.createElement("select");

        select.id = id;
        select.setAttribute("aria-label", firstLabel);

        const first = document.createElement("option");
        first.value = "";
        first.textContent = firstLabel;
        select.appendChild(first);

        values.forEach(value => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });

        select.value = values.includes(savedValue) ? savedValue : "";

        return select;
    }

    const inputArea = document.querySelector(".chat-input-area");

    if (!inputArea || !inputArea.parentNode) {
        console.warn("Study tools: message box not found.");
        return;
    }

    const levelSelect = makeSelect(
        "study-level",
        "🎓 Level: Auto",
        LEVELS,
        load(KEY_LEVEL)
    );

    const subjectSelect = makeSelect(
        "study-subject",
        "📘 Subject: Auto",
        SUBJECTS,
        load(KEY_SUBJECT)
    );

    levelSelect.addEventListener("change", () => {
        save(KEY_LEVEL, levelSelect.value);
    });

    subjectSelect.addEventListener("change", () => {
        save(KEY_SUBJECT, subjectSelect.value);
    });

    const chipRow = document.createElement("div");
    chipRow.className = "study-chips";

    CHIPS.forEach(chip => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "study-chip";
        button.textContent = chip.label;

        button.addEventListener("click", () => {
            const input = document.getElementById("user-input");
            const send = document.getElementById("send-btn");

            if (!input || !send || send.disabled) return;

            const topic = (input.value || "").trim();

            const about = topic ||
                "the uploaded document, or the topic we are discussing";

            input.value = chip.make(about);
            input.dispatchEvent(new Event("input", { bubbles: true }));

            send.click();
        });

        chipRow.appendChild(button);
    });

    const bar = document.createElement("div");
    bar.id = "study-bar";
    bar.className = "study-bar";

    bar.appendChild(levelSelect);
    bar.appendChild(subjectSelect);
    bar.appendChild(chipRow);

    inputArea.parentNode.insertBefore(bar, inputArea);

    // ---------- send level and subject with every question ----------

    const originalFetch = window.fetch.bind(window);

    window.fetch = function (input, init) {
        try {
            const url = typeof input === "string"
                ? input
                : (input && input.url) || "";

            if (
                url.indexOf("/api/chat") !== -1 &&
                init &&
                typeof init.body === "string"
            ) {
                const body = JSON.parse(init.body);

                if (levelSelect.value) body.studentLevel = levelSelect.value;
                if (subjectSelect.value) body.studentSubject = subjectSelect.value;

                init = Object.assign({}, init, { body: JSON.stringify(body) });
            }
        } catch (error) {
            // If anything goes wrong, send the original request unchanged.
        }

        return originalFetch(input, init);
    };

    console.log("SmartMate study tools ready.");

})();
