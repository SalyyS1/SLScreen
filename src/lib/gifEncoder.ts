// Pure TypeScript GIF89a animated loop encoder (6x6x6 web-safe + 40 grayscale palette + LZW).

class ByteStream {
	private chunks: number[] = [];

	writeByte(b: number): void {
		this.chunks.push(b & 0xff);
	}

	writeU16(v: number): void {
		this.chunks.push(v & 0xff, (v >> 8) & 0xff);
	}

	writeAscii(text: string): void {
		for (let i = 0; i < text.length; i++) {
			this.chunks.push(text.charCodeAt(i) & 0xff);
		}
	}

	toUint8Array(): Uint8Array {
		return new Uint8Array(this.chunks);
	}
}

function buildFixedPalette(): Uint8Array {
	const pal = new Uint8Array(256 * 3);
	let idx = 0;
	for (let r = 0; r < 6; r++) {
		for (let g = 0; g < 6; g++) {
			for (let b = 0; b < 6; b++) {
				pal[idx++] = Math.round((r * 255) / 5);
				pal[idx++] = Math.round((g * 255) / 5);
				pal[idx++] = Math.round((b * 255) / 5);
			}
		}
	}
	for (let i = 0; i < 40; i++) {
		const v = Math.round((i * 255) / 39);
		pal[idx++] = v;
		pal[idx++] = v;
		pal[idx++] = v;
	}
	return pal;
}

function quantizeRgbaToIndices(rgba: Uint8ClampedArray): Uint8Array {
	const count = rgba.length >> 2;
	const out = new Uint8Array(count);
	for (let i = 0; i < count; i++) {
		const o = i << 2;
		const r = rgba[o];
		const g = rgba[o + 1];
		const b = rgba[o + 2];
		if (Math.abs(r - g) < 8 && Math.abs(g - b) < 8) {
			out[i] = 216 + Math.min(39, Math.round((r * 39) / 255));
		} else {
			const ri = Math.round((r * 5) / 255);
			const gi = Math.round((g * 5) / 255);
			const bi = Math.round((b * 5) / 255);
			out[i] = ri * 36 + gi * 6 + bi;
		}
	}
	return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
	const clearCode = 1 << minCodeSize;
	const eoiCode = clearCode + 1;
	let nextCode = eoiCode + 1;
	let codeSize = minCodeSize + 1;
	const dict = new Map<number, number>();

	const out: number[] = [];
	let subBlock: number[] = [];
	let bitBuf = 0;
	let bitCount = 0;

	const flushSubBlock = () => {
		if (subBlock.length > 0) {
			out.push(subBlock.length, ...subBlock);
			subBlock = [];
		}
	};

	const emitCode = (code: number) => {
		bitBuf |= code << bitCount;
		bitCount += codeSize;
		while (bitCount >= 8) {
			subBlock.push(bitBuf & 0xff);
			bitBuf >>= 8;
			bitCount -= 8;
			if (subBlock.length === 255) flushSubBlock();
		}
	};

	emitCode(clearCode);
	if (indices.length > 0) {
		let prefix = indices[0];
		for (let i = 1; i < indices.length; i++) {
			const k = indices[i];
			const key = (prefix << 8) | k;
			const found = dict.get(key);
			if (found !== undefined) {
				prefix = found;
			} else {
				emitCode(prefix);
				if (nextCode < 4096) {
					dict.set(key, nextCode++);
					if (nextCode > 1 << codeSize && codeSize < 12) {
						codeSize++;
					}
				} else {
					emitCode(clearCode);
					dict.clear();
					nextCode = eoiCode + 1;
					codeSize = minCodeSize + 1;
				}
				prefix = k;
			}
		}
		emitCode(prefix);
	}
	emitCode(eoiCode);
	if (bitCount > 0) {
		subBlock.push(bitBuf & 0xff);
	}
	flushSubBlock();
	out.push(0); // block terminator
	return new Uint8Array(out);
}

export class GifLoopEncoder {
	private readonly stream = new ByteStream();
	private readonly width: number;
	private readonly height: number;
	private finished = false;

	constructor(width: number, height: number, loop = true) {
		this.width = Math.max(1, Math.round(width));
		this.height = Math.max(1, Math.round(height));

		this.stream.writeAscii("GIF89a");
		this.stream.writeU16(this.width);
		this.stream.writeU16(this.height);
		// Global Color Table flag (1), color res (7), sort (0), size of GCT (7 => 256 colors)
		this.stream.writeByte(0xf7);
		this.stream.writeByte(0);
		this.stream.writeByte(0);

		const pal = buildFixedPalette();
		for (let i = 0; i < pal.length; i++) {
			this.stream.writeByte(pal[i]);
		}

		if (loop) {
			this.stream.writeByte(0x21);
			this.stream.writeByte(0xff);
			this.stream.writeByte(0x0b);
			this.stream.writeAscii("NETSCAPE2.0");
			this.stream.writeByte(0x03);
			this.stream.writeByte(0x01);
			this.stream.writeU16(0); // infinite loop
			this.stream.writeByte(0x00);
		}
	}

	addFrame(rgba: Uint8ClampedArray, delayMs: number): void {
		if (this.finished) return;
		const delayCs = Math.max(2, Math.round(delayMs / 10));
		this.stream.writeByte(0x21);
		this.stream.writeByte(0xf9);
		this.stream.writeByte(0x04);
		this.stream.writeByte(0x04); // dispose none
		this.stream.writeU16(delayCs);
		this.stream.writeByte(0x00);
		this.stream.writeByte(0x00);

		this.stream.writeByte(0x2c);
		this.stream.writeU16(0);
		this.stream.writeU16(0);
		this.stream.writeU16(this.width);
		this.stream.writeU16(this.height);
		this.stream.writeByte(0x00);

		const minCodeSize = 8;
		this.stream.writeByte(minCodeSize);
		const indices = quantizeRgbaToIndices(rgba);
		const lzw = lzwEncode(indices, minCodeSize);
		for (let i = 0; i < lzw.length; i++) {
			this.stream.writeByte(lzw[i]);
		}
	}

	finish(): Uint8Array {
		if (!this.finished) {
			this.stream.writeByte(0x3b);
			this.finished = true;
		}
		return this.stream.toUint8Array();
	}
}
