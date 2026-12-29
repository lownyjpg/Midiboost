(() => {
  const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const SCALE = {
    major: [0,2,4,5,7,9,11],
    minor: [0,2,3,5,7,8,10],
    dorian: [0,2,3,5,7,9,10],
    phrygian: [0,1,3,5,7,8,10],
    harmonicminor: [0,2,3,5,7,8,11]
  };
  const PROGRESSIONS = {
    major: [[0,4,5,3],[0,5,3,4],[5,3,0,4]],
    minor: [[0,5,3,6],[0,6,5,6],[0,3,6,5]],
    dorian: [[0,3,6,4],[0,4,3,6]],
    phrygian: [[0,1,6,5],[0,5,1,6]],
    harmonicminor: [[0,5,3,6],[0,6,5,6]]
  };
  const TRIADS = [[0,2,4],[1,3,5],[2,4,6],[3,5,0],[4,6,1],[5,0,2],[6,1,3]];

  function generate(settings) {
    const scaleName = SCALE[settings.scale] ? settings.scale : "minor";
    const scale = SCALE[scaleName];
    const root = NOTES.indexOf(settings.key);
    const progression = PROGRESSIONS[scaleName][Math.floor(Math.random() * PROGRESSIONS[scaleName].length)];
    const bars = settings.bars;
    const barsPerChord = bars / 4;
    const notes = [];
    const chords = [];
    const complexity = settings.complexity === "Simple" ? 1 : settings.complexity === "Advanced" ? 3 : 2;
    const chordPitches = degree => {
      const rootPitch = 60 + root + scale[degree];
      const thirdIndex = degree + 2;
      const fifthIndex = degree + 4;
      const third = scale[thirdIndex % 7] + Math.floor(thirdIndex / 7) * 12 - scale[degree];
      const fifth = scale[fifthIndex % 7] + Math.floor(fifthIndex / 7) * 12 - scale[degree];
      let base = rootPitch;
      while (base > 71) base -= 12;
      while (base < 60) base += 12;
      return [base, base + third, base + fifth];
    };

    progression.forEach((degree, index) => {
      const pitches = chordPitches(degree);
      const start = index * barsPerChord * 4;
      const duration = barsPerChord * 4;
      const chordRoot = NOTES[(root + scale[degree]) % 12];
      const thirdInterval = pitches[1] - pitches[0];
      const fifthInterval = pitches[2] - pitches[0];
      const suffix = thirdInterval === 3 ? "m" : fifthInterval < 7 ? "dim" : "";
      chords.push({ name: chordRoot + suffix, notes: pitches, start, duration });
      if (settings.includeChords) pitches.forEach((pitch, voice) => {
        notes.push({ pitch, start, duration, velocity: 82 - voice * 4, track: "chords" });
      });
      if (settings.includeBass) {
        notes.push({ pitch: pitches[0] - 12, start, duration: Math.min(duration, 3.8), velocity: 105, track: "bass" });
        if (settings.genre === "Drum & Bass" || settings.genre === "Hybrid Trap" || settings.genre === "Future Bass") {
          notes.push({ pitch: pitches[0] - 12, start: start + 2, duration: 1.5, velocity: 82, track: "bass" });
        }
      }
    });

    if (settings.includeMelody) {
      const totalBeats = bars * 4;
      const step = complexity === 1 ? 2 : complexity === 2 ? 1 : 0.5;
      for (let beat = 0; beat < totalBeats; beat += step) {
        if (Math.random() > (complexity === 1 ? 0.48 : complexity === 2 ? 0.68 : 0.78)) continue;
        const chordIndex = Math.min(3, Math.floor(beat / (totalBeats / 4)));
        const chord = chords[chordIndex];
        const candidates = chord.notes.map(p => p + 24).concat(scale.map(interval => 84 + root + interval));
        let pitch = candidates[Math.floor(Math.random() * candidates.length)];
        while (pitch > 95) pitch -= 12;
        while (pitch < 84) pitch += 12;
        notes.push({ pitch, start: beat, duration: step * 0.8, velocity: 70 + Math.floor(Math.random() * 18), track: "melody" });
      }
    }
    return { notes, chords, bpm: settings.bpm, bars };
  }

  window.MidiGenerator = { generate };
})();
