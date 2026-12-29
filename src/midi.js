(() => {
  function variableLength(value) {
    let buffer = value & 0x7f;
    const output = [];
    while ((value >>= 7)) {
      buffer <<= 8;
      buffer |= ((value & 0x7f) | 0x80);
    }
    while (true) {
      output.push(buffer & 0xff);
      if (buffer & 0x80) buffer >>= 8;
      else break;
    }
    return output;
  }
  const u16 = value => [(value >> 8) & 255, value & 255];
  const u32 = value => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  function chunk(name, data) {
    return [...name].map(c => c.charCodeAt(0)).concat(u32(data.length), data);
  }
  function encode(project) {
    const ppq = 480;
    const tempo = Math.round(60000000 / project.bpm);
    const trackNames = ["chords", "melody", "bass", "sample"];
    const tracks = trackNames.map((track, channel) => {
      const events = [];
      const label = track === "chords" ? "Chords" : track === "melody" ? "Melody" : track === "bass" ? "Bassline" : "Extracted MIDI";
      events.push({ tick: 0, data: [0xff,0x03,...variableLength(label.length),...label.split("").map(c => c.charCodeAt(0))] });
      if (channel === 0) events.push({ tick: 0, data: [0xff,0x51,0x03,(tempo >> 16) & 255,(tempo >> 8) & 255,tempo & 255] });
      project.notes.filter(note => note.track === track).forEach(note => {
        const start = Math.max(0, Math.round(note.start * ppq));
        const end = Math.max(start + 1, Math.round((note.start + note.duration) * ppq));
        const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
        events.push({ tick: start, data: [0x90 | channel, pitch, Math.max(1, Math.min(127, note.velocity || 90))] });
        events.push({ tick: end, data: [0x80 | channel, pitch, 0] });
      });
      events.sort((a,b) => {
        if (a.tick !== b.tick) return a.tick - b.tick;
        const priority = event => event.data[0] >= 0x80 && event.data[0] < 0x90 ? 0 : event.data[0] === 0xff ? 1 : 2;
        return priority(a) - priority(b);
      });
      let previous = 0;
      const data = [];
      events.forEach(event => {
        data.push(...variableLength(event.tick - previous), ...event.data);
        previous = event.tick;
      });
      data.push(0,0xff,0x2f,0);
      return chunk("MTrk", data);
    });
    const header = chunk("MThd", [...u16(1), ...u16(tracks.length), ...u16(ppq)]);
    return header.concat(...tracks);
  }
  window.MidiFile = { encode };
})();
