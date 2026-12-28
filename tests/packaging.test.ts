import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(import.meta.dir, "..", path), "utf8");
const yaml = (path: string) => (Bun as any).YAML.parse(read(path));

const ID = "Albeiro999.BloomPlus";
const REPO = "https://github.com/Albeiro999/bloom-es";
const workflow = yaml(".github/workflows/build-es.yml");
const text = read(".github/workflows/build-es.yml");
const manifest = (suffix: string) => yaml(`packaging/winget/${ID}${suffix}.yaml`);
const asset = (version: string, end: string) => `Bloom-Plus_${version}_${end}`;
const url = (version: string, end: string) => `${REPO}/releases/download/v${version}/${asset(version, end)}`;

describe("distribution", () => {
	const version: string = manifest("").PackageVersion;

	test("the four winget manifests share identifier and version", () => {
		for (const suffix of ["", ".installer", ".locale.en-US", ".locale.es-ES"]) {
			expect(manifest(suffix).PackageIdentifier).toBe(ID);
			expect(manifest(suffix).PackageVersion).toBe(version);
		}
	});

	test("winget points at the assets the workflow builds", () => {
		for (const { Architecture, InstallerUrl } of manifest(".installer").Installers) {
			expect(InstallerUrl).toBe(url(version, `${Architecture}-setup.exe`));
		}
		for (const end of ["x64-setup.exe", "arm64-setup.exe", "x64-portable.zip"]) expect(text).toContain(`_${end}`);
		const step = workflow.jobs.winget.steps[0].with;
		expect(step.identifier).toBe(ID);
		expect(new RegExp(step["installers-regex"]).test(asset(version, "x64-setup.exe"))).toBe(true);
		expect(new RegExp(step["installers-regex"]).test(asset(version, "x64-portable.zip"))).toBe(false);
	});

	test("scoop downloads the portable zip and its hash from the release", () => {
		const scoop = JSON.parse(read("packaging/scoop/bloom-plus.json"));
		expect(scoop.version).toBe(version);
		expect(scoop.architecture["64bit"].url).toBe(url(version, "x64-portable.zip"));
		expect(scoop.autoupdate.architecture["64bit"].url).toBe(url("$version", "x64-portable.zip"));
		expect(scoop.autoupdate.hash.url).toBe(`${REPO}/releases/download/v$version/SHA256SUMS.txt`);
		expect(text).toContain("SHA256SUMS.txt");
		expect(scoop.persist).toBe("data");
	});

	test("everything new in the workflow stays on plus", () => {
		for (const name of ["arm64", "smoke-test", "publicar", "winget", "web"]) {
			expect(workflow.jobs[name].if).toContain("refs/heads/plus");
		}
	});
});
