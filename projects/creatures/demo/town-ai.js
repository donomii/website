import { decide, journal, snapshot } from './town-state.js?v=20261212-4';
import { TownAIBackend } from './town-ai-backend.js?v=20261212-4';

export class ResidentAI {
    constructor(town, status) {
        this.town = town;
        this.status = status;
        this.busy = false;
        this.nextRequest = 0;
        this.cursor = 0;
        this.turn = 0;
        this.controller = null;
        this.model = '';
        this.mode = 'auto';
        this.ready = false;
        this.loading = false;
        this.stopped = false;
        this.generation = 0;
        this.backend = null;
        this.nextCheck = 0;
    }

    async check(mode = this.mode) {
        if (!['auto', 'local', 'browser', 'off'].includes(mode)) {
            this.status('Unknown AI setting. Choose Automatic, Browser AI, Local launcher or Needs only.');
            return;
        } else {
            this.mode = mode;
            this.controller?.abort();
            this.backend?.stop();
            this.generation++;
            this.busy = false;
            this.ready = false;
            this.loading = mode !== 'off';
            this.stopped = mode === 'off';
            this.model = '';
            if (this.stopped) {
                this.status('Needs-driven behavior only. Choose Automatic or Browser AI to generate resident decisions and diary entries.');
                return;
            } else {
                const generation = this.generation;
                const backend = new TownAIBackend(message => { if (generation === this.generation) this.status(message); else return; });
                this.backend = backend;
                try {
                    await backend.start(mode);
                    if (generation !== this.generation) backend.stop();
                    else {
                        this.model = backend.model;
                        this.ready = true;
                        this.nextRequest = 0;
                        this.status(backend.label + ': ' + this.model + '. Residents take turns deciding; needs-driven behavior continues between decisions.');
                    }
                } catch (error) {
                    if (generation !== this.generation) return;
                    else {
                        backend.stop();
                        this.nextCheck = performance.now() / 1000 + 60;
                        this.status('AI unavailable: ' + error.message + ' Needs-driven behavior continues. Retrying in one minute; choose an AI setting to retry now.');
                    }
                } finally {
                    if (generation === this.generation) this.loading = false;
                    else backend.stop();
                }
            }
        }
    }

    update(now, selectedId, activeIds) {
        if (this.stopped || this.loading || this.busy || now < this.nextRequest) return;
        else if (!this.ready) {
            if (now >= this.nextCheck) this.check();
            else return;
        } else {
            const residents = this.town.residents.filter(r => activeIds.has(r.id) && !(r.playerPlan && (r.path.length > 0 || r.remaining > 0)));
            if (residents.length === 0) return;
            else {
                const selected = residents.find(r => r.id === selectedId && this.town.time - r.lastAI > 35);
                const resident = selected && this.turn % 2 === 0 ? selected : residents[this.cursor++ % residents.length];
                this.turn++;
                if (this.town.time - resident.lastAI < 35) this.nextRequest = now + 0.5;
                else this.request(resident, now);
            }
        }
    }

    async request(resident, now) {
        if (!this.ready || this.stopped || this.busy) return;
        else {
            this.busy = true;
            const generation = this.generation, backend = this.backend;
            const playerRevision = resident.playerRevision ?? 0;
            const controller = new AbortController();
            this.controller = controller;
            this.status(resident.name + ' is considering their day. Movement continues while ' + backend.label.toLowerCase() + ' responds.');
            try {
                const decision = await backend.decide(snapshot(this.town, resident), controller.signal);
                if (generation !== this.generation) return;
                else if ((resident.playerRevision ?? 0) !== playerRevision) this.status(resident.name + " is following the player's newer suggestion; the earlier AI plan was discarded.");
                else {
                    decide(this.town, resident, decision);
                    this.status(backend.label + ': ' + decision.model + '. ' + resident.name + ' chose to ' + decision.action + '; click them to read their journal.');
                }
                this.nextRequest = performance.now() / 1000 + 2;
            } catch (error) {
                if (generation !== this.generation) return;
                else {
                    journal(this.town, resident, 'error', ('AI unavailable: ' + error.message).slice(0, 500));
                    this.status('AI decision failed: ' + error.message + '. Needs-driven behavior continues; retrying in 20 seconds.');
                    this.nextRequest = performance.now() / 1000 + 20;
                    if (backend.browser && !backend.browser.worker) { this.ready = false; this.nextCheck = this.nextRequest; }
                    else this.ready = true;
                }
            } finally {
                if (generation === this.generation) { this.controller = null; this.busy = false; }
                else controller.abort();
            }
        }
    }

    stop() {
        this.stopped = true;
        this.generation++;
        this.controller?.abort();
        this.backend?.stop();
        this.ready = false;
        this.loading = false;
        this.busy = false;
        this.nextRequest = Infinity;
    }
}

