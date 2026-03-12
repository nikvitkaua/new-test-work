const express = require("express");
const fs = require("fs");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static("public"));
app.use(express.text({ type: "*/*" }));

function formatDate(date) {
    const pad = (n) => String(n).padStart(2, "0");

    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

app.post("/api/save-quiz", (req, res) => {
    const resultsFile = "quiz-results.json";

    let results = [];

    if (fs.existsSync(resultsFile)) {
        try {
            const fileData = fs.readFileSync(resultsFile);
            results = JSON.parse(fileData);
        } catch (e) {
            results = [];
        }
    }

    let body = req.body;

    if (typeof body === "string") {
        try {
            body = JSON.parse(body);
        } catch (e) {
            return res
                .status(400)
                .json({ status: "error", message: "Invalid JSON payload" });
        }
    }

    if (!body || !body.userId) {
        return res
            .status(400)
            .json({ status: "error", message: "userId is required" });
    }

    const now = new Date();
    const nowFormatted = formatDate(now);

    const incoming = {
        userId: body.userId,
        answers: body.answers,
        timeSpentSeconds:
            typeof body.timeSpentSeconds === "number"
                ? body.timeSpentSeconds
                : null,
    };

    const existingIndex = results.findIndex(
        (r) => r.userId === incoming.userId,
    );

    if (existingIndex >= 0) {
        const prev = results[existingIndex];

        const prevTime =
            typeof prev.timeSpentSeconds === "number"
                ? prev.timeSpentSeconds
                : 0;
        const newTime =
            typeof incoming.timeSpentSeconds === "number"
                ? incoming.timeSpentSeconds
                : 0;

        const mergedAnswers = {
            ...(prev.answers || {}),
            ...(incoming.answers || {}),
        };

        results[existingIndex] = {
            ...prev,
            userId: incoming.userId,
            answers: mergedAnswers,
            timeSpentSeconds: prevTime + newTime,
            updatedQuizAt: nowFormatted,
        };
    } else {
        const initialTime =
            typeof incoming.timeSpentSeconds === "number"
                ? incoming.timeSpentSeconds
                : 0;

        results.push({
            userId: incoming.userId,
            answers: incoming.answers || {},
            timeSpentSeconds: initialTime,
            createdQuizAt: nowFormatted,
        });
    }

    try {
        fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2));
        res.json({ status: "saved" });
    } catch (e) {
        res.status(500).json({
            status: "error",
            message: "Failed to save results",
        });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});