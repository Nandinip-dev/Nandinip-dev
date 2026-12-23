import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const stateFile = path.join(root, "data", "state.json");
const readmeFile = path.join(root, "README.md");
const repliesFile = path.join(root, ".ttt-replies.json");
const squares = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"];
const indexBySquare = new Map(squares.map((square, index) => [square, index]));
const lines = [
  ["A1", "A2", "A3"],
  ["B1", "B2", "B3"],
  ["C1", "C2", "C3"],
  ["A1", "B1", "C1"],
  ["A2", "B2", "C2"],
  ["A3", "B3", "C3"],
  ["A1", "B2", "C3"],
  ["A3", "B2", "C1"],
];

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function readState() {
  const state = readJson(stateFile, null);
  if (!state || !Array.isArray(state.board) || state.board.length !== 9) {
    return { board: Array(9).fill(""), scores: { visitor: 0, bot: 0, draw: 0 } };
  }
  if (!state.scores) {
    state.scores = { visitor: 0, bot: 0, draw: 0 };
  }
  return state;
}

function saveState(state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
}

function winner(board) {
  for (const line of lines) {
    const values = line.map((square) => board[indexBySquare.get(square)]);
    if (values[0] && values.every((value) => value === values[0])) {
      return values[0];
    }
  }
  return null;
}

function isFull(board) {
  return board.every(Boolean);
}

function available(board) {
  return board.map((value, index) => value ? null : index).filter((value) => value !== null);
}

function minimax(board, turn) {
  const win = winner(board);
  if (win === "O") return { score: 10 };
  if (win === "X") return { score: -10 };
  if (isFull(board)) return { score: 0 };

  let best = turn === "O"
    ? { score: -Infinity, index: -1 }
    : { score: Infinity, index: -1 };

  for (const index of available(board)) {
    board[index] = turn;
    const result = minimax(board, turn === "O" ? "X" : "O");
    board[index] = "";
    if (turn === "O" && result.score > best.score) best = { score: result.score, index };
    if (turn === "X" && result.score < best.score) best = { score: result.score, index };
  }
  return best;
}

function botMove(board) {
  const open = available(board);
  if (!open.length) return null;
  if (Math.random() < 0.7) {
    const copy = [...board];
    return minimax(copy, "O").index;
  }
  return open[Math.floor(Math.random() * open.length)];
}

function finishIfNeeded(state) {
  const win = winner(state.board);
  if (win === "X") {
    state.scores.visitor += 1;
    state.board = Array(9).fill("");
    return "You win. Great game! The board is reset.";
  }
  if (win === "O") {
    state.scores.bot += 1;
    state.board = Array(9).fill("");
    return "The bot wins this round. The board is reset for another try.";
  }
  if (isFull(state.board)) {
    state.scores.draw += 1;
    state.board = Array(9).fill("");
    return "It is a draw. The board is reset for another try.";
  }
  return null;
}

function applyMove(square) {
  if (!indexBySquare.has(square)) {
    return "Please choose a square from A1 to C3.";
  }
  const state = readState();
  const index = indexBySquare.get(square);
  if (state.board[index]) {
    return `${square} is already taken. Pick an empty square.`;
  }

  state.board[index] = "X";
  let message = finishIfNeeded(state);
  if (!message) {
    const move = botMove(state.board);
    if (move !== null) state.board[move] = "O";
    message = finishIfNeeded(state);
  }
  if (!message) message = "Move accepted. The bot has answered.";
  saveState(state);
  render();
  return message;
}

function render() {
  const state = readState();
  const readme = fs.readFileSync(readmeFile, "utf8");
  const start = readme.indexOf("<!-- TTT:START -->");
  const end = readme.indexOf("<!-- TTT:END -->");
  if (start === -1 || end === -1) {
    throw new Error("TTT markers were not found in README.md");
  }
  const scoreText = state.scores.visitor || state.scores.bot || state.scores.draw
    ? `You ${state.scores.visitor} · Bot ${state.scores.bot} · Draw ${state.scores.draw}`
    : "Can you be the first to beat the bot?";

  const header = "| | 1 | 2 | 3 |";
  const separator = "|---|---|---|---|";
  const rows = [];
  for (let row = 0; row < 3; row += 1) {
    const rowLabel = ["A", "B", "C"][row];
    const cells = [];
    for (let col = 0; col < 3; col += 1) {
      const square = `${["A", "B", "C"][row]}${col + 1}`;
      const index = indexBySquare.get(square);
      let cell = state.board[index];
      if (!cell) {
        const title = encodeURIComponent(`ttt|move|${square}`);
        const body = encodeURIComponent("Just click Create to play");
        cell = `[Play ${square}](https://github.com/Nandinip-dev/Nandinip-dev/issues/new?title=${title}&body=${body})`;
      }
      cells.push(cell);
    }
    rows.push(`| ${rowLabel} | ${cells.join(" | ")} |`);
  }

  const board = `${header}\n${separator}\n${rows.join("\n")}\n\n**${scoreText}**`;
  const replacement = `<!-- TTT:START -->\n\n${board}\n\n<!-- TTT:END -->`;
  const updated = readme.slice(0, start) + replacement + readme.slice(end + "<!-- TTT:END -->".length);
  fs.writeFileSync(readmeFile, updated);
}

function issues() {
  let output;
  try {
    output = execFileSync("gh", [
      "api",
      "--paginate",
      "repos/Nandinip-dev/Nandinip-dev/issues?state=open&per_page=100",
      "--jq",
      '.[] | {number, title}',
    ], { encoding: "utf8" });
  } catch (error) {
    throw new Error(`Could not read open issues: ${error.message}`);
  }

  const replies = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let issue;
    try {
      issue = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof issue.title !== "string" || !issue.title.startsWith("ttt|")) continue;
    let message;
    if (!/^ttt\|move\|[A-C][1-3]$/.test(issue.title)) {
      message = "Please use a square from A1 to C3.";
    } else {
      const square = issue.title.slice("ttt|move|".length);
      message = applyMove(square);
    }
    if (!/^[0-9]+$/.test(String(issue.number))) continue;
    replies.push({ number: String(issue.number), message });
  }
  fs.writeFileSync(repliesFile, JSON.stringify(replies, null, 2) + "\n");
}

function reply() {
  const replies = readJson(repliesFile, []);
  for (const reply of replies) {
    if (!/^[0-9]+$/.test(reply.number) || typeof reply.message !== "string") continue;
    execFileSync("gh", [
      "issue", "comment", reply.number,
      "--repo", "Nandinip-dev/Nandinip-dev",
      "--body", reply.message,
    ], { stdio: "inherit" });
    execFileSync("gh", [
      "issue", "close", reply.number,
      "--repo", "Nandinip-dev/Nandinip-dev",
    ], { stdio: "inherit" });
  }
  if (fs.existsSync(repliesFile)) fs.rmSync(repliesFile);
}

const command = process.argv[2];
if (command === "issues") {
  issues();
} else if (command === "reply") {
  reply();
} else if (command === "render") {
  render();
} else {
  console.error("Usage: node scripts/game.mjs <issues|reply|render>");
  process.exit(1);
}
