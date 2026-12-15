export const BROWSER_AI = Object.freeze({
    runtime: 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js',
    model: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    compatibleModel: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC',
    contextSize: 4096,
    maxTokens: 180,
    loadTimeout: 600000,
    decisionTimeout: 90000
});

export class BrowserResidentAI {
    constructor(progress) {
        this.progress = progress;
        this.worker = null;
        this.pending = new Map();
        this.sequence = 0;
        this.model = '';
    }

    async start() {
        if (!isSecureContext || !navigator.gpu) throw new Error('Browser AI needs HTTPS and a browser with WebGPU.');
        else {
            this.worker = new Worker(new URL('./town-ai-worker.js?v=20261212-4', import.meta.url), { type: 'module' });
            this.worker.addEventListener('message', event => this.receive(event.data));
            this.worker.addEventListener('error', event => this.stop(new Error('Browser AI worker failed: ' + event.message)));
            const result = await this.send('load', null, BROWSER_AI.loadTimeout);
            this.model = result.model;
            return this.model;
        }
    }

    receive(message) {
        if (message.type === 'progress') this.progress(message.text);
        else {
            const request = this.pending.get(message.id);
            if (!request) return;
            else {
                clearTimeout(request.timer);
                this.pending.delete(message.id);
                if (message.error) request.reject(new Error(message.error));
                else request.resolve(message.result);
            }
        }
    }

    send(type, snapshot, timeout) {
        if (!this.worker) return Promise.reject(new Error('Browser AI is not running.'));
        else return new Promise((resolve, reject) => {
            const id = ++this.sequence;
            const timer = setTimeout(() => this.stop(new Error('Browser AI ' + type + ' exceeded ' + timeout / 1000 + ' seconds.')), timeout);
            this.pending.set(id, { resolve, reject, timer });
            this.worker.postMessage({ id, type, snapshot });
        });
    }

    decide(snapshot, signal) {
        const abort = () => this.stop(new Error('Browser AI request was cancelled.'));
        if (signal.aborted) return Promise.reject(new Error('Browser AI request was cancelled.'));
        else {
            signal.addEventListener('abort', abort, { once: true });
            return this.send('decide', snapshot, BROWSER_AI.decisionTimeout).finally(() => signal.removeEventListener('abort', abort));
        }
    }

    stop(error = new Error('Browser AI stopped.')) {
        this.worker?.terminate();
        this.worker = null;
        this.model = '';
        for (const request of this.pending.values()) {
            clearTimeout(request.timer);
            request.reject(error);
        }
        this.pending.clear();
    }
}

