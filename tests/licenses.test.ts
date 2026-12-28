import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import packageJson from "../package.json";
import licenses from "../src/settings/licenses.json";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Privacy & licenses lists what Bloom is made with (bun scripts/licenses.mjs)", () => {
	const npm = licenses.npm.map(([name]) => name);
	expect(npm).toEqual(expect.arrayContaining(Object.keys(packageJson.dependencies)));

	const locked = [
		...read("src-tauri/Cargo.lock").matchAll(
			/^name = "(.+)"\r?\nversion = "(.+)"\r?\nsource = "registry/gm
		)
	].map(([, name, version]) => `${name} ${version}`);
	expect(licenses.crates.map(([name, version]) => `${name} ${version}`).sort()).toEqual(
		locked.sort()
	);
});
