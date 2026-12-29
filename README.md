# MidiBoost

**MIDI Generator Boost** — desktop MIDI composition tool built with Electron.

## Current prototype

- Monochrome composition workspace.
- Genre, key, scale, BPM, bar count and complexity settings.
- Scale-aware chord progression generation.
- Optional chord, melody and bassline tracks.
- Editable piano roll with snap settings, zoom and track switching.
- Basic audio preview using the browser audio engine.
- Export to a real Standard MIDI File (`.mid`) with separate Chords, Melody and Bassline tracks.

## Run locally

1. Install Node.js (LTS).
2. Clone or download this repository.
3. Open a terminal in the project folder.
4. Install dependencies:

   ```bash
   npm install
   ```

5. Start MidiBoost:

   ```bash
   npm start
   ```

## Current limitations

This is an early prototype. The preview currently uses a simple synthesized tone rather than sampled acoustic piano. Audio-to-MIDI transcription, advanced note editing (drag/resize), project save/load and Windows installer packaging are not implemented yet.

## Next steps

1. Validate generated MIDI in FL Studio and Ableton.
2. Improve musical voicings, melody phrasing and genre-specific patterns.
3. Add drag/resize editing and a more complete piano preview.
4. Investigate audio-to-MIDI transcription.
5. Package a Windows installer.

Built for producers.
