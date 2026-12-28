// Writes src/settings/licenses.json: what Bloom Plus is made with, for Settings → About.
// Run it after changing a dependency, on a PC that has built Bloom: the licenses are read
// from node_modules and from Cargo's copy of each crate. tests/licenses.test.ts checks it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

const npm = new Map();
const addPackage = (name) => {
	if (npm.has(name)) return;
	const path = join(root, "node_modules", name, "package.json");
	// Optional ones, and types, may not be there.
	if (!existsSync(path)) return;
	const { version, license, dependencies } = json(path);
	npm.set(name, [name, version, license ?? ""]);
	Object.keys(dependencies ?? {}).forEach(addPackage);
};
Object.keys(json(join(root, "package.json")).dependencies).forEach(addPackage);

const registry = join(process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "registry", "src");
const sources = readdirSync(registry).map((index) => join(registry, index));
const lock = readFileSync(join(root, "src-tauri", "Cargo.lock"), "utf8");
const crates = [];
for (const [, name, version] of lock.matchAll(
	/^name = "(.+)"\r?\nversion = "(.+)"\r?\nsource = "registry/gm
)) {
	const manifest = sources
		.map((source) => join(source, `${name}-${version}`, "Cargo.toml"))
		.find(existsSync);
	if (!manifest) continue;
	const license = /^license = "(.+)"/m.exec(readFileSync(manifest, "utf8"))?.[1];
	crates.push([name, version, license?.replace(/\s*\/\s*|\s+OR\s+/g, " OR ") ?? ""]);
}

const byName = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
const lines = (list) =>
	list
		.sort(byName)
		.map((item) => `\t\t${JSON.stringify(item)}`)
		.join(",\n");
writeFileSync(
	join(root, "src", "settings", "licenses.json"),
	`{\n\t"npm": [\n${lines([...npm.values()])}\n\t],\n\t"crates": [\n${lines(crates)}\n\t]\n}\n`
);
console.log(`${npm.size} packages and ${crates.length} crates`);
