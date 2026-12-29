const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = { window: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/generator.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/midi.js"), "utf8"), context);

const generate = context.window.MidiGenerator.generate;
const encode = context.window.MidiFile.encode;
const keys = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const scales = ["major","minor","dorian","phrygian","harmonicminor"];

function settings(key, scale, bars = 4) {
  return {
    genre: "Future Bass", key, scale, bpm: 150, bars,
    complexity: "Balanced",
    includeChords: true, includeMelody: true, includeBass: true
  };
}

test("all supported keys and scales generate visible chord voicings", () => {
  for (const key of keys) {
    for (const scale of scales) {
      const project = generate(settings(key, scale));
      assert.equal(project.chords.length, 4, key + " " + scale);
      for (const chord of project.chords) {
        assert.equal(chord.notes.length, 3);
        assert.ok(chord.notes.every(pitch => pitch >= 72 && pitch <= 83),
          key + " " + scale + " chord outside piano-roll range");
      }
      assert.ok(project.notes.every(note => Number.isFinite(note.pitch)));
    }
  }
});

test("generated notes stay inside each track's visible register", () => {
  const project = generate(settings("F#", "harmonicminor", 8));
  const ranges = { chords: [72,83], melody: [84,95], bass: [48,59] };
  for (const note of project.notes) {
    const range = ranges[note.track];
    assert.ok(range, "unexpected track: " + note.track);
    assert.ok(note.pitch >= range[0] && note.pitch <= range[1],
      note.track + " note outside visible range: " + note.pitch);
    assert.ok(note.duration > 0);
    assert.ok(note.start >= 0);
  }
  const bassNotes = project.notes.filter(note => note.track === "bass").sort((a,b) => a.pitch - b.pitch || a.start - b.start);
  for (let i = 1; i < bassNotes.length; i++) {
    const previous = bassNotes[i - 1];
    const current = bassNotes[i];
    if (previous.pitch === current.pitch) {
      assert.ok(current.start >= previous.start + previous.duration,
        "bass notes on the same pitch must not overlap");
    }
  }
  assert.equal(project.bars, 8);
  assert.equal(project.bpm, 150);
});

test("MIDI encoder writes format-1 file with four named tracks including Sample Track", () => {
  const project = generate(settings("D#", "minor", 4));
  const buffer = Buffer.from(encode(project));
  assert.equal(buffer.toString("ascii", 0, 4), "MThd");
  assert.equal(buffer.readUInt32BE(4), 6);
  assert.equal(buffer.readUInt16BE(8), 1);
  assert.equal(buffer.readUInt16BE(10), 4);
  assert.equal(buffer.readUInt16BE(12), 480);
  const midiText = buffer.toString("latin1");
  assert.ok(midiText.includes("Chords"));
  assert.ok(midiText.includes("Melody"));
  assert.ok(midiText.includes("Bassline"));
  assert.ok(midiText.includes("Extracted MIDI"));
  assert.ok(buffer.includes(Buffer.from([0xff,0x2f,0x00])));
});
