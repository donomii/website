import { BrowserResidentAI } from './town-browser-ai.js?v=20261212-4';

export class TownAIBackend {
    constructor(status) {
        this.status = status;
        this.browser = null;
        this.controller = new AbortController();
        this.model = '';
        this.label = '';
        this.stopped = false;
    }

    async local() {
        const response = await fetch('/api/health', { signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(7000)]) });
        if (!response.ok) throw new Error('Local AI service returned HTTP ' + response.status + '.');
        else {
            const health = await response.json();
            if (!health.available || typeof health.model !== 'string') throw new Error(health.error || 'Local model unavailable.');
            else { this.model = health.model; this.label = 'Local AI'; }
        }
    }

    async start(mode) {
        if (mode === 'local') await this.local();
        else {
            if (mode === 'auto' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
                try { await this.local(); }
                catch (error) {
                    if (this.stopped) throw error;
                    else this.status('Local service unavailable; loading browser AI. Movement continues.');
                }
            } else this.status('Loading browser AI. Movement continues.');
            if (!this.model) {
                this.browser = new BrowserResidentAI(text => this.status('Browser AI: ' + text));
                this.model = await this.browser.start();
                this.label = 'Browser AI';
            } else return;
        }
    }

    async decide(snapshot, signal) {
        if (this.browser) return this.browser.decide(snapshot, signal);
        else {
            const response = await fetch('/api/decision', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(snapshot), signal: AbortSignal.any([signal, this.controller.signal, AbortSignal.timeout(65000)])
            });
            const decision = await response.json();
            if (!response.ok) throw new Error(decision.error || 'Local AI returned HTTP ' + response.status);
            else return decision;
        }
    }

    stop() {
        this.stopped = true;
        this.controller.abort();
        this.browser?.stop();
    }
}

