import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const ps1Path = path.join(root, "src-tauri", "windows", "uninstall-legacy.ps1");
const nshPath = path.join(root, "src-tauri", "windows", "hooks.nsh");

const ps1 = fs.readFileSync(ps1Path, "utf8").replace(/\r\n/g, "\n").trim();
const encoded = Buffer.from(ps1, "utf16le").toString("base64");

if (!/^[A-Za-z0-9+/=]+$/.test(encoded)) {
	throw new Error("Encoded PowerShell payload contains non-Base64 characters");
}
if (encoded.length >= 7000) {
	throw new Error(`Encoded PowerShell payload is too long (${encoded.length} chars >= 7000)`);
}

const content = [
	"; Generated from src-tauri/windows/uninstall-legacy.ps1 via scripts/generate-nsis-hooks.mjs",
	"!macro NSIS_HOOK_PREINSTALL",
	'  DetailPrint "Removing legacy OpenScreen or previous SLScreen installation..."',
	"  Push $0",
	`  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ${encoded}'`,
	"  Pop $0",
	"  Pop $0",
	"!macroend",
	"",
].join("\n");

if (process.argv.includes("--check")) {
	const actual = fs.existsSync(nshPath)
		? fs.readFileSync(nshPath, "utf8").replace(/\r\n/g, "\n")
		: "";
	if (actual !== content) {
		throw new Error(
			"src-tauri/windows/hooks.nsh is out of date; run node scripts/generate-nsis-hooks.mjs",
		);
	}
	console.log(`NSIS hook check OK (${encoded.length} base64 chars, ${ps1.length} ps1 chars).`);
} else {
	fs.writeFileSync(nshPath, content, "utf8");
	console.log(
		`Wrote ${path.relative(root, nshPath)} (${encoded.length} base64 chars, ${ps1.length} ps1 chars).`,
	);
}
