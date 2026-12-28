import { withSymbols } from "../symbols";

export const tools = withSymbols("tools", [
	{
		id: "everything",
		names: ["everything"],
		exe: ["everything"],
		petals: "six",
		colors: ["#ff9a2e", "#d4540f"]
	},
	{
		id: "winrar",
		names: ["winrar"],
		exe: ["winrar"],
		petals: "clover",
		colors: ["#9d6ee8", "#5a2fb0"]
	},
	{
		id: "7zip",
		names: ["7-zip", "7zip"],
		exe: ["7zfm", "7zg"],
		petals: "clover",
		colors: ["#3f7fd0", "#17407f"]
	},
	{
		id: "peazip",
		names: ["peazip"],
		exe: ["peazip"],
		petals: "five",
		colors: ["#9ee06a", "#3f9a34"]
	},
	{
		id: "nanazip",
		names: ["nanazip"],
		exe: ["nanazip"],
		petals: "six",
		colors: ["#f7a8c9", "#d2487e"]
	},
	{
		id: "qbittorrent",
		names: ["qbittorrent"],
		exe: ["qbittorrent"],
		petals: "six",
		colors: ["#4c9be8", "#1f5fa8"]
	},
	{
		id: "utorrent",
		names: ["utorrent"],
		exe: ["utorrent"],
		petals: "seven",
		colors: ["#5fc04a", "#2a8a2a"]
	},
	{
		id: "bittorrent",
		names: ["bittorrent"],
		exe: ["bittorrent"],
		petals: "eight",
		colors: ["#a9a2f5", "#4a3fb8"]
	},
	{
		id: "transmission",
		names: ["=transmission"],
		petals: "clover",
		colors: ["#ff8a7a", "#c2281f"]
	},
	{ id: "jdownloader", names: ["jdownloader"], petals: "five", colors: ["#4aa8ee", "#1d62b8"] },
	{
		id: "idm",
		names: ["internet download manager", "=idm"],
		petals: "eight",
		colors: ["#6fd0a0", "#1f8a5c"]
	},
	{
		id: "free-download-manager",
		names: ["free download manager", "=fdm"],
		petals: "six",
		colors: ["#5ad0b8", "#1b8a7a"]
	},
	{
		id: "wallpaper-engine",
		names: ["wallpaper engine"],
		exe: ["wallpaper32", "wallpaper64"],
		petals: "daisy",
		colors: ["#4aa8ff", "#0b4fd0"]
	},
	{
		id: "lively-wallpaper",
		names: ["lively wallpaper"],
		exe: ["lively"],
		petals: "sun",
		colors: ["#5ce0b4", "#18907a"]
	},
	{
		id: "windhawk",
		names: ["windhawk"],
		exe: ["windhawk"],
		petals: "seven",
		colors: ["#4fc3e8", "#16708f"]
	},
	{
		id: "rainmeter",
		names: ["rainmeter"],
		exe: ["rainmeter"],
		petals: "six",
		colors: ["#4f7fbf", "#1d3d70"]
	},
	{
		id: "powertoys",
		names: ["powertoys", "power toys", "microsoft powertoys"],
		exe: ["powertoys"],
		petals: "clover",
		colors: ["#7aa6ff", "#3457d5"]
	},
	{
		id: "autohotkey",
		names: ["autohotkey", "=ahk"],
		exe: ["autohotkey"],
		petals: "clover",
		colors: ["#6cc23e", "#23751a"]
	},
	{
		id: "virtualbox",
		names: ["virtualbox", "oracle vm virtualbox"],
		exe: ["virtualbox", "vboxmanage"],
		petals: "six",
		colors: ["#3a9be0", "#1a5fa0"]
	},
	{
		id: "vmware",
		names: ["vmware", "vmware workstation", "vmware player"],
		exe: ["vmware", "vmplayer", "vmware-workstation"],
		petals: "clover",
		colors: ["#a7b9cc", "#4e6580"]
	},
	{
		id: "hyper-v",
		names: ["hyper-v", "hyper v", "hyperv"],
		petals: "seven",
		colors: ["#5fb4f7", "#1f5fb0"]
	},
	{
		id: "wsl",
		names: ["wsl", "windows subsystem for linux", "=ubuntu"],
		exe: ["wsl", "wslservice"],
		petals: "eight",
		colors: ["#5f78e6", "#2a3aa0"]
	},
	{
		id: "anydesk",
		names: ["anydesk"],
		exe: ["anydesk"],
		petals: "eight",
		colors: ["#ff7a55", "#e2321d"]
	},
	{
		id: "teamviewer",
		names: ["teamviewer"],
		exe: ["teamviewer"],
		petals: "seven",
		colors: ["#4fb8ff", "#0b6fc9"]
	},
	{
		id: "rustdesk",
		names: ["rustdesk"],
		exe: ["rustdesk"],
		petals: "eight",
		colors: ["#f0823a", "#c4501a"]
	},
	{
		id: "crd",
		names: ["chrome remote desktop", "escritorio remoto de chrome", "crd"],
		petals: "six",
		colors: ["#4fb0ff", "#1f5bc4"]
	},
	{
		id: "nvidia",
		names: ["nvidia app", "geforce experience", "nvidia"],
		petals: "clover",
		colors: ["#8fd81a", "#3e8a00"]
	},
	{
		id: "nvidia-control-panel",
		names: ["nvidia control panel", "panel de control de nvidia"],
		petals: "eight",
		colors: ["#a6e35a", "#4a9a14"]
	},
	{
		id: "amd-software",
		names: ["amd software", "amd radeon software", "adrenalin"],
		petals: "clover",
		colors: ["#ff5a4d", "#c4161c"]
	},
	{
		id: "intel-graphics",
		names: ["intel graphics", "intel arc", "intel graphics command center"],
		petals: "eight",
		colors: ["#3ea6ff", "#0a5fb4"]
	},
	{
		id: "msi-afterburner",
		names: ["msi afterburner", "afterburner"],
		exe: ["msiafterburner"],
		petals: "five",
		colors: ["#ff9a3c", "#cc4a10"]
	},
	{
		id: "hwinfo",
		names: ["hwinfo", "hwinfo64"],
		exe: ["hwinfo", "hwinfo64"],
		petals: "seven",
		colors: ["#9ecbee", "#3f6f96"]
	},
	{
		id: "cpu-z",
		names: ["cpu-z", "cpuz"],
		exe: ["cpuz"],
		petals: "six",
		colors: ["#5aa9e6", "#2a6aa8"]
	},
	{
		id: "gpu-z",
		names: ["gpu-z", "gpuz"],
		exe: ["gpuz"],
		petals: "clover",
		colors: ["#ffd060", "#d88e00"],
		ink: "#4a3500"
	},
	{
		id: "hwmonitor",
		names: ["hwmonitor", "hw monitor"],
		exe: ["hwmonitor"],
		petals: "seven",
		colors: ["#58c9b5", "#1f7a6a"]
	},
	{
		id: "crystaldiskinfo",
		names: ["crystaldiskinfo", "crystal disk info"],
		exe: ["diskinfo64", "crystaldiskinfo"],
		petals: "eight",
		colors: ["#66d3e0", "#1c7f8c"]
	},
	{
		id: "crystaldiskmark",
		names: ["crystaldiskmark", "crystal disk mark"],
		exe: ["diskmark64", "crystaldiskmark"],
		petals: "five",
		colors: ["#ffd27a", "#e08a10"],
		ink: "#4a2d00"
	},
	{
		id: "aida64",
		names: ["aida64", "aida 64"],
		exe: ["aida64"],
		petals: "seven",
		colors: ["#ff8c42", "#d6501a"]
	},
	{
		id: "cinebench",
		names: ["cinebench"],
		exe: ["cinebench"],
		petals: "eight",
		colors: ["#6ea8d9", "#2f5f8f"]
	},
	{
		id: "furmark",
		names: ["furmark", "fur mark"],
		exe: ["furmark"],
		petals: "six",
		colors: ["#ff8a5c", "#d03d1c"]
	},
	{
		id: "ghub",
		names: ["logitech g hub", "ghub"],
		exe: ["lghub", "lghub_agent"],
		petals: "clover",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{
		id: "logi-options",
		names: ["logi options", "logi options+", "logitech options"],
		exe: ["logioptionsplus", "logioptions"],
		petals: "eight",
		colors: ["#49d4e4", "#0e8aa0"]
	},
	{
		id: "lan-mouse",
		names: ["lan mouse"],
		exe: ["lan-mouse", "lan-mousew"],
		petals: "six",
		colors: ["#8d97ab", "#2c3347"]
	},
	{
		id: "power-automate",
		names: ["power automate"],
		exe: ["pad.console.host"],
		petals: "clover",
		colors: ["#63b1ff", "#2240c4"]
	},
	{
		id: "razer-synapse",
		names: ["razer synapse", "synapse"],
		exe: ["razer synapse 3", "rzsdkserver"],
		petals: "six",
		colors: ["#5fd44c", "#1f7a18"]
	},
	{
		id: "corsair-icue",
		names: ["corsair icue", "icue"],
		exe: ["icue"],
		petals: "eight",
		colors: ["#ffe36b", "#e6b422"],
		ink: "#5a3d00"
	},
	{
		id: "armoury",
		names: ["armoury crate", "armoury"],
		exe: ["armourycrate", "armourycrateservice"],
		petals: "seven",
		colors: ["#6fa6ff", "#2a5fd0"]
	},
	{
		id: "steelseries",
		names: ["steelseries", "steelseries gg", "steelseries engine"],
		exe: ["steelseriesgg", "steelseriesengine"],
		petals: "eight",
		colors: ["#ff9548", "#d95a12"]
	},
	{
		id: "hyperx-ngenuity",
		names: ["hyperx ngenuity", "ngenuity"],
		exe: ["ngenuity"],
		petals: "six",
		colors: ["#f0484f", "#a90f1a"]
	},
	{
		id: "msi-center",
		names: ["msi center", "msi center pro"],
		exe: ["msi center", "msicentral"],
		petals: "seven",
		colors: ["#ff6f96", "#a3123f"]
	},
	{
		id: "realtek-audio",
		names: ["realtek audio", "realtek hd audio", "realtek"],
		exe: ["ravcpl64", "rtkngui64"],
		petals: "eight",
		colors: ["#6c8cf0", "#2f48b5"]
	},
	{
		id: "bitwarden",
		names: ["bitwarden"],
		exe: ["bitwarden"],
		petals: "clover",
		colors: ["#5b93ff", "#175ddc"]
	},
	{
		id: "1password",
		names: ["1password", "one password"],
		exe: ["1password"],
		petals: "six",
		colors: ["#4fb3ff", "#0a6ad4"]
	},
	{
		id: "keepass",
		names: ["keepass", "keepassxc"],
		exe: ["keepass", "keepassxc"],
		petals: "five",
		colors: ["#8fd05c", "#3b8a2a"]
	},
	{
		id: "lastpass",
		names: ["lastpass"],
		exe: ["lastpass"],
		petals: "seven",
		colors: ["#ff5a52", "#b3201a"]
	},
	{
		id: "authy",
		names: ["authy"],
		exe: ["authy"],
		petals: "eight",
		colors: ["#ff7b7b", "#d82a35"]
	},
	{
		id: "malwarebytes",
		names: ["malwarebytes"],
		exe: ["mbam", "malwarebytes"],
		petals: "clover",
		colors: ["#3a5ce8", "#1f2fa0"]
	},
	{
		id: "avast",
		names: ["avast", "avast antivirus"],
		exe: ["avastui", "avast"],
		petals: "six",
		colors: ["#ffa84a", "#e25b0a"]
	},
	{
		id: "avg",
		names: ["avg antivirus", "=avg"],
		exe: ["avgui", "avg"],
		petals: "eight",
		colors: ["#79b6f5", "#2a6bc2"]
	},
	{
		id: "kaspersky",
		names: ["kaspersky", "kaspersky free"],
		exe: ["avp", "kaspersky"],
		petals: "eight",
		colors: ["#2ec9ae", "#00776a"]
	},
	{
		id: "eset",
		names: ["eset", "eset nod32"],
		exe: ["ekrn", "egui"],
		petals: "daisy",
		colors: ["#66d18a", "#1f8a4a"]
	},
	{
		id: "bitdefender",
		names: ["bitdefender"],
		exe: ["bdagent", "bitdefender"],
		petals: "seven",
		colors: ["#ff6a55", "#b82a18"]
	},
	{
		id: "norton",
		names: ["norton", "norton 360"],
		exe: ["nortonsecurity", "norton"],
		petals: "eight",
		colors: ["#ffe066", "#e6a500"],
		ink: "#3d2a00"
	},
	{
		id: "ccleaner",
		names: ["ccleaner"],
		exe: ["ccleaner", "ccleaner64"],
		petals: "clover",
		colors: ["#5fd1d6", "#1a8fa0"]
	},
	{
		id: "revo-uninstaller",
		names: ["revo uninstaller", "revo"],
		exe: ["revouninstaller"],
		petals: "clover",
		colors: ["#ffb36b", "#d9661f"]
	},
	{
		id: "bulk-crap-uninstaller",
		names: ["bulk crap uninstaller", "bcuninstaller"],
		exe: ["bcuninstaller"],
		petals: "eight",
		colors: ["#f5d870", "#c9a025"],
		ink: "#4a3500"
	},
	{
		id: "nordvpn",
		names: ["nordvpn"],
		exe: ["nordvpn", "nordvpn-service"],
		petals: "eight",
		colors: ["#6a9cff", "#2448b8"]
	},
	{
		id: "protonvpn",
		names: ["proton vpn", "protonvpn"],
		exe: ["protonvpn"],
		petals: "six",
		colors: ["#a58bff", "#5b3dd6"]
	},
	{
		id: "expressvpn",
		names: ["expressvpn", "express vpn"],
		exe: ["expressvpnd", "expressvpn"],
		petals: "seven",
		colors: ["#f0474f", "#a3121d"]
	},
	{
		id: "cloudflare-warp",
		names: ["cloudflare warp"],
		exe: ["warp-svc", "cloudflare warp"],
		petals: "clover",
		colors: ["#f9a04a", "#d2600c"]
	},
	{
		id: "tailscale",
		names: ["tailscale"],
		exe: ["tailscale", "tailscaled"],
		petals: "six",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{
		id: "wireguard",
		names: ["wireguard"],
		exe: ["wireguard"],
		petals: "eight",
		colors: ["#8fb2d6", "#3b6790"]
	},
	{
		id: "openvpn",
		names: ["openvpn", "openvpn connect"],
		exe: ["openvpn", "openvpn-gui", "openvpnconnect"],
		petals: "seven",
		colors: ["#ffa84a", "#c9560f"]
	},
	{
		id: "droidcam",
		names: ["droidcam"],
		exe: ["droidcam", "droidcamcli"],
		petals: "daisy",
		colors: ["#ffd57a", "#e0a020"],
		ink: "#4a3000"
	},
	{
		id: "iriun",
		names: ["iriun", "iriun webcam"],
		exe: ["iriunwebcam", "iriun"],
		petals: "eight",
		colors: ["#ff7fb0", "#c8406f"]
	},
	{
		id: "epson",
		names: ["epson scan", "epson"],
		exe: ["epsonscan2", "epsonscan"],
		petals: "clover",
		colors: ["#3fa8ea", "#0d62a8"]
	},
	{
		id: "hp-smart",
		names: ["hp smart"],
		exe: ["hpsmart"],
		petals: "eight",
		colors: ["#3ac0ff", "#0a7fd0"]
	},
	{
		id: "canon",
		names: ["canon", "canon ij"],
		exe: ["canon"],
		petals: "five",
		colors: ["#ff5252", "#b81f1f"]
	},
	{
		id: "sharex",
		names: ["sharex"],
		exe: ["sharex"],
		petals: "seven",
		colors: ["#5fc0ff", "#1f66c4"]
	},
	{
		id: "greenshot",
		names: ["greenshot"],
		exe: ["greenshot"],
		petals: "eight",
		colors: ["#5fcf5a", "#22882a"]
	},
	{
		id: "lightshot",
		names: ["lightshot", "light shot"],
		exe: ["lightshot"],
		petals: "eight",
		colors: ["#ffd45c", "#e0961a"],
		ink: "#4a2e00"
	},
	{
		id: "flameshot",
		names: ["flameshot"],
		exe: ["flameshot"],
		petals: "clover",
		colors: ["#ffb36a", "#e4501c"]
	},
	{
		id: "screentogif",
		names: ["screentogif"],
		exe: ["screentogif"],
		petals: "five",
		colors: ["#48d6ff", "#0b8fc2"]
	},
	{
		id: "rufus",
		names: ["rufus"],
		exe: ["rufus"],
		petals: "eight",
		colors: ["#7db7f0", "#3a6fb8"]
	},
	{
		id: "ventoy",
		names: ["ventoy"],
		exe: ["ventoy", "ventoygui"],
		petals: "six",
		colors: ["#5fd0ff", "#1c7fd8"]
	},
	{
		id: "balena-etcher",
		names: ["balena etcher", "etcher"],
		exe: ["balena-etcher", "etcher"],
		petals: "seven",
		colors: ["#3ddbd0", "#0f8f98"]
	},
	{
		id: "treesize",
		names: ["treesize", "treesize free"],
		exe: ["treesizefree", "treesize"],
		petals: "six",
		colors: ["#5cc45a", "#1f7d2a"]
	},
	{
		id: "windirstat",
		names: ["windirstat"],
		exe: ["windirstat"],
		petals: "daisy",
		colors: ["#5aa6ee", "#1d5aa8"]
	},
	{
		id: "wiztree",
		names: ["wiztree"],
		exe: ["wiztree", "wiztree64"],
		petals: "seven",
		colors: ["#b5e56e", "#3b9440"]
	},
	{
		id: "fluxapp",
		names: ["f.lux", "fluxapp", "=flux"],
		exe: ["flux", "fluxapp"],
		petals: "sun",
		colors: ["#ffc27a", "#e9781f"],
		ink: "#4a2a00"
	},
	{
		id: "twinkle-tray",
		names: ["twinkle tray"],
		exe: ["twinkletray"],
		petals: "eight",
		colors: ["#ffe07a", "#e9a20a"],
		ink: "#4a3000"
	},
	{
		id: "eartrumpet",
		names: ["eartrumpet", "ear trumpet"],
		exe: ["eartrumpet"],
		petals: "clover",
		colors: ["#5fcf86", "#1d7a46"]
	},
	{
		id: "flow-launcher",
		names: ["flow launcher"],
		exe: ["flow.launcher"],
		petals: "eight",
		colors: ["#5fd3ff", "#0f7fc8"]
	},
	{
		id: "raycast",
		names: ["raycast"],
		exe: ["raycast"],
		petals: "clover",
		colors: ["#ff8a6b", "#e8452e"]
	},
	{
		id: "wox",
		names: ["wox launcher", "=wox"],
		exe: ["wox"],
		petals: "six",
		colors: ["#7bc4ff", "#2d74d6"]
	},
	{
		id: "files",
		names: ["files app", "=files"],
		exe: ["files"],
		petals: "clover",
		colors: ["#ffb85e", "#e07d1c"],
		ink: "#4a2a00"
	},
	{
		id: "total-commander",
		names: ["total commander"],
		exe: ["totalcmd", "totalcmd64"],
		petals: "five",
		colors: ["#ff7a4d", "#c73a14"]
	},
	{
		id: "directory-opus",
		names: ["directory opus", "dopus"],
		exe: ["dopus"],
		petals: "eight",
		colors: ["#5aa2f0", "#1f5cb5"]
	},
	{
		id: "localsend",
		names: ["localsend"],
		exe: ["localsend", "localsend_app"],
		petals: "clover",
		colors: ["#5bd3ff", "#1f7fe0"]
	},
	{
		id: "syncthing",
		names: ["syncthing"],
		exe: ["syncthing"],
		petals: "six",
		colors: ["#4fe0b2", "#0c8a74"]
	},
	{
		id: "translucenttb",
		names: ["translucenttb", "translucent tb"],
		exe: ["translucenttb"],
		petals: "six",
		colors: ["#c9a6ff", "#6f45d1"]
	},
	{
		id: "start11",
		names: ["start11", "stardock start11"],
		exe: ["start11", "start11ctrl"],
		petals: "seven",
		colors: ["#5aa7ff", "#2060c4"]
	},
	{
		id: "stardock-fences",
		names: ["stardock fences", "fences"],
		exe: ["fences"],
		petals: "clover",
		colors: ["#78d4ff", "#2a9cd0"]
	},
	{
		id: "deepl",
		names: ["deepl", "deepl translator"],
		exe: ["deepl"],
		petals: "eight",
		colors: ["#7fd6ff", "#1c6fb8"]
	},
	{
		id: "google-earth",
		names: ["google earth", "google earth pro"],
		exe: ["googleearth", "googleearthpro"],
		petals: "daisy",
		colors: ["#5ab2ff", "#1a57c4"]
	},
	{
		id: "vnc",
		names: ["vnc viewer", "vnc"],
		exe: ["vncviewer", "vncserver"],
		petals: "seven",
		colors: ["#4a9af0", "#1b5bb3"]
	},
	{
		id: "ditto",
		names: ["ditto clipboard", "=ditto"],
		exe: ["ditto"],
		petals: "six",
		colors: ["#4cc2ff", "#1a7bcc"]
	},
	{
		id: "exitlag",
		names: ["exitlag"],
		exe: ["exitlag"],
		petals: "daisy",
		colors: ["#ee5058", "#6d0c16"]
	},
	{
		id: "wo-mic",
		names: ["wo mic", "wo-mic", "womic"],
		exe: ["wo mic", "womic"],
		petals: "clover",
		colors: ["#ff9a2e", "#cc4a10"]
	}
]);
