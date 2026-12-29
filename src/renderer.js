const $ = (id) => document.getElementById(id);

const pitches = [
  ["C5", false], ["B4", false], ["A#4", true], ["A4", false],
  ["G#4", true], ["G4", false], ["F#4", true], ["F4", false],
  ["E4", false], ["D#4", true], ["D4", false], ["C#4", true]
];

let activeTrack = "chords";
let notes = { chords: [], melody: [], bass: [] };
let zoom = 1;
let playing = false;

function renderRoll() {
  const keys = $("pianoKeys");
  const grid = $("noteGrid");
  keys.innerHTML = "";
  grid.innerHTML = "";
  pitches.forEach(([pitch, black], index) => {
    const key = document.createElement("div");
    key.className = "piano-key" + (black ? " black" : pitch.startsWith("C") ? " c" : "");
    key.textContent = pitch;
    keys.appendChild(key);
  });

  notes[activeTrack].forEach((note, index) => {
    const block = document.createElement("div");
    block.className = "note-cell";
    block.style.setProperty("--row", note.row);
    block.style.setProperty("--col", note.col);
    block.title = "Remove note";
    block.addEventListener("click", () => {
      notes[activeTrack].splice(index, 1);
      renderRoll();
    });
    grid.appendChild(block);
  });
}

function renderChords() {
  const list = $("chordList");
  const names = notes.chords.length ? notes.chords.map((_, i) => ["C", "Am", "F", "G"][i % 4]) : [];
  $("chordCount").textContent = names.length + " CHORDS";
  list.innerHTML = "";
  if (!names.length) {
    list.innerHTML = '<div class="empty-state">Your generated chords will appear here.</div>';
    return;
  }
  names.forEach((name, i) => {
    const card = document.createElement("div");
    card.className = "chord-card";
    card.innerHTML = "<strong>" + name + "</strong><span>BAR " + (i + 1) + "</span>";
    list.appendChild(card);
  });
}

$("noteGrid").addEventListener("click", (event) => {
  if (event.target.classList.contains("note-cell")) return;
  const rect = $("noteGrid").getBoundingClientRect();
  const col = Math.max(1, Math.min(32, Math.ceil((event.clientX - rect.left) / (rect.width / 32))));
  const row = Math.max(1, Math.min(12, Math.ceil((event.clientY - rect.top) / 23)));
  notes[activeTrack].push({ col, row });
  renderRoll();
  if (activeTrack === "chords") renderChords();
});

document.querySelectorAll(".track-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelector(".track-tab.active").classList.remove("active");
    tab.classList.add("active");
    activeTrack = tab.dataset.track;
    renderRoll();
  });
});

$("generateBtn").addEventListener("click", () => {
  const bars = Number($("bars").value);
  const count = Math.min(bars, 8);
  notes.chords = [];
  const chordRows = [[1, 5, 8], [3, 6, 10], [5, 8, 12], [4, 7, 11]];
  for (let bar = 0; bar < count; bar++) {
    chordRows[bar % chordRows.length].forEach((row) => {
      notes.chords.push({ col: bar * 4 + 1, row });
    });
  }
  activeTrack = "chords";
  document.querySelectorAll(".track-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.track === "chords"));
  renderRoll();
  renderChords();
  $("transportLabel").textContent = "Starter progression created · preview engine coming next";
});

$("bpm").addEventListener("input", () => {
  $("tempoReadout").textContent = ($("bpm").value || "—") + " BPM";
});

$("playBtn").addEventListener("click", () => {
  playing = !playing;
  $("playBtn").textContent = playing ? "Ⅱ" : "▶";
  $("transportLabel").textContent = playing ? "Playback engine coming in the next step" : "Playback stopped";
});

$("zoomIn").addEventListener("click", () => {
  zoom = Math.min(1.5, zoom + 0.1);
  $("rollContent").style.minWidth = (900 * zoom) + "px";
});
$("zoomOut").addEventListener("click", () => {
  zoom = Math.max(0.8, zoom - 0.1);
  $("rollContent").style.minWidth = (900 * zoom) + "px";
});

for (let i = 1; i <= 8; i++) {
  const bar = document.createElement("span");
  bar.textContent = String(i).padStart(2, "0");
  $("barRuler").appendChild(bar);
}
renderRoll();
