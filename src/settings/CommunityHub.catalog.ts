// What the Community gallery offers (B-85). It comes with Bloom and is reviewed in a pull
// request like any other code: nothing here is downloaded. docs/COMMUNITY_HUB.md has the rules
// to propose something, and tests/communityHub.test.ts makes them hold.
import { DEFAULT_RECIPE, twoColors, validateRecipe, type BloomLookRecipe } from "../lookEngine";
import { isProfileKey } from "../profiles";
import { settingsOfTab } from "./rowSettings";

export type HubKind = "look" | "profile" | "script";

/** Its name and what it is for are in `platform6b.hub.items.<id>`. */
export type HubItem = { id: string; author: string; license: string } & (
	| { kind: "look"; recipe: BloomLookRecipe }
	| { kind: "profile"; settings: Record<string, string> }
	/** `{{title}}` in its source is its name in the language of Bloom. */
	| { kind: "script"; filename: string; source: string }
);
export type HubOf<K extends HubKind> = Extract<HubItem, { kind: K }>;

export const HUB_KINDS: readonly HubKind[] = ["look", "profile", "script"];

const BLOOM = { author: "Bloom Plus", license: "GPL-3.0" };

const look = (id: string, recipe: Partial<BloomLookRecipe>): HubItem => ({
	...BLOOM,
	id,
	kind: "look",
	recipe: { ...DEFAULT_RECIPE, ...recipe }
});

export const HUB_ITEMS: readonly HubItem[] = [
	look("salt-dawn", {
		material: "frosted",
		geometry: "soft",
		palette: { ...twoColors("#f7e9ec", "#c2416b"), opacity: 0.86, blur: 30 },
		motion: "silk-slow"
	}),
	look("illimani-dusk", {
		material: "frosted",
		palette: { ...twoColors("#2a1a2e", "#ff9d5c"), opacity: 0.84, blur: 28 },
		flowerFinish: "duotone",
		motion: "silk-slow"
	}),
	look("night-terminal", {
		material: "solid",
		geometry: "sharp",
		palette: { ...twoColors("#070b08", "#5ee68a"), opacity: 1, blur: 0 },
		font: "custom:Cascadia Mono",
		flowerFinish: "mono-dot",
		flowerShape: "squircle",
		motion: "zero-motion"
	}),
	{
		...BLOOM,
		id: "deep-focus",
		kind: "profile",
		settings: {
			"bloom-dock-mode": "peek",
			"bloom-dock-badges": "false",
			"bloom-dock-flash-alerts": "false",
			"bloom-notch-notifications-enabled": "false",
			"bloom-notice-music": "false",
			"bloom-media-visualizer-enabled": "false",
			"bloom-notch-glow-always": "false"
		}
	},
	{
		...BLOOM,
		id: "on-stage",
		kind: "profile",
		settings: {
			"bloom-dock-mode": "peek",
			"bloom-notch-mode": "peek",
			"bloom-hide-from-capture": "true",
			"bloom-notch-notifications-enabled": "false",
			"bloom-dock-flash-alerts": "false",
			"bloom-volume-edge-enabled": "false",
			"bloom-brightness-edge-enabled": "false"
		}
	},
	{
		...BLOOM,
		id: "local-ip",
		kind: "script",
		filename: "local-ip.ps1",
		source: `# @bloom.title {{title}}
# @bloom.keywords ip address network red direccion
# @bloom.mode clipboard

# The network that has a way out, and not the ones of virtual machines.
$network = Get-NetIPConfiguration |
    Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
    Select-Object -First 1
if (-not $network) {
    [Console]::Error.WriteLine('There is no network')
    exit 1
}
$network.IPv4Address | Select-Object -First 1 -ExpandProperty IPAddress
`
	},
	{
		...BLOOM,
		id: "free-space",
		kind: "script",
		filename: "free-space.ps1",
		source: `# @bloom.title {{title}}
# @bloom.keywords disk drive storage disco almacenamiento
# @bloom.mode toast

# Only the drives inside this PC: a network one could take long to answer.
Get-CimInstance Win32_LogicalDisk -Filter 'DriveType = 3' | ForEach-Object {
    '{0} {1:N0} GB / {2:N0} GB' -f $_.DeviceID, ($_.FreeSpace / 1GB), ($_.Size / 1GB)
}
`
	},
	{
		...BLOOM,
		id: "one-line",
		kind: "script",
		filename: "one-line.ps1",
		source: `# @bloom.title {{title}}
# @bloom.keywords clipboard paste join pdf portapapeles pegar unir
# @bloom.mode clipboard

# So that accents arrive whole.
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$text = Get-Clipboard -Raw
if (-not $text) {
    [Console]::Error.WriteLine('There is no text copied')
    exit 1
}
[Console]::Out.Write(($text -replace '\\s*\\r?\\n\\s*', ' ').Trim())
`
	},
	{
		...BLOOM,
		id: "file-hash",
		kind: "script",
		filename: "file-hash.ps1",
		source: `# @bloom.title {{title}}
# @bloom.keywords hash checksum sha256 verify verificar
# @bloom.mode clipboard
# @bloom.arg1 C:\\file.zip

param([string]$Path)

# "Copy as path" puts quotes around it.
$file = Get-FileHash -LiteralPath $Path.Trim('"') -Algorithm SHA256 -ErrorAction Stop
$file.Hash.ToLower()
`
	}
];

/** What a profile of someone else may change: how Bloom looks and behaves. Not what tells who
 * is using the camera, nor what lets something in, nor what is only of one PC. */
export const HUB_PROFILE_KEYS: ReadonlySet<string> = new Set(
	["general", "appearance", "dock", "notch", "overlays"]
		.flatMap(settingsOfTab)
		.filter((key) => isProfileKey(key) && !/^bloom-(?:privacy|live|agent)-|monitor/.test(key))
);

/** Neither characters that are not seen (nor the ones that turn the text around), nor what
 * brings code from elsewhere or hides it: the person has to be able to read all it does. */
const HIDDEN = /[^\P{C}\n]/u;
const FOREIGN =
	/https?:|\b(?:iex|invoke-expression|iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod|start-bitstransfer|downloadstring|downloadfile|net\.webclient|net\.sockets|frombase64string|encodedcommand|start-process|add-type|set-executionpolicy|remove-item|reg\s+(?:add|delete)|eval|exec|subprocess|child_process)\b/i;

/** What is wrong with an item of the catalog, if anything. */
export function hubProblem(item: HubItem): string | null {
	switch (item.kind) {
		case "look": {
			const found = validateRecipe(item.recipe);
			return found.ok ? null : JSON.stringify(found.error);
		}
		case "profile":
			return Object.keys(item.settings).find((key) => !HUB_PROFILE_KEYS.has(key)) ?? null;
		case "script": {
			if (!/^[a-z0-9][a-z0-9-]{0,40}\.(?:ps1|py|js|bat)$/.test(item.filename)) return "filename";
			if (HIDDEN.test(item.source)) return "hidden characters";
			return FOREIGN.exec(item.source)?.[0] ?? null;
		}
	}
}

/** The file as it will be saved, which is also what is shown before saving it. */
export const scriptSource = ({ source }: HubOf<"script">, title: string) =>
	source.replace("{{title}}", () => title);
