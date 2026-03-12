document.addEventListener("DOMContentLoaded", () => {
    const quizContainer = document.getElementById("quiz_block");

    const state = {
        questions: [],
        currentStep: 0,
        answers: {},
        completed: false,
        userId: null,
        lastSentTimeSeconds: 0,
        timeStartMs: null,
    };

    init();

    function init() {
        state.userId = getUserId();
        state.timeStartMs = Date.now();
        state.lastSentTimeSeconds = 0;

        loadProgress();
        loadQuestions();
        sendInitialUserRecord();
        startTimeTracking();

        window.addEventListener("beforeunload", () => {
            sendBeaconResults();
        });
    }

    function getUserId() {
        let id = localStorage.getItem("quiz-user-id");

        if (id) return id;

        id = crypto.randomUUID();

        localStorage.setItem("quiz-user-id", id);

        return id;
    }

    async function loadQuestions() {
        const res = await fetch("questions.json");
        const data = await res.json();

        state.questions = data.questions;

        if (state.completed) {
            showCompletion();
        } else {
            renderQuestion(state.currentStep);
        }
    }

    function renderQuestion(index) {
        const question = state.questions[index];

        if (!question) return;

        let html = `
        <div class="question_step active">
            <h1 class="question_title">${question.question}</h1>
            <div class="options_container">
        `;

        if (question.type === "single") {
            question.options.forEach((option) => {
                const selected =
                    state.answers[question.id] === option ? "selected" : "";

                html += `
                <div class="option ${selected}" data-value="${option}">
                    ${option}
                </div>`;
            });
        }

        if (question.type === "input") {
            const value = state.answers[question.id] || "";

            html += `
            <input 
                type="number"
                class="input_field"
                id="input"
                value="${value}"
                placeholder="${question.placeholder || ""}"
            >
            <div class="error_message" id="error-message">
                ${
                    question.validation && question.validation.errorMessage
                        ? question.validation.errorMessage
                        : "Please enter a valid value"
                }
            </div>
            <button class="next_btn" id="next-btn" type="button">
                Next
            </button>
            `;
        }

        html += `</div></div>`;

        quizContainer.innerHTML = html;

        attachListeners(question);
    }

    function attachListeners(question) {
        if (question.type === "single") {
            document.querySelectorAll(".option").forEach((option) => {
                option.addEventListener("click", () => {
                    document
                        .querySelectorAll(".option")
                        .forEach((o) => o.classList.remove("selected"));

                    option.classList.add("selected");

                    state.answers[question.id] = option.dataset.value;

                    saveProgress();

                    setTimeout(nextStep, 200);
                });
            });
        }

        if (question.type === "input") {
            const input = document.getElementById("input");
            const nextBtn = document.getElementById("next-btn");

            input.addEventListener("input", (e) => {
                state.answers[question.id] = e.target.value;

                saveProgress();
                validateInput(question);
            });

            input.addEventListener("keypress", (e) => {
                if (e.key === "Enter") {
                    if (validateInput(question)) {
                        nextStep();
                    }
                }
            });

            if (nextBtn) {
                nextBtn.addEventListener("click", () => {
                    if (validateInput(question)) {
                        nextStep();
                    }
                });
            }
        }
    }

    function validateInput(question) {
        const input = document.getElementById("input");
        const errorEl = document.getElementById("error-message");

        const value = parseFloat(input.value);

        const showError = () => {
            input.classList.add("error");
            if (errorEl) {
                errorEl.classList.add("show");
            }
        };

        const clearError = () => {
            input.classList.remove("error");
            if (errorEl) {
                errorEl.classList.remove("show");
            }
        };

        if (input.value === "") {
            showError();
            return false;
        }

        if (question.validation) {
            if (
                isNaN(value) ||
                value < question.validation.min ||
                value > question.validation.max
            ) {
                showError();
                return false;
            }

            if (
                question.validation.compareWith &&
                question.validation.compareRule === "less"
            ) {
                const baseId = question.validation.compareWith;
                const baseValue = parseFloat(state.answers[baseId]);

                if (isNaN(baseValue) || !(value < baseValue)) {
                    showError();
                    return false;
                }
            }
        }

        clearError();
        return true;
    }

    function nextStep() {
        const question = state.questions[state.currentStep];

        if (question.type === "single" && !state.answers[question.id]) return;

        if (question.type === "input" && !validateInput(question)) return;

        state.currentStep++;

        if (state.currentStep >= state.questions.length) {
            state.completed = true;

            saveProgress();

            showCompletion();

            sendResults();
        } else {
            saveProgress();

            renderQuestion(state.currentStep);
        }
    }

    function showCompletion() {
        quizContainer.innerHTML = `
        <div class="quiz_complete">
            <h2 class="question_title">Thank you!</h2>
            <p>Your answers were saved.</p>
        </div>
        `;
    }

    function saveProgress() {
        const data = {
            answers: state.answers,
            currentStep: state.currentStep,
            completed: state.completed,
        };

        localStorage.setItem("quiz-progress", JSON.stringify(data));
    }

    function loadProgress() {
        const saved = localStorage.getItem("quiz-progress");

        if (!saved) return;

        const data = JSON.parse(saved);

        state.answers = data.answers || {};
        state.currentStep = data.currentStep || 0;
        state.completed = data.completed || false;
    }

    async function sendResults() {
        const data = {
            userId: state.userId,
            answers: state.answers,
        };

        await fetch("/api/save-quiz", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
        });
    }

    function sendBeaconResults() {
        const timePayload = getTimeDeltaPayload();

        const data = {
            userId: state.userId,
            answers: state.answers,
            timeSpentSeconds: timePayload.timeSpentSeconds,
        };

        navigator.sendBeacon("/api/save-quiz", JSON.stringify(data));
    }

    function startTimeTracking() {
        setInterval(() => {
            const data = getTimeDeltaPayload();

            if (
                typeof data.timeSpentSeconds !== "number" ||
                data.timeSpentSeconds <= 0
            ) {
                return;
            }

            const payload = JSON.stringify(data);

            if (navigator.sendBeacon) {
                navigator.sendBeacon("/api/save-quiz", payload);
            } else {
                fetch("/api/save-quiz", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: payload,
                });
            }
        }, 15000);
    }

    function getTimeDeltaPayload() {
        let timeSpentSeconds = null;

        if (typeof state.timeStartMs === "number") {
            const totalSeconds = Math.floor(
                (Date.now() - state.timeStartMs) / 1000,
            );

            const prev = state.lastSentTimeSeconds || 0;
            const delta = totalSeconds - prev;

            if (delta > 0) {
                timeSpentSeconds = delta;
                state.lastSentTimeSeconds = totalSeconds;
            }
        }

        return {
            userId: state.userId,
            timeSpentSeconds,
        };
    }

    function sendInitialUserRecord() {
        const payload = {
            userId: state.userId,
            timeSpentSeconds: 0,
        };

        fetch("/api/save-quiz", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        }).catch(() => {
            // ignore startup errors
        });
    }
});
