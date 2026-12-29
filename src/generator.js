(() => {
  const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const SCALE = {
    major: [0,2,4,5,7,9,11],
    minor: [0,2,3,5,7,8,10],
    dorian: [0,2,3,5,7,9,10],
    phrygian: [0,1,3,5,7,8,10],
    harmonicminor: [0,2,3,5,7,8,11],
    minorpentatonic: [0,3,5,7,10],
    majorpentatonic: [0,2,4,7,9]
  };
  const PROGRESSIONS = {
    major: [[0,4,5,3],[0,5,3,4],[5,3,0,4]],
    minor: [[0,5,3,6],[0,6,5,6],[0,3,6,5]],
    dorian: [[0,3,6,4],[0,4,3,6]],
    phrygian: [[0,1,6,5],[0,5,1,6]],
    harmonicminor: [[0,3,4,2],[0,4,3,2]],
    minorpentatonic: [[0,2,3,1],[0,3,2,4]],
    majorpentatonic: [[0,3,4,2],[0,2,3,4]]
  };
  const TRIADS = [[0,2,4],[1,3,5],[2,4,6],[3,5,0],[4,6,1],[5,0,2],[6,1,3]];
  const HARD_PROGRESSIONS = {
    "Drum & Bass": [[0,5,3,6],[0,3,5,4],[6,4,0,5],[0,6,2,5]],
    "Hybrid Trap": [[0,6,3,5],[0,4,6,5],[0,5,2,6],[6,5,3,0]],
    "Future Bass": [[0,3,5,4],[6,4,0,5],[0,5,3,6],[2,5,0,6]],
    "Dubstep": [[0,6,5,3],[0,3,6,4],[0,5,2,6],[6,3,0,5]],
    "Melodic Dubstep": [[0,5,3,6],[6,4,0,3],[0,3,5,2],[5,3,0,6]],
    "Phonk": [[0,5,6,4],[0,3,6,5],[6,5,3,0],[0,4,5,3]],
    "Bass House": [[0,3,4,5],[0,5,2,3],[6,4,0,5],[0,2,5,3]],
    "House": [[0,3,5,4],[0,4,5,3],[6,2,0,5],[0,5,1,4]],
    "Trap": [[0,6,3,5],[0,5,6,4],[6,5,3,0],[0,3,2,6]],
    "Reggaeton": [[0,5,3,4],[0,3,6,5],[6,4,0,5],[0,4,5,3]]
  };
  const HARD_SCALE_PROGRESSIONS = {
    major: [[0,5,2,6],[0,3,6,2],[6,4,1,5],[0,2,5,3]],
    minor: [[0,6,2,5],[0,3,5,2],[6,4,1,3],[0,2,6,4]],
    dorian: [[0,4,1,5],[0,5,2,3],[6,2,4,0],[0,3,5,1]],
    phrygian: [[0,4,2,5],[0,5,3,1],[6,2,0,4],[0,3,6,2]],
    harmonicminor: [[0,4,2,6],[0,5,3,1],[6,2,4,0],[0,3,5,2]],
    minorpentatonic: [[0,3,1,4],[0,2,4,1],[4,2,0,3],[0,1,3,2]],
    majorpentatonic: [[0,3,1,4],[0,2,4,3],[4,1,0,2],[0,3,2,4]]
  };

  function generate(settings) {
    const scaleName = SCALE[settings.scale] ? settings.scale : "minor";
    const scale = SCALE[scaleName];
    const root = NOTES.indexOf(settings.key);
    const progressionMode = settings.progressionMode === "Hard" ? "Hard" : "Basic";
    const genreProgressions = HARD_PROGRESSIONS[settings.genre] || HARD_PROGRESSIONS["Future Bass"];
    const hardCandidates = [
      ...genreProgressions,
      ...HARD_SCALE_PROGRESSIONS[scaleName]
    ].map(item => item.map(degree => degree % scale.length));
    const progressionPool = progressionMode === "Hard" ? hardCandidates : PROGRESSIONS[scaleName];
    const progression = progressionPool[Math.floor(Math.random() * progressionPool.length)];
    const bars = settings.bars;
    const barsPerChord = bars / 4;
    const notes = [];
    const chords = [];
    const complexity = settings.complexity === "Simple" ? 1 : settings.complexity === "Advanced" ? 3 : 2;
    const chordPitches = degree => {
      // Acorde de cuatro voces: raíz, tercera, quinta y séptima.
      const degrees = [0, 2, 4, 6];
      const pitchClasses = degrees.map(offset => {
        const scaleIndex = degree + offset;
        return (root + scale[scaleIndex % scale.length] + Math.floor(scaleIndex / scale.length) * 12) % 12;
      });
      const candidates = pitchClasses.map(pc =>
        Array.from({ length: 36 }, (_, i) => 60 + i).filter(pitch => pitch % 12 === pc)
      );
      let best = null;
      const choose = (voice, voicing) => {
        if (voice === candidates.length) {
          const sorted = [...voicing].sort((a, b) => a - b);
          const span = sorted[sorted.length - 1] - sorted[0];
          if (!best || span < best.span) best = { notes: sorted, span };
          return;
        }
        for (const pitch of candidates[voice]) {
          if (voicing.includes(pitch)) continue;
          choose(voice + 1, [...voicing, pitch]);
        }
      };
      choose(0, []);
      return best.notes;
    };

    progression.forEach((degree, index) => {
      const pitches = chordPitches(degree);
      const start = index * barsPerChord * 4;
      const duration = barsPerChord * 4;
      const chordRoot = NOTES[(root + scale[degree]) % 12];
      const thirdIndex = degree + 2;
      const fifthIndex = degree + 4;
      const thirdInterval = scale[thirdIndex % scale.length] + Math.floor(thirdIndex / scale.length) * 12 - scale[degree];
      const fifthInterval = scale[fifthIndex % scale.length] + Math.floor(fifthIndex / scale.length) * 12 - scale[degree];
      const suffix = fifthInterval === 6 ? "dim" : fifthInterval === 8 ? "aug" : thirdInterval === 3 ? "m" : "";
      chords.push({ name: chordRoot + suffix, notes: pitches, start, duration });
      if (settings.includeChords) pitches.forEach((pitch, voice) => {
        notes.push({ pitch, start, duration, velocity: 82 - voice * 4, track: "chords" });
      });
      if (settings.includeBass && settings.bassMode !== "Hard") {
        // Basic keeps the original, restrained root-note bass behavior.
        const bassPitch = 48 + ((root + scale[degree]) % 12);
        const reggaeton = settings.genre === "Reggaeton";
        const rhythmicBass = ["Drum & Bass", "Hybrid Trap", "Future Bass"].includes(settings.genre);
        for (let offset = 0; offset < duration; offset += 4) {
          const remaining = duration - offset;
          if (reggaeton) {
            [0, 1.5, 2.5].forEach((beatOffset, hit) => {
              if (beatOffset >= remaining) return;
              notes.push({ pitch: bassPitch, start: start + offset + beatOffset,
                duration: Math.min(hit === 0 ? 1.1 : 0.7, remaining - beatOffset),
                velocity: hit === 0 ? 108 : hit === 1 ? 88 : 96, track: "bass" });
            });
          } else {
            notes.push({ pitch: bassPitch, start: start + offset,
              duration: rhythmicBass ? Math.min(1.75, remaining) : Math.min(3.8, remaining),
              velocity: 105, track: "bass" });
            if (rhythmicBass && remaining > 2) {
              notes.push({ pitch: bassPitch, start: start + offset + 2,
                duration: Math.min(1.5, remaining - 2), velocity: 82, track: "bass" });
            }
          }
        }
      }
    });

    if (settings.includeBass && settings.bassMode === "Hard") {
      // Genre-aware bass phrases: syncopation, octave/fifth jumps and scale passing notes.
      const genrePatterns = {
        "Drum & Bass": [0, 0.75, 1.5, 2, 2.75, 3.5],
        "Hybrid Trap": [0, 1.5, 2.5, 3.25],
        "Future Bass": [0, 1, 2.5, 3.5],
        "Dubstep": [0, 1.75, 2.5, 3.5],
        "Melodic Dubstep": [0, 1, 2.5, 3.25],
        "Phonk": [0, 1.5, 2, 3.25],
        "Bass House": [0, 0.75, 1.5, 2.5, 3.5],
        "House": [0, 1, 2, 3],
        "Trap": [0, 1.5, 2.5, 3.25],
        "Reggaeton": [0, 1.5, 2.5, 3.5]
      };
      const pattern = genrePatterns[settings.genre] || [0, 1.5, 2.5, 3.5];
      const totalBars = bars;
      for (let bar = 0; bar < totalBars; bar++) {
        const chordIndex = Math.min(3, Math.floor(bar / barsPerChord));
        const degree = progression[chordIndex];
        const chordRoot = (root + scale[degree]) % 12;
        const barStart = bar * 4;
        pattern.forEach((beatOffset, hit) => {
          const position = barStart + beatOffset;
          if (position >= bars * 4) return;
          const choice = hit % 4;
          let pitch = 36 + chordRoot;
          if (choice === 1) pitch += 7;
          else if (choice === 2) pitch += 12;
          else if (choice === 3) {
            const nextDegree = (degree + (beatOffset > 3 ? 1 : 6)) % scale.length;
            pitch = 36 + ((root + scale[nextDegree]) % 12);
          }
          const beatLength = beatOffset % 1 === 0 ? 0.82 : 0.48;
          const nextHit = pattern[hit + 1];
          const duration = Math.min(beatLength, nextHit === undefined ? 4 - beatOffset : nextHit - beatOffset);
          notes.push({ pitch, start: position, duration: Math.max(0.25, duration),
            velocity: hit === 0 ? 112 : hit % 2 === 0 ? 94 : 82, track: "bass" });
        });
      }
    }

    if (settings.includeMelody) {
      const totalBeats = bars * 4;
      const step = complexity === 1 ? 1 : complexity === 2 ? 0.5 : 0.25;
      const arpPattern = [0, 1, 2, 3, 2, 1, 2, 1];

      for (let beat = 0; beat < totalBeats; beat += step) {
        const chordIndex = Math.min(3, Math.floor(beat / (totalBeats / 4)));
        const chord = chords[chordIndex];
        const chordStart = chordIndex * (totalBeats / 4);
        const stepInChord = Math.round((beat - chordStart) / step);
        const noteIndex = arpPattern[stepInChord % arpPattern.length];
        let pitch = chord.notes[noteIndex] + 12;

        // Mantener el arpegio en un registro agudo y usar solo notas del acorde.
        while (pitch < 84) pitch += 12;
        while (pitch > 95) pitch -= 12;

        const accent = stepInChord % 4 === 0 ? 82 : stepInChord % 2 === 0 ? 74 : 68;
        notes.push({
          pitch,
          start: beat,
          duration: step * 0.82,
          velocity: accent,
          track: "melody"
        });
      }
    }
    return { notes, chords, bpm: settings.bpm, bars };
  }

  window.MidiGenerator = { generate };
})();
