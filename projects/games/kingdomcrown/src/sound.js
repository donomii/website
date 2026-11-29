export function createSoundController(button) {
    return new SoundController(button);
}

class SoundController {
    constructor(button) {
        this.button = button;
        this.enabled = true;
        this.context = null;
        this.master = null;
        this.ambience = null;
        this.ambienceLevel = 0;
        this.supported = window.AudioContext !== undefined || window.webkitAudioContext !== undefined;
        this.updateButton();
    }

    ensure() {
        if (!this.supported) {
            this.enabled = false;
            this.updateButton();
        } else {
            if (this.context === null) {
                this.createContext();
            } else {
                this.resumeContext();
            }
            this.applyVolume();
        }
    }

    createContext() {
        const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.context.destination);
        this.ambience = this.context.createGain();
        this.ambience.gain.value = 0;
        this.ambience.connect(this.master);
        this.startAmbience();
    }

    startAmbience() {
        const context = this.context;
        const wash = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
        const samples = wash.getChannelData(0);
        for (let index = 0; index < samples.length; index += 1) {
            samples[index] = (Math.random() * 2 - 1) * Math.sin(index / samples.length * Math.PI);
        }
        const water = context.createBufferSource();
        water.buffer = wash;
        water.loop = true;
        const filter = context.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 480;
        water.connect(filter);
        filter.connect(this.ambience);
        water.start();
        for (const frequency of [49, 73.4]) {
            const drone = context.createOscillator();
            const gain = context.createGain();
            drone.type = "sine";
            drone.frequency.value = frequency;
            gain.gain.value = 0.16;
            drone.connect(gain);
            gain.connect(this.ambience);
            drone.start();
        }
    }

    setAmbience(active, danger) {
        const level = active ? danger ? 0.24 : 0.115 : 0;
        if (this.ambience === null || level === this.ambienceLevel) {
            return;
        } else {
            this.ambienceLevel = level;
            this.ambience.gain.setTargetAtTime(level, this.context.currentTime, 0.75);
        }
    }

    resumeContext() {
        if (this.context.state === "suspended") {
            this.context.resume();
        } else {
            this.applyVolume();
        }
    }

    toggle() {
        this.enabled = !this.enabled;
        if (this.enabled) {
            this.ensure();
        } else {
            this.applyVolume();
        }
        this.updateButton();
    }

    applyVolume() {
        if (this.master === null || this.context === null) {
            return;
        } else {
            const target = this.enabled ? 0.2 : 0;
            this.master.gain.cancelScheduledValues(this.context.currentTime);
            this.master.gain.setTargetAtTime(target, this.context.currentTime, 0.06);
        }
    }

    updateButton() {
        if (this.supported) {
            this.button.textContent = this.enabled ? "Sound on" : "Sound off";
            this.button.title = this.enabled ? "Turn generated ambient and feedback sounds off." : "Turn generated ambient and feedback sounds on.";
        } else {
            this.button.textContent = "Sound unavailable";
            this.button.title = "This browser does not provide the audio system used by the game.";
            this.button.disabled = true;
        }
    }

    consumeEvents(events) {
        if (this.enabled && this.context !== null) {
            for (const event of events) {
                this.soundEvent(event);
            }
        } else {
            return;
        }
    }

    soundEvent(event) {
        switch (event.type) {
            case "hoofbeat":
                this.tone(92, 0.1, "triangle", 0.035, 39);
                break;
            case "collect":
                this.tone(410 + event.value * 35, 0.13, "sine", 0.18);
                break;
            case "coin-spent":
                this.tone(620, 0.09, "triangle", 0.065, 430);
                break;
            case "awaken":
                this.tone(72 + event.level * 18, 0.7, "triangle", 0.23, 180);
                break;
            case "mark-acolyte":
            case "job-filled":
                this.tone(event.type === "mark-acolyte" ? 132 : 196, 0.34, "triangle", 0.14, 264);
                break;
            case "structure-rise":
                this.tone(74 + event.level * 22, 0.62, "sawtooth", 0.18, 146 + event.level * 18);
                break;
            case "pasture-yield":
            case "charnel-harvest":
            case "corpse-dissolve":
                this.tone(event.type === "charnel-harvest" ? 118 : 248, 0.22, "sine", 0.12, 352);
                break;
            case "spire-shot":
                this.tone(370, 0.18, "triangle", 0.07, 110);
                break;
            case "human-fall":
                this.tone(155, 0.16, "triangle", 0.08, 73);
                break;
            case "site-collapse":
            case "structure-collapse":
            case "acolyte-fall":
            case "dissolve":
                this.tone(65, 0.75, "sawtooth", 0.24, 28);
                break;
            case "wave-warning":
            case "wave":
                this.tone(event.type === "wave" ? 73.4 : 98, 1.1, "triangle", 0.13, 58);
                this.tone(147, 0.8, "sine", 0.09, 132, 0.19);
                break;
            case "wave-cleared":
                this.tone(196, 0.65, "sine", 0.085);
                this.tone(293.7, 0.85, "sine", 0.055, 293.7, 0.16);
                break;
            case "finale":
                this.tone(55, 1.65, "triangle", 0.24, 39);
                this.tone(82.4, 0.95, "sine", 0.16, 62, 0.3);
                this.tone(110, 1.4, "sine", 0.13, 94, 0.58);
                break;
            case "siege-reserve":
                this.tone(62, 0.7, "triangle", 0.23, 33);
                this.tone(62, 1, "triangle", 0.2, 35, 0.27);
                break;
            case "victory":
                this.tone(130.8, 1.9, "sine", 0.15);
                this.tone(196, 1.8, "sine", 0.13, 196, 0.13);
                this.tone(261.6, 2.0, "triangle", 0.1, 261.6, 0.29);
                break;
            case "defeat":
                this.tone(92, 1.4, "triangle", 0.24, 35);
                break;
            default:
                return;
        }
    }

    tone(frequency, duration, type, volume, endingFrequency = frequency, delay = 0) {
        const context = this.context;
        if (context === null || this.master === null) {
            return;
        } else {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            const start = context.currentTime + delay;
            oscillator.type = type;
            oscillator.frequency.setValueAtTime(frequency, start);
            oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endingFrequency), start + duration);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
            oscillator.connect(gain);
            gain.connect(this.master);
            oscillator.start(start);
            oscillator.stop(start + duration + 0.03);
        }
    }
}
