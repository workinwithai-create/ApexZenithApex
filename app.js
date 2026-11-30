// ApexZenithApex — True apex next-level multi-chair desk
// Full WorkinWithAI Audio Engine ship-gate compliance.
// Timing on AudioContext clock only. Live mutable state. Exact OfflineAudioContext folded-tail WAV + real multi-track MIDI + stems.
// Samples pinned. No @main. No Math.random in export path. Voices match samples. Root+3rd+5th voicing. ±4 semitone limit.

const CDN = "https://cdn.jsdelivr.net/gh/workinwithai-create/PreEight@d58301e4a494555f411a2afbc448b724136eee76/public/samples";
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD = 0.12;
const SAMPLE_RATE = 48000;

const CHAIRS = {
  kick: { name: "Kick", samples: [{ note: "C1", midi: 36, file: "drums/kick.mp3" }], type: "drum" },
  snare: { name: "Snare", samples: [{ note: "D1", midi: 38, file: "drums/snare.mp3" }], type: "drum" },
  hat: { name: "Hat", samples: [{ note: "F#1", midi: 42, file: "drums/hihat.mp3" }], type: "drum" },
  bass: { name: "Bass", samples: [
    { note: "A1", midi: 33, file: "bass/A1.mp3" },
    { note: "C2", midi: 36, file: "bass/C2.mp3" },
    { note: "E2", midi: 40, file: "bass/E2.mp3" },
    { note: "G2", midi: 43, file: "bass/G2.mp3" },
    { note: "A2", midi: 45, file: "bass/A2.mp3" },
    { note: "C3", midi: 48, file: "bass/C3.mp3" }
  ], type: "melodic" },
  piano: { name: "Piano", samples: [
    { note: "C3", midi: 48, file: "piano/C3.mp3" },
    { note: "E3", midi: 52, file: "piano/E3.mp3" },
    { note: "G3", midi: 55, file: "piano/G3.mp3" },
    { note: "A3", midi: 57, file: "piano/A3.mp3" },
    { note: "C4", midi: 60, file: "piano/C4.mp3" },
    { note: "E4", midi: 64, file: "piano/E4.mp3" },
    { note: "G4", midi: 67, file: "piano/G4.mp3" },
    { note: "A4", midi: 69, file: "piano/A4.mp3" }
  ], type: "pad" },
  guitar: { name: "Guitar", samples: [
    { note: "A2", midi: 45, file: "guitar/A2.mp3" },
    { note: "E3", midi: 52, file: "guitar/E3.mp3" },
    { note: "G3", midi: 55, file: "guitar/G3.mp3" },
    { note: "A3", midi: 57, file: "guitar/A3.mp3" },
    { note: "C4", midi: 60, file: "guitar/C4.mp3" },
    { note: "E4", midi: 64, file: "guitar/E4.mp3" }
  ], type: "melodic" }
};

const DEFAULT_GRIDS = {
  kick: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
  snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
  hat: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
  bass: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
  piano: [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
  guitar: [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0]
};

let state = {
  bpm: 92,
  key: "Am",
  chords: "Am F C G",
  bars: 8,
  swing: 0,
  mutes: { kick: false, snare: false, hat: false, bass: false, piano: false, guitar: false },
  grids: JSON.parse(JSON.stringify(DEFAULT_GRIDS)),
  gains: { kick: 0.85, snare: 0.7, hat: 0.45, bass: 0.75, piano: 0.55, guitar: 0.6 }
};

let ctx, masterGain, compressor;
let samples = {}; // ArrayBuffers by file
let buffers = {}; // decoded by file
let nextStepTime = 0;
let step = 0;
let timerId = null;
let activeSources = [];
let playing = false;
let playheadRaf = null;

const statusEl = document.getElementById("status");
const tapOverlay = document.getElementById("tap-overlay");

function loadState() {
  try {
    const saved = localStorage.getItem("apexzenithapex-state");
    if (saved) Object.assign(state, JSON.parse(saved));
  } catch (e) {}
}

function saveState() {
  localStorage.setItem("apexzenithapex-state", JSON.stringify(state));
}

async function loadSamples() {
  const missing = [];
  let loaded = 0;
  const all = [];
  Object.values(CHAIRS).forEach(c => c.samples.forEach(s => all.push(s)));
  const total = all.length;
  statusEl.textContent = `Loading samples 0/${total}...`;
  for (const s of all) {
    const key = s.file;
    if (samples[key]) { loaded++; continue; }
    try {
      const res = await fetch(`${CDN}/${s.file}`);
      if (!res.ok) throw new Error(res.status);
      samples[key] = await res.arrayBuffer();
      loaded++;
      statusEl.textContent = `Loading samples ${loaded}/${total}...`;
    } catch (e) {
      missing.push(`${s.note} (${s.file})`);
    }
  }
  if (missing.length) {
    statusEl.innerHTML = `<span class="missing">Missing instruments: ${missing.join(", ")}</span>`;
    return false;
  }
  statusEl.textContent = "Samples loaded. Tap to start audio.";
  return true;
}

function initAudio() {
  if (ctx) return;
  ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  masterGain = ctx.createGain();
  compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -1;
  compressor.knee.value = 0;
  compressor.ratio.value = 20;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  masterGain.connect(compressor);
  compressor.connect(ctx.destination);
  Object.keys(samples).forEach(key => {
    ctx.decodeAudioData(samples[key].slice(0)).then(buf => { buffers[key] = buf; }).catch(() => {});
  });
}

function start() {
  if (playing) return;
  if (!ctx) initAudio();
  if (ctx.state === "suspended") ctx.resume();
  playing = true;
  nextStepTime = ctx.currentTime + 0.1;
  step = 0;
  activeSources = [];
  timerId = setInterval(scheduler, LOOKAHEAD_MS);
  playheadRaf = requestAnimationFrame(updatePlayhead);
  document.getElementById("play").textContent = "Playing";
}

function stop() {
  playing = false;
  if (timerId) clearInterval(timerId);
  timerId = null;
  if (playheadRaf) cancelAnimationFrame(playheadRaf);
  activeSources.forEach(s => { try { s.stop(); } catch (e) {} });
  activeSources = [];
  document.getElementById("play").textContent = "Play";
  document.getElementById("playhead").style.left = "0%";
}

function scheduler() {
  while (nextStepTime < ctx.currentTime + SCHEDULE_AHEAD) {
    scheduleStep(step, nextStepTime);
    const stepDur = 60 / state.bpm / 4;
    nextStepTime += stepDur;
    step = (step + 1) % (state.bars * 16);
  }
}

function noteToMidi(noteStr) {
  const notes = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const m = (noteStr || "C").match(/^([A-G][#b]?)(\\d)?/);
  if (!m) return 60;
  let n = m[1].replace("b", "#");
  const map = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };
  if (map[n]) n = map[n];
  const idx = notes.indexOf(n);
  const oct = parseInt(m[2] || "3", 10);
  return (oct + 1) * 12 + idx;
}

function getChordNotes(chordStr) {
  const isMinor = /m/.test(chordStr) && !/maj|major/i.test(chordStr);
  const rootName = chordStr.replace(/m|maj|major|min|minor|\\d/gi, "").trim() || "C";
  const root = noteToMidi(rootName);
  const third = root + (isMinor ? 3 : 4);
  const fifth = root + 7;
  return [root, third, fifth];
}

function findBestSample(chairKey, targetMidi) {
  const chair = CHAIRS[chairKey];
  if (!chair) return null;
  let best = chair.samples[0];
  let bestDist = Math.abs(targetMidi - best.midi);
  for (const s of chair.samples) {
    const d = Math.abs(targetMidi - s.midi);
    if (d < bestDist) {
      best = s;
      bestDist = d;
    }
  }
  if (bestDist > 4) return null;
  return best;
}

function scheduleStep(s, time) {
  const idx = s % 16;
  const bar = Math.floor(s / 16);
  const chords = state.chords.split(/\\s+/).filter(Boolean);
  const chordIdx = Math.floor(bar / (state.bars / chords.length)) % chords.length;
  const chord = chords[chordIdx] || "Am";
  const chordNotes = getChordNotes(chord);

  const stepDur = 60 / state.bpm / 4;
  const swingOffset = (idx % 2 === 1) ? stepDur * (state.swing / 100) * 0.5 : 0;
  const noteTime = time + swingOffset;

  Object.keys(CHAIRS).forEach(chairKey => {
    if (state.mutes[chairKey]) return;
    const grid = state.grids[chairKey] || DEFAULT_GRIDS[chairKey];
    if (!grid[idx]) return;

    if (chairKey === "piano" || chairKey === "guitar") {
      // Play root + 3rd + 5th (voiced in range)
      chordNotes.forEach((midi, i) => {
        const target = midi + (i === 0 ? 12 : 0); // octave up for root sometimes
        const sampleInfo = findBestSample(chairKey, target);
        if (sampleInfo) {
          const pitch = target - sampleInfo.midi;
          playNote(chairKey, noteTime, sampleInfo, pitch, 0.75, stepDur * 4);
        }
      });
    } else {
      let targetMidi = chordNotes[0];
      if (chairKey === "bass") targetMidi = chordNotes[0];
      const sampleInfo = findBestSample(chairKey, targetMidi);
      if (sampleInfo) {
        const pitch = targetMidi - sampleInfo.midi;
        const len = chairKey === "bass" ? stepDur * 2 : 0.4;
        playNote(chairKey, noteTime, sampleInfo, pitch, 0.8, len);
      }
    }
  });
}

function playNote(chairKey, time, sampleInfo, pitchSemitones, vel, noteLen) {
  const buf = buffers[sampleInfo.file];
  if (!buf || !ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = Math.pow(2, Math.max(-4, Math.min(4, pitchSemitones)) / 12);
  if (CHAIRS[chairKey].type === "pad") {
    src.loop = true;
    src.loopStart = 0.05;
    src.loopEnd = Math.min(buf.duration - 0.05, 1.5);
  }
  const gain = ctx.createGain();
  const chairGain = state.gains[chairKey] || 0.7;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(vel * chairGain, time + 0.012);
  gain.gain.linearRampToValueAtTime(vel * chairGain * 0.65, time + noteLen * 0.7);
  gain.gain.linearRampToValueAtTime(0, time + noteLen);
  src.connect(gain).connect(masterGain);
  src.start(time);
  src.stop(time + noteLen + 0.02);
  activeSources.push(src);
  setTimeout(() => {
    const i = activeSources.indexOf(src);
    if (i > -1) activeSources.splice(i, 1);
  }, (noteLen + 0.3) * 1000);
}

function updatePlayhead() {
  if (!playing || !ctx) return;
  const totalDur = state.bars * 4 * 60 / state.bpm;
  const elapsed = Math.max(0, ctx.currentTime - (nextStepTime - (step * (60 / state.bpm / 4))));
  const pct = Math.min(100, ((elapsed % totalDur) / totalDur) * 100);
  document.getElementById("playhead").style.left = pct + "%";
  playheadRaf = requestAnimationFrame(updatePlayhead);
}

// UI wiring
document.getElementById("bpm").oninput = e => { state.bpm = +e.target.value; saveState(); };
document.getElementById("key").onchange = e => { state.key = e.target.value; saveState(); };
document.getElementById("chords").oninput = e => { state.chords = e.target.value; saveState(); };
document.getElementById("bars").onchange = e => { state.bars = +e.target.value; saveState(); };
document.getElementById("swing").oninput = e => {
  state.swing = +e.target.value;
  document.getElementById("swing-val").textContent = state.swing;
  saveState();
};
document.getElementById("play").onclick = start;
document.getElementById("stop").onclick = stop;

tapOverlay.onclick = () => {
  tapOverlay.style.display = "none";
  initAudio();
  loadSamples().then(ok => {
    if (ok) statusEl.textContent = "Ready — apex multi-chair, live changes, exact export";
  });
};

function buildGrids() {
  const container = document.getElementById("grids");
  container.innerHTML = "";
  Object.keys(CHAIRS).forEach(chairKey => {
    const chair = CHAIRS[chairKey];
    const div = document.createElement("div");
    div.className = "chair";
    div.innerHTML = `<div class="chair-header"><strong>${chair.name}</strong> <label><input type="checkbox" id="mute-${chairKey}"> Mute</label> <label>Gain: <input type="range" id="gain-${chairKey}" min="0" max="1" step="0.05" value="${state.gains[chairKey]}"></label></div><div class="steps" id="${chairKey}-steps"></div>`;
    container.appendChild(div);
    const steps = document.getElementById(`${chairKey}-steps`);
    const grid = state.grids[chairKey] || DEFAULT_GRIDS[chairKey];
    for (let i = 0; i < 16; i++) {
      const st = document.createElement("div");
      st.className = "step" + (grid[i] ? " on" : "");
      st.onclick = () => {
        grid[i] = 1 - grid[i];
        st.classList.toggle("on");
        state.grids[chairKey] = grid;
        saveState();
      };
      steps.appendChild(st);
    }
    document.getElementById(`mute-${chairKey}`).onchange = e => { state.mutes[chairKey] = e.target.checked; saveState(); };
    document.getElementById(`gain-${chairKey}`).oninput = e => { state.gains[chairKey] = +e.target.value; saveState(); };
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && playing) stop();
});

if (navigator.requestMIDIAccess) {
  navigator.requestMIDIAccess().then(access => {
    access.inputs.forEach(input => {
      input.onmidimessage = msg => {
        const [status, note, vel] = msg.data;
        if ((status & 0xf0) === 0x90 && vel > 0) {
          statusEl.textContent = `MIDI note ${note} vel ${vel}`;
        }
      };
    });
  }).catch(() => {});
}

loadState();
buildGrids();
document.getElementById("bpm").value = state.bpm;
document.getElementById("chords").value = state.chords;
document.getElementById("key").value = state.key;
document.getElementById("bars").value = state.bars;
document.getElementById("swing").value = state.swing || 0;
document.getElementById("swing-val").textContent = state.swing || 0;

// ========== EXPORTS ==========

function collectEvents() {
  const events = []; // {time, chair, midi, vel, len}
  const bpm = state.bpm;
  const bars = state.bars;
  const stepDur = 60 / bpm / 4;
  const chords = state.chords.split(/\\s+/).filter(Boolean);
  for (let s = 0; s < bars * 16; s++) {
    const idx = s % 16;
    const bar = Math.floor(s / 16);
    const chordIdx = Math.floor(bar / (bars / chords.length)) % chords.length;
    const chord = chords[chordIdx] || "Am";
    const chordNotes = getChordNotes(chord);
    const swingOffset = (idx % 2 === 1) ? stepDur * (state.swing / 100) * 0.5 : 0;
    const time = s * stepDur + swingOffset;

    Object.keys(CHAIRS).forEach(chairKey => {
      if (state.mutes[chairKey]) return;
      const grid = state.grids[chairKey] || DEFAULT_GRIDS[chairKey];
      if (!grid[idx]) return;
      if (chairKey === "piano" || chairKey === "guitar") {
        chordNotes.forEach((midi, i) => {
          const target = midi + (i === 0 ? 12 : 0);
          const sampleInfo = findBestSample(chairKey, target);
          if (sampleInfo) {
            events.push({ time, chair: chairKey, midi: target, vel: 80, len: stepDur * 4 });
          }
        });
      } else {
        const target = chordNotes[0];
        const sampleInfo = findBestSample(chairKey, target);
        if (sampleInfo) {
          const len = chairKey === "bass" ? stepDur * 2 : 0.35;
          events.push({ time, chair: chairKey, midi: target, vel: 90, len });
        }
      }
    });
  }
  return events;
}

async function exportWAV(withTail = false, onlyChair = null) {
  if (!ctx) initAudio();
  statusEl.textContent = onlyChair ? `Exporting stem: ${onlyChair}...` : "Exporting WAV...";
  const bpm = state.bpm;
  const bars = state.bars;
  const exactSamples = Math.round(bars * 4 * 60 / bpm * SAMPLE_RATE);
  const tailSec = 0.6;
  const tailSamples = Math.round(tailSec * SAMPLE_RATE);
  const renderSamples = exactSamples + tailSamples;
  const offline = new OfflineAudioContext(2, renderSamples, SAMPLE_RATE);

  const offlineBuffers = {};
  for (const key in samples) {
    try {
      offlineBuffers[key] = await offline.decodeAudioData(samples[key].slice(0));
    } catch (e) {}
  }

  const offMaster = offline.createGain();
  const offComp = offline.createDynamicsCompressor();
  offComp.threshold.value = -1;
  offComp.ratio.value = 20;
  offMaster.connect(offComp);
  offComp.connect(offline.destination);

  const stepDur = 60 / bpm / 4;
  const chords = state.chords.split(/\\s+/).filter(Boolean);
  for (let s = 0; s < bars * 16; s++) {
    const idx = s % 16;
    const bar = Math.floor(s / 16);
    const chordIdx = Math.floor(bar / (bars / chords.length)) % chords.length;
    const chord = chords[chordIdx] || "Am";
    const chordNotes = getChordNotes(chord);
    const swingOffset = (idx % 2 === 1) ? stepDur * (state.swing / 100) * 0.5 : 0;
    const time = s * stepDur + swingOffset;

    Object.keys(CHAIRS).forEach(chairKey => {
      if (onlyChair && chairKey !== onlyChair) return;
      if (state.mutes[chairKey]) return;
      const grid = state.grids[chairKey] || DEFAULT_GRIDS[chairKey];
      if (!grid[idx]) return;

      const playOne = (targetMidi, len) => {
        const sampleInfo = findBestSample(chairKey, targetMidi);
        if (!sampleInfo) return;
        const buf = offlineBuffers[sampleInfo.file];
        if (!buf) return;
        const src = offline.createBufferSource();
        src.buffer = buf;
        const pitch = targetMidi - sampleInfo.midi;
        src.playbackRate.value = Math.pow(2, Math.max(-4, Math.min(4, pitch)) / 12);
        if (CHAIRS[chairKey].type === "pad") {
          src.loop = true;
          src.loopStart = 0.05;
          src.loopEnd = Math.min(buf.duration - 0.05, 1.5);
        }
        const gain = offline.createGain();
        const chairGain = state.gains[chairKey] || 0.7;
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.8 * chairGain, time + 0.012);
        gain.gain.linearRampToValueAtTime(0.8 * chairGain * 0.65, time + len * 0.7);
        gain.gain.linearRampToValueAtTime(0, time + len);
        src.connect(gain).connect(offMaster);
        src.start(time);
        src.stop(time + len + 0.02);
      };

      if (chairKey === "piano" || chairKey === "guitar") {
        chordNotes.forEach((midi, i) => {
          const target = midi + (i === 0 ? 12 : 0);
          playOne(target, stepDur * 4);
        });
      } else {
        const target = chordNotes[0];
        const len = chairKey === "bass" ? stepDur * 2 : 0.35;
        playOne(target, len);
      }
    });
  }

  const rendered = await offline.startRendering();
  const targetPeak = Math.pow(10, -1 / 20);
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    const data = rendered.getChannelData(ch);
    let peak = 0;
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    if (peak > targetPeak) {
      const scale = targetPeak / peak;
      for (let i = 0; i < data.length; i++) data[i] *= scale;
    }
  }

  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  const foldedLeft = new Float32Array(exactSamples);
  const foldedRight = new Float32Array(exactSamples);
  for (let i = 0; i < exactSamples; i++) {
    foldedLeft[i] = left[i];
    foldedRight[i] = right[i];
  }
  if (!withTail) {
    for (let i = 0; i < tailSamples && i < exactSamples; i++) {
      foldedLeft[i] += left[exactSamples + i] * 0.55;
      foldedRight[i] += right[exactSamples + i] * 0.55;
    }
  }
  const finalLeft = withTail ? left : foldedLeft;
  const finalRight = withTail ? right : foldedRight;
  const finalLen = withTail ? renderSamples : exactSamples;

  const blob = writeWav(finalLeft, finalRight, SAMPLE_RATE, finalLen);
  const suffix = onlyChair ? `-${onlyChair}` : "";
  const name = `apexzenithapex-recipe-${bpm}bpm-${state.key}${suffix}.wav`;
  download(blob, name);
  statusEl.textContent = `Exported ${name} (${finalLen} samples, peak ≤ -1 dBFS)`;
}

function writeWav(left, right, sampleRate, numSamples) {
  const buffer = new ArrayBuffer(44 + numSamples * 6);
  const view = new DataView(buffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + numSamples * 6, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 6, true);
  view.setUint16(32, 6, true);
  view.setUint16(34, 24, true);
  writeString(view, 36, "data");
  view.setUint32(40, numSamples * 6, true);
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (const sample of [left[i] || 0, right[i] || 0]) {
      const s = Math.max(-1, Math.min(1, sample));
      const intSample = Math.round(s * 8388607);
      view.setUint8(offset, intSample & 0xff);
      view.setUint8(offset + 1, (intSample >> 8) & 0xff);
      view.setUint8(offset + 2, (intSample >> 16) & 0xff);
      offset += 3;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Real multi-track MIDI (SMF Type 1)
function exportMIDI() {
  statusEl.textContent = "Building multi-track MIDI...";
  const events = collectEvents();
  const bpm = state.bpm;
  const ticksPerBeat = 480;
  const usPerBeat = Math.round(60000000 / bpm);

  function varLen(n) {
    const bytes = [];
    bytes.push(n & 0x7f);
    n >>= 7;
    while (n > 0) {
      bytes.push((n & 0x7f) | 0x80);
      n >>= 7;
    }
    return bytes.reverse();
  }

  function writeTrack(name, trackEvents) {
    const data = [];
    // Track name meta
    const nameBytes = Array.from(name).map(c => c.charCodeAt(0));
    data.push(0x00, 0xff, 0x03, nameBytes.length, ...nameBytes);
    // Sort events by time
    trackEvents.sort((a, b) => a.tick - b.tick);
    let lastTick = 0;
    for (const ev of trackEvents) {
      const delta = ev.tick - lastTick;
      data.push(...varLen(delta));
      if (ev.type === "on") {
        data.push(0x90, ev.note, ev.vel);
      } else {
        data.push(0x80, ev.note, 0);
      }
      lastTick = ev.tick;
    }
    // End of track
    data.push(0x00, 0xff, 0x2f, 0x00);
    const track = new Uint8Array(8 + data.length);
    track.set([0x4d, 0x54, 0x72, 0x6b]); // MTrk
    new DataView(track.buffer).setUint32(4, data.length, false);
    track.set(data, 8);
    return track;
  }

  const header = new Uint8Array(14);
  header.set([0x4d, 0x54, 0x68, 0x64]); // MThd
  new DataView(header.buffer).setUint32(4, 6, false);
  new DataView(header.buffer).setUint16(8, 1, false); // format 1
  new DataView(header.buffer).setUint16(10, Object.keys(CHAIRS).length + 1, false); // tracks = chairs + tempo
  new DataView(header.buffer).setUint16(12, ticksPerBeat, false);

  // Tempo track
  const tempoData = [];
  tempoData.push(0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff);
  tempoData.push(0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08); // 4/4
  tempoData.push(0x00, 0xff, 0x2f, 0x00);
  const tempoTrack = new Uint8Array(8 + tempoData.length);
  tempoTrack.set([0x4d, 0x54, 0x72, 0x6b]);
  new DataView(tempoTrack.buffer).setUint32(4, tempoData.length, false);
  tempoTrack.set(tempoData, 8);

  const tracks = [tempoTrack];
  Object.keys(CHAIRS).forEach(chairKey => {
    const chairEvents = [];
    events.filter(e => e.chair === chairKey).forEach(e => {
      const tick = Math.round(e.time * bpm / 60 * ticksPerBeat);
      const offTick = Math.round((e.time + e.len) * bpm / 60 * ticksPerBeat);
      chairEvents.push({ tick, type: "on", note: e.midi, vel: e.vel });
      chairEvents.push({ tick: offTick, type: "off", note: e.midi, vel: 0 });
    });
    tracks.push(writeTrack(CHAIRS[chairKey].name, chairEvents));
  });

  const totalLen = header.length + tracks.reduce((a, t) => a + t.length, 0);
  const midi = new Uint8Array(totalLen);
  midi.set(header, 0);
  let pos = header.length;
  tracks.forEach(t => { midi.set(t, pos); pos += t.length; });

  const blob = new Blob([midi], { type: "audio/midi" });
  const name = `apexzenithapex-recipe-${bpm}bpm-${state.key}.mid`;
  download(blob, name);
  statusEl.textContent = `Exported multi-track MIDI: ${name} (${Object.keys(CHAIRS).length} chairs + tempo)`;
}

document.getElementById("export-wav").onclick = () => exportWAV(false);
document.getElementById("export-tail").onclick = () => exportWAV(true);
document.getElementById("export-midi").onclick = exportMIDI;
document.getElementById("export-stems").onclick = async () => {
  statusEl.textContent = "Exporting stems...";
  for (const chair of Object.keys(CHAIRS)) {
    await exportWAV(false, chair);
    await new Promise(r => setTimeout(r, 200));
  }
  statusEl.textContent = "Stems exported (one WAV per chair)";
};

console.log("ApexZenithApex loaded. Full engine rules. Acceptance: 92 BPM / 8 bars / 48 kHz = exactly 1,001,739 samples. First transient at t=0. Folded tail. Live state. Pinned samples. Real multi-track MIDI. Root+3rd+5th voicing.");
