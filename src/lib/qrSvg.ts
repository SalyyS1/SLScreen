// Pure-TypeScript ISO/IEC 18004 QR Code (Versions 1..6, Byte mode, ECC Level L) SVG encoder.

interface VersionSpec {
	version: number;
	size: number;
	dataCodewords: number;
	ecCodewords: number;
	alignPos: number[];
}

const VERSION_SPECS: readonly VersionSpec[] = [
	{ version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, alignPos: [] },
	{ version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, alignPos: [6, 18] },
	{ version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, alignPos: [6, 22] },
	{ version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, alignPos: [6, 26] },
	{ version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, alignPos: [6, 30] },
	{ version: 6, size: 41, dataCodewords: 136, ecCodewords: 18, alignPos: [6, 34] },
];

// Version 6 Level-L uses 2 RS blocks of 68 data + 18 EC codewords; Versions 1..5 use 1 block.
const BLOCK_COUNTS: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 2 };

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
	let x = 1;
	for (let i = 0; i < 255; i++) {
		GF_EXP[i] = x;
		GF_LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) {
		GF_EXP[i] = GF_EXP[i - 255];
	}
})();

function gfMul(a: number, b: number): number {
	if (a === 0 || b === 0) return 0;
	return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
	let poly = new Uint8Array([1]);
	for (let i = 0; i < degree; i++) {
		const next = new Uint8Array(poly.length + 1);
		const factor = GF_EXP[i];
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j];
			next[j + 1] ^= gfMul(poly[j], factor);
		}
		poly = next;
	}
	return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
	const gen = rsGeneratorPoly(ecCount);
	const rem = new Uint8Array(ecCount);
	for (let i = 0; i < data.length; i++) {
		const factor = data[i] ^ rem[0];
		rem.copyWithin(0, 1);
		rem[ecCount - 1] = 0;
		for (let j = 0; j < ecCount; j++) {
			rem[j] ^= gfMul(gen[j + 1], factor);
		}
	}
	return rem;
}

function pickVersion(byteLen: number): VersionSpec {
	for (const spec of VERSION_SPECS) {
		// 4 bits mode + 8 bits length + 8*byteLen + 4 bits terminator
		const maxBytes = spec.dataCodewords - 2;
		if (byteLen <= maxBytes) return spec;
	}
	return VERSION_SPECS[VERSION_SPECS.length - 1];
}

function encodeCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
	const maxPayload = spec.dataCodewords - 2;
	const payload = bytes.length > maxPayload ? bytes.subarray(0, maxPayload) : bytes;

	const bits: number[] = [];
	const pushBits = (val: number, count: number) => {
		for (let i = count - 1; i >= 0; i--) {
			bits.push((val >> i) & 1);
		}
	};

	pushBits(0b0100, 4); // Byte mode
	pushBits(payload.length, 8);
	for (let i = 0; i < payload.length; i++) {
		pushBits(payload[i], 8);
	}

	const totalDataBits = spec.dataCodewords * 8;
	const termBits = Math.min(4, totalDataBits - bits.length);
	pushBits(0, termBits);
	while (bits.length % 8 !== 0) bits.push(0);

	const dataBytes = new Uint8Array(spec.dataCodewords);
	let byteIdx = 0;
	for (let i = 0; i < bits.length; i += 8) {
		let v = 0;
		for (let b = 0; b < 8; b++) v = (v << 1) | bits[i + b];
		dataBytes[byteIdx++] = v;
	}
	const pads = [0xec, 0x11];
	let padIdx = 0;
	while (byteIdx < spec.dataCodewords) {
		dataBytes[byteIdx++] = pads[padIdx++ & 1];
	}

	const blocks = BLOCK_COUNTS[spec.version];
	const blockLen = spec.dataCodewords / blocks;
	const dataBlocks: Uint8Array[] = [];
	const ecBlocks: Uint8Array[] = [];
	for (let b = 0; b < blocks; b++) {
		const slice = dataBytes.subarray(b * blockLen, (b + 1) * blockLen);
		dataBlocks.push(slice);
		ecBlocks.push(rsRemainder(slice, spec.ecCodewords));
	}

	const out = new Uint8Array(spec.dataCodewords + spec.ecCodewords * blocks);
	let outPos = 0;
	for (let i = 0; i < blockLen; i++) {
		for (let b = 0; b < blocks; b++) out[outPos++] = dataBlocks[b][i];
	}
	for (let i = 0; i < spec.ecCodewords; i++) {
		for (let b = 0; b < blocks; b++) out[outPos++] = ecBlocks[b][i];
	}
	return out;
}

function buildFormatBits(ecLevelBits: number, maskPattern: number): number {
	const data = (ecLevelBits << 3) | maskPattern;
	let rem = data << 10;
	for (let i = 4; i >= 0; i--) {
		if ((rem >> (i + 10)) & 1) {
			rem ^= 0x537 << i;
		}
	}
	return ((data << 10) | rem) ^ 0x5412;
}

export interface QrMatrixResult {
	version: number;
	size: number;
	modules: Uint8Array;
	pathD: string;
}

export function encodeQrSvgPath(text: string): QrMatrixResult {
	const utf8 = new TextEncoder().encode(text || "https://github.com/SalyyS1/SLScreen");
	const spec = pickVersion(utf8.length);
	const n = spec.size;
	const modules = new Uint8Array(n * n);
	const isFn = new Uint8Array(n * n);

	const setFn = (r: number, c: number, dark: boolean) => {
		if (r < 0 || c < 0 || r >= n || c >= n) return;
		modules[r * n + c] = dark ? 1 : 0;
		isFn[r * n + c] = 1;
	};

	const drawFinder = (top: number, left: number) => {
		for (let dr = -1; dr <= 7; dr++) {
			for (let dc = -1; dc <= 7; dc++) {
				const r = top + dr;
				const c = left + dc;
				if (r < 0 || c < 0 || r >= n || c >= n) continue;
				const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
				const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
				const outside = dr < 0 || dr > 6 || dc < 0 || dc > 6;
				setFn(r, c, !outside && (inBorder || inCore));
			}
		}
	};

	drawFinder(0, 0);
	drawFinder(0, n - 7);
	drawFinder(n - 7, 0);

	// Timing patterns
	for (let i = 8; i < n - 8; i++) {
		setFn(6, i, i % 2 === 0);
		setFn(i, 6, i % 2 === 0);
	}

	// Alignment patterns
	for (const r of spec.alignPos) {
		for (const c of spec.alignPos) {
			if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++) {
					const dist = Math.max(Math.abs(dr), Math.abs(dc));
					setFn(r + dr, c + dc, dist !== 1);
				}
			}
		}
	}

	// Reserve format info & dark module
	for (let i = 0; i <= 8; i++) {
		if (i !== 6) {
			setFn(8, i, false);
			setFn(i, 8, false);
		}
	}
	for (let i = 0; i < 8; i++) {
		setFn(8, n - 1 - i, false);
		if (i < 7) setFn(n - 1 - i, 8, false);
	}
	setFn(n - 8, 8, true);

	// Place data codewords in standard zigzag order with mask 0: (r + c) % 2 === 0
	const codewords = encodeCodewords(utf8, spec);
	let bitIdx = 0;
	const totalBits = codewords.length * 8;
	let upward = true;
	for (let col = n - 1; col >= 1; col -= 2) {
		if (col === 6) col = 5;
		for (let step = 0; step < n; step++) {
			const row = upward ? n - 1 - step : step;
			for (let dx = 0; dx < 2; dx++) {
				const c = col - dx;
				if (isFn[row * n + c]) continue;
				let bit = 0;
				if (bitIdx < totalBits) {
					bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
					bitIdx++;
				}
				const masked = (row + c) % 2 === 0 ? bit ^ 1 : bit;
				modules[row * n + c] = masked;
			}
		}
		upward = !upward;
	}

	// Write format bits for ECC Level L (01) and Mask 0 (000)
	const fmt = buildFormatBits(0b01, 0);
	const fmtCoordsA: Array<[number, number]> = [
		[8, 0],
		[8, 1],
		[8, 2],
		[8, 3],
		[8, 4],
		[8, 5],
		[8, 7],
		[8, 8],
		[7, 8],
		[5, 8],
		[4, 8],
		[3, 8],
		[2, 8],
		[1, 8],
		[0, 8],
	];
	const fmtCoordsB: Array<[number, number]> = [
		[n - 1, 8],
		[n - 2, 8],
		[n - 3, 8],
		[n - 4, 8],
		[n - 5, 8],
		[n - 6, 8],
		[n - 7, 8],
		[8, n - 8],
		[8, n - 7],
		[8, n - 6],
		[8, n - 5],
		[8, n - 4],
		[8, n - 3],
		[8, n - 2],
		[8, n - 1],
	];
	for (let i = 0; i < 15; i++) {
		const dark = ((fmt >> i) & 1) === 1;
		const [r1, c1] = fmtCoordsA[i];
		const [r2, c2] = fmtCoordsB[i];
		modules[r1 * n + c1] = dark ? 1 : 0;
		modules[r2 * n + c2] = dark ? 1 : 0;
	}

	const quiet = 2;
	const parts: string[] = [];
	for (let r = 0; r < n; r++) {
		for (let c = 0; c < n; c++) {
			if (modules[r * n + c]) {
				parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
			}
		}
	}

	return {
		version: spec.version,
		size: n + quiet * 2,
		modules,
		pathD: parts.join(""),
	};
}
