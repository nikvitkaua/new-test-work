## Project Setup and Usage

This project is a simple Node.js + Express landing page with an embedded quiz.  
User quiz answers and time spent on the page are saved into `quiz-results.json` on the server.

### 1. Prerequisites

- **Node.js**: version 18 or higher is recommended.
- **npm**: comes bundled with Node.js.

You can check your versions with:

```bash
node -v
npm -v
```

### 2. Download the Project

You can obtain the project in one of the following ways:

- **Clone from Git** (recommended):

```bash
git clone <YOUR_REPOSITORY_URL>
cd test_work
```

- **Or download as ZIP** from your Git hosting provider, then:
  - extract the archive,
  - open a terminal in the extracted folder (the folder that contains `server.js` and `package.json`).

### 3. Install Dependencies

From the project root (where `package.json` and `server.js` live), run:

```bash
npm install
```

This will install Express and any other dependencies required by the server.

### 4. Start the Server

In the project root, run:

```bash
node server.js
```

By default, the server starts on port **3000**.  
You should see a log similar to:

```text
Server running on http://localhost:3000
```

### 5. Open the Landing Page with Quiz

Open your browser and navigate to:

```text
http://localhost:3000
```

The landing page will load, and the quiz widget will appear in the `Quiz` section.  
As you interact with the page and the quiz, the server will write data into `quiz-results.json` in the project root.

---

## `quiz-results.json` Structure

`quiz-results.json` is an array of objects. Each object corresponds to a unique user, identified by `userId`.  
Example entry:

```json
{
  "userId": "ac1332f7-c69d-4b07-9452-6521f1e81c5c",
  "answers": {
    "1": "25-30",
    "2": "Male",
    "3": "67",
    "4": "52",
    "5": "Lightly active",
    "6": "Better sleep"
  },
  "timeSpentSeconds": 90,
  "createdQuizAt": "2026-03-12 23:17:13",
  "updatedQuizAt": "2026-03-12 23:18:43"
}
```

### Field-by-field Explanation

- **`userId`**
  - **What it is**: A unique identifier for the visitor.
  - **Where it comes from**: Generated in the browser in `public/assets/js/script.js` using `crypto.randomUUID()` if there is no existing ID in `localStorage` under the key `quiz-user-id`.
  - **Persistence**: Stored in `localStorage`, so the same browser continues using the same `userId` across page reloads.

- **`answers`**
  - **What it is**: An object containing the quiz answers keyed by question ID.
  - **Keys**: Stringified question IDs (`"1"`, `"2"`, `"3"`, etc.) that correspond to questions defined in `public/questions.json`.
  - **Values**: Selected option text (for single-choice questions) or numeric input value (for input questions).
  - **Where it comes from**:
    - On the client side, answers are collected and stored in `state.answers` in `public/assets/js/script.js` as the user goes through the quiz.
    - When the quiz is completed or the user closes the page, the frontend sends `answers` to `/api/save-quiz`.
  - **How it is stored on the server**:
    - In `server.js`, when a request with `answers` arrives, answers are merged with any existing ones for the same `userId`:
      - `prev.answers` and `incoming.answers` are combined, so later submissions update or add fields without losing earlier answers.

- **`timeSpentSeconds`**
  - **What it is**: Total accumulated number of seconds the user has spent on the landing page (for this `userId`).
  - **Where it comes from (frontend)**:
    - In `public/assets/js/script.js`, the time tracking starts when the page loads (`timeStartMs = Date.now()`).
    - Every 15 seconds, a timer calls `getTimeDeltaPayload()`, which calculates how many whole seconds elapsed since the last send. It returns a payload like:
      - `{ userId, timeSpentSeconds: <deltaSeconds> }`  
    - This payload is sent to `/api/save-quiz` via `navigator.sendBeacon` (or `fetch` as a fallback).
    - Additionally, when the user closes the page (`beforeunload`), `sendBeaconResults()` is called. It computes the final delta (any remaining seconds since the last 15-second tick) and sends it to the server as `timeSpentSeconds`.
  - **How it is stored/updated on the server**:
    - In `server.js`, when a request includes `timeSpentSeconds`, the server treats it as a **delta** and adds it to the existing total:
      - It reads the previous `timeSpentSeconds` for this `userId` (or 0 if none),
      - Adds the new `timeSpentSeconds` value,
      - Saves the sum back into `quiz-results.json`.
    - As a result, the `timeSpentSeconds` field in the file always represents the **cumulative** time over multiple requests/sessions for this user.

- **`createdQuizAt`**
  - **What it is**: Timestamp (in `YYYY-MM-DD HH:mm:ss` format) when the record for this `userId` was first created.
  - **Where it comes from**:
    - In `server.js`, when a new `userId` is seen for the first time, the server calls `formatDate(new Date())` and sets this value in the newly pushed record.
    - This usually happens on the first POST to `/api/save-quiz` for that `userId` (for example, from `sendInitialUserRecord()` on the frontend when the page loads).

- **`updatedQuizAt`**
  - **What it is**: Timestamp of the most recent update to this user’s record.
  - **Where it comes from**:
    - In `server.js`, when an existing record is updated (new time delta and/or new answers), the server sets `updatedQuizAt` to the current time via `formatDate(new Date())`.
  - **When it appears**:
    - Only after at least one update after creation.  
    - New records have `createdQuizAt` and may not have `updatedQuizAt` until the first subsequent update.

---

## Data Flow Summary

1. **Page load (frontend)**  
   - A `userId` is read or generated and stored in `localStorage`.
   - An initial record is created on the server with `timeSpentSeconds: 0` and `createdQuizAt`.
   - Time tracking starts from `timeStartMs`.

2. **While user is on the page**  
   - Every 15 seconds, the frontend sends the time delta (`timeSpentSeconds`) to `/api/save-quiz`.  
   - The server accumulates this delta into the total `timeSpentSeconds` and updates `updatedQuizAt`.

3. **Quiz interactions**  
   - As the user answers questions, the frontend stores answers in `state.answers` and in `localStorage`.  
   - On quiz completion or close, `answers` are sent to `/api/save-quiz`, where the server merges them into the existing `answers` object for that `userId`.

4. **Page close**  
   - On `beforeunload`, the frontend sends a final time delta (if any) together with the latest answers.  
   - The server adds this delta to `timeSpentSeconds` and updates `updatedQuizAt`.