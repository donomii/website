import { BROWSER_AI } from './town-browser-ai.js?v=20261212-4';
import { decisionPrompt, diaryPrompt, readDecision } from './town-ai-decision.js?v=20261212-4';

let engine = null;
let model = '';
let busy = false;

async function load() {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter is available for browser AI.');
    else {
        model = adapter.features.has('shader-f16') ? BROWSER_AI.model : BROWSER_AI.compatibleModel;
        self.postMessage({ type: 'progress', text: 'Loading browser AI. The first visit downloads model files; later visits reuse the browser cache.' });
        const { CreateMLCEngine } = await import(BROWSER_AI.runtime);
        engine = await CreateMLCEngine(model, {
            initProgressCallback: report => self.postMessage({ type: 'progress', text: report.text }),
            logLevel: 'WARN'
        }, { context_window_size: BROWSER_AI.contextSize });
        return { model };
    }
}

async function decide(snapshot) {
    if (!engine) throw new Error('Browser model has not loaded.');
    else {
        const prompt = decisionPrompt(snapshot);
        const response = await engine.chat.completions.create({
            messages: prompt.messages, temperature: 0.65, max_tokens: 60,
            response_format: { type: 'json_object', schema: JSON.stringify(prompt.schema) }
        });
        const answer = response.choices?.[0];
        if (!answer || answer.finish_reason !== 'stop') throw new Error('Browser model did not finish its decision.');
        else {
            const diary = diaryPrompt(snapshot, answer.message.content, prompt.encoded);
            const reply = await engine.chat.completions.create({
                messages: diary.messages, temperature: 0.65, max_tokens: BROWSER_AI.maxTokens,
                response_format: { type: 'json_object', schema: JSON.stringify(diary.schema) }
            });
            const entry = reply.choices?.[0];
            if (!entry || entry.finish_reason !== 'stop') throw new Error('Browser model did not finish its diary.');
            else {
                const value = JSON.parse(entry.message.content);
                if (!value || Object.keys(value).join(',') !== 'diary') throw new Error('Browser model returned unexpected diary fields.');
                else return readDecision(JSON.stringify({ choice: diary.choice, diary: value.diary }), prompt.encoded, model);
            }
        }
    }
}

self.addEventListener('message', async event => {
    const { id, type, snapshot } = event.data;
    if (busy) self.postMessage({ id, error: 'Browser AI is already handling a request.' });
    else {
        busy = true;
        try {
            if (type === 'load') self.postMessage({ id, result: await load() });
            else if (type === 'decide') self.postMessage({ id, result: await decide(snapshot) });
            else throw new Error('Unknown browser AI request: ' + type);
        } catch (error) {
            self.postMessage({ id, error: error.message });
        } finally {
            busy = false;
        }
    }
});

