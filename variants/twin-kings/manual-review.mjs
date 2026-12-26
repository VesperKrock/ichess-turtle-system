import { notation } from "./offline-text.mjs";

export const NOTES_PREFIX = "ichessVariants.twin-kings.notes.v1:";
const GRADES = new Set(["!!", "!", "!?", "?!", "?", "??", ""]);

function noteKey(frames, ply) {
  const { move } = frames[ply];
  return ply + "|" + frames[ply - 1].fen + "|" + move.from + move.to + (move.promotion ?? "");
}

export function createManualReview({ report, refreshMoves }) {
  const element = id => document.getElementById(id);
  const panel = element("twinKingsManualReview");
  const grades = [...panel.querySelectorAll("[data-twin-grade]")];
  const comment = element("twinKingsComment");
  const hint = element("twinKingsManualHint");
  const copyButton = element("twinKingsCopyReview");
  const copyStatus = element("twinKingsCopyStatus");
  const output = element("twinKingsCopyOutput");
  let context;
  let activeId;
  let notes;
  let copyRequest = 0;

  function read(gameId) {
    if (gameId === activeId) return notes;
    activeId = gameId;
    try {
      const raw = JSON.parse(localStorage.getItem(NOTES_PREFIX + gameId) ?? "{}");
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid notes");
      notes = new Map(Object.entries(raw));
    } catch {
      notes = null;
      report("storage");
    }
    return notes;
  }

  function note(gameId, frames, ply) {
    const item = read(gameId)?.get(noteKey(frames, ply));
    return {
      grade: GRADES.has(item?.grade) ? item.grade : "",
      comment: typeof item?.comment === "string" ? item.comment : ""
    };
  }

  function save(change) {
    if (!context?.ply) return;
    const { gameId, frames, ply } = context;
    const old = read(gameId);
    if (!old) return;
    const next = new Map(old);
    const key = noteKey(frames, ply);
    const item = { ...note(gameId, frames, ply), ...change };
    if (item.grade || item.comment) next.set(key, item);
    else next.delete(key);
    try {
      localStorage.setItem(NOTES_PREFIX + gameId, JSON.stringify(Object.fromEntries(next)));
      notes = next;
      refreshMoves();
    } catch {
      report("storage");
    }
  }

  function render(replay, copy) {
    panel.hidden = !replay;
    if (context?.gameId !== replay?.gameId || context?.ply !== replay?.ply || context?.copy !== copy || !replay) {
      copyRequest++;
      copyStatus.hidden = true;
      output.hidden = true;
    }
    context = replay ? { ...replay, copy } : null;
    if (!replay) return;
    const writable = Boolean(replay.ply && read(replay.gameId));
    const item = writable ? note(replay.gameId, replay.frames, replay.ply) : { grade: "", comment: "" };
    hint.hidden = Boolean(replay.ply);
    comment.disabled = !writable;
    if (comment.value !== item.comment) comment.value = item.comment;
    for (const button of grades) {
      const grade = button.dataset.twinGrade;
      button.disabled = !writable || (!grade && !item.grade);
      if (grade) button.setAttribute("aria-pressed", String(grade === item.grade));
    }
    copyButton.disabled = replay.frames.length < 2;
  }

  for (const button of grades) {
    button.addEventListener("click", () => save({ grade: button.dataset.twinGrade }));
  }
  comment.addEventListener("input", () => save({ comment: comment.value }));
  copyButton.addEventListener("click", async () => {
    if (!context) return;
    const { copy, gameId, frames } = context;
    const request = ++copyRequest;
    const lines = frames.slice(1).map((frame, index) => {
      const item = note(gameId, frames, index + 1);
      const turn = frame.number + (frame.move.color === "w" ? ". " : "… ");
      return turn + notation(frame.move, frame.status, copy) +
        (item.grade ? " " + item.grade : "") + (item.comment ? " {" + JSON.stringify(item.comment) + "}" : "");
    });
    const text = ['[Variant "Twin Kings"]', '[FEN "' + frames[0].fen + '"]', "", ...lines].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      if (request !== copyRequest) return;
      output.hidden = true;
      copyStatus.textContent = copy.copied;
    } catch {
      if (request !== copyRequest) return;
      output.value = text;
      output.hidden = false;
      output.select();
      copyStatus.textContent = copy.copyManually;
    }
    copyStatus.hidden = false;
  });

  return { note, render };
}
