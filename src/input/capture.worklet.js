// Hands the raw input to the main thread in blocks of 1024 frames per channel, untouched.
const BLOCK = 1024;

class InputCaptureProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.left = new Float32Array(BLOCK);
        this.right = new Float32Array(BLOCK);
        this.fill = 0;
        this.channels = 0;
        this.alive = true;
        this.port.onmessage = ({ data }) => { if (data === 'stop') this.alive = false; };
    }

    process(inputs) {
        if (!this.alive) return false;
        const input = inputs[0];
        if (!input || !input.length) return true;
        const l = input[0], r = input[1] ?? input[0];
        this.channels = input.length;
        for (let i = 0; i < l.length; i++) {
            this.left[this.fill] = l[i];
            this.right[this.fill] = r[i];
            if (++this.fill === BLOCK) {
                this.port.postMessage({ left: this.left, right: this.right, channels: this.channels, frame: currentFrame + i + 1 }, [this.left.buffer, this.right.buffer]);
                this.left = new Float32Array(BLOCK);
                this.right = new Float32Array(BLOCK);
                this.fill = 0;
            }
        }
        return true;
    }
}

registerProcessor('input-capture', InputCaptureProcessor);
