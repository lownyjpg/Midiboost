const $ = (id) => document.getElementById(id);

let activeTrack = "chords";
let project = { notes: [], chords: [], bpm: 150, bars: 4 };
let zoom = 1;
let audioContext = null;
let playTimer = null;
let activeOscillators = [];
let remainingOscillators = 0;
let loopEnabled = false;
let playheadFrame = null;
let playbackOrigin = 0;

const TRACKS = { chords: "Chords", melody: "Melody", bass: "Bassline" };
const ROW_TOP = 84;
const COLS_PER_BAR = 4;

function getSettings() {
  return {
    genre: $("genre").value,
    key: $("key").value,
    scale: $("scale").value.toLowerCase().replace(" ", ""),
    bpm: Math.max(40, Math.min(240, Number($("bpm").value) || 150)),
    bars: Number($("bars").value),
    complexity: $("complexity").value,
    progressionMode: $("progressionMode").value,
    bassMode: $("bassMode").value,
    includeChords: $("includeChords").checked,
    includeMelody: $("includeMelody").checked,
    includeBass: $("includeBass").checked
  };
}

function getScalePitchClasses() {
  const rootNames = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const scales = {
    minor: [0,2,3,5,7,8,10],
    major: [0,2,4,5,7,9,11],
    dorian: [0,2,3,5,7,9,10],
    phrygian: [0,1,3,5,7,8,10],
    harmonicminor: [0,2,3,5,7,8,11],
    minorpentatonic: [0,3,5,7,10],
    majorpentatonic: [0,2,4,7,9]
  };
  const root = rootNames.indexOf($("key").value);
  const intervals = scales[$("scale").value.toLowerCase().replace(/\\s/g, "")] || scales.minor;
  return intervals.map(interval => (root + interval) % 12);
}

function getSnapStep() {
  const snap = $("snap").value;
  if (snap === "Free") return null;
  return snap === "1/4" ? 1 : snap === "1/8" ? 0.5 : 0.25;
}

function quantizeBeat(value) {
  const step = getSnapStep();
  return step === null ? Math.round(value * 100) / 100 : Math.round(value / step) * step;
}

function renderRoll() {
  const keys = $("pianoKeys");
  const grid = $("noteGrid");
  const totalBeats = project.bars * 4;
  const rowTop = 96; // C8 at the top, C1 at the bottom (FL Studio octave naming)
  const rowCount = 85; // MIDI notes 12 through 96, inclusive
  const rowHeight = 23;
  const totalColumns = totalBeats * 4;
  keys.innerHTML = "";
  grid.innerHTML = "";
  const cellWidth = 24 * zoom;
  const contentWidth = Math.max(1, totalColumns * cellWidth);
  $("rollContent").style.width = contentWidth + "px";
  $("rollContent").style.minWidth = contentWidth + "px";
  grid.style.width = contentWidth + "px";
  grid.style.gridTemplateColumns = `repeat(${totalColumns}, ${cellWidth}px)`;
  grid.style.gridTemplateRows = `repeat(${rowCount}, ${rowHeight}px)`;
  grid.style.height = rowCount * rowHeight + "px";
  $("rollContent").style.height = (24 + rowCount * rowHeight) + "px";
  grid.style.backgroundSize = `${cellWidth}px 100%, ${cellWidth * 16}px 100%, 100% 23px`;
  const ruler = $("barRuler");
  ruler.innerHTML = "";
  ruler.style.width = contentWidth + "px";
  ruler.style.gridTemplateColumns = `repeat(${project.bars}, ${cellWidth * 16}px)`;
  for (let bar = 1; bar <= project.bars; bar++) {
    const label = document.createElement("span");
    label.textContent = String(bar).padStart(2, "0");
    ruler.appendChild(label);
  }

  for (let row = 0; row < rowCount; row++) {
    const pitch = rowTop - row;
    const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
    const key = document.createElement("div");
    const scaleNotes = getScalePitchClasses();
    const isInScale = scaleNotes.includes(pitch % 12);
    key.className = "piano-key" + ([1,3,6,8,10].includes(pitch % 12) ? " black" : pitch % 12 === 0 ? " c" : "") + (isInScale ? " scale-note" : "");
    key.textContent = names[pitch % 12] + Math.floor(pitch / 12); // FL Studio octave naming
    keys.appendChild(key);
  }

  project.notes.filter(note => note.pitch >= 12 && note.pitch <= 96).forEach(note => {
    const block = document.createElement("div");
    const isGhost = note.track !== activeTrack;
    block.className = "note-cell" + (isGhost ? " ghost-note" : "");
    // Use pixel positioning so note starts are not restricted to grid columns.
    block.style.position = "absolute";
    block.style.left = (note.start * 4 * cellWidth + 1) + "px";
    block.style.top = ((rowTop - note.pitch) * rowHeight + 2) + "px";
    block.style.width = Math.max(1, note.duration * 4 * cellWidth - 3) + "px";
    block.style.height = "19px";
    block.title = note.pitch + " · " + note.duration + " beats · right-click to delete · drag right edge to resize";
    if (!isGhost) {
      block.addEventListener("contextmenu", event => {
        event.preventDefault();
        event.stopPropagation();
        project.notes = project.notes.filter(item => item !== note);
        renderAll();
      });
      block.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = block.getBoundingClientRect();
        const resizing = bounds.right - event.clientX <= 9;
        const cellWidth = 24 * zoom;
        const startX = event.clientX;
        const startY = event.clientY;
        const original = { start: note.start, duration: note.duration, pitch: note.pitch };
        block.classList.toggle("is-resizing", resizing);
        block.setPointerCapture(event.pointerId);
        const onMove = moveEvent => {
          const rawDelta = (moveEvent.clientX - startX) / (cellWidth * 4);
          const dx = quantizeBeat(rawDelta);
          const dy = Math.round((moveEvent.clientY - startY) / 23);
          if (resizing) {
            const length = Math.max(0.25, Math.min(Math.max(0.25, project.bars * 4 - original.start), original.duration + dx));
            block.style.width = "calc(" + (length / 0.25) + " * " + cellWidth + "px - 3px)";
          } else {
            const nextStart = Math.max(0, Math.min(project.bars * 4 - original.duration, original.start + dx));
            const nextPitch = Math.max(12, Math.min(96, original.pitch - dy));
            block.style.transform = "translate(" + ((nextStart - original.start) * 4 * cellWidth) + "px, " + ((original.pitch - nextPitch) * 23) + "px)";
          }
        };
        const onUp = upEvent => {
          block.removeEventListener("pointermove", onMove);
          block.removeEventListener("pointerup", onUp);
          block.removeEventListener("pointercancel", onUp);
          const rawDelta = (upEvent.clientX - startX) / (cellWidth * 4);
          if (resizing) {
            const dx = quantizeBeat(rawDelta);
            note.duration = Math.max(0.25, Math.min(Math.max(0.25, project.bars * 4 - original.start), original.duration + dx));
          } else {
            const dx = quantizeBeat(rawDelta);
            const dy = Math.round((upEvent.clientY - startY) / 23);
            note.start = Math.max(0, Math.min(project.bars * 4 - original.duration, original.start + dx));
            note.pitch = Math.max(12, Math.min(96, original.pitch - dy));
          }
          renderAll();
        };
        block.addEventListener("pointermove", onMove);
        block.addEventListener("pointerup", onUp);
        block.addEventListener("pointercancel", onUp);
      });
    }
    grid.appendChild(block);
  });

  const playhead = document.createElement("div");
  playhead.className = "playhead";
  playhead.id = "playhead";
  playhead.style.left = "0px";
  playhead.style.opacity = "0";
  grid.appendChild(playhead);

  $("tempoReadout").textContent = project.bpm + " BPM";
}

function renderChords() {
  const list = $("chordList");
  $("chordCount").textContent = project.chords.length + " CHORDS";
  list.innerHTML = "";
  if (!project.chords.length) {
    list.innerHTML = '<div class="empty-state">Your generated chords will appear here.</div>';
    return;
  }
  project.chords.forEach((chord, index) => {
    const card = document.createElement("div");
    card.className = "chord-card";
    const title = document.createElement("strong");
    const detail = document.createElement("span");
    title.textContent = chord.name;
    detail.textContent = "BAR " + (chord.start / 4 + 1) + " · " + (chord.duration / 4) + " BARS";
    card.append(title, detail);
    list.appendChild(card);
  });
}

function renderAll() {
  renderRoll();
  renderChords();
}

function setStatus(message) {
  $("transportLabel").textContent = message;
  $("statusMessage").textContent = "MidiBoost — " + message;
}

function generate() {
  project = MidiGenerator.generate(getSettings());
  activeTrack = "chords";
  document.querySelectorAll(".track-tab").forEach(tab => {
    tab.classList.toggle("active", tab.dataset.track === activeTrack);
  });
  renderAll();
  focusTrackRange();
  setStatus("Progression generated · " + project.notes.length + " notes");
}

function gridClick(event) {
  if (event.target.classList.contains("note-cell")) return;
  const rect = $("noteGrid").getBoundingClientRect();
  const columns = project.bars * 16;
  const col = Math.max(0, Math.min(columns - 1, Math.floor((event.clientX - rect.left) / (24 * zoom))));
  const row = Math.max(0, Math.min(84, Math.floor((event.clientY - rect.top) / 23)));
  const rawBeat = (event.clientX - rect.left) / (24 * zoom * 4);
  const beat = Math.max(0, quantizeBeat(rawBeat));
  const snapStep = getSnapStep();
  const noteDuration = snapStep === null ? 1 : snapStep;
  project.notes.push({
    pitch: 96 - row,
    start: beat,
    duration: noteDuration,
    velocity: 88,
    track: activeTrack
  });
  renderAll();
}

async function exportMidi() {
  if (!project.notes.length) {
    setStatus("Generate a progression or add notes before exporting");
    return;
  }

  try {
    const bytes = MidiFile.encode(project);

    // Electron uses its native Save dialog; browsers download the MIDI directly.
    if (window.midiBoost && typeof window.midiBoost.saveMidi === "function") {
      const result = await window.midiBoost.saveMidi(bytes);
      if (result && result.success) setStatus("MIDI exported successfully");
      else if (result && result.canceled) setStatus("MIDI export canceled");
      else if (result && result.message) setStatus("Export error: " + result.message);
      return;
    }

    const midiBlob = new Blob([new Uint8Array(bytes)], { type: "audio/midi" });
    const downloadUrl = URL.createObjectURL(midiBlob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "MidiBoost.mid";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    setStatus("MIDI download started");
  } catch (error) {
    setStatus("Export error: " + (error && error.message ? error.message : "Unable to create MIDI file"));
  }
}

let playbackCycleId = 0;

function animatePlayhead() {
  if (!audioContext || !playbackOrigin) return;
  const totalBeats = project.bars * 4;
  const cycleDuration = totalBeats * (60 / project.bpm);
  const elapsed = Math.max(0, audioContext.currentTime - playbackOrigin);
  const playhead = $("playhead");
  if (!playhead) return;

  if (!loopEnabled && elapsed >= cycleDuration) {
    playhead.style.left = (totalBeats * 4 * 24 * zoom) + "px";
    playhead.style.opacity = "0";
    playheadFrame = null;
    return;
  }

  const beat = loopEnabled ? (elapsed % cycleDuration) / (60 / project.bpm) : elapsed / (60 / project.bpm);
  playhead.style.left = (beat * 4 * 24 * zoom) + "px";
  playhead.style.opacity = "1";
  playheadFrame = requestAnimationFrame(animatePlayhead);
}

function startPlaybackCycle(cycleStart = audioContext.currentTime + 0.05) {
  if (!project.notes.length || !audioContext) return;
  const cycleId = ++playbackCycleId;
  const secondsPerBeat = 60 / project.bpm;
  const cycleDuration = project.bars * 4 * secondsPerBeat;

  const trackOscillator = (osc, onFinish = null) => {
    activeOscillators.push(osc);
    osc.onended = () => {
      activeOscillators = activeOscillators.filter(item => item !== osc);
      if (onFinish) onFinish();
    };
  };

  project.notes.forEach(note => {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = cycleStart + note.start * secondsPerBeat;
    const end = Math.min(cycleStart + cycleDuration, start + note.duration * secondsPerBeat);
    osc.type = "triangle";
    osc.frequency.value = 440 * Math.pow(2, (note.pitch - 69) / 12);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.09, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.12);
    osc.connect(gain);
    gain.connect(audioContext.destination);
    osc.start(start);
    osc.stop(end + 0.13);
    trackOscillator(osc);
  });

  const scheduleSilentClock = (when, onFinish) => {
    const clock = audioContext.createOscillator();
    const silence = audioContext.createGain();
    silence.gain.value = 0;
    clock.connect(silence);
    silence.connect(audioContext.destination);
    clock.start(when);
    clock.stop(when + 0.001);
    trackOscillator(clock, onFinish);
  };

  // Schedule the next pass 120 ms before the bar boundary.
  // Its notes are placed at the exact boundary, avoiding a late JS restart.
  scheduleSilentClock(cycleStart + Math.max(0.01, cycleDuration - 0.12), () => {
    if (cycleId === playbackCycleId && loopEnabled) {
      startPlaybackCycle(cycleStart + cycleDuration);
    }
  });

  // Keep playback active through the final note tail when loop is off.
  scheduleSilentClock(cycleStart + cycleDuration + 0.14, () => {
    if (cycleId !== playbackCycleId || loopEnabled) return;
    activeOscillators = [];
    $("playBtn").textContent = "▶";
    setStatus("Preview finished");
  });
}

async function preview() {
  if (activeOscillators.length && audioContext) {
    if (audioContext.state === "running") {
      await audioContext.suspend();
      $("playBtn").textContent = "▶";
      setStatus("Preview paused");
    } else if (audioContext.state === "suspended") {
      await audioContext.resume();
      $("playBtn").textContent = "Ⅱ";
      setStatus(loopEnabled ? "Playing · Loop enabled" : "Playing basic preview");
    }
    return;
  }
  if (!project.notes.length) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  audioContext = audioContext || new AudioContext();
  await audioContext.resume();
  playbackOrigin = audioContext.currentTime + 0.05;
  if (playheadFrame !== null) cancelAnimationFrame(playheadFrame);
  playheadFrame = requestAnimationFrame(animatePlayhead);
  startPlaybackCycle(playbackOrigin);
  $("playBtn").textContent = "Ⅱ";
  setStatus(loopEnabled ? "Playing · Loop enabled" : "Playing basic preview");
  clearTimeout(playTimer);
}

$("generateBtn").addEventListener("click", generate);
$("key").addEventListener("change", renderRoll);
$("scale").addEventListener("change", renderRoll);
$("exportBtn").addEventListener("click", exportMidi);
$("noteGrid").addEventListener("click", gridClick);
document.querySelectorAll(".track-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    activeTrack = tab.dataset.track;
    document.querySelectorAll(".track-tab").forEach(item => item.classList.toggle("active", item === tab));
    renderRoll();
    focusTrackRange();
  });
});
$("playBtn").addEventListener("click", preview);
$("loopBtn").addEventListener("click", () => {
  loopEnabled = !loopEnabled;
  $("loopBtn").classList.toggle("active", loopEnabled);
  $("loopBtn").setAttribute("aria-pressed", String(loopEnabled));
  setStatus(loopEnabled ? "Loop enabled" : "Loop disabled");
});
document.addEventListener("keydown", event => {
  if (event.code !== "Space" || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  const target = event.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) return;
  event.preventDefault();
  preview();
});
$("bpm").addEventListener("change", () => { project.bpm = getSettings().bpm; renderRoll(); });
function focusTrackRange() {
  const trackNotes = project.notes.filter(note => note.track === activeTrack && note.pitch >= 12 && note.pitch <= 96);
  const fallbackPitch = activeTrack === "chords" ? 78 : activeTrack === "melody" ? 90 : 54;
  const centerPitch = trackNotes.length
    ? trackNotes.reduce((sum, note) => sum + note.pitch, 0) / trackNotes.length
    : fallbackPitch;
  const targetY = 24 + (96 - centerPitch) * 23 + 11.5;
  const nextTop = Math.max(0, Math.min($("rollScroll").scrollHeight - $("rollScroll").clientHeight, targetY - $("rollScroll").clientHeight / 2));
  $("rollScroll").scrollTop = nextTop;
  $("pianoKeys").scrollTop = nextTop;
}

$("rollScroll").addEventListener("scroll", () => {
  const keys = $("pianoKeys");
  if (keys.scrollTop !== $("rollScroll").scrollTop) keys.scrollTop = $("rollScroll").scrollTop;
});
$("pianoKeys").addEventListener("scroll", () => {
  const scroller = $("rollScroll");
  if (scroller.scrollTop !== $("pianoKeys").scrollTop) scroller.scrollTop = $("pianoKeys").scrollTop;
});


let panState = null;
let panFrame = 0;

$("rollScroll").addEventListener("pointerdown", event => {
  if (event.button !== 1) return;
  event.preventDefault();
  if (panFrame) cancelAnimationFrame(panFrame);
  panFrame = 0;
  panState = {
    pointerId: event.pointerId,
    lastX: event.clientX,
    lastY: event.clientY,
    velocityX: 0,
    velocityY: 0,
    lastTime: performance.now()
  };
  $("rollScroll").classList.add("is-panning");
  $("rollScroll").setPointerCapture(event.pointerId);
});

$("rollScroll").addEventListener("pointermove", event => {
  if (!panState || event.pointerId !== panState.pointerId) return;
  const now = performance.now();
  const elapsed = Math.max(1, now - panState.lastTime);
  const dx = event.clientX - panState.lastX;
  const dy = event.clientY - panState.lastY;
  $("rollScroll").scrollLeft -= dx;
  $("rollScroll").scrollTop -= dy;
  panState.velocityX = (-dx / elapsed) * 16;
  panState.velocityY = (-dy / elapsed) * 16;
  panState.lastX = event.clientX;
  panState.lastY = event.clientY;
  panState.lastTime = now;
});

function finishPan(event) {
  if (!panState || (event && event.pointerId !== panState.pointerId)) return;
  const velocityX = panState.velocityX;
  const velocityY = panState.velocityY;
  panState = null;
  $("rollScroll").classList.remove("is-panning");

  let vx = velocityX;
  let vy = velocityY;
  const coast = () => {
    vx *= 0.9;
    vy *= 0.9;
    if (Math.abs(vx) < 0.15 && Math.abs(vy) < 0.15) {
      panFrame = 0;
      return;
    }
    const scroller = $("rollScroll");
    scroller.scrollLeft += vx;
    scroller.scrollTop += vy;
    panFrame = requestAnimationFrame(coast);
  };
  if (Math.abs(vx) >= 0.15 || Math.abs(vy) >= 0.15) {
    panFrame = requestAnimationFrame(coast);
  }
}

$("rollScroll").addEventListener("pointerup", finishPan);
$("rollScroll").addEventListener("pointercancel", finishPan);
$("rollScroll").addEventListener("lostpointercapture", finishPan);
$("rollScroll").addEventListener("auxclick", event => {
  if (event.button === 1) event.preventDefault();
});
$("rollScroll").addEventListener("contextmenu", event => {
  if (panState) event.preventDefault();
});

function fitRollToBars() {
  const scroller = $("rollScroll");
  const visibleWidth = scroller.getBoundingClientRect().width;
  const totalColumns = project.bars * 16;
  if (visibleWidth > 0 && totalColumns > 0) {
    // Use the actual visible grid width, leaving a tiny safety margin
    // so the last bar is never clipped by borders or fractional pixels.
    zoom = Math.max(0.1, Math.min(3, (visibleWidth - 2) / (totalColumns * 24)));
  }
}

function setZoom(nextZoom, anchorX = null) {
  const scroller = $("rollScroll");
  const oldWidth = $("rollContent").getBoundingClientRect().width;
  const anchor = anchorX === null ? scroller.clientWidth / 2 : anchorX;
  const ratio = oldWidth > 0 ? (scroller.scrollLeft + anchor) / oldWidth : 0;
  zoom = Math.max(0.4, Math.min(3, Math.round(nextZoom * 100) / 100));
  renderRoll();
  const newWidth = $("rollContent").getBoundingClientRect().width;
  scroller.scrollLeft = Math.max(0, ratio * newWidth - anchor);
}
$("zoomIn").addEventListener("click", () => setZoom(zoom + 0.15));
$("zoomOut").addEventListener("click", () => setZoom(zoom - 0.15));
$("rollScroll").addEventListener("wheel", event => {
  event.preventDefault();
  const bounds = $("rollScroll").getBoundingClientRect();
  const direction = event.deltaY < 0 ? 1 : -1;
  const intensity = event.deltaMode === 1 ? 0.16 : event.deltaMode === 2 ? 0.3 : 0.1;
  setZoom(zoom + direction * intensity, event.clientX - bounds.left);
}, { passive: false });
$("bars").addEventListener("change", () => {
  project.bars = getSettings().bars;
  fitRollToBars();
  renderRoll();
});

let fitResizeFrame = 0;
window.addEventListener("resize", () => {
  if (fitResizeFrame) cancelAnimationFrame(fitResizeFrame);
  fitResizeFrame = requestAnimationFrame(() => {
    fitResizeFrame = 0;
    fitRollToBars();
    renderRoll();
  });
});

/* Hardware-style rotary controls, linked to the original generator inputs. */
function initHardwareKnobs() {
  const definitions = {
    bpm: {
      source: $("bpm"), min: 40, max: 240, step: 1,
      format: value => String(value),
      readout: $("bpmReadout")
    },
    complexity: {
      source: $("complexity"), min: 0, max: 2, step: 1,
      values: ["Simple", "Balanced", "Advanced"],
      format: value => ["SIMPLE", "BALANCED", "ADVANCED"][value],
      readout: $("complexityReadout")
    }
  };

  Object.entries(definitions).forEach(([name, config]) => {
    const control = document.querySelector('[data-knob="' + name + '"]');
    if (!control || !config.source) return;
    const dial = control.querySelector(".knob-dial");

    const readValue = () => name === "complexity"
      ? Math.max(0, config.values.indexOf(config.source.value))
      : Math.max(config.min, Math.min(config.max, Number(config.source.value) || 150));

    const paint = value => {
      const ratio = (value - config.min) / (config.max - config.min);
      const angle = -135 + ratio * 270;
      if (dial) dial.style.setProperty("--knob-angle", angle + "deg");
      if (config.readout) config.readout.textContent = config.format(value);
      control.setAttribute("aria-valuenow", String(value));
      control.setAttribute("aria-valuetext", config.format(value));
    };

    const writeValue = value => {
      const next = Math.max(config.min, Math.min(config.max, Math.round(value)));
      config.source.value = name === "complexity" ? config.values[next] : String(next);
      config.source.dispatchEvent(new Event("change", { bubbles: true }));
      paint(next);
    };

    let dragStart = null;
    control.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault();
      dragStart = { y: event.clientY, value: readValue() };
      control.setPointerCapture(event.pointerId);
      control.classList.add("is-adjusting");
    });
    control.addEventListener("pointermove", event => {
      if (!dragStart || !control.hasPointerCapture(event.pointerId)) return;
      const sensitivity = name === "bpm" ? 2.5 : 34;
      const delta = Math.round((dragStart.y - event.clientY) / sensitivity);
      writeValue(dragStart.value + delta);
    });
    const stopDrag = event => {
      if (!dragStart) return;
      dragStart = null;
      control.classList.remove("is-adjusting");
      if (event && control.hasPointerCapture(event.pointerId)) control.releasePointerCapture(event.pointerId);
    };
    control.addEventListener("pointerup", stopDrag);
    control.addEventListener("pointercancel", stopDrag);
    control.addEventListener("lostpointercapture", () => {
      dragStart = null;
      control.classList.remove("is-adjusting");
    });

    control.addEventListener("keydown", event => {
      const current = readValue();
      let next = current;
      const increment = name === "bpm" && event.shiftKey ? 5 : 1;
      if (event.key === "ArrowUp" || event.key === "ArrowRight") next += increment;
      else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next -= increment;
      else if (event.key === "Home") next = config.min;
      else if (event.key === "End") next = config.max;
      else return;
      event.preventDefault();
      writeValue(next);
    });

    config.source.addEventListener("change", () => {
      const value = readValue();
      paint(value);
      if (name === "bpm" && $("bpmManual")) $("bpmManual").value = String(value);
    });

    if (name === "bpm" && $("bpmManual")) {
      const manual = $("bpmManual");
      manual.addEventListener("input", () => {
        const typed = Number(manual.value);
        if (manual.value !== "" && Number.isFinite(typed) && typed >= config.min && typed <= config.max) {
          config.source.value = String(Math.round(typed));
          paint(Math.round(typed));
        }
      });
      manual.addEventListener("change", () => {
        const typed = Number(manual.value);
        const value = Math.max(config.min, Math.min(config.max, Number.isFinite(typed) && manual.value !== "" ? Math.round(typed) : readValue()));
        config.source.value = String(value);
        manual.value = String(value);
        config.source.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }

    paint(readValue());
    if (name === "bpm" && $("bpmManual")) $("bpmManual").value = String(readValue());
  });
}

initHardwareKnobs();

project.bars = getSettings().bars;
generate();
// Fit after layout and once the document has completed loading.
const applyInitialFit = () => {
  fitRollToBars();
  renderRoll();
};
requestAnimationFrame(applyInitialFit);
window.addEventListener("load", applyInitialFit, { once: true });
