/* =========================================================
   SMARTMATE AI - COMPLETE UPDATED SCRIPT.JS
   AUTH / OTP / CHAT / STREAM / HISTORY / THINK MODE
   VOICE / PDF / SETTINGS / MOBILE SIDEBAR
   FRONTEND STABILITY UPGRADE
   + FILE ATTACHMENT CHIPS (SERVER UPLOAD: PDF / DOCX / TXT / IMAGE)
========================================================= */

"use strict";
 
// =========================================================
// 1. HELPERS & ELEMENTS
// =========================================================

const $ = id => document.getElementById(id);

const sendBtn = $("send-btn");
const userInput = $("user-input");
const chatBox = $("chat-box");
const newChatBtn = $("new-chat-btn");
const chatHistory = $("chat-history");

const authScreen = $("auth-screen");
const appContainer = $("app-container");
const welcomeScreen = $("welcome-screen");
const mobileSidebarToggle = $("mobile-sidebar-toggle");

const authSubmitBtn = $("auth-submit-btn");
const authSwitchBtn = $("auth-switch-btn");
const authSwitchText = $("auth-switch-text");
const authMessage = $("auth-message");

const signupNameGroup = $("signup-name-group");
const signupName = $("signup-name");
const signupAgeGroup = $("signup-age-group");
const signupAge = $("signup-age");
const authEmail = $("auth-email");

const signupSendOtpGroup = $("signup-send-otp-group");
const sendOtpBtn = $("send-otp-btn");
const signupOtpGroup = $("signup-otp-group");
const signupOtp = $("signup-otp");

const passwordGroup = $("password-group");
const passwordToggleGroup = $("password-toggle-group");
const forgotPasswordBtn = $("forgot-password-btn");

const settingsBtn = $("settings-btn");
const themeSelect = $("theme-select");
const languageSelect = $("language-select");
const voiceToggle = $("voice-toggle");
const animationToggle = $("animation-toggle");

const profileName = $("profile-name");
const profileEmail = $("profile-email");

const micBtn = $("mic-btn");
const voiceLanguage = $("voice-language");
const voiceToggleBtn = $("voice-toggle-btn");
const stopVoiceBtn = $("stop-voice-btn");
const voiceStatus = $("voice-status");

const cameraInput = $("camera-input");
const photosInput = $("photos-input");
const filesInput = $("files-input");

const thinkBtn = $("think-btn");
const logoutBtn = $("logout-btn");

const stopGeneratingBtn = $("stop-generating-btn");
const downloadChatBtn = $("download-chat-btn");
const pluginsBtn = $("plugins-btn");

// NEW: attachment chip bar
const attachmentBar = $("attachment-bar");

const STORAGE_KEYS = {
    user: "smartmate_user",
    chats: "smartmate_chats",
    activeChat: "smartmate_active_chat",
    theme: "smartmate_theme",
    language: "smartmate_language",
    voice: "smartmate_voice",
    animation: "smartmate_animation"
};

const SETTINGS_KEYS = {
    notifications: "smartmate_notifications",
    autoFocus: "smartmate_auto_focus",
    enterSend: "smartmate_enter_send",
    customStyle: "smartmate_assistant_style",
    customInstructions: "smartmate_custom_instructions",
    voiceLanguage: "smartmate_voice_language"
};

// NEW: attachment limits
const MAX_ATTACHMENTS = 3;
const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10 MB (same as server)

// =========================================================
// 2. GLOBAL STATE
// =========================================================

let isSignupMode = false;
let isThinkingMode = false;
let isSending = false;
let isVoiceEnabled = false;

let recognition = null;
let currentAbortController = null;
let smartMateInitialized = false;

let currentUser = null;
let chats = [];
let activeChatId = null;

let otpSent = false;
let otpRequestInProgress = false;

let otpCountdownInterval = null;
let otpResendSeconds = 60;
let otpExpiresAt = 0;
let otpEmail = "";

// NEW: files waiting to be sent. Each item:
// { id, chatId, name, kind, fileId, status }  status = "loading" | "ready"
let attachments = [];

// =========================================================
// 3. STORAGE HELPERS
// =========================================================

let storageWarningShown = false;

function warnStorageProblem(error) {
    console.error("Storage error:", error);

    if (storageWarningShown) return;
    storageWarningShown = true;

    alert(
        "Chats cannot be saved on this browser/app.\n\n" +
        "Reason: " + (error && error.message ? error.message : "storage blocked") + "\n\n" +
        "Fix: turn off private/incognito mode, or enable DOM storage " +
        "if this is a WebView/APK app."
    );
}

function saveData(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        warnStorageProblem(error);
    }
}

// Runs once at startup: checks that localStorage really persists
function checkStorageHealth() {
    try {
        localStorage.setItem("smartmate_test", "ok");

        if (localStorage.getItem("smartmate_test") !== "ok") {
            throw new Error("localStorage did not return saved value");
        }

        localStorage.removeItem("smartmate_test");
    } catch (error) {
        warnStorageProblem(error);
    }

    if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
    }

    console.log(
        "Storage origin:", location.origin,
        "| saved chats:",
        (loadData(STORAGE_KEYS.chats, []) || []).length
    );
}

function loadData(key, fallback = null) {
    try {
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : fallback;
    } catch (error) {
        console.error("Storage read error:", error);
        return fallback;
    }
}

function createId() {
    return Date.now().toString(36) +
        Math.random().toString(36).slice(2, 8);
}

// ---------------------------------------------------------
// SERVER CHAT SYNC
// Chats are saved on the server per logged-in user, so they
// survive new Cloudflare links, new devices and cleared browsers.
// localStorage is only a local cache.
// ---------------------------------------------------------
const CHATS_OWNER_KEY = "smartmate_chats_owner";

let chatsSyncedFromServer = false;
let chatSaveTimer = null;

async function pushChatsToServer(useKeepalive = false) {
    if (!currentUser || !chatsSyncedFromServer) return;

    try {
        const response = await fetch("/api/chats", {
            method: "POST",
            credentials: "same-origin",
            keepalive: useKeepalive,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chats })
        });

        if (!response.ok) {
            console.error("Server chat save failed:", response.status);
        }
    } catch (error) {
        console.error("Server chat save error:", error);
    }
}

function flushChatSave() {
    if (chatSaveTimer) {
        clearTimeout(chatSaveTimer);
        chatSaveTimer = null;
    }

    return pushChatsToServer();
}

function saveChats() {
    saveData(STORAGE_KEYS.chats, chats);

    if (chatSaveTimer) clearTimeout(chatSaveTimer);

    chatSaveTimer = setTimeout(() => {
        chatSaveTimer = null;
        pushChatsToServer();
    }, 800);
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && chatSaveTimer) {
        clearTimeout(chatSaveTimer);
        chatSaveTimer = null;
        pushChatsToServer(true);
    }
});

function getActiveChat() {
    return chats.find(chat => chat.id === activeChatId);
}

// =========================================================
// 4. WELCOME / CHAT VIEW
// =========================================================

function showWelcomeScreen() {
    if (welcomeScreen) {
        welcomeScreen.hidden = true;
        welcomeScreen.style.display = "none";
    }

    if (chatBox) {
        chatBox.hidden = false;
        chatBox.style.display = "";
    }
}

function showWelcomeScreenForEmptyChat() {
    if (welcomeScreen) {
        welcomeScreen.hidden = false;
        welcomeScreen.style.display = "";
    }

    if (chatBox) {
        chatBox.innerHTML = "";
        chatBox.hidden = true;
        chatBox.style.display = "none";
    }
}

function updateChatView() {
    const chat = getActiveChat();

    if (!chat || !chat.messages || !chat.messages.length) {
        showWelcomeScreenForEmptyChat();
    } else {
        showWelcomeScreen();
    }
}

// =========================================================
// 5. SUGGESTION CARDS
// =========================================================

function initializeSuggestionCards() {
    document.querySelectorAll(".suggestion-card").forEach(card => {
        card.addEventListener("click", () => {
            const prompt = card.getAttribute("data-prompt");

            if (!prompt || !userInput || isSending) return;

            showWelcomeScreen();

            userInput.value = prompt;
            userInput.focus();
            autoResizeInput();
        });
    });
}

// =========================================================
// 6. MOBILE SIDEBAR
// =========================================================

function getSidebarElement() {
    return (
        $("sidebar") ||
        document.querySelector(".sidebar") ||
        document.querySelector(".app-sidebar")
    );
}

function toggleMobileSidebar() {
    const sidebar = getSidebarElement();

    const isOpen = sidebar
        ? sidebar.classList.contains("open") ||
          sidebar.classList.contains("active")
        : appContainer?.classList.contains("sidebar-open");

    if (isOpen) {
        closeMobileSidebar();
        return;
    }

    sidebar?.classList.add("open", "active");
    appContainer?.classList.add("sidebar-open");

    mobileSidebarToggle?.setAttribute("aria-expanded", "true");
    mobileSidebarToggle?.setAttribute("aria-label", "Close sidebar");
}

function closeMobileSidebar() {
    const sidebar = getSidebarElement();

    sidebar?.classList.remove("open", "active");
    appContainer?.classList.remove("sidebar-open");

    mobileSidebarToggle?.setAttribute("aria-expanded", "false");
    mobileSidebarToggle?.setAttribute("aria-label", "Open sidebar");
}

mobileSidebarToggle?.addEventListener(
    "click",
    toggleMobileSidebar
);

closeMobileSidebar();

// =========================================================
// 7. INPUT RESIZE
// =========================================================

function autoResizeInput() {
    if (!userInput) return;

    userInput.style.height = "auto";
    userInput.style.height =
        Math.min(userInput.scrollHeight, 180) + "px";
}

userInput?.addEventListener("input", autoResizeInput);

// =========================================================
// 8. AUTH MESSAGE
// =========================================================

function showAuthMessage(message, isError = true) {
    if (!authMessage) return;

    authMessage.textContent = message;
    authMessage.style.color =
        isError ? "#e05252" : "#22a06b";
}

// =========================================================
// 9. OTP COUNTDOWN
// =========================================================

function stopOtpCountdown() {
    if (otpCountdownInterval) {
        clearInterval(otpCountdownInterval);
        otpCountdownInterval = null;
    }
}

function expireOtp() {
    stopOtpCountdown();

    otpSent = false;
    otpExpiresAt = 0;
    otpResendSeconds = 0;

    if (signupOtp) signupOtp.value = "";

    if (sendOtpBtn) {
        sendOtpBtn.disabled = false;
        sendOtpBtn.textContent = "Resend OTP";
    }

    showAuthMessage("OTP expired. Please request a new OTP.");
}

function startOtpCountdown(seconds = 60) {
    stopOtpCountdown();

    otpResendSeconds = seconds;
    otpExpiresAt = Date.now() + seconds * 1000;

    if (sendOtpBtn) {
        sendOtpBtn.disabled = true;
        sendOtpBtn.textContent = `Resend OTP  ${seconds}s`;
    }

    otpCountdownInterval = setInterval(() => {
        const remaining = Math.max(
            0,
            Math.ceil((otpExpiresAt - Date.now()) / 1000)
        );

        otpResendSeconds = remaining;

        if (remaining > 0) {
            if (sendOtpBtn) {
                sendOtpBtn.disabled = true;
                sendOtpBtn.textContent =
                    `Resend OTP in ${remaining}s`;
            }
        } else {
            expireOtp();
        }
    }, 250);
}

function resetOtpState() {
    otpSent = false;
    otpExpiresAt = 0;
    otpEmail = "";
    otpResendSeconds = 60;

    stopOtpCountdown();

    if (signupOtp) signupOtp.value = "";
    if (signupOtpGroup) signupOtpGroup.hidden = true;

    if (authSubmitBtn) {
        authSubmitBtn.disabled = false;
        authSubmitBtn.textContent = isSignupMode
            ? "Verify & Create Account"
            : "Verify & Sign In";
    }

    if (sendOtpBtn) {
        sendOtpBtn.disabled = false;
        sendOtpBtn.textContent = "Send OTP";
    }
}

// =========================================================
// 10. AUTH SCREEN
// =========================================================

function updateAuthScreen() {
    if (signupNameGroup) signupNameGroup.hidden = !isSignupMode;
    if (signupAgeGroup) signupAgeGroup.hidden = !isSignupMode;

    if (signupSendOtpGroup) signupSendOtpGroup.hidden = false;

    if (passwordGroup) passwordGroup.hidden = true;
    if (passwordToggleGroup) passwordToggleGroup.hidden = true;
    if (forgotPasswordBtn) forgotPasswordBtn.hidden = true;

    if (authSubmitBtn) {
        authSubmitBtn.textContent = isSignupMode
            ? "Verify & Create Account"
            : "Verify & Sign In";
    }

    if (authSwitchText) {
        authSwitchText.textContent = isSignupMode
            ? "Already have an account?"
            : "Don't have an account?";
    }

    if (authSwitchBtn) {
        authSwitchBtn.textContent = isSignupMode
            ? "Sign In"
            : "Sign Up";
    }

    resetOtpState();
    showAuthMessage("");
}

authSwitchBtn?.addEventListener("click", () => {
    isSignupMode = !isSignupMode;
    updateAuthScreen();
});

// =========================================================
// 11. AUTH VALIDATION
// =========================================================

function validateAuthDetails() {
    const email = authEmail?.value.trim() || "";

    if (!email) {
        showAuthMessage("Please enter your email address.");
        return false;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
        showAuthMessage("Please enter a valid email address.");
        return false;
    }

    if (isSignupMode) {
        const name = signupName?.value.trim() || "";
        const age = Number(signupAge?.value);

        if (!name) {
            showAuthMessage("Please enter your full name.");
            return false;
        }

        if (!Number.isInteger(age) || age < 1 || age > 120) {
            showAuthMessage("Please enter a valid age.");
            return false;
        }
    }

    return true;
}

// =========================================================
// 12. AUTH API
// =========================================================

async function authApi(endpoint, payload) {
    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload)
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        throw new Error("Invalid server response.");
    }

    if (!response.ok || data.success === false) {
        throw new Error(
            data.message || data.error || "Authentication request failed."
        );
    }

    return data;
}

authEmail?.addEventListener("input", () => {
    const currentEmail = authEmail.value.trim();

    if (
        otpEmail &&
        currentEmail.toLowerCase() !== otpEmail.toLowerCase()
    ) {
        resetOtpState();
        showAuthMessage("Email changed. Please request a new OTP.");
    }
});

// =========================================================
// 13. SEND OTP
// =========================================================

async function handleSendOtp() {
    if (otpRequestInProgress) return;
    if (otpSent && otpExpiresAt > Date.now()) return;

    showAuthMessage("");

    if (!validateAuthDetails()) return;

    const email = authEmail.value.trim();

    let payload = { email };
    let endpoint;

    if (isSignupMode) {
        payload.name = signupName.value.trim();
        payload.age = Number(signupAge.value);
        endpoint = "/api/auth/signup/send-otp";
    } else {
        endpoint = "/api/auth/signin/send-otp";
    }

    otpRequestInProgress = true;

    if (sendOtpBtn) {
        sendOtpBtn.disabled = true;
        sendOtpBtn.textContent = "Sending...";
    }

    try {
        const data = await authApi(endpoint, payload);

        otpSent = true;
        otpEmail = email;

        if (signupOtpGroup) signupOtpGroup.hidden = false;

        if (authSubmitBtn) {
            authSubmitBtn.textContent = isSignupMode
                ? "Verify & Create Account"
                : "Verify & Sign In";
        }

        showAuthMessage(
            data.message || "OTP sent successfully. Please check your email.",
            false
        );

        signupOtp?.focus();
        startOtpCountdown(60);

    } catch (error) {
        console.error("OTP sending error:", error);
        showAuthMessage(error.message || "Unable to send OTP.");

        if (sendOtpBtn) {
            sendOtpBtn.disabled = false;
            sendOtpBtn.textContent =
                otpSent ? "Resend OTP" : "Send OTP";
        }
    } finally {
        otpRequestInProgress = false;
    }
}

sendOtpBtn?.addEventListener("click", handleSendOtp);

// =========================================================
// 14. VERIFY OTP
// =========================================================

async function handleAuthSubmit() {
    showAuthMessage("");

    if (!validateAuthDetails()) return;

    if (!otpSent) {
        showAuthMessage("Please send OTP first.");
        return;
    }

    if (!otpExpiresAt || Date.now() >= otpExpiresAt) {
        expireOtp();
        return;
    }

    const email = authEmail.value.trim();

    if (email.toLowerCase() !== otpEmail.toLowerCase()) {
        resetOtpState();
        showAuthMessage("Email changed. Please request a new OTP.");
        return;
    }

    const otp = signupOtp?.value.trim() || "";

    if (!/^\d{6}$/.test(otp)) {
        showAuthMessage("Please enter the valid 6-digit OTP.");
        return;
    }

    let endpoint;
    let payload = { email, otp };

    if (isSignupMode) {
        payload.name = signupName.value.trim();
        payload.age = Number(signupAge.value);
        endpoint = "/api/auth/signup/verify-otp";
    } else {
        endpoint = "/api/auth/signin/verify-otp";
    }

    if (authSubmitBtn) {
        authSubmitBtn.disabled = true;
        authSubmitBtn.textContent = "Verifying...";
    }

    try {
        const data = await authApi(endpoint, payload);

        if (!data.user) {
            throw new Error("Server did not return account information.");
        }

        currentUser = {
            id: data.user.id || "",
            name: data.user.name || "User",
            email: data.user.email || email,
            age: data.user.age ?? null
        };

        saveData(STORAGE_KEYS.user, currentUser);

        stopOtpCountdown();
        otpSent = false;
        otpExpiresAt = 0;
        otpEmail = "";

        showAuthMessage(
            data.message || "Authentication successful!",
            false
        );

        showApp();

    } catch (error) {
        console.error("Authentication error:", error);
        showAuthMessage(error.message || "OTP verification failed.");
    } finally {
        if (authSubmitBtn) {
            authSubmitBtn.disabled = false;
            authSubmitBtn.textContent = isSignupMode
                ? "Verify & Create Account"
                : "Verify & Sign In";
        }
    }
}

authSubmitBtn?.addEventListener("click", handleAuthSubmit);

// =========================================================
// 15. APP / LOGIN
// =========================================================

function showApp() {
    stopOtpCountdown();

    if (authScreen) {
        authScreen.hidden = true;
        authScreen.style.display = "none";
    }

    if (appContainer) {
        appContainer.hidden = false;
        appContainer.style.display = "flex";
    }

    if (profileName && currentUser) {
        profileName.textContent = currentUser.name || "User";
    }

    if (profileEmail && currentUser) {
        profileEmail.textContent = currentUser.email || "";
    }

    updateAccountSettings();
    initializeChats();
    applySavedSettings();
}

function showLogin() {
    if (authScreen) {
        authScreen.hidden = false;
        authScreen.style.display = "flex";
    }

    if (appContainer) {
        appContainer.hidden = true;
        appContainer.style.display = "none";
    }
}

// =========================================================
// 16. AUTH SESSION
// =========================================================

async function checkAuthSession() {
    try {
        const response = await fetch("/api/auth/me", {
            method: "GET",
            credentials: "same-origin"
        });

        if (!response.ok) {
            currentUser = null;
            localStorage.removeItem(STORAGE_KEYS.user);
            showLogin();
            updateAuthScreen();
            return;
        }

        const data = await response.json();

        if (data.user) {
            currentUser = data.user;
            saveData(STORAGE_KEYS.user, currentUser);
            showApp();
        } else {
            currentUser = null;
            localStorage.removeItem(STORAGE_KEYS.user);
            showLogin();
            updateAuthScreen();
        }
    } catch (error) {
        console.error("Session check error:", error);
        currentUser = null;
        showLogin();
        updateAuthScreen();
    }
}

// =========================================================
// 17. LOGOUT
// =========================================================

async function logout() {
    try {
        await flushChatSave();
    } catch (_) {}

    try {
        await fetch("/api/auth/logout", {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (error) {
        console.error("Logout error:", error);
    }

    currentUser = null;
    localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.removeItem(STORAGE_KEYS.chats);
    localStorage.removeItem(STORAGE_KEYS.activeChat);
    localStorage.removeItem(CHATS_OWNER_KEY);
    chats = [];
    activeChatId = null;
    chatsSyncedFromServer = false;
    isSignupMode = false;

    stopGenerating();
    clearAttachments(); // NEW

    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    resetOtpState();
    updateAuthScreen();
    closeModalById("settings-modal");
    showLogin();
}

// =========================================================
// 18. CHAT INITIALIZATION & HISTORY
// =========================================================

async function initializeChats() {
    chatsSyncedFromServer = false;

    const localChats = loadData(STORAGE_KEYS.chats, []);
    const localOwner = localStorage.getItem(CHATS_OWNER_KEY);
    const ownerMatches = !localOwner || localOwner === currentUser.id;

    chats = [];

    try {
        const response = await fetch("/api/chats", {
            method: "GET",
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("HTTP " + response.status);
        }

        const data = await response.json();
        const serverChats = Array.isArray(data.chats) ? data.chats : [];

        if (serverChats.length > 0) {
            chats = serverChats;
        } else if (
            ownerMatches &&
            Array.isArray(localChats) &&
            localChats.length > 0
        ) {
            // First time: move old browser chats to the server.
            chats = localChats;
        }

        chatsSyncedFromServer = true;
    } catch (error) {
        console.error("Server chat load error:", error);

        // Server unreachable: show local cache only if it is this user's.
        if (ownerMatches && Array.isArray(localChats)) {
            chats = localChats;
        }
    }

    localStorage.setItem(CHATS_OWNER_KEY, currentUser.id);
    saveData(STORAGE_KEYS.chats, chats);

    if (chatsSyncedFromServer && chats.length > 0) {
        pushChatsToServer();
    }

    activeChatId = loadData(STORAGE_KEYS.activeChat, null);

    // New device / new link: open the most recent chat instead of
    // creating an extra empty one.
    if (!getActiveChat() && chats.length > 0) {
        activeChatId = chats[0].id;
        saveData(STORAGE_KEYS.activeChat, activeChatId);
    }

    if (!getActiveChat()) {
        createNewChat();
    } else {
        renderChatHistory();
        renderMessages();
    }
}

function createNewChat() {
    if (isSending) stopGenerating();

    clearAttachments(); // NEW

    const chat = {
        id: createId(),
        title: "New Chat",
        messages: [],
        createdAt: Date.now()
    };

    chats.unshift(chat);
    activeChatId = chat.id;

    saveChats();
    saveData(STORAGE_KEYS.activeChat, activeChatId);

    renderChatHistory();
    renderMessages();
    closeMobileSidebar();

    if (userInput) {
        userInput.value = "";
        autoResizeInput();

        if (loadData(SETTINGS_KEYS.autoFocus, true)) {
            userInput.focus();
        }
    }
}

newChatBtn?.addEventListener("click", createNewChat);

// CHAT HISTORY DISPLAY

function renderChatHistory() {
    if (!chatHistory) return;

    chatHistory.innerHTML = "";

    chats.forEach(chat => {
        const item = document.createElement("div");
        item.className = "chat-history-item";

        if (chat.id === activeChatId) {
            item.classList.add("active");
        }

        const title = document.createElement("span");
        title.textContent = chat.title || "New Chat";
        title.className = "chat-title"; 

        const deleteBtn = document.createElement("button");
        deleteBtn.textContent = "×";
        deleteBtn.className = "delete-chat-btn";
        deleteBtn.title = "Delete chat";

        item.appendChild(title);
        item.appendChild(deleteBtn);

        title.addEventListener("click", () => {
            if (isSending) return;
             if (activeChatId === chat.id) return;

             activeChatId = chat.id;
            saveData(STORAGE_KEYS.activeChat, activeChatId);

            chatHistory.querySelectorAll(".chat-history-item")
            .forEach(el => el.classList.remove("active"));

            item.classList.add("active");

            clearAttachments(); // NEW

            renderMessages();
            closeMobileSidebar();
        });

        deleteBtn.addEventListener("click", event => {
            event.stopPropagation();

            if (activeChatId === chat.id) clearAttachments(); // NEW

            chats = chats.filter(c => c.id !== chat.id);

            if (activeChatId === chat.id) {
                activeChatId = chats.length ? chats[0].id : null;
            }

            if (!activeChatId) {
                createNewChat();
                return;
            }

            saveChats();
            saveData(STORAGE_KEYS.activeChat, activeChatId);

            renderChatHistory();
            renderMessages();
        });

        chatHistory.appendChild(item);
    });
}

// =========================================================
// 19. MESSAGE RENDERING
// =========================================================

function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function renderMarkdown(text) {
    const source = String(text ?? "");

    if (window.marked && window.DOMPurify) {
        try {
            return window.DOMPurify.sanitize(
                window.marked.parse(source)
            );
        } catch (error) {
            console.warn("Markdown render error:", error);
        }
    }

    return escapeHTML(source).replace(/\n/g, "<br>");
}

// NEW: icon for a file type
function getFileIcon(kind) {
    if (kind === "pdf" || kind === "docx") return "📄";
    if (kind === "txt") return "📝";
    if (kind === "image") return "🖼️";
    return "📎";
}

// NEW: small read-only chip shown inside a chat message
function createMessageChip(file) {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";

    const icon = document.createElement("span");
    icon.className = "chip-icon";
    icon.textContent = getFileIcon(file.kind);

    const info = document.createElement("div");
    info.className = "chip-info";

    const name = document.createElement("span");
    name.className = "chip-name";
    name.textContent = file.name;

    const status = document.createElement("span");
    status.className = "chip-status";
    status.textContent = (file.kind || "file").toUpperCase();

    info.appendChild(name);
    info.appendChild(status);
    chip.appendChild(icon);
    chip.appendChild(info);

    return chip;
}
function createCopyButton(text) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "📋 Copy";

    btn.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const ta = document.createElement("textarea");
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
        }

        btn.textContent = "✅ Copied";
        setTimeout(() => { btn.textContent = "📋 Copy"; }, 1500);
    });

    return btn;
}
function createMessageElement(message) {
    const wrapper = document.createElement("div");

    wrapper.className = message.role === "user"
        ? "message user-message"
        : "message assistant-message";

    // NEW: show file chips only (never the extracted text)
    if (message.attachments && message.attachments.length) {
        const chipRow = document.createElement("div");
        chipRow.style.display = "flex";
        chipRow.style.flexWrap = "wrap";
        chipRow.style.gap = "8px";
        chipRow.style.marginBottom = message.content ? "8px" : "0";

        message.attachments.forEach(file => {
            chipRow.appendChild(createMessageChip(file));
        });

        wrapper.appendChild(chipRow);
    }

    if (message.content) {
        const content = document.createElement("div");
        content.className = "message-content";
        content.innerHTML = renderMarkdown(message.content);
        wrapper.appendChild(content);
    }
    if (message.images && message.images.length) {
        message.images.forEach(image => {
            if (image && typeof image.url === "string" && image.url.startsWith("/api/image/")) {
                wrapper.appendChild(createGeneratedImageElement(image));
            }
        });
    }

    if (message.role === "assistant" && message.content && !(message.images && message.images.length)) {
        wrapper.appendChild(createCopyButton(message.content));
    }
    return wrapper;
}

function renderMessages() {
    if (!chatBox) return;

    const chat = getActiveChat();

    if (!chat || !chat.messages || !chat.messages.length) {
        showWelcomeScreenForEmptyChat();
        return;
    }

    showWelcomeScreen();
    chatBox.innerHTML = "";

    const fragment = document.createDocumentFragment();

    chat.messages.forEach(message => {
        fragment.appendChild(createMessageElement(message));
    });

    chatBox.appendChild(fragment);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function updateLastAssistantMessage(element, text) {
    if (!element) return;

    element.innerHTML = renderMarkdown(text);

    if (chatBox) {
        chatBox.scrollTop = chatBox.scrollHeight;
    }
}

// =========================================================
// 20. SYSTEM PROMPT / CUSTOMIZATION
// =========================================================

function getSystemPrompt() {
    const language =
        languageSelect?.value ||
        loadData(STORAGE_KEYS.language, "auto");

    let languageInstruction =
        "Reply in the same language used by the user. Understand English, Telugu, and Hindi.";

    if (language === "english") {
        languageInstruction = "Always reply in English.";
    } else if (language === "telugu") {
        languageInstruction = "Reply in Telugu using simple Telugu language.";
    } else if (language === "hindi") {
        languageInstruction = "Always reply in Hindi.";
    }

    const style = loadData(SETTINGS_KEYS.customStyle, "balanced");
    const customInstructions = loadData(
        SETTINGS_KEYS.customInstructions,
        ""
    );

    let styleInstruction = "";

    if (style === "friendly") {
        styleInstruction = "Use a warm, friendly, conversational tone.";
    } else if (style === "professional") {
        styleInstruction = "Use a professional, polished tone.";
    } else if (style === "creative") {
        styleInstruction = "Use creative, imaginative and engaging explanations.";
    } else if (style === "concise") {
        styleInstruction = "Keep answers concise and direct unless detail is requested.";
    } else {
        styleInstruction = "Use a balanced, natural, helpful tone.";
    }

    return `
You are SmartMate AI, a helpful AI assistant.

Rules:
- ${languageInstruction}
- ${styleInstruction}
- Explain concepts clearly and step by step when needed.
- Use simple language.
- For coding questions, provide correct and practical code.
- Do not invent facts.
- If you are unsure, say so.
- Keep answers relevant to the user's question.

Additional user instructions:
${customInstructions || "No additional instructions."}
`;
}

// NEW: text the AI sees for one user message.
// File text is NOT added here - the server loads it using fileIds.
function buildUserContentForAI(message) {
    let text = (message.content || "").trim();

    if (!text && message.attachments && message.attachments.length) {
        text = "Please read and explain this file.";
    }

    return text;
}

// NEW: file IDs uploaded in this chat (latest 5)
function collectFileIds(chat) {
    const ids = [];

    chat.messages.forEach(message => {
        if (message.role !== "user" || !message.attachments) return;

        message.attachments.forEach(file => {
            if (file.fileId && !ids.includes(file.fileId)) {
                ids.push(file.fileId);
            }
        });
    });

    return ids.slice(-5);
}

function buildAIMessages(chat) {
    const messages = [{
        role: "system",
        content: getSystemPrompt()
    }];

    if (isThinkingMode) {
        messages.push({
            role: "system",
            content:
                "Think carefully before answering. Check your reasoning " +
                "and provide a clear, accurate final answer. Do not expose " +
                "private internal reasoning."
        });
    }

    const recentMessages = chat.messages.slice(-20);

    recentMessages.forEach(message => {
        if (message.role !== "user" && message.role !== "assistant") return;

        const content = message.role === "user"
            ? buildUserContentForAI(message)
            : (typeof message.content === "string"
                ? message.content.trim()
                : "");

        if (content !== "") {
            messages.push({
                role: message.role,
                content
            });
        }
    });

    return messages;
}

// =========================================================
// 21. IMPROVED OLLAMA STREAM READER
// =========================================================

async function readOllamaStream(response, outputElement) {
    if (!response.ok) {
        let errorText = "";

        try {
            errorText = await response.text();
        } catch {
            errorText = "";
        }

        if (response.status === 504) {
            throw new Error(
                "SmartMate server timed out (504). " +
                "The model may be taking too long to respond."
            );
        }

        if (response.status === 503) {
            throw new Error(
                "SmartMate server is busy or Ollama is unavailable (503)."
            );
        }

        throw new Error(
            "Server error " + response.status +
            (errorText ? ": " + errorText : "")
        );
    }

    if (!response.body) {
        throw new Error("No response stream received from server.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";
    let fullResponse = "";
    let streamFinished = false;

    function processLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;

        let data;

        try {
            data = JSON.parse(trimmed);
        } catch {
            console.warn("Skipping invalid stream line:", trimmed);
            return;
        }

        if (data.error) {
            throw new Error(data.error);
        }

        const token =
            data.message?.content ??
            data.response ??
            "";

        if (token) {
            fullResponse += token;
            updateLastAssistantMessage(outputElement, fullResponse);
        }

        if (data.done === true) {
            streamFinished = true;
        }
    }

    try {
        while (!streamFinished) {
            const { value, done } = await reader.read();

            if (done) break;

            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";

            for (const line of lines) {
                processLine(line);
                if (streamFinished) break;
            }
        }

        // Process final incomplete line.
        buffer += decoder.decode();

        if (buffer.trim()) {
            processLine(buffer);
        }

        return fullResponse;

    } catch (error) {
        try {
            await reader.cancel();
        } catch {
            // Ignore stream cancellation errors.
        }

        throw error;
    }
}

// =========================================================
// 22. SEND MESSAGE
// =========================================================

function setSendingState(state) {
    isSending = state;

    if (sendBtn) {
        sendBtn.disabled = state;
        sendBtn.textContent = state ? "..." : "Send";
    }

    if (userInput) {
        userInput.disabled = state;
    }

    if (stopGeneratingBtn) {
        stopGeneratingBtn.hidden = !state;
    }

    // When a reply finishes, make sure graph blocks are drawn
    if (!state && typeof enhanceGraphBlocks === "function") {
        setTimeout(() => enhanceGraphBlocks(chatBox), 0);
    }
}

async function handleSendMessage() {
    if (!userInput || isSending) return;

    const messageText = userInput.value.trim();

    // NEW: wait until files finish reading
    if (attachments.some(file => file.status === "loading")) {
        alert("Please wait, the file is still being read.");
        return;
    }

    const readyFiles = attachments.filter(file => file.status === "ready");

    // NEW: allow sending with only a file attached
    if (!messageText && !readyFiles.length) return;

    let chat = getActiveChat();

    if (!chat) {
        createNewChat();
        chat = getActiveChat();
    }

    if (!chat) return;

    showWelcomeScreen();

    const userMessage = {
        role: "user",
        content: messageText,
        timestamp: Date.now()
    };

    // NEW: store only file name + fileId (text stays on the server)
    if (readyFiles.length) {
        userMessage.attachments = readyFiles.map(file => ({
            name: file.name,
            kind: file.kind,
            fileId: file.fileId
        }));
    }

    chat.messages.push(userMessage);

    if (chat.title === "New Chat") {
        const titleSource = messageText || readyFiles[0]?.name || "New Chat";

        chat.title =
            titleSource.slice(0, 35) +
            (titleSource.length > 35 ? "..." : "");
    }

    userInput.value = "";
    autoResizeInput();

    // NEW: clear chips after sending
    clearAttachments();

    saveChats();
    renderChatHistory();
    renderMessages();

    // "Create image" mode or a message that asks for a picture
    const imageFollowUp = readyFiles.length
        ? ""
        : getImageFollowUpPrompt(chat, messageText);

    if (
        !readyFiles.length &&
        (isImageMode || imageFollowUp || looksLikeImageRequest(messageText))
    ) {
        await handleImageGeneration(chat, messageText, imageFollowUp);
        return;
    }

    const assistantMessage = {
        role: "assistant",
        content: "",
        timestamp: Date.now()
    };

    chat.messages.push(assistantMessage);

    const outputElement = document.createElement("div");
    outputElement.className =
        "message assistant-message message-content";
    outputElement.textContent = "Thinking...";

    if (chatBox) {
        chatBox.appendChild(outputElement);
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    setSendingState(true);
    currentAbortController = new AbortController();

    try {
        const messages = buildAIMessages(chat);

        const response = await fetch("/api/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "same-origin",
            body: JSON.stringify({
                messages,
                chatId: chat.id,
                fileIds: collectFileIds(chat),
                thinkMode: isThinkingMode,
                options: {
                    temperature: isThinkingMode ? 0.2 : 0.4
                }
            }),
            signal: currentAbortController.signal
        });

        assistantMessage.content = "";

        const answer = await readOllamaStream(
            response,
            outputElement
        );

        assistantMessage.content = answer ||
            "I couldn't generate a response. Please try again.";

        updateLastAssistantMessage(
            outputElement,
            assistantMessage.content
        );

        if (assistantMessage.content) {
            outputElement.appendChild(
                createCopyButton(assistantMessage.content)
            );
        }

        saveChats();

        if (isVoiceEnabled && assistantMessage.content) {
            speakText(assistantMessage.content);
        }

    } catch (error) {
        console.error("Chat error:", error);

        if (error.name === "AbortError") {
            assistantMessage.content =
                assistantMessage.content.trim()
                    ? assistantMessage.content + "\n\n(Response stopped.)"
                    : "Response stopped.";
        } else {
            assistantMessage.content =
                "Sorry, I couldn't connect to SmartMate AI.\n\n" +
                "Please check:\n" +
                "1. Is the Node.js server running?\n" +
                "2. Is Ollama running?\n" +
                "3. Is llama3.2:3b installed?\n\n" +
                "Error: " + (error.message || "Unknown error");
        }

        updateLastAssistantMessage(
            outputElement,
            assistantMessage.content
        );

        saveChats();

    } finally {
        currentAbortController = null;
        setSendingState(false);

        if (userInput && loadData(SETTINGS_KEYS.autoFocus, true)) {
            userInput.focus();
        }
    }
}

sendBtn?.addEventListener("click", handleSendMessage);

// ENTER SEND

userInput?.addEventListener("keydown", event => {
    if (
        event.key === "Enter" &&
        !event.shiftKey &&
        loadData(SETTINGS_KEYS.enterSend, true)
    ) {
        event.preventDefault();
        handleSendMessage();
    }
});

// =========================================================
// 23. STOP GENERATING
// =========================================================

function stopGenerating() {
    if (currentAbortController) {
        currentAbortController.abort();
    }
}

stopGeneratingBtn?.addEventListener("click", stopGenerating);

// =========================================================
// 24. THINK MODE
// =========================================================

function updateThinkUI() {
    if (thinkBtn) {
        thinkBtn.classList.toggle("active", isThinkingMode);
        thinkBtn.textContent = isThinkingMode
            ? "◉ Think harder: ON ✓"
            : "○ Think harder: OFF";
    }

    const badge = $("think-badge");
    if (badge) badge.hidden = !isThinkingMode;
}

thinkBtn?.addEventListener("click", () => {
    isThinkingMode = !isThinkingMode;
    updateThinkUI();
});

updateThinkUI();

// =========================================================
// 25. THEME / LANGUAGE / SETTINGS
// =========================================================

function applyTheme(theme) {
    if (!theme) theme = "dark";

    document.documentElement.setAttribute("data-theme", theme);

    document.body.classList.remove("light-theme", "dark-theme");
    document.body.classList.add(theme + "-theme");

    saveData(STORAGE_KEYS.theme, theme);

    if (themeSelect) themeSelect.value = theme;
}

function applyLanguage(language) {
    saveData(STORAGE_KEYS.language, language);

    if (languageSelect) languageSelect.value = language;
}

function updateVoiceSettings() {
    isVoiceEnabled = voiceToggle?.checked ?? false;

    saveData(STORAGE_KEYS.voice, isVoiceEnabled);

    const voiceToggleSettings = $("voice-toggle-btn-settings");

    if (voiceToggleSettings) {
        voiceToggleSettings.textContent =
            isVoiceEnabled ? "Disable Voice" : "Enable Voice";
    }
}

function applySavedSettings() {
    const savedTheme = loadData(STORAGE_KEYS.theme, "dark");
    const savedLanguage = loadData(STORAGE_KEYS.language, "auto");
    const savedVoice = loadData(STORAGE_KEYS.voice, false);
    const savedAnimation = loadData(STORAGE_KEYS.animation, true);
    const savedNotifications = loadData(SETTINGS_KEYS.notifications, false);
    const savedAutoFocus = loadData(SETTINGS_KEYS.autoFocus, true);
    const savedEnterSend = loadData(SETTINGS_KEYS.enterSend, true);
    const savedVoiceLanguage = loadData(
        SETTINGS_KEYS.voiceLanguage,
        "en-IN"
    );

    if (themeSelect) themeSelect.value = savedTheme;
    applyTheme(savedTheme);

    if (languageSelect) languageSelect.value = savedLanguage;

    if (voiceToggle) voiceToggle.checked = savedVoice;
    isVoiceEnabled = savedVoice;

    if (animationToggle) animationToggle.checked = savedAnimation;

    const animationPrefToggle = $("animation-pref-toggle");
    if (animationPrefToggle) animationPrefToggle.checked = savedAnimation;

    document.body.classList.toggle("no-animations", !savedAnimation);

    const notificationsToggle = $("notifications-toggle");
    if (notificationsToggle) notificationsToggle.checked = savedNotifications;

    const autoFocusToggle = $("auto-focus-toggle");
    if (autoFocusToggle) autoFocusToggle.checked = savedAutoFocus;

    const enterSendToggle = $("enter-send-toggle");
    if (enterSendToggle) enterSendToggle.checked = savedEnterSend;

    const mainVoiceLanguage = $("voice-language");
    const settingsVoiceLanguage = $("settings-voice-language");

    if (mainVoiceLanguage) mainVoiceLanguage.value = savedVoiceLanguage;
    if (settingsVoiceLanguage) settingsVoiceLanguage.value = savedVoiceLanguage;

    const assistantStyleSelect = $("assistant-style-select");
    const assistantCustomInstructions = $("assistant-custom-instructions");

    if (assistantStyleSelect) {
        assistantStyleSelect.value = loadData(
            SETTINGS_KEYS.customStyle,
            "balanced"
        );
    }

    if (assistantCustomInstructions) {
        assistantCustomInstructions.value = loadData(
            SETTINGS_KEYS.customInstructions,
            ""
        );
    }

    updateVoiceSettings();
}

themeSelect?.addEventListener("change", () => {
    applyTheme(themeSelect.value);
});

languageSelect?.addEventListener("change", () => {
    applyLanguage(languageSelect.value);
});

voiceToggle?.addEventListener("change", updateVoiceSettings);

animationToggle?.addEventListener("change", () => {
    const enabled = animationToggle.checked;
    const animationPrefToggle = $("animation-pref-toggle");

    if (animationPrefToggle) animationPrefToggle.checked = enabled;

    document.body.classList.toggle("no-animations", !enabled);
    saveData(STORAGE_KEYS.animation, enabled);
});

// =========================================================
// 26. SETTINGS NAVIGATION
// =========================================================

const settingsModal = $("settings-modal");
const settingsHome = $("settings-home");

function openSettingsHome() {
    if (settingsHome) settingsHome.hidden = false;

    document.querySelectorAll(".settings-page").forEach(page => {
        page.hidden = true;
    });
}

function openSettingsPage(pageName) {
    if (settingsHome) settingsHome.hidden = true;

    document.querySelectorAll(".settings-page").forEach(page => {
        page.hidden = true;
    });

    const targetPage = $("settings-page-" + pageName);

    if (targetPage) {
        targetPage.hidden = false;
    } else {
        openSettingsHome();
    }
}

function openSettings() {
    if (!settingsModal) return;

    settingsModal.hidden = false;
    settingsModal.style.display = "flex";
    settingsModal.classList.add("active");

    openSettingsHome();
    updateAccountSettings();
}

document.querySelectorAll("[data-setting-page]").forEach(button => {
    button.addEventListener("click", () => {
        const pageName = button.getAttribute("data-setting-page");
        if (pageName) openSettingsPage(pageName);
    });
});

document.querySelectorAll("[data-settings-back]").forEach(button => {
    button.addEventListener("click", openSettingsHome);
});

document.querySelectorAll("[data-settings-close]").forEach(button => {
    button.addEventListener("click", () => {
        closeModalById("settings-modal");
        openSettingsHome();
    });
});

settingsBtn?.addEventListener("click", openSettings);

// =========================================================
// 27. ACCOUNT SETTINGS
// =========================================================

function updateAccountSettings() {
    if (!currentUser) return;

    const accountName = $("account-name");
    const accountEmail = $("account-email");
    const accountAge = $("account-age");
    const agePageValue = $("age-page-value");
    const accountStatus = $("account-status");

    if (accountName) accountName.textContent = currentUser.name || "User";
    if (accountEmail) accountEmail.textContent = currentUser.email || "No email";
    if (accountAge) accountAge.textContent = currentUser.age ?? "Not available";
    if (agePageValue) agePageValue.textContent = currentUser.age ?? "Not available";
    if (accountStatus) accountStatus.textContent = "Signed in";
}

const switchAccountBtn = $("switch-account-btn");

switchAccountBtn?.addEventListener("click", logout);
logoutBtn?.addEventListener("click", logout);

// =========================================================
// 28. MODALS / ABOUT
// =========================================================

function openModalById(id) {
    const modal = $(id);
    if (!modal) return;

    modal.hidden = false;
    modal.style.display = "flex";
    modal.classList.add("active");
}

function closeModalById(id) {
    const modal = $(id);
    if (!modal) return;

    modal.classList.remove("active");
    modal.style.display = "none";
    modal.hidden = true;
}

const aboutBtn = $("about-btn");

aboutBtn?.addEventListener("click", () => {
    openModalById("about-modal");
});

const closeSettingsBtn = $("close-settings-btn");

closeSettingsBtn?.addEventListener("click", () => {
    closeModalById("settings-modal");
    openSettingsHome();
});

document.querySelectorAll("[data-close-modal], .close-modal").forEach(button => {
    button.addEventListener("click", () => {
        const modal = button.closest(".modal");

        if (modal) {
            modal.hidden = true;
            modal.style.display = "none";
            modal.classList.remove("active");
        }
    });
});

document.querySelectorAll(".modal").forEach(modal => {
    modal.addEventListener("click", event => {
        if (event.target === modal) {
            modal.hidden = true;
            modal.style.display = "none";
            modal.classList.remove("active");
        }
    });
});

// =========================================================
// 29. PREFERENCES
// =========================================================

const savePreferencesBtn = $("save-preferences-btn");
const autoFocusToggle = $("auto-focus-toggle");
const enterSendToggle = $("enter-send-toggle");
const animationPrefToggle = $("animation-pref-toggle");

savePreferencesBtn?.addEventListener("click", () => {
    saveData(
        SETTINGS_KEYS.autoFocus,
        autoFocusToggle?.checked ?? true
    );

    saveData(
        SETTINGS_KEYS.enterSend,
        enterSendToggle?.checked ?? true
    );

    const animationsEnabled = animationPrefToggle?.checked ?? true;

    saveData(STORAGE_KEYS.animation, animationsEnabled);

    if (animationToggle) animationToggle.checked = animationsEnabled;

    document.body.classList.toggle("no-animations", !animationsEnabled);

    alert("Preferences saved successfully.");
});

// =========================================================
// 30. CUSTOMIZE SMARTMATE
// =========================================================

const assistantStyleSelect = $("assistant-style-select");
const assistantCustomInstructions = $("assistant-custom-instructions");
const saveCustomizeBtn = $("save-customize-btn");

saveCustomizeBtn?.addEventListener("click", () => {
    saveData(
        SETTINGS_KEYS.customStyle,
        assistantStyleSelect?.value || "balanced"
    );

    saveData(
        SETTINGS_KEYS.customInstructions,
        assistantCustomInstructions?.value.trim() || ""
    );

    alert("Customization saved successfully.");
});

// =========================================================
// 31. NOTIFICATIONS
// =========================================================

const notificationsToggle = $("notifications-toggle");
const notificationsPermissionBtn = $("notifications-permission-btn");

notificationsToggle?.addEventListener("change", () => {
    saveData(
        SETTINGS_KEYS.notifications,
        notificationsToggle.checked
    );
});

notificationsPermissionBtn?.addEventListener("click", async () => {
    if (!("Notification" in window)) {
        alert("Notifications are not supported in this browser.");
        return;
    }

    try {
        const permission = await Notification.requestPermission();

        if (permission === "granted") {
            alert("Notifications permission granted.");
        } else if (permission === "denied") {
            alert("Notifications permission denied.");
        } else {
            alert("Notifications permission was not granted.");
        }
    } catch (error) {
        console.error("Notification permission error:", error);
        alert("Unable to request notification permission.");
    }
});

// =========================================================
// 32. VOICE SETTINGS
// =========================================================

const voiceToggleSettings = $("voice-toggle-btn-settings");
const stopVoiceSettings = $("stop-voice-btn-settings");
const settingsVoiceLanguage = $("settings-voice-language");

function changeVoiceLanguage(language) {
    saveData(SETTINGS_KEYS.voiceLanguage, language);

    if (voiceLanguage) voiceLanguage.value = language;
    if (settingsVoiceLanguage) settingsVoiceLanguage.value = language;

    if (recognition) recognition.lang = language;
}

voiceLanguage?.addEventListener("change", () => {
    changeVoiceLanguage(voiceLanguage.value);
});

settingsVoiceLanguage?.addEventListener("change", () => {
    changeVoiceLanguage(settingsVoiceLanguage.value);
});

voiceToggleSettings?.addEventListener("click", () => {
    const enabled = !isVoiceEnabled;

    if (voiceToggle) voiceToggle.checked = enabled;

    isVoiceEnabled = enabled;
    saveData(STORAGE_KEYS.voice, enabled);
    updateVoiceSettings();
});

stopVoiceSettings?.addEventListener("click", () => {
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    if (voiceStatus) voiceStatus.textContent = "Voice stopped.";
});

// =========================================================
// 33. PLUS MENU / FILE INPUTS
// =========================================================

const plusMenuBtn = $("plus-menu-btn");
const plusMenu = $("plus-menu");

if (plusMenuBtn && plusMenu) {
    plusMenuBtn.addEventListener("click", () => {
        plusMenu.classList.toggle("active");

        plusMenu.style.display =
            plusMenu.classList.contains("active")
                ? "block"
                : "none";
    });
}

function openFileInput(input) {
    input?.click();
}

const cameraBtn = $("camera-btn");
const photosBtn = $("photos-btn");
const filesBtn = $("files-btn");

cameraBtn?.addEventListener("click", () => openFileInput(cameraInput));
photosBtn?.addEventListener("click", () => openFileInput(photosInput));
filesBtn?.addEventListener("click", () => openFileInput(filesInput));

// =========================================================
// 34. FILE EXTRACTION + ATTACHMENT CHIPS (NEW)
// =========================================================

// Upload a file to the server. The server extracts the text
// (PDF / DOCX / TXT / image OCR) and keeps it hidden.
async function uploadFileToServer(file, chatId) {
    const formData = new FormData();
    formData.append("chatId", chatId);
    formData.append("files", file);

    const response = await fetch("/api/files/upload", {
        method: "POST",
        credentials: "same-origin",
        body: formData
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        throw new Error("Invalid server response.");
    }

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "File upload failed.");
    }

    const result = data.files && data.files[0];

    if (!result || result.success === false) {
        throw new Error(
            (result && result.message) || "Unable to read this file."
        );
    }

    return result;
}

async function deleteFileFromServer(fileId, chatId) {
    try {
        await fetch(
            "/api/files/" + encodeURIComponent(fileId) +
            "?chatId=" + encodeURIComponent(chatId),
            { method: "DELETE", credentials: "same-origin" }
        );
    } catch (error) {
        console.warn("File delete error:", error);
    }
}

// ---------- chip bar ----------

function renderAttachmentBar() {
    if (!attachmentBar) return;

    attachmentBar.innerHTML = "";

    if (!attachments.length) {
        attachmentBar.hidden = true;
        return;
    }

    attachmentBar.hidden = false;

    attachments.forEach(file => {
        const chip = document.createElement("div");
        chip.className = "attachment-chip";

        const icon = document.createElement("span");
        icon.className = "chip-icon";
        icon.textContent = getFileIcon(file.kind);

        const info = document.createElement("div");
        info.className = "chip-info";

        const name = document.createElement("span");
        name.className = "chip-name";
        name.textContent = file.name;

        const status = document.createElement("span");
        status.className = "chip-status";
        status.textContent = file.status === "loading"
            ? "Reading..."
            : (file.kind || "file").toUpperCase();

        info.appendChild(name);
        info.appendChild(status);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "chip-remove";
        removeBtn.textContent = "✕";
        removeBtn.setAttribute("aria-label", "Remove " + file.name);
        removeBtn.addEventListener("click", () => {
            removeAttachment(file.id);
        });

        chip.appendChild(icon);
        chip.appendChild(info);
        chip.appendChild(removeBtn);

        attachmentBar.appendChild(chip);
    });
}

function removeAttachment(id) {
    const file = attachments.find(item => item.id === id);

    if (file && file.fileId && file.chatId) {
        deleteFileFromServer(file.fileId, file.chatId);
    }

    attachments = attachments.filter(item => item.id !== id);
    renderAttachmentBar();
}

function clearAttachments() {
    attachments = [];
    renderAttachmentBar();
}

// ---------- handle one selected file ----------

async function handleSelectedFile(file) {
    if (!file) return;

    if (attachments.length >= MAX_ATTACHMENTS) {
        alert("You can attach up to " + MAX_ATTACHMENTS + " files.");
        return;
    }

    const chat = getActiveChat();

    if (!chat) {
        alert("Please start a chat first.");
        return;
    }

    const extension = file.name.toLowerCase().split(".").pop();

    const kinds = {
        pdf: "pdf",
        docx: "docx",
        txt: "txt",
        jpg: "image",
        jpeg: "image",
        png: "image"
    };

    const kind = kinds[extension];

    if (!kind) {
        alert("Unsupported file. Upload PDF, DOCX, TXT, JPG or PNG.");
        return;
    }
    
    if (file.size > MAX_UPLOAD_SIZE) {
        alert("Each file must be 10 MB or smaller.");
        return;
    }

    // show the chip immediately with "Reading..."
    const attachment = {
        id: createId(),
        chatId: chat.id,
        name: file.name,
        kind,
        fileId: "",
        status: "loading"
    };

    attachments.push(attachment);
    renderAttachmentBar();
    showWelcomeScreen();

    try {
        const result = await uploadFileToServer(file, chat.id);

        attachment.fileId = result.fileId;
        attachment.status = "ready";

    } catch (error) {
        console.error("File error:", error);
        alert("Unable to read file: " + error.message);

        attachments = attachments.filter(a => a.id !== attachment.id);
    }

    renderAttachmentBar();
    userInput?.focus();
}

[filesInput, cameraInput, photosInput].forEach(input => {
    if (!input) return;

    input.addEventListener("change", async () => {
        const selectedFiles = Array.from(input.files || []);

        for (const file of selectedFiles) {
            await handleSelectedFile(file);
        }

        input.value = "";
    });
});

// =========================================================
// 35. DOWNLOAD CHAT
// =========================================================

function downloadChat() {
    const chat = getActiveChat();

    if (!chat || !chat.messages.length) {
        alert("There are no messages to download.");
        return;
    }

    const content = chat.messages.map(message => {
        const role = message.role === "user"
            ? "You"
            : "SmartMate AI";

        // NEW: list file names only, not the file text
        const fileLine = message.attachments && message.attachments.length
            ? "[Attached: " +
              message.attachments.map(f => f.name).join(", ") + "]\n"
            : "";

        return role + ":\n" + fileLine + message.content;
    }).join("\n\n----------------------\n\n");

    const blob = new Blob(
        [content],
        { type: "text/plain;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "SmartMate-Chat.txt";
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

downloadChatBtn?.addEventListener("click", downloadChat);

// =========================================================
// 36. VOICE INPUT
// =========================================================

// HOLD-TO-TALK MIC
// Press and HOLD the mic button = listening. Release = stop.
// While held, it keeps listening even if you pause, and the
// words are added to the message box live.

let micHolding = false;
let micCommittedText = "";
let micRestartTimer = null;

function initializeSpeechRecognition() {
    const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

    if (!SpeechRecognition) return null;

    const instance = new SpeechRecognition();

    instance.continuous = true;
    instance.interimResults = true;

    instance.lang =
        voiceLanguage?.value ||
        loadData(SETTINGS_KEYS.voiceLanguage, "en-IN");

    instance.onstart = () => {
        if (voiceStatus) {
            voiceStatus.textContent = "Listening... (release to stop)";
        }

        micBtn?.classList.add("active");
    };

    instance.onresult = event => {
        // Rebuild this session's text from all results every time,
        // so nothing is lost or duplicated.
        let sessionText = "";

        for (let i = 0; i < event.results.length; i++) {
            sessionText += event.results[i][0].transcript + " ";
        }

        if (userInput) {
            userInput.value =
                (micCommittedText + " " + sessionText)
                    .replace(/\s+/g, " ")
                    .trim();

            autoResizeInput();
        }
    };

    instance.onerror = event => {
        // "no-speech" and "aborted" are normal while holding
        if (event.error === "no-speech" || event.error === "aborted") {
            return;
        }

        console.error("Speech recognition error:", event.error);

        if (
            event.error === "not-allowed" ||
            event.error === "service-not-allowed"
        ) {
            micHolding = false;

            if (voiceStatus) {
                voiceStatus.textContent =
                    "Microphone permission denied. Allow mic in browser settings.";
            }

            return;
        }

        if (voiceStatus) {
            voiceStatus.textContent =
                "Voice input error: " + event.error;
        }
    };

    instance.onend = () => {
        // Save everything heard so far
        if (userInput) {
            micCommittedText = userInput.value.trim();
        }

        // Browser stopped by itself (silence) but the finger is
        // still on the button -> start listening again.
        if (micHolding) {
            clearTimeout(micRestartTimer);

            micRestartTimer = setTimeout(() => {
                if (!micHolding) return;

                try {
                    recognition.start();
                } catch (error) {
                    console.warn("Mic restart failed:", error);
                }
            }, 150);

            return;
        }

        micBtn?.classList.remove("active");

        if (voiceStatus) {
            voiceStatus.textContent = "Voice captured. Press Send.";
        }

        userInput?.focus();
    };

    return instance;
}

recognition = initializeSpeechRecognition();

function startMicHold(event) {
    if (event) event.preventDefault();

    if (!recognition) {
        alert("Speech recognition is not supported in this browser.");
        return;
    }

    if (micHolding) return;

    micHolding = true;
    micCommittedText = userInput ? userInput.value.trim() : "";

    if (voiceLanguage) recognition.lang = voiceLanguage.value;

    try {
        recognition.start();
    } catch (error) {
        console.warn("Microphone already active:", error);
    }
}

function stopMicHold(event) {
    if (event) event.preventDefault();

    if (!micHolding) return;

    micHolding = false;
    clearTimeout(micRestartTimer);

    try {
        // stop() (not abort) so the last words are still delivered
        recognition?.stop();
    } catch (error) {
        console.warn("Mic stop failed:", error);
    }
}

if (micBtn) {
    // Stops long-press menu, text selection and scrolling on the button
    micBtn.style.touchAction = "none";
    micBtn.style.userSelect = "none";
    micBtn.style.webkitUserSelect = "none";
    micBtn.style.webkitTouchCallout = "none";

    micBtn.addEventListener("pointerdown", event => {
        try {
            micBtn.setPointerCapture(event.pointerId);
        } catch (_) {}

        startMicHold(event);
    });

    micBtn.addEventListener("pointerup", stopMicHold);
    micBtn.addEventListener("pointercancel", stopMicHold);
    micBtn.addEventListener("lostpointercapture", stopMicHold);

    micBtn.addEventListener("contextmenu", event => {
        event.preventDefault();
    });
}

// Safety: if the app goes to background, stop listening
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") stopMicHold();
});

// =========================================================
// 37. VOICE OUTPUT
// =========================================================

function speakText(text) {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const cleanText = String(text)
        .replace(/```[\s\S]*?```/g, " code omitted ")
        .replace(/[*#_`]/g, "")
        .slice(0, 4000);

    const utterance = new SpeechSynthesisUtterance(cleanText);

    const language = languageSelect?.value || "auto";

    if (language === "telugu") {
        utterance.lang = "te-IN";
    } else if (language === "hindi") {
        utterance.lang = "hi-IN";
    } else {
        utterance.lang = "en-IN";
    }

    utterance.rate = 1;
    utterance.pitch = 1;

    window.speechSynthesis.speak(utterance);
}

voiceToggleBtn?.addEventListener("click", () => {
    const chat = getActiveChat();

    if (!chat || !chat.messages.length) return;

    const lastAssistant = [...chat.messages]
        .reverse()
        .find(message => message.role === "assistant");

    if (lastAssistant?.content) {
        speakText(lastAssistant.content);
    }
});

stopVoiceBtn?.addEventListener("click", () => {
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    if (voiceStatus) voiceStatus.textContent = "Voice stopped.";
});

// =========================================================
// 38. PLUGINS
// =========================================================

pluginsBtn?.addEventListener("click", () => {
    alert(
        "Plugins are not connected yet. " +
        "They can be added by integrating external services."
    );
});

// =========================================================
// 39. SERVER HEALTH CHECK
// =========================================================

async function checkServerHealth() {
    try {
        const response = await fetch("/api/health");

        if (!response.ok) {
            throw new Error("Server health check failed.");
        }

        const data = await response.json();

        console.log("SmartMate server:", data.status);
        console.log("Ollama:", data.ollama);

        return true;

    } catch (error) {
        console.error("Server connection error:", error.message);
        return false;
    }
}

// =========================================================
// 40. INITIALIZATION
// =========================================================

async function initializeSmartMate() {
    if (smartMateInitialized) return;

    smartMateInitialized = true;

    console.log("SmartMate AI initializing...");

    if (passwordGroup) passwordGroup.hidden = true;
    if (passwordToggleGroup) passwordToggleGroup.hidden = true;
    if (forgotPasswordBtn) forgotPasswordBtn.hidden = true;

    checkStorageHealth();
    initializeSuggestionCards();
    updateAuthScreen();

    await checkAuthSession();

    checkServerHealth();
    autoResizeInput();

    console.log("SmartMate AI initialized.");
}

// INITIALIZE ONLY ONCE

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeSmartMate,
        { once: true }
    );
} else {
    initializeSmartMate();
}

// =========================================================
// GRAPH / CHART BUILDERS (draw SVG pictures)
// =========================================================

// ---- BUILDERS START ----

const GRAPH_COLORS = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777"];
const GRAPH_W = 640;
const GRAPH_H = 420;
const GRAPH_PLOT = { L: 62, R: GRAPH_W - 26, T: 48, B: GRAPH_H - 56 };
const GRAPH_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

let graphIdCounter = 0;

function graphEsc(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function graphColor(value, index) {
    if (typeof value === "string" && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(value.trim())) {
        return value.trim();
    }

    return GRAPH_COLORS[index % GRAPH_COLORS.length];
}

function graphF(value) {
    return Number(value).toFixed(1);
}

// ---------- expressions (math.js) ----------

function cleanGraphExpr(raw) {
    let s = String(raw == null ? "" : raw).trim();

    s = s.replace(
        /^\s*(?:y|f\s*\(\s*x\s*\)|r|r\s*\(\s*t\s*\)|x\s*\(\s*t\s*\)|y\s*\(\s*t\s*\))\s*=\s*/i,
        ""
    );

    s = s
        .replace(/²/g, "^2")
        .replace(/³/g, "^3")
        .replace(/[×·]/g, "*")
        .replace(/÷/g, "/")
        .replace(/[−–]/g, "-")
        .replace(/π/g, "pi")
        .replace(/√\s*\(/g, "sqrt(")
        .replace(/√\s*([A-Za-z0-9.]+)/g, "sqrt($1)")
        .replace(/\*\*/g, "^")
        .replace(/\bln\s*\(/gi, "log(")
        .replace(/\blg\s*\(/gi, "log10(")
        .replace(/\barc(sin|cos|tan)\s*\(/gi, "a$1(");

    return s;
}

function compileGraphExpr(math, raw) {
    const node = math.compile(cleanGraphExpr(raw));

    return scope => {
        try {
            const v = node.evaluate(scope);
            return typeof v === "number" && isFinite(v) ? v : NaN;
        } catch (error) {
            return NaN;
        }
    };
}

function graphNum(math, value, fallback) {
    if (typeof value === "number") {
        return isFinite(value) ? value : fallback;
    }

    if (typeof value === "string" && value.trim() && math) {
        try {
            const v = math.compile(cleanGraphExpr(value)).evaluate({});

            if (typeof v === "number" && isFinite(v)) return v;
        } catch (error) { /* use fallback */ }
    }

    return fallback;
}

// ---------- ticks and number formats ----------

function niceStep(range, target) {
    const raw = range / (target || 8);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    const f = n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10;

    return f * mag;
}

function makeTicks(min, max, target) {
    const step = niceStep(max - min, target);
    const out = [];
    const start = Math.ceil(min / step - 1e-9) * step;

    for (let v = start; v <= max + step * 1e-9 && out.length < 60; v += step) {
        out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
    }

    return out;
}

function niceRange(min, max) {
    if (!isFinite(min) || !isFinite(max)) return [-1, 1];

    if (min === max) {
        min -= 1;
        max += 1;
    }

    const step = niceStep(max - min, 6);

    return [Math.floor(min / step + 1e-9) * step, Math.ceil(max / step - 1e-9) * step];
}

function fmtNum(v) {
    if (v === 0) return "0";

    const a = Math.abs(v);

    if (a >= 1e6 || a < 1e-4) {
        return v.toExponential(1).replace("e+", "e");
    }

    return String(Number(v.toPrecision(6)));
}

function gcdInt(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);

    while (b) {
        [a, b] = [b, a % b];
    }

    return a || 1;
}

function piLabel(v) {
    const k = Math.round(v / Math.PI * 12);

    if (k === 0) return "0";

    const g = gcdInt(k, 12);
    const num = k / g;
    const den = 12 / g;
    const sign = num < 0 ? "-" : "";
    const abs = Math.abs(num);
    const head = abs === 1 ? "" : String(abs);

    return sign + head + "π" + (den > 1 ? "/" + den : "");
}

function piTicks(min, max) {
    const span = (max - min) / Math.PI;
    const steps = [1 / 6, 1 / 4, 1 / 3, 1 / 2, 1, 2, 4, 8, 16];
    const step = steps.find(s => span / s <= 10) || 32;
    const out = [];

    for (
        let k = Math.ceil(min / (step * Math.PI) - 1e-9);
        k * step * Math.PI <= max + 1e-9 && out.length < 60;
        k++
    ) {
        out.push(k * step * Math.PI);
    }

    return out;
}

function autoGraphRange(values) {
    const v = values
        .filter(n => isFinite(n) && Math.abs(n) < 1e9)
        .sort((a, b) => a - b);

    if (!v.length) return [-10, 10];

    const q = p => v[Math.min(v.length - 1, Math.max(0, Math.floor(p * (v.length - 1))))];

    let lo = q(0.02);
    let hi = q(0.98);

    if (hi - lo < 1e-9) {
        lo -= 1;
        hi += 1;
    }

    const span = hi - lo;

    if (lo > 0 && lo < span * 0.6) lo = 0;
    if (hi < 0 && -hi < span * 0.6) hi = 0;

    const pad = (hi - lo) * 0.1;

    return [lo - pad, hi + pad];
}

// ---------- frame: grid, axes, tick labels ----------

function graphFrame(o) {
    const { L, R, T, B } = GRAPH_PLOT;

    const sx = v => L + (v - o.xmin) / (o.xmax - o.xmin) * (R - L);
    const sy = v => B - (v - o.ymin) / (o.ymax - o.ymin) * (B - T);

    const xTicks = o.xTicks || makeTicks(o.xmin, o.xmax, 8);
    const yTicks = o.yTicks || makeTicks(o.ymin, o.ymax, 7);
    const xFmt = o.xFmt || fmtNum;
    const yFmt = o.yFmt || fmtNum;

    const insideX = o.xmin <= 0 && o.xmax >= 0;
    const insideY = o.ymin <= 0 && o.ymax >= 0;
    const axisY = insideY ? sy(0) : B;
    const axisX = insideX ? sx(0) : L;
    const crossing = insideX && insideY && !o.noXLabels;

    const halo = `paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"`;

    let s = "";
    let t = "";   // tick numbers: drawn AFTER the curves so they stay visible

    xTicks.forEach(v => {
        const x = graphF(sx(v));
        s += `<line x1="${x}" y1="${T}" x2="${x}" y2="${B}" stroke="#e5e7eb" stroke-width="1"/>`;
    });

    yTicks.forEach(v => {
        const y = graphF(sy(v));
        s += `<line x1="${L}" y1="${y}" x2="${R}" y2="${y}" stroke="#e5e7eb" stroke-width="1"/>`;
    });

    s += `<rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" fill="none" stroke="#9ca3af" stroke-width="1"/>`;
    s += `<line x1="${L}" y1="${graphF(axisY)}" x2="${R}" y2="${graphF(axisY)}" stroke="#111827" stroke-width="1.6"/>`;
    s += `<line x1="${graphF(axisX)}" y1="${T}" x2="${graphF(axisX)}" y2="${B}" stroke="#111827" stroke-width="1.6"/>`;

    if (!o.noXLabels) {
        xTicks.forEach(v => {
            const x = sx(v);

            if (crossing && v === 0) return;

            s += `<line x1="${graphF(x)}" y1="${graphF(axisY - 4)}" x2="${graphF(x)}" y2="${graphF(axisY + 4)}" stroke="#111827" stroke-width="1.2"/>`;
            t += `<text x="${graphF(x)}" y="${graphF(Math.min(axisY + 18, B + 18))}" text-anchor="middle" font-size="13" font-weight="600" fill="#1f2937" ${halo}>${graphEsc(xFmt(v))}</text>`;
        });
    }

    yTicks.forEach(v => {
        const y = sy(v);

        if (crossing && v === 0) return;

        s += `<line x1="${graphF(axisX - 4)}" y1="${graphF(y)}" x2="${graphF(axisX + 4)}" y2="${graphF(y)}" stroke="#111827" stroke-width="1.2"/>`;
        t += `<text x="${graphF(Math.max(axisX - 8, 14))}" y="${graphF(y + 4)}" text-anchor="end" font-size="13" font-weight="600" fill="#1f2937" ${halo}>${graphEsc(yFmt(v))}</text>`;
    });

    if (crossing) {
        t += `<text x="${graphF(axisX - 8)}" y="${graphF(axisY + 18)}" text-anchor="end" font-size="13" font-weight="600" fill="#1f2937" ${halo}>0</text>`;
    }

    return { sx, sy, svg: s, labels: t };
}

// ---------- title, axis names, legend, wrapper ----------

function graphLegend(entries) {
    const items = entries.filter(e => e && e.label).slice(0, 10);

    if (!items.length) return "";

    const { R, T } = GRAPH_PLOT;
    const longest = Math.max(...items.map(e => String(e.label).length));
    const width = Math.min(260, longest * 7 + 40);
    const height = items.length * 20 + 10;
    const x0 = R - width - 8;
    const y0 = T + 8;

    let s = `<rect x="${x0}" y="${y0}" width="${width}" height="${height}" rx="6" fill="#ffffff" fill-opacity="0.9" stroke="#d1d5db"/>`;

    items.forEach((e, i) => {
        const y = y0 + 18 + i * 20;

        s += `<rect x="${x0 + 10}" y="${y - 9}" width="18" height="10" rx="2" fill="${graphEsc(e.color)}"/>`;
        s += `<text x="${x0 + 34}" y="${y}" font-size="12" fill="#111827">${graphEsc(String(e.label).slice(0, 34))}</text>`;
    });

    return s;
}

function graphWrap(inner, o) {
    const { L, R, T, B } = GRAPH_PLOT;

    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRAPH_W} ${GRAPH_H}" width="100%" font-family="${graphEsc(GRAPH_FONT)}">`;

    s += `<rect width="${GRAPH_W}" height="${GRAPH_H}" fill="#ffffff"/>`;
    s += inner;

    if (o.title) {
        s += `<text x="${GRAPH_W / 2}" y="28" text-anchor="middle" font-size="16" font-weight="700" fill="#111827">${graphEsc(String(o.title).slice(0, 80))}</text>`;
    }

    if (o.xlabel) {
        s += `<text x="${(L + R) / 2}" y="${GRAPH_H - 12}" text-anchor="middle" font-size="13" fill="#111827">${graphEsc(String(o.xlabel).slice(0, 60))}</text>`;
    }

    if (o.ylabel) {
        const mid = (T + B) / 2;
        s += `<text x="16" y="${mid}" text-anchor="middle" font-size="13" fill="#111827" transform="rotate(-90 16 ${mid})">${graphEsc(String(o.ylabel).slice(0, 50))}</text>`;
    }

    return s + "</svg>";
}

function curvePath(f, xmin, xmax, sx, sy, ymin, ymax) {
    const n = 800;
    const span = ymax - ymin;
    let d = "";
    let pen = false;
    let prev = NaN;

    for (let i = 0; i <= n; i++) {
        const x = xmin + (xmax - xmin) * i / n;
        const y = f({ x });

        if (!isFinite(y)) {
            pen = false;
            prev = NaN;
            continue;
        }

        const yc = Math.max(ymin - span * 3, Math.min(ymax + span * 3, y));

        if (pen && isFinite(prev) && Math.abs(y - prev) > span * 2) pen = false;

        d += (pen ? "L" : "M") + graphF(sx(x)) + " " + graphF(sy(yc)) + " ";
        pen = true;
        prev = y;
    }

    return d;
}

function pointsPath(points, sx, sy) {
    let d = "";
    let pen = false;

    points.forEach(p => {
        if (!p) {
            pen = false;
            return;
        }

        d += (pen ? "L" : "M") + graphF(sx(p[0])) + " " + graphF(sy(p[1])) + " ";
        pen = true;
    });

    return d;
}

// ---------- 1. function / parametric / polar graph ----------

function buildFunctionGraph(spec, math) {
    const id = ++graphIdCounter;
    const { L, R, T, B } = GRAPH_PLOT;

    const funcs = (Array.isArray(spec.functions) ? spec.functions : [])
        .map(f => typeof f === "string" ? { expr: f } : f)
        .filter(f => f && f.expr != null)
        .slice(0, 8);

    const params = (Array.isArray(spec.parametric) ? spec.parametric : []).filter(Boolean).slice(0, 6);
    const polars = (Array.isArray(spec.polar) ? spec.polar : []).filter(Boolean).slice(0, 6);

    if (!funcs.length && !params.length && !polars.length) {
        throw new Error("no functions in the graph data");
    }

    const compiled = funcs.map(f => ({ fn: compileGraphExpr(math, f.expr), def: f }));

    const curves = [];
    const N = 720;

    params.forEach(p => {
        const tmin = graphNum(math, p.tmin, 0);
        const tmax = graphNum(math, p.tmax, 2 * Math.PI);
        const fx = compileGraphExpr(math, p.x);
        const fy = compileGraphExpr(math, p.y);
        const pts = [];

        for (let i = 0; i <= N; i++) {
            const t = tmin + (tmax - tmin) * i / N;
            const x = fx({ t });
            const y = fy({ t });

            pts.push(isFinite(x) && isFinite(y) ? [x, y] : null);
        }

        curves.push({ pts, def: p });
    });

    polars.forEach(p => {
        const tmin = graphNum(math, p.tmin, 0);
        const tmax = graphNum(math, p.tmax, 2 * Math.PI);
        const fr = compileGraphExpr(math, p.r);
        const pts = [];

        for (let i = 0; i <= N; i++) {
            const t = tmin + (tmax - tmin) * i / N;
            const r = fr({ t });

            pts.push(isFinite(r) ? [r * Math.cos(t), r * Math.sin(t)] : null);
        }

        curves.push({ pts, def: p });
    });

    let xmin = graphNum(math, spec.xmin, NaN);
    let xmax = graphNum(math, spec.xmax, NaN);
    let ymin = graphNum(math, spec.ymin, NaN);
    let ymax = graphNum(math, spec.ymax, NaN);

    const explicitX = isFinite(xmin) && isFinite(xmax) && xmin < xmax;
    const explicitY = isFinite(ymin) && isFinite(ymax) && ymin < ymax;

    const curvePts = [];
    curves.forEach(c => c.pts.forEach(p => { if (p) curvePts.push(p); }));

    if (!explicitX) {
        if (compiled.length || !curvePts.length) {
            xmin = -10;
            xmax = 10;
        } else {
            xmin = Infinity;
            xmax = -Infinity;
        }

        curvePts.forEach(p => {
            xmin = Math.min(xmin, p[0]);
            xmax = Math.max(xmax, p[0]);
        });

        if (!compiled.length && curvePts.length) {
            const pad = (xmax - xmin) * 0.1 || 1;
            xmin -= pad;
            xmax += pad;
        }
    }

    if (!explicitY) {
        const ys = [];

        compiled.forEach(c => {
            for (let i = 0; i <= 400; i++) {
                ys.push(c.fn({ x: xmin + (xmax - xmin) * i / 400 }));
            }
        });

        if (compiled.length) {
            [ymin, ymax] = autoGraphRange(ys.concat(curvePts.map(p => p[1])));
        } else {
            ymin = Math.min(...curvePts.map(p => p[1]));
            ymax = Math.max(...curvePts.map(p => p[1]));

            const pad = (ymax - ymin) * 0.1 || 1;
            ymin -= pad;
            ymax += pad;
        }
    }

    // Circles must look like circles: equal scale on both axes.
    if (curves.length && !explicitX && !explicitY && spec.equal !== false) {
        const plotRatio = (R - L) / (B - T);
        const dx = xmax - xmin;
        const dy = ymax - ymin;

        if (dx / dy > plotRatio) {
            const nd = dx / plotRatio;
            const mid = (ymin + ymax) / 2;
            ymin = mid - nd / 2;
            ymax = mid + nd / 2;
        } else {
            const nd = dy * plotRatio;
            const mid = (xmin + xmax) / 2;
            xmin = mid - nd / 2;
            xmax = mid + nd / 2;
        }
    }

    const usePi = String(spec.xunit || "").toLowerCase() === "pi";

    const frame = graphFrame({
        xmin, xmax, ymin, ymax,
        xTicks: usePi ? piTicks(xmin, xmax) : null,
        xFmt: usePi ? piLabel : null
    });

    const { sx, sy } = frame;
    const legend = [];
    let colorIndex = 0;
    let body = "";

    // shaded areas first (they sit under the curves)
    (Array.isArray(spec.areas) ? spec.areas : []).slice(0, 4).forEach((a, i) => {
        if (!a || a.expr == null) return;

        const f = compileGraphExpr(math, a.expr);
        const from = graphNum(math, a.from, xmin);
        const to = graphNum(math, a.to, xmax);
        const color = graphColor(a.color, 3 + i);
        const span = ymax - ymin;
        let d = `M${graphF(sx(from))} ${graphF(sy(0))} `;

        for (let k = 0; k <= 200; k++) {
            const x = from + (to - from) * k / 200;
            const y = f({ x });

            if (!isFinite(y)) continue;

            const yc = Math.max(ymin - span, Math.min(ymax + span, y));
            d += `L${graphF(sx(x))} ${graphF(sy(yc))} `;
        }

        d += `L${graphF(sx(to))} ${graphF(sy(0))} Z`;
        body += `<path d="${d}" fill="${graphEsc(color)}" fill-opacity="0.22" stroke="none"/>`;

        if (a.label) legend.push({ label: a.label, color });
    });

    compiled.forEach(c => {
        const color = graphColor(c.def.color, colorIndex++);
        const d = curvePath(c.fn, xmin, xmax, sx, sy, ymin, ymax);

        body += `<path d="${d}" fill="none" stroke="${graphEsc(color)}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;

        if (c.def.label) legend.push({ label: c.def.label, color });
    });

    curves.forEach(c => {
        const color = graphColor(c.def.color, colorIndex++);

        body += `<path d="${pointsPath(c.pts, sx, sy)}" fill="none" stroke="${graphEsc(color)}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;

        if (c.def.label) legend.push({ label: c.def.label, color });
    });

    (Array.isArray(spec.vlines) ? spec.vlines : []).slice(0, 8).forEach(v => {
        const x = graphNum(math, v && v.x, NaN);

        if (!isFinite(x) || x < xmin || x > xmax) return;

        body += `<line x1="${graphF(sx(x))}" y1="${T}" x2="${graphF(sx(x))}" y2="${B}" stroke="#6b7280" stroke-width="1.4" stroke-dasharray="6 4"/>`;

        if (v.label) {
            body += `<text x="${graphF(sx(x) + 4)}" y="${T + 14}" font-size="12" fill="#374151">${graphEsc(String(v.label).slice(0, 30))}</text>`;
        }
    });

    (Array.isArray(spec.hlines) ? spec.hlines : []).slice(0, 8).forEach(h => {
        const y = graphNum(math, h && h.y, NaN);

        if (!isFinite(y) || y < ymin || y > ymax) return;

        body += `<line x1="${L}" y1="${graphF(sy(y))}" x2="${R}" y2="${graphF(sy(y))}" stroke="#6b7280" stroke-width="1.4" stroke-dasharray="6 4"/>`;

        if (h.label) {
            body += `<text x="${R - 6}" y="${graphF(sy(y) - 5)}" text-anchor="end" font-size="12" fill="#374151">${graphEsc(String(h.label).slice(0, 30))}</text>`;
        }
    });

    (Array.isArray(spec.points) ? spec.points : []).slice(0, 30).forEach(p => {
        const x = graphNum(math, p && p.x, NaN);
        const y = graphNum(math, p && p.y, NaN);

        if (!isFinite(x) || !isFinite(y) || x < xmin || x > xmax || y < ymin || y > ymax) return;

        body += `<circle cx="${graphF(sx(x))}" cy="${graphF(sy(y))}" r="4.5" fill="#111827" stroke="#ffffff" stroke-width="1.5"/>`;

        if (p.label) {
            const right = sx(x) < R - 90;

            body += `<text x="${graphF(sx(x) + (right ? 8 : -8))}" y="${graphF(sy(y) - 8)}" text-anchor="${right ? "start" : "end"}" font-size="12" fill="#111827" paint-order="stroke" stroke="#ffffff" stroke-width="3">${graphEsc(String(p.label).slice(0, 30))}</text>`;
        }
    });

    const inner =
        `<defs><clipPath id="gclip${id}"><rect x="${L}" y="${T}" width="${R - L}" height="${B - T}"/></clipPath></defs>` +
        frame.svg +
        `<g clip-path="url(#gclip${id})">${body}</g>` +
        frame.labels +
        graphLegend(legend);

    return graphWrap(inner, spec);
}

// ---------- chart data helpers ----------

function normalizeSeries(spec) {
    let raw = Array.isArray(spec.series) ? spec.series : [];

    if (!raw.length && Array.isArray(spec.values)) {
        raw = [{ name: spec.name || "", values: spec.values }];
    }

    return raw.filter(Boolean).slice(0, 8).map((s, i) => ({
        name: s.name ? String(s.name) : "",
        values: (Array.isArray(s.values) ? s.values : []).map(v => v == null || v === "" ? NaN : Number(v)),
        points: (Array.isArray(s.points) ? s.points : [])
            .map(p => Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p && p.x), Number(p && p.y)])
            .filter(p => isFinite(p[0]) && isFinite(p[1])),
        step: !!s.step,
        color: graphColor(s.color, i)
    }));
}

function classifyGraphSpec(spec) {
    const hasFunctionData = spec.functions || spec.parametric || spec.polar;
    const type = String(spec.smartmate || "").toLowerCase();

    if (!(type === "chart" || (!hasFunctionData && (spec.series || spec.values || spec.kind)))) {
        return "function";
    }

    const kind = String(spec.kind || "bar").toLowerCase();

    if (kind === "pie" || kind === "doughnut" || kind === "donut") return "pie";

    const series = normalizeSeries(spec);

    if (kind === "scatter" || (kind === "line" && series.some(s => s.points.length))) return "xy";

    return "category";
}

// ---------- 2. scatter / numeric line chart ----------

function buildXYChart(spec) {
    const { L, R, T, B } = GRAPH_PLOT;
    const kind = String(spec.kind || "scatter").toLowerCase();
    const series = normalizeSeries(spec).filter(s => s.points.length);

    if (!series.length) throw new Error("no points in the chart data");

    const xs = series.flatMap(s => s.points.map(p => p[0]));
    const ys = series.flatMap(s => s.points.map(p => p[1]));

    let [xmin, xmax] = niceRange(Math.min(...xs), Math.max(...xs));
    let [ymin, ymax] = niceRange(Math.min(...ys), Math.max(...ys));

    if (isFinite(Number(spec.xmin)) && spec.xmin !== null) xmin = Number(spec.xmin);
    if (isFinite(Number(spec.xmax)) && spec.xmax !== null) xmax = Number(spec.xmax);
    if (isFinite(Number(spec.ymin)) && spec.ymin !== null) ymin = Number(spec.ymin);
    if (isFinite(Number(spec.ymax)) && spec.ymax !== null) ymax = Number(spec.ymax);

    const frame = graphFrame({ xmin, xmax, ymin, ymax });
    const { sx, sy } = frame;
    const legend = [];
    let body = "";

    series.forEach((s, i) => {
        if (kind === "line") {
            const pts = s.step
                ? s.points.reduce((acc, p, k, arr) => {
                    if (k > 0) acc.push([p[0], arr[k - 1][1]]);
                    acc.push(p);
                    return acc;
                }, [])
                : s.points;

            body += `<path d="${pointsPath(pts, sx, sy)}" fill="none" stroke="${graphEsc(s.color)}" stroke-width="2.4" stroke-linejoin="round"/>`;
        }

        if (!s.step) {
            s.points.forEach(p => {
                body += `<circle cx="${graphF(sx(p[0]))}" cy="${graphF(sy(p[1]))}" r="4" fill="${graphEsc(s.color)}" stroke="#ffffff" stroke-width="1.2"/>`;
            });
        }

        if (s.name) legend.push({ label: s.name, color: s.color });
    });

    const id = ++graphIdCounter;

    const inner =
        `<defs><clipPath id="gclip${id}"><rect x="${L - 6}" y="${T - 6}" width="${R - L + 12}" height="${B - T + 12}"/></clipPath></defs>` +
        frame.svg +
        `<g clip-path="url(#gclip${id})">${body}</g>` +
        frame.labels +
        graphLegend(legend);

    return graphWrap(inner, spec);
}

// ---------- 3. bar / line chart with category labels ----------

function buildCategoryChart(spec) {
    const { L, R, T, B } = GRAPH_PLOT;
    const kind = String(spec.kind || "bar").toLowerCase() === "line" ? "line" : "bar";
    const series = normalizeSeries(spec).filter(s => s.values.length);

    if (!series.length) throw new Error("no values in the chart data");

    const rawLabels = Array.isArray(spec.labels) ? spec.labels.map(String) : [];
    const n = Math.max(rawLabels.length, ...series.map(s => s.values.length), 1);
    const labels = Array.from({ length: n }, (_, i) => rawLabels[i] != null ? rawLabels[i] : String(i + 1));

    const all = series.flatMap(s => s.values).filter(isFinite);

    let lo = Math.min(0, ...all);
    let hi = Math.max(0, ...all);

    if (lo === hi) hi = lo + 1;

    const step = niceStep(hi - lo, 6);

    lo = Math.floor(lo / step + 1e-9) * step;
    hi = Math.ceil(hi / step - 1e-9) * step;

    // headroom so the value labels above the tallest bar are not cut
    if (hi === Math.max(0, ...all) && hi > 0) hi += step;
    if (lo === Math.min(0, ...all) && lo < 0) lo -= step;

    if (isFinite(Number(spec.ymin)) && spec.ymin !== null) lo = Number(spec.ymin);
    if (isFinite(Number(spec.ymax)) && spec.ymax !== null) hi = Number(spec.ymax);

    const frame = graphFrame({
        xmin: 0, xmax: n, ymin: lo, ymax: hi,
        xTicks: [],
        noXLabels: true
    });

    const { sx, sy } = frame;
    const slot = (R - L) / n;
    const legend = [];
    let body = "";

    if (kind === "bar") {
        const gap = Math.min(0.8, Math.max(0, isFinite(Number(spec.gap)) ? Number(spec.gap) : 0.3));
        const group = slot * (1 - gap);
        const barW = group / series.length;
        const showValues = n * series.length <= 16;

        series.forEach((s, k) => {
            s.values.forEach((v, i) => {
                if (!isFinite(v)) return;

                const x = sx(i) + (slot - group) / 2 + k * barW;
                const yTop = Math.min(sy(v), sy(0));
                const h = Math.abs(sy(v) - sy(0));

                body += `<rect x="${graphF(x)}" y="${graphF(yTop)}" width="${graphF(Math.max(barW - 1, 1))}" height="${graphF(Math.max(h, 0.5))}" fill="${graphEsc(s.color)}" rx="2"/>`;

                if (showValues) {
                    body += `<text x="${graphF(x + barW / 2)}" y="${graphF(v >= 0 ? yTop - 5 : yTop + h + 13)}" text-anchor="middle" font-size="13" font-weight="600" fill="#111827">${graphEsc(fmtNum(v))}</text>`;
                }
            });

            if (s.name) legend.push({ label: s.name, color: s.color });
        });
    } else {
        series.forEach(s => {
            const pts = s.values.map((v, i) => isFinite(v) ? [i + 0.5, v] : null);
            let line = pts;

            if (s.step) {
                line = [];

                pts.forEach((p, k) => {
                    if (!p) return;
                    if (k > 0 && pts[k - 1]) line.push([p[0], pts[k - 1][1]]);
                    line.push(p);
                });
            }

            body += `<path d="${pointsPath(line, sx, sy)}" fill="none" stroke="${graphEsc(s.color)}" stroke-width="2.4" stroke-linejoin="round"/>`;

            if (!s.step) {
                pts.forEach(p => {
                    if (p) {
                        body += `<circle cx="${graphF(sx(p[0]))}" cy="${graphF(sy(p[1]))}" r="4" fill="${graphEsc(s.color)}" stroke="#ffffff" stroke-width="1.2"/>`;
                    }
                });
            }

            if (s.name) legend.push({ label: s.name, color: s.color });
        });
    }

    const rotate = n > 7;

    labels.forEach((text, i) => {
        const x = sx(i + 0.5);
        const label = text.length > 14 ? text.slice(0, 13) + "…" : text;

        body += rotate
            ? `<text x="${graphF(x)}" y="${B + 16}" text-anchor="end" font-size="13" font-weight="600" fill="#1f2937" transform="rotate(-35 ${graphF(x)} ${B + 16})">${graphEsc(label)}</text>`
            : `<text x="${graphF(x)}" y="${B + 18}" text-anchor="middle" font-size="13" font-weight="600" fill="#1f2937">${graphEsc(label)}</text>`;
    });

    return graphWrap(frame.svg + body + frame.labels + graphLegend(legend), spec);
}

// ---------- 4. pie chart ----------

function buildPieChart(spec) {
    const series = normalizeSeries(spec);
    const labels = Array.isArray(spec.labels) ? spec.labels.map(String) : [];
    const values = series.length ? series[0].values : [];

    const items = values
        .map((v, i) => ({ value: v, label: labels[i] != null ? labels[i] : "Item " + (i + 1) }))
        .filter(item => isFinite(item.value) && item.value > 0)
        .slice(0, 12);

    if (!items.length) throw new Error("no positive values for the pie chart");

    const total = items.reduce((sum, item) => sum + item.value, 0);
    const cx = 210;
    const cy = 236;
    const r = 135;
    let angle = -Math.PI / 2;
    let body = "";

    items.forEach((item, i) => {
        const color = GRAPH_COLORS[i % GRAPH_COLORS.length];
        const sweep = item.value / total * 2 * Math.PI;
        const a2 = angle + sweep;

        if (items.length === 1) {
            body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
        } else {
            const x1 = cx + r * Math.cos(angle);
            const y1 = cy + r * Math.sin(angle);
            const x2 = cx + r * Math.cos(a2);
            const y2 = cy + r * Math.sin(a2);

            body += `<path d="M${cx} ${cy} L${graphF(x1)} ${graphF(y1)} A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${graphF(x2)} ${graphF(y2)} Z" fill="${color}" stroke="#ffffff" stroke-width="2"/>`;
        }

        const percent = item.value / total * 100;

        if (percent >= 6) {
            const mid = angle + sweep / 2;

            body += `<text x="${graphF(cx + r * 0.62 * Math.cos(mid))}" y="${graphF(cy + r * 0.62 * Math.sin(mid) + 4)}" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">${percent.toFixed(0)}%</text>`;
        }

        const ly = 90 + i * 24;

        body += `<rect x="395" y="${ly - 10}" width="14" height="14" rx="3" fill="${color}"/>`;
        body += `<text x="416" y="${ly + 2}" font-size="13" fill="#111827">${graphEsc(item.label.slice(0, 22))} (${percent.toFixed(1)}%)</text>`;

        angle = a2;
    });

    return graphWrap(body, spec);
}

// ---------- dispatcher ----------

function buildGraphMarkup(spec, math) {
    const type = classifyGraphSpec(spec);

    if (type === "pie") return buildPieChart(spec);
    if (type === "xy") return buildXYChart(spec);
    if (type === "category") return buildCategoryChart(spec);

    if (!math) throw new Error("math tools are not loaded");

    return buildFunctionGraph(spec, math);
}

// ---- BUILDERS END ----


// =========================================================
// GRAPH / DIAGRAM BLOCKS IN CHAT MESSAGES
// The AI writes ```graph / ```chart / ```svg blocks.
// They are turned into real pictures here.
// =========================================================

function loadScriptOnce(url) {
    return new Promise((resolve, reject) => {
        const tag = document.createElement("script");

        tag.src = url;
        tag.async = true;
        tag.onload = resolve;
        tag.onerror = () => reject(new Error("Could not load " + url));

        document.head.appendChild(tag);
    });
}

let mathJsPromise = null;

function hardenMath(math) {
    if (math.__smartmateHardened) return;

    const blocked = () => {
        throw new Error("This function is disabled.");
    };

    try {
        math.import(
            { import: blocked, createUnit: blocked, reviver: blocked },
            { override: true }
        );
    } catch (error) { /* ignore */ }

    math.__smartmateHardened = true;
}

function ensureMathJs() {
    if (window.math && window.math.compile) {
        hardenMath(window.math);
        return Promise.resolve(window.math);
    }

    if (mathJsPromise) return mathJsPromise;

    const urls = [
        "https://cdnjs.cloudflare.com/ajax/libs/mathjs/12.4.2/math.min.js",
        "https://cdn.jsdelivr.net/npm/mathjs@12.4.2/lib/browser/math.js"
    ];

    mathJsPromise = (async () => {
        for (const url of urls) {
            try {
                await loadScriptOnce(url);

                if (window.math && window.math.compile) {
                    hardenMath(window.math);
                    return window.math;
                }
            } catch (error) {
                console.warn(error.message);
            }
        }

        mathJsPromise = null;
        throw new Error("math tools could not be loaded");
    })();

    return mathJsPromise;
}

(function addGraphStyles() {
    const style = document.createElement("style");

    style.textContent = `
        .graph-pending, .graph-error {
            margin: 10px 0;
            padding: 10px 14px;
            border-radius: 10px;
            font-size: 14px;
            background: rgba(100, 116, 139, 0.18);
            color: #cbd5e1;
        }
        .graph-error { color: #fca5a5; }
        .graph-figure svg { display: block; max-width: 100%; height: auto; }
        .graph-figure .copy-btn { margin-top: 6px; }
        .generated-image { margin: 10px 0; max-width: 520px; }
        .generated-image img {
            display: block;
            width: 100%;
            height: auto;
            border-radius: 12px;
            background: #1e293b;
            min-height: 120px;
        }
        .generated-image a.copy-btn {
            display: inline-block;
            text-decoration: none;
        }
    `;

    document.head.appendChild(style);
})();

function parseGraphJSON(text) {
    try {
        return JSON.parse(text);
    } catch (error) { /* try a small repair */ }

    try {
        return JSON.parse(text.replace(/,\s*([}\]])/g, "$1"));
    } catch (error) {
        return null;
    }
}

function makeGraphFigure(svgNode, label) {
    const figure = document.createElement("figure");

    figure.className = "graph-figure";
    figure.style.cssText =
        "margin:12px 0;padding:8px;background:#ffffff;border-radius:12px;" +
        "max-width:680px;overflow:hidden;";

    figure.appendChild(svgNode);

    const button = document.createElement("button");

    button.type = "button";
    button.className = "copy-btn";
    button.textContent = "⬇ Download PNG";
    button.addEventListener("click", () => downloadFigurePNG(figure, label));

    figure.appendChild(button);

    return figure;
}

function downloadFigurePNG(figure, label) {
    const svg = figure.querySelector("svg");

    if (!svg) return;

    const clone = svg.cloneNode(true);
    const box = svg.viewBox && svg.viewBox.baseVal;
    const width = (box && box.width) || svg.getBoundingClientRect().width || 640;
    const height = (box && box.height) || svg.getBoundingClientRect().height || 420;

    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", width);
    clone.setAttribute("height", height);

    const xml = new XMLSerializer().serializeToString(clone);
    const image = new Image();

    image.onload = () => {
        const canvas = document.createElement("canvas");

        canvas.width = width * 2;
        canvas.height = height * 2;

        const context = canvas.getContext("2d");

        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(blob => {
            if (!blob) return;

            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");

            link.href = url;
            link.download = "SmartMate-" + (label || "graph") + ".png";
            link.click();

            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, "image/png");
    };

    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
}

function clearGraphPending(pre) {
    const previous = pre.previousElementSibling;

    if (previous && previous.classList.contains("graph-pending")) {
        previous.remove();
    }

    pre.style.display = "";
    delete pre.dataset.smPending;
}

function graphBlockPending(pre, message) {
    if (pre.dataset.smPending) return;

    pre.dataset.smPending = "1";
    pre.style.display = "none";

    const note = document.createElement("div");

    note.className = "graph-pending";
    note.textContent = "📈 " + message;

    pre.insertAdjacentElement("beforebegin", note);
}

function graphBlockFail(pre, message) {
    clearGraphPending(pre);
    pre.dataset.smDone = "1";

    const note = document.createElement("div");

    note.className = "graph-error";
    note.textContent = "⚠️ " + message;

    pre.insertAdjacentElement("beforebegin", note);
}

function graphBlockShow(pre, node) {
    clearGraphPending(pre);
    pre.dataset.smDone = "1";
    pre.replaceWith(node);
}

function handleGraphBlock(pre, text) {
    const spec = parseGraphJSON(text);

    if (!spec || typeof spec !== "object") {
        // Still streaming? wait. Finished? show the plain code.
        if (isSending) {
            graphBlockPending(pre, "Drawing graph...");
        } else {
            graphBlockFail(pre, "Graph data was incomplete, so it is shown as text.");
        }

        return;
    }

    const needsMath = classifyGraphSpec(spec) === "function";

    if (needsMath && !(window.math && window.math.compile)) {
        graphBlockPending(pre, "Loading graph tools...");

        if (!pre.dataset.smLoading) {
            pre.dataset.smLoading = "1";

            ensureMathJs()
                .then(() => enhanceGraphBlocks(chatBox))
                .catch(() => graphBlockFail(
                    pre,
                    "Graph tools could not load. Check the internet connection."
                ));
        }

        return;
    }

    try {
        const markup = buildGraphMarkup(spec, window.math);
        const holder = document.createElement("div");

        holder.innerHTML = markup;

        const label = String(spec.title || "graph")
            .replace(/[^a-z0-9]+/gi, "-")
            .slice(0, 40);

        graphBlockShow(pre, makeGraphFigure(holder.firstElementChild, label));
    } catch (error) {
        console.warn("Graph error:", error);
        graphBlockFail(pre, "Graph could not be drawn (" + error.message + ").");
    }
}

function handleSvgBlock(pre, text) {
    if (!/<\/svg>\s*$/i.test(text)) {
        if (isSending) {
            graphBlockPending(pre, "Drawing diagram...");
        } else {
            clearGraphPending(pre);
            pre.dataset.smDone = "1";
        }

        return;
    }

    if (!window.DOMPurify) {
        pre.dataset.smDone = "1";
        return;
    }

    const dom = window.DOMPurify.sanitize(text, {
        USE_PROFILES: { svg: true, svgFilters: true },
        RETURN_DOM: true
    });

    const svg = dom && dom.querySelector ? dom.querySelector("svg") : null;

    if (!svg) {
        graphBlockFail(pre, "Diagram could not be drawn.");
        return;
    }

    const heightAttr = parseFloat(svg.getAttribute("height"));
    const widthAttr = parseFloat(svg.getAttribute("width"));

    if (!svg.getAttribute("viewBox")) {
        svg.setAttribute("viewBox", "0 0 " + (widthAttr || 600) + " " + (heightAttr || 400));
    }

    svg.removeAttribute("height");
    svg.setAttribute("width", "100%");
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    graphBlockShow(pre, makeGraphFigure(svg, "diagram"));
}

function enhanceGraphBlocks(root) {
    if (!root) return;

    root.querySelectorAll("pre").forEach(pre => {
        if (pre.dataset.smDone) return;

        const code = pre.querySelector("code") || pre;
        const text = (code.textContent || "").trim();
        const classes = (code.className || "") + " " + (pre.className || "");

        if (
            /language-(graph|chart)\b/i.test(classes) ||
            /^\{\s*"smartmate"\s*:\s*"(graph|chart)"/.test(text)
        ) {
            handleGraphBlock(pre, text);
        } else if (
            /language-svg\b/i.test(classes) ||
            /^<svg[\s>]/i.test(text)
        ) {
            handleSvgBlock(pre, text);
        }
    });
}

if (chatBox) {
    new MutationObserver(() => enhanceGraphBlocks(chatBox))
        .observe(chatBox, { childList: true, subtree: true });
}

// =========================================================
// IMAGE GENERATION
// =========================================================

let isImageMode = false;

const IMAGE_NOUN =
    /\b(image|images|photo|photos|picture|pictures|pic|pics|logo|wallpaper|poster|painting|illustration|artwork|portrait|thumbnail|banner|avatar|cartoon|photograph|chitram|bomma|foto|photu|tasveer)\b|ఫోటో|ఇమేజ్|చిత్రం|బొమ్మ|तस्वीर|फोटो|इमेज|चित्र/i;

const IMAGE_VERB =
    /\b(generate|create|make|draw|design|paint|produce|render|imagine|show|give|need|want|kavali|kavalsindi|chey|cheyi|cheyyi|cheyyandi|cheyyara|cheyandi|ivvu|ivvandi|veyyi|veyandi|vesey|geeyi|geeyandi|bana|banao|banado|banaiye|chahiye|dikhao)\b|చేయి|చేయండి|కావాలి|గీయి|గీయండి|ఇవ్వు|बनाओ|बनाइए|चाहिए|दिखाओ/i;

const IMAGE_SKIP =
    /\b(graph|graphs|plot|chart|curve|histogram|flowchart|circuit|diagram|table|equation|function|parabola|waveform|code|program|script|python|javascript|html|css|java|algorithm|opencv|canvas|api|library|regex|sql|react|node|what is|what are|explain|how to|how do|how does|meaning of|define|difference between|types of)\b/i;

function looksLikeImageRequest(text) {
    const t = String(text || "").trim();

    if (t.length < 5 || t.length > 300) return false;
    if (IMAGE_SKIP.test(t)) return false;

    return IMAGE_NOUN.test(t) && IMAGE_VERB.test(t);
}

function createGeneratedImageElement(image) {
    const box = document.createElement("div");

    box.className = "generated-image";

    const img = document.createElement("img");

    img.src = image.url;
    img.alt = image.prompt || "Generated image";
    img.loading = "lazy";

    img.addEventListener("error", () => {
        box.textContent = "⚠️ This image is no longer available on the server.";
    });

    const link = document.createElement("a");

    link.className = "copy-btn";
    link.href = image.url;
    link.download = "SmartMate-image.png";
    link.textContent = "⬇ Download";

    box.appendChild(img);

    // Shows exactly what was sent to the image maker
    if (image.prompt) {
        const note = document.createElement("div");

        note.style.cssText = "font-size:12px;color:#94a3b8;margin:6px 2px;line-height:1.4;";
        note.textContent = "Prompt used: " + image.prompt;

        box.appendChild(note);
    }

    box.appendChild(link);

    // Pictures are hit-or-miss: let the user make a new one quickly
    if (image.request) {
        const retry = document.createElement("button");

        retry.type = "button";
        retry.className = "copy-btn";
        retry.style.marginLeft = "8px";
        retry.textContent = "🔄 Try again";

        retry.addEventListener("click", () => {
            if (isSending) return;

            const chat = getActiveChat();

            if (chat) handleImageGeneration(chat, image.request, image.previous || "");
        });

        box.appendChild(retry);
    }

    return box;
}

function updateImageUI() {
    const button = $("image-mode-btn");
    const badge = $("image-badge");

    if (button) {
        button.classList.toggle("active", isImageMode);
        button.textContent = isImageMode
            ? "🎨 Create image: ON ✓"
            : "🎨 Create image";
    }

    if (badge) badge.hidden = !isImageMode;
}

(function setupImageModeButton() {
    if (!thinkBtn || !thinkBtn.parentElement) return;

    const button = document.createElement("button");

    button.type = "button";
    button.id = "image-mode-btn";
    button.textContent = "🎨 Create image";

    thinkBtn.parentElement.insertBefore(button, thinkBtn);

    const badge = document.createElement("div");

    badge.id = "image-badge";
    badge.className = "think-badge";
    badge.textContent = "🎨 Create image ON — next message makes an image";
    badge.hidden = true;

    const thinkBadge = $("think-badge");

    if (thinkBadge) {
        thinkBadge.insertAdjacentElement("afterend", badge);
    } else if (chatBox) {
        chatBox.insertAdjacentElement("afterend", badge);
    }

    button.addEventListener("click", () => {
        isImageMode = !isImageMode;
        updateImageUI();

        if (plusMenu) {
            plusMenu.classList.remove("active");
            plusMenu.style.display = "none";
        }

        userInput?.focus();
    });
})();

// Follow-up requests like "give me this image on side view" or
// "make it night": the last picture's prompt is sent along, so the
// new picture keeps the same scene with only the change applied.
const IMAGE_REFERENCE =
    /\b(this|that|same|above|previous|last|ee|aa|ide|adhe)\b[^.!?]{0,25}\b(image|picture|photo|pic)\b/i;

const IMAGE_CHANGE_START =
    /^\s*(make it|change it|now (show|give|make)|side view|front view|back view|top view|rear view|zoom|with |without |add |remove )/i;

const IMAGE_EXPLAIN =
    /\b(what|why|how|explain|describe|tell|analy[sz]e|meaning|enti|enduku|ela)\b/i;

function getImageFollowUpPrompt(chat, text) {
    if (!chat || !Array.isArray(chat.messages)) return "";
    if (IMAGE_EXPLAIN.test(text)) return "";
    if (!IMAGE_REFERENCE.test(text) && !IMAGE_CHANGE_START.test(text)) return "";

    // The last assistant message before the message just sent
    for (let i = chat.messages.length - 2; i >= 0; i--) {
        const message = chat.messages[i];

        if (message.role !== "assistant") continue;

        const image = message.images && message.images[0];

        return image && image.prompt ? String(image.prompt) : "";
    }

    return "";
}

// Asks the server every few seconds until the picture is ready.
// (The Cloudflare link cuts one long request after ~100 seconds.)
async function pollImageJob(jobId, signal, onTick) {
    const started = Date.now();
    let failures = 0;

    while (Date.now() - started < 6 * 60 * 1000) {
        await new Promise(resolve => setTimeout(resolve, 2500));

        if (signal.aborted) {
            const stopped = new Error("stopped");
            stopped.name = "AbortError";
            throw stopped;
        }

        if (onTick) onTick(Math.round((Date.now() - started) / 1000));

        try {
            const response = await fetch(
                "/api/image/job/" + encodeURIComponent(jobId),
                { credentials: "same-origin", signal }
            );

            const data = await response.json().catch(() => null);

            if (response.status === 404) {
                const lost = new Error(
                    "Image job poyindi (server restart ayyindi emo). Malli try chey."
                );
                lost.final = true;
                throw lost;
            }

            if (data && data.success && data.status === "done") return data;

            if (data && data.success && data.status === "error") {
                const failed = new Error(
                    (data.message || "Image create avvaledu.") +
                    (data.detail ? " [" + data.detail + "]" : "")
                );
                failed.final = true;
                throw failed;
            }

            failures = 0;
        } catch (error) {
            if (error.name === "AbortError" || error.final) throw error;

            failures++;

            if (failures >= 6) {
                throw new Error("Server tho connection poyindi. Malli try chey.");
            }
        }
    }

    throw new Error("Image chala time teesukundi. Malli try chey.");
}

async function handleImageGeneration(chat, promptText, previousPrompt) {
    const assistantMessage = {
        role: "assistant",
        content: "",
        images: [],
        timestamp: Date.now()
    };

    chat.messages.push(assistantMessage);

    const output = document.createElement("div");

    output.className = "message assistant-message message-content";
    output.textContent = "🎨 Creating your image... (30-90 seconds padutundi)";

    if (chatBox) {
        chatBox.appendChild(output);
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    setSendingState(true);

    const controller = new AbortController();

    currentAbortController = controller;

    try {
        const response = await fetch("/api/image/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
                prompt: promptText,
                previousPrompt: previousPrompt || ""
            }),
            signal: controller.signal
        });

        let data = null;

        try {
            data = await response.json();
        } catch (error) { /* not JSON */ }

        if (response.status === 404 && !data) {
            throw new Error(
                "Image feature server lo install avvaledu. " +
                "apply-patch.js run chesi server restart cheyyi."
            );
        }

        if (!response.ok || !data || !data.success) {
            throw new Error(
                ((data && data.message) || "Image create avvaledu.") +
                (data && data.detail
                    ? " [" + data.detail + "]"
                    : (!data ? " [HTTP " + response.status + "]" : ""))
            );
        }

        let result = data;

        // New server: the answer is a jobId, the picture comes later.
        if (data.jobId) {
            result = await pollImageJob(data.jobId, controller.signal, seconds => {
                output.textContent =
                    "🎨 Creating your image... " + seconds + "s (30-90 seconds padutundi)";
            });
        }

        assistantMessage.content = "🎨 Ikkada nee image:";
        assistantMessage.images = [{
            url: result.url,
            prompt: result.prompt,
            request: promptText,
            previous: previousPrompt || ""
        }];
    } catch (error) {
        assistantMessage.images = [];
        assistantMessage.content =
            error.name === "AbortError"
                ? "Image creation stopped."
                : "⚠️ " + (error.message || "Image create avvaledu.");
    } finally {
        currentAbortController = null;
        setSendingState(false);
        isImageMode = false;
        updateImageUI();
    }

    saveChats();
    renderMessages();

    if (userInput && loadData(SETTINGS_KEYS.autoFocus, true)) {
        userInput.focus();
    }
}

// =========================================================
// STICKY TOP BAR (menu button + title always visible)
// The bar stays fixed at the top while the chat scrolls.
// =========================================================

(function setupStickyTopbar() {
    const style = document.createElement("style");

    style.textContent = `
        .main-topbar {
            position: fixed;
            top: 0;
            z-index: 20;
            box-sizing: border-box;
            padding: 10px 14px;
            background: #0f172a;
            border-bottom: 1px solid rgba(100, 116, 139, 0.25);
        }

        html[data-theme="light"] .main-topbar {
            background: #f8fafc;
            border-bottom-color: #cbd5e1;
        }
    `;

    document.head.appendChild(style);

    const bar = document.querySelector(".main-topbar");
    const main = document.querySelector(".main-content");

    if (!bar || !main) return;

    function layoutTopbar() {
        const rect = main.getBoundingClientRect();

        // Nothing to do while the app screen is hidden (login screen)
        if (rect.width === 0) return;

        bar.style.left = rect.left + "px";
        bar.style.width = rect.width + "px";

        // Keeps the chat below the bar (same space the bar used before)
        main.style.paddingTop = bar.offsetHeight + "px";
    }

    layoutTopbar();

    window.addEventListener("resize", layoutTopbar);
    window.addEventListener("orientationchange", layoutTopbar);

    if (typeof ResizeObserver === "function") {
        const observer = new ResizeObserver(layoutTopbar);
        observer.observe(main);
        observer.observe(bar);
    }
})();
