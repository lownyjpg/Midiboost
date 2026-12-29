const $ = (id) => document.getElementById(id);

let activeTrack = "chords";
let project = { notes: [], chords: [], bpm: 150, bars: 4 };
let sampleNotes = [];
let sampleZoom = 1;
let sampleMidiAudioContext = null;
let sampleMidiPlaybackTimer = null;
let sampleMidiStartTime = 0;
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
  const contentWidth = Math.max(900, totalColumns * cellWidth);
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
  renderSampleRoll();
  renderChords();
}

function renderSampleRoll() {
  const keys = $("samplePianoKeys"), grid = $("sampleNoteGrid");
  if (!keys || !grid) return;
  const minPitch = 21, maxPitch = 108, rowCount = maxPitch - minPitch + 1;
  const rowHeight = 20, cellWidth = 24 * sampleZoom, totalColumns = Math.max(16, project.bars * 16);
  const contentWidth = Math.max(900, totalColumns * cellWidth);
  keys.innerHTML = ""; grid.innerHTML = "";
  $("sampleRollContent").style.width = contentWidth + "px";
  $("sampleRollContent").style.minWidth = contentWidth + "px";
  $("sampleRollContent").style.height = (24 + rowCount * rowHeight) + "px";
  grid.style.width = contentWidth + "px";
  grid.style.height = (rowCount * rowHeight) + "px";
  grid.style.gridTemplateColumns = `repeat(${totalColumns}, ${cellWidth}px)`;
  grid.style.gridTemplateRows = `repeat(${rowCount}, ${rowHeight}px)`;
  grid.style.backgroundSize = `${cellWidth}px 100%, ${cellWidth * 16}px 100%, 100% ${rowHeight}px`;
  const ruler = $("sampleBarRuler");
  ruler.innerHTML = ""; ruler.style.width = contentWidth + "px";
  ruler.style.gridTemplateColumns = `repeat(${totalColumns / 16}, ${cellWidth * 16}px)`;
  for (let bar = 1; bar <= totalColumns / 16; bar++) {
    const label = document.createElement("span"); label.textContent = String(bar).padStart(2,"0"); ruler.appendChild(label);
  }
  const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  for (let pitch = maxPitch; pitch >= minPitch; pitch--) {
    const key = document.createElement("div");
    key.className = "piano-key" + ([1,3,6,8,10].includes(pitch % 12) ? " black" : pitch % 12 === 0 ? " c" : "");
    key.textContent = names[pitch % 12] + Math.floor(pitch / 12);
    keys.appendChild(key);
  }
  sampleNotes.forEach(note => {
    if (note.pitch < minPitch || note.pitch > maxPitch) return;
    const block = document.createElement("div");
    block.className = "note-cell sample-note-cell";
    block.style.position = "absolute";
    block.style.left = (note.start * 4 * cellWidth + 1) + "px";
    block.style.top = ((maxPitch - note.pitch) * rowHeight + 2) + "px";
    block.style.width = Math.max(4, note.duration * 4 * cellWidth - 3) + "px";
    block.style.height = (rowHeight - 4) + "px";
    block.title = note.pitch + " · " + note.duration.toFixed(2) + " beats";
    block.addEventListener("contextmenu", event => {
      event.preventDefault(); event.stopPropagation();
      sampleNotes = sampleNotes.filter(item => item !== note);
      renderSampleRoll();
    });
    block.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      const startX = event.clientX, startY = event.clientY;
      const original = {start:note.start,pitch:note.pitch};
      block.setPointerCapture(event.pointerId);
      const move = moveEvent => {
        const dx = (moveEvent.clientX - startX) / (cellWidth * 4);
        const dy = Math.round((moveEvent.clientY - startY) / rowHeight);
        block.style.transform = `translate(${dx * 4 * cellWidth}px,${-dy * rowHeight}px)`;
      };
      const up = upEvent => {
        block.removeEventListener("pointermove",move);
        block.removeEventListener("pointerup",up);
        block.removeEventListener("pointercancel",up);
        const dx = (upEvent.clientX - startX) / (cellWidth * 4);
        const dy = Math.round((upEvent.clientY - startY) / rowHeight);
        note.start = Math.max(0, Math.round((original.start + dx) * 100) / 100);
        note.pitch = Math.max(minPitch, Math.min(maxPitch, original.pitch - dy));
        renderSampleRoll();
      };
      block.addEventListener("pointermove",move);
      block.addEventListener("pointerup",up);
      block.addEventListener("pointercancel",up);
    });
    grid.appendChild(block);
  });
  grid.onclick = sampleGridClick;
  $("sampleMidiCount").textContent = sampleNotes.length + " NOTES";
}

async function playExtractedMidi() {
  const button = $("sampleMidiPlayBtn");
  if (!sampleNotes.length) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  sampleMidiAudioContext = sampleMidiAudioContext || new AudioContextClass();
  if (sampleMidiAudioContext.state === "running" && button.dataset.playing === "true") {
    await sampleMidiAudioContext.suspend();
    button.textContent = "▶ Resume MIDI";
    button.dataset.elapsed = String(Math.max(0, sampleMidiAudioContext.currentTime - sampleMidiStartTime));
    button.dataset.playing = "false";
    $("sampleStatus").textContent = "Extracted MIDI paused.";
    return;
  }
  await sampleMidiAudioContext.resume();
  const duration = Math.max(...sampleNotes.map(note => note.start + note.duration)) * (60 / project.bpm);
  if (button.dataset.started !== "true") {
    const origin = sampleMidiAudioContext.currentTime + .04;
    sampleMidiStartTime = origin;
    button.dataset.elapsed = "0";
    sampleNotes.forEach(note => {
      const oscillator = sampleMidiAudioContext.createOscillator();
      const gain = sampleMidiAudioContext.createGain();
      const start = origin + note.start * (60 / project.bpm);
      const end = origin + (note.start + note.duration) * (60 / project.bpm);
      oscillator.type = "triangle";
      oscillator.frequency.value = 440 * Math.pow(2, (note.pitch - 69) / 12);
      const tone = sampleMidiAudioContext.createOscillator();
      const toneGain = sampleMidiAudioContext.createGain();
      tone.type = "sine";
      tone.frequency.value = oscillator.frequency.value * 2;
      toneGain.gain.setValueAtTime(.0001, start);
      toneGain.gain.exponentialRampToValueAtTime(.012, start + .018);
      toneGain.gain.exponentialRampToValueAtTime(.0001, end + .05);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.085, start + .012);
      gain.gain.setValueAtTime(.052, Math.max(start + .025, end - .045));
      gain.gain.exponentialRampToValueAtTime(.0001, end + .07);
      oscillator.connect(gain); gain.connect(sampleMidiAudioContext.destination);
      tone.connect(toneGain); toneGain.connect(sampleMidiAudioContext.destination);
      oscillator.start(start); oscillator.stop(end + .08);
      tone.start(start); tone.stop(end + .06);
    });
    button.dataset.started = "true";
    clearTimeout(sampleMidiPlaybackTimer);
    sampleMidiPlaybackTimer = setTimeout(() => {
      button.textContent = "▶ Play MIDI";
      button.dataset.playing = "false";
      button.dataset.started = "false";
      $("sampleStatus").textContent = "Extracted MIDI playback finished.";
    }, (duration + .15) * 1000);
  } else {
    // Resume the already scheduled notes after a pause.
    const elapsed = Number(button.dataset.elapsed || 0);
    const remaining = Math.max(.1, duration - elapsed);
    sampleMidiStartTime = sampleMidiAudioContext.currentTime - elapsed;
    clearTimeout(sampleMidiPlaybackTimer);
    sampleMidiPlaybackTimer = setTimeout(() => {
      button.textContent = "▶ Play MIDI";
      button.dataset.playing = "false";
      button.dataset.started = "false";
      button.dataset.elapsed = "0";
      $("sampleStatus").textContent = "Extracted MIDI playback finished.";
    }, remaining * 1000);
  }
  button.dataset.playing = "true";
  button.textContent = "Ⅱ Pause MIDI";
  $("sampleStatus").textContent = "Playing extracted MIDI · " + project.bpm + " BPM";
}
function sampleGridClick(event) {
  if (event.target !== $("sampleNoteGrid")) return;
  const bounds = $("sampleNoteGrid").getBoundingClientRect();
  const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
  const cellWidth = 24 * sampleZoom;
  const beat = Math.max(0, x / (cellWidth * 4));
  const pitch = Math.max(21, Math.min(108, 108 - Math.floor(y / 20)));
  sampleNotes.push({pitch,start:Math.round(beat*100)/100,duration:.5,velocity:90,track:"sample"});
  renderSampleRoll();
}


let sampleBuffer=null,sampleSelection={start:0,end:1},sampleDragStart=null,sampleDragMode="new",sampleSource=null,sampleAudioContext=null,samplePlaybackOffset=0,samplePlaybackStartedAt=0;
function sampleTime(s){s=Math.max(0,s||0);return Math.floor(s/60)+":"+((s%60).toFixed(2).padStart(5,"0"));}
function sampleInfo(){if(!sampleBuffer)return;const a=sampleSelection.start*sampleBuffer.duration,b=sampleSelection.end*sampleBuffer.duration;$("selectionStart").textContent="Start: "+sampleTime(a);$("selectionEnd").textContent="End: "+sampleTime(b);$("selectionLength").textContent="Length: "+sampleTime(b-a);}
function drawSample(){
 const c=$("sampleWaveform");if(!c)return;const r=c.getBoundingClientRect(),d=window.devicePixelRatio||1,w=Math.max(1,Math.floor(r.width*d)),h=Math.max(1,Math.floor(r.height*d));c.width=w;c.height=h;const x=c.getContext("2d");x.fillStyle="#111316";x.fillRect(0,0,w,h);if(!sampleBuffer)return;
 const data=sampleBuffer.getChannelData(0),step=Math.max(1,Math.floor(data.length/w)),mid=h/2,l=sampleSelection.start*w,rr=sampleSelection.end*w;
 x.fillStyle="#292d33";x.fillRect(0,0,l,h);x.fillRect(rr,0,w-rr,h);x.strokeStyle="#8bdcff";x.lineWidth=Math.max(1,d);x.beginPath();
 for(let px=0;px<w;px++){let mn=1,mx=-1;for(let i=px*step;i<Math.min(data.length,(px+1)*step);i++){mn=Math.min(mn,data[i]);mx=Math.max(mx,data[i]);}x.moveTo(px+.5,mid-mx*h*.43);x.lineTo(px+.5,mid-mn*h*.43);}x.stroke();
 x.fillStyle="rgba(255,255,255,.08)";x.fillRect(l,0,rr-l,h);x.strokeStyle="#fff";x.strokeRect(l+.5,.5,Math.max(1,rr-l-1),h-1);x.fillStyle="#fff";x.fillRect(l-3*d,0,6*d,h);x.fillRect(rr-3*d,0,6*d,h);x.fillRect(l-5*d, h*.42,10*d,h*.16);x.fillRect(rr-5*d,h*.42,10*d,h*.16);
}
function selectSample(a,b){let lo=Math.max(0,Math.min(1,Math.min(a,b))),hi=Math.max(0,Math.min(1,Math.max(a,b)));if(hi-lo<.005)hi=Math.min(1,lo+.005);sampleSelection={start:lo,end:hi};drawSample();sampleInfo();}
function detectBpm(buffer,start,end){
 const ch=buffer.getChannelData(0),rate=buffer.sampleRate,fs=Math.floor(rate*.01),from=Math.floor(start*rate),to=Math.min(ch.length,Math.floor(end*rate)),env=[];
 for(let p=from;p+fs<to;p+=fs){let sum=0;for(let i=p;i<p+fs;i++)sum+=ch[i]*ch[i];env.push(Math.sqrt(sum/fs));}
 if(env.length<100)return null;const onset=env.map((v,i)=>i?Math.max(0,v-env[i-1]):0),mean=onset.reduce((a,b)=>a+b,0)/onset.length;for(let i=0;i<onset.length;i++)onset[i]=Math.max(0,onset[i]-mean);
 let best={bpm:0,score:0};for(let bpm=60;bpm<=200;bpm++){const lag=Math.round(60/bpm/.01);let score=0;for(let i=lag;i<onset.length;i++)score+=onset[i]*onset[i-lag];if(score>best.score)best={bpm,score};}return best.bpm||null;
}
function stopSamplePlayback(reset=true){
 if(sampleSource){const source=sampleSource;sampleSource=null;source.onended=null;try{source.stop();}catch(_){}}
 if(reset)samplePlaybackOffset=0;
 $("samplePlayBtn").textContent="▶ Play selection";
}
async function loadSample(file){
 if(!file)return;
 try{
  stopSamplePlayback();
  $("sampleStatus").textContent="Loading audio…";
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)throw Error("Web Audio is unavailable");
  sampleAudioContext=sampleAudioContext||new AC();
  sampleBuffer=await sampleAudioContext.decodeAudioData((await file.arrayBuffer()).slice(0));
  sampleSelection={start:0,end:1};
  $("sampleFileName").textContent=file.name;
  $("sampleDuration").textContent=sampleTime(sampleBuffer.duration);
  $("samplePlayBtn").disabled=false;
  $("sampleAnalyzeBtn").disabled=false;
  $("waveformEmpty").style.display="none";
  drawSample();sampleInfo();
  const bpm=detectBpm(sampleBuffer,0,sampleBuffer.duration);
  $("sampleBpm").textContent=bpm?"BPM: "+bpm:"BPM: not detected";
  $("sampleStatus").textContent=bpm?"Estimated "+bpm+" BPM. Drag across the waveform to choose a section.":"Audio loaded. BPM could not be estimated; select a longer rhythmic section.";
 }catch(e){sampleBuffer=null;$("sampleStatus").textContent="Could not load audio: "+e.message;}
}
function playSample(){
 if(!sampleBuffer||!sampleAudioContext)return;
 const start=sampleSelection.start*sampleBuffer.duration;
 const end=sampleSelection.end*sampleBuffer.duration;
 if(sampleSource){
  const source=sampleSource;
  samplePlaybackOffset=Math.min(end,samplePlaybackOffset+sampleAudioContext.currentTime-samplePlaybackStartedAt);
  sampleSource=null;
  source.onended=null;
  try{source.stop();}catch(_){}
  $("samplePlayBtn").textContent="▶ Play selection";
  $("sampleStatus").textContent="Sample paused · "+sampleTime(samplePlaybackOffset);
  return;
 }
 if(samplePlaybackOffset<start||samplePlaybackOffset>=end)samplePlaybackOffset=start;
 const source=sampleAudioContext.createBufferSource();
 source.buffer=sampleBuffer;
 source.connect(sampleAudioContext.destination);
 sampleSource=source;
 samplePlaybackStartedAt=sampleAudioContext.currentTime;
 source.onended=()=>{
  if(sampleSource===source){
   sampleSource=null;samplePlaybackOffset=0;
   $("samplePlayBtn").textContent="▶ Play selection";
   $("sampleStatus").textContent="Sample playback finished.";
  }
 };
 source.start(0,samplePlaybackOffset,Math.max(.02,end-samplePlaybackOffset));
 $("samplePlayBtn").textContent="Ⅱ Pause";
 $("sampleStatus").textContent="Playing sample · "+sampleTime(samplePlaybackOffset)+" – "+sampleTime(end);
}
$("sampleFile").addEventListener("change", async event => {
 const input = event.currentTarget;
 const file = input.files && input.files[0];
 if (!file) return;
 try {
  await loadSample(file);
 } finally {
  input.value = "";
 }
});
$("samplePlayBtn").addEventListener("click",async()=>{
 if(!sampleAudioContext)return;
 if(sampleAudioContext.state==="suspended")await sampleAudioContext.resume();
 playSample();
});

let basicPitchEnginePromise = null;

async function getBasicPitchEngine() {
 if (!basicPitchEnginePromise) {
  basicPitchEnginePromise = (async () => {
   const { BasicPitch, outputToNotesPoly, noteFramesToTime } = await import("@spotify/basic-pitch");
   const modelUrl = "https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json";
   const engine = new BasicPitch(modelUrl);
   await engine.model;
   return { engine, outputToNotesPoly, noteFramesToTime };
  })().catch(error => {
   basicPitchEnginePromise = null;
   throw error;
  });
 }
 return basicPitchEnginePromise;
}

async function prepareSampleForBasicPitch(buffer, startSeconds, endSeconds) {
 const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
 if (!OfflineContext) throw new Error("OfflineAudioContext is not supported.");
 const sourceRate = buffer.sampleRate;
 const from = Math.max(0, Math.floor(startSeconds * sourceRate));
 const to = Math.min(buffer.length, Math.floor(endSeconds * sourceRate));
 const sourceLength = Math.max(1, to - from);
 const duration = sourceLength / sourceRate;
 const targetLength = Math.max(1, Math.ceil(duration * 22050));
 const offline = new OfflineContext(1, targetLength, 22050);
 const mono = offline.createBuffer(1, sourceLength, sourceRate);
 const monoData = mono.getChannelData(0);
 for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
  const channelData = buffer.getChannelData(channel);
  for (let i = 0; i < sourceLength; i++) monoData[i] += channelData[from + i] / buffer.numberOfChannels;
 }
 const source = offline.createBufferSource();
 source.buffer = mono;
 source.connect(offline.destination);
 source.start(0);
 return await offline.startRendering();
}

async function extractSampleNotesWithBasicPitch(buffer, startSeconds, endSeconds, bpm) {
 const { engine, outputToNotesPoly, noteFramesToTime } = await getBasicPitchEngine();
 const monoBuffer = await prepareSampleForBasicPitch(buffer, startSeconds, endSeconds);
 const frames = [], onsets = [], contours = [];
 await engine.evaluateModel(
  monoBuffer,
  (frameData, onsetData, contourData) => {
   frames.push(...frameData);
   onsets.push(...onsetData);
   contours.push(...contourData);
  },
  progress => {
   $("sampleStatus").textContent = "Transcribing audio with Basic Pitch… " + Math.round(progress * 100) + "%";
  }
 );
 const events = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 5));
 const secondsPerBeat = 60 / bpm;
 return events.map(note => ({
  pitch: Math.max(21, Math.min(108, Math.round(note.pitchMidi))),
  start: Math.max(0, note.startTimeSeconds / secondsPerBeat),
  duration: Math.max(0.08, note.durationSeconds / secondsPerBeat),
  velocity: Math.max(55, Math.min(110, Math.round(55 + note.amplitude * 55))),
  track: "sample"
 })).filter(note => note.pitch >= 21 && note.pitch <= 108);
}

$("sampleAnalyzeBtn").addEventListener("click", async () => {
 if (!sampleBuffer) return;
 const start = sampleSelection.start * sampleBuffer.duration;
 const end = sampleSelection.end * sampleBuffer.duration;
 const detectedBpm = detectBpm(sampleBuffer, start, end);
 const bpm = detectedBpm || project.bpm || getSettings().bpm;
 $("sampleBpm").textContent = detectedBpm ? "BPM: " + detectedBpm : "BPM: using project tempo (" + bpm + ")";
 $("sampleAnalyzeBtn").disabled = true;
 $("sampleStatus").textContent = "Preparing audio for Basic Pitch…";
 try {
  const detected = await extractSampleNotesWithBasicPitch(sampleBuffer, start, end, bpm);
  if (!detected.length) {
   $("sampleStatus").textContent = "Basic Pitch could not find stable pitched notes. Try a clearer or more isolated melodic section.";
   return;
  }
  sampleNotes = detected;
  const maxBeat = Math.max(4, ...sampleNotes.map(note => note.start + note.duration));
  const regionBars = Math.max(1, Math.ceil(maxBeat / 4));
  project.bpm = bpm;
  project.bars = Math.max(project.bars, regionBars);
  $("bpm").value = bpm;
  $("bars").value = String([4, 8, 16].find(value => value >= project.bars) || 16);
  project.bars = Number($("bars").value);
  if (sampleMidiAudioContext) await sampleMidiAudioContext.suspend();
  clearTimeout(sampleMidiPlaybackTimer);
  $("sampleMidiPlayBtn").disabled = false;
  $("sampleMidiPlayBtn").textContent = "▶ Play MIDI";
  $("sampleMidiPlayBtn").dataset.playing = "false";
  $("sampleMidiPlayBtn").dataset.started = "false";
  $("sampleMidiPlayBtn").dataset.elapsed = "0";
  renderSampleRoll();
  $("sampleStatus").textContent = "Basic Pitch detected " + sampleNotes.length + " note events. Extracted MIDI is separate; the main composition was not changed.";
  setStatus("Audio transcription complete · " + sampleNotes.length + " notes");
 } catch (error) {
  console.error("Basic Pitch transcription failed:", error);
  $("sampleStatus").textContent = "Extraction failed: " + (error && error.message ? error.message : String(error));
 } finally {
  $("sampleAnalyzeBtn").disabled = false;
 }
});
$("sampleMidiPlayBtn").addEventListener("click",playExtractedMidi);
$("sampleZoomIn").addEventListener("click",()=>{sampleZoom=Math.min(3,sampleZoom+.15);renderSampleRoll();});
$("sampleZoomOut").addEventListener("click",()=>{sampleZoom=Math.max(.6,sampleZoom-.15);renderSampleRoll();});
$("clearSampleMidi").addEventListener("click",()=>{sampleNotes=[];if(sampleMidiAudioContext)sampleMidiAudioContext.suspend();clearTimeout(sampleMidiPlaybackTimer);$("sampleMidiPlayBtn").disabled=true;$("sampleMidiPlayBtn").textContent="▶ Play MIDI";$("sampleMidiPlayBtn").dataset.playing="false";$("sampleMidiPlayBtn").dataset.started="false";renderSampleRoll();$("sampleStatus").textContent="Extracted MIDI cleared. The main composition was not changed.";});
$("sampleWaveform").addEventListener("pointerdown",e=>{
 if(!sampleBuffer)return;
 const r=$("sampleWaveform").getBoundingClientRect();
 const x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
 const edgeTolerance=Math.min(.025,14/Math.max(1,r.width));
 const nearStart=Math.abs(x-sampleSelection.start)<=edgeTolerance;
 const nearEnd=Math.abs(x-sampleSelection.end)<=edgeTolerance;
 if(nearStart&&nearEnd)sampleDragMode="new";
 else if(nearStart)sampleDragMode="start";
 else if(nearEnd)sampleDragMode="end";
 else sampleDragMode="new";
 sampleDragStart=x;
 $("sampleWaveform").setPointerCapture(e.pointerId);
 if(sampleDragMode==="new")selectSample(x,x+.01);
});
$("sampleWaveform").addEventListener("pointermove",e=>{
 if(sampleDragStart===null||!sampleBuffer)return;
 const r=$("sampleWaveform").getBoundingClientRect();
 const x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
 if(sampleDragMode==="start")selectSample(Math.min(x,sampleSelection.end-.005),sampleSelection.end);
 else if(sampleDragMode==="end")selectSample(sampleSelection.start,Math.max(x,sampleSelection.start+.005));
 else selectSample(sampleDragStart,x);
});
["pointerup","pointercancel","lostpointercapture"].forEach(type=>$("sampleWaveform").addEventListener(type,()=>{sampleDragStart=null;sampleDragMode="new";}));
window.addEventListener("resize",drawSample);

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
  const bytes = MidiFile.encode({...project, notes:[...project.notes,...sampleNotes]});
  const result = await window.midiBoost.saveMidi(bytes);
  if (result && result.success) setStatus("MIDI exported successfully");
  else if (result && result.message) setStatus("Export error: " + result.message);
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

function setZoom(nextZoom, anchorX = null) {
  const scroller = $("rollScroll");
  const oldWidth = $("rollContent").getBoundingClientRect().width;
  const anchor = anchorX === null ? scroller.clientWidth / 2 : anchorX;
  const ratio = oldWidth > 0 ? (scroller.scrollLeft + anchor) / oldWidth : 0;
  zoom = Math.max(0.6, Math.min(3, Math.round(nextZoom * 100) / 100));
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
$("bars").addEventListener("change", () => { project.bars = getSettings().bars; renderRoll(); });
generate();
