import { withSymbols } from "../symbols";

export const games = withSymbols("games", [
	{ id: "steam", names: ["steam"], petals: "seven", colors: ["#3f7fb8", "#122c4d"] },
	{ id: "valorant", names: ["valorant"], petals: "five", colors: ["#ff6b75", "#d5202f"] },
	{
		id: "epic",
		names: ["epic games", "epic games launcher", "=epic"],
		exe: ["epicgameslauncher"],
		petals: "six",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{
		id: "riot",
		names: ["riot client", "riot games", "=riot"],
		exe: ["riotclientservices"],
		petals: "eight",
		colors: ["#ff6b75", "#c8102e"]
	},
	{
		id: "rocket-league",
		names: ["rocket league"],
		exe: ["rocketleague"],
		petals: "ten",
		colors: ["#6cc4ff", "#1a5fc2"]
	},
	{
		id: "roblox",
		names: ["roblox"],
		exe: ["robloxplayerbeta"],
		petals: "daisy",
		colors: ["#ff7a6b", "#c81d1d"]
	},
	{
		id: "roblox-studio",
		names: ["roblox studio", "robloxstudio"],
		exe: ["robloxstudiobeta"],
		petals: "sun",
		colors: ["#6cc4ff", "#1769c9"]
	},
	{
		id: "ea",
		names: ["ea app", "=ea", "electronic arts"],
		exe: ["eadesktop"],
		petals: "clover",
		colors: ["#4f9bff", "#0a3ea8"]
	},
	{
		id: "geforcenow",
		names: ["geforce now", "geforcenow", "nvidia geforce now"],
		exe: ["geforcenow"],
		petals: "six",
		colors: ["#a6e35c", "#3f8f12"]
	},
	{
		id: "xbox",
		names: ["xbox", "xbox app", "game bar", "gamebar"],
		exe: ["gamebar", "xboxapp"],
		petals: "eight",
		colors: ["#8fe36a", "#2f7d12"]
	},
	{
		id: "lol",
		names: ["league of legends", "=lol"],
		exe: ["leagueclient"],
		petals: "ten",
		colors: ["#4fd0e8", "#1a5f8f"]
	},
	{
		id: "tft",
		names: ["teamfight tactics", "=tft"],
		petals: "daisy",
		colors: ["#c58cff", "#5b2fb0"]
	},
	{
		id: "minecraft",
		names: ["minecraft", "minecraft launcher", "minecraft education"],
		exe: ["minecraftlauncher"],
		petals: "sun",
		colors: ["#8fd46a", "#3f8a2c"]
	},
	{
		id: "fortnite",
		names: ["fortnite"],
		exe: ["fortniteclient-win64-shipping"],
		petals: "clover",
		colors: ["#8fd0ff", "#2f5fd6"]
	},
	{
		id: "ubisoft-connect",
		names: ["ubisoft connect", "ubisoft", "uplay"],
		petals: "six",
		colors: ["#49a9ff", "#0a5ad0"]
	},
	{
		id: "battle-net",
		names: ["battle net", "battlenet", "blizzard app"],
		exe: ["battle.net"],
		petals: "eight",
		colors: ["#5fd0ff", "#0f5fb8"]
	},
	{
		id: "gog-galaxy",
		names: ["gog galaxy", "galaxy client", "=gog"],
		exe: ["galaxyclient"],
		petals: "ten",
		colors: ["#c08cff", "#4b1fa8"]
	},
	{
		id: "cs2",
		names: ["counter strike 2", "counter-strike 2", "cs2"],
		exe: ["cs2"],
		petals: "five",
		colors: ["#ffb46a", "#c95a10"]
	},
	{
		id: "dota-2",
		names: ["dota 2", "dota2"],
		exe: ["dota2"],
		petals: "seven",
		colors: ["#ff6a5a", "#9e1b1b"]
	},
	{
		id: "overwatch",
		names: ["overwatch", "overwatch 2"],
		exe: ["overwatch"],
		petals: "ten",
		colors: ["#ffb35c", "#e05a00"]
	},
	{
		id: "apex-legends",
		names: ["apex legends"],
		exe: ["r5apex"],
		petals: "eight",
		colors: ["#ff6b5c", "#b3181f"]
	},
	{
		id: "call-of-duty",
		names: ["call of duty", "warzone", "modern warfare"],
		petals: "six",
		colors: ["#a7c86b", "#4a6b1f"]
	},
	{
		id: "pubg",
		names: ["pubg", "pubg battlegrounds"],
		petals: "sun",
		colors: ["#ffd36b", "#c98a12"],
		ink: "#5b3a00"
	},
	{
		id: "genshin-impact",
		names: ["genshin impact", "genshin"],
		exe: ["genshinimpact"],
		petals: "eight",
		colors: ["#7fd4ff", "#2d5fbf"]
	},
	{
		id: "honkai-star-rail",
		names: ["honkai star rail", "star rail"],
		exe: ["starrail"],
		petals: "seven",
		colors: ["#f3a4ff", "#7a3fd1"]
	},
	{
		id: "zenless-zone-zero",
		names: ["zenless zone zero", "=zzz"],
		exe: ["zenlesszonezero"],
		petals: "ten",
		colors: ["#ffe066", "#e09a00"],
		ink: "#5a3d00"
	},
	{
		id: "hoyoplay",
		names: ["hoyoplay", "hoyo play"],
		exe: ["hoyoplay"],
		petals: "daisy",
		colors: ["#9be7ff", "#3e6fd8"]
	},
	{
		id: "wuthering-waves",
		names: ["wuthering waves"],
		petals: "sun",
		colors: ["#7fd0ff", "#1d4f9a"]
	},
	{ id: "among-us", names: ["among us"], petals: "six", colors: ["#ff6b6b", "#c51e2c"] },
	{ id: "fall-guys", names: ["fall guys"], petals: "eight", colors: ["#ffa6d8", "#c4358f"] },
	{
		id: "rainbow-six",
		names: ["rainbow six", "rainbow six siege"],
		exe: ["rainbowsix"],
		petals: "five",
		colors: ["#e9873a", "#9a4a00"]
	},
	{
		id: "destiny-2",
		names: ["destiny 2", "destiny"],
		exe: ["destiny2"],
		petals: "ten",
		colors: ["#9ec7ff", "#2a4fa0"]
	},
	{ id: "warframe", names: ["warframe"], petals: "seven", colors: ["#8fa3bf", "#2e3a52"] },
	{
		id: "dead-by-daylight",
		names: ["dead by daylight"],
		petals: "daisy",
		colors: ["#c85a5a", "#6b1212"]
	},
	{
		id: "elden-ring",
		names: ["elden ring"],
		exe: ["eldenring"],
		petals: "eight",
		colors: ["#b08a2e", "#5a4208"]
	},
	{
		id: "cyberpunk-2077",
		names: ["cyberpunk 2077", "cyberpunk"],
		exe: ["cyberpunk2077"],
		petals: "sun",
		colors: ["#ffe94a", "#c9a200"],
		ink: "#4a3b00"
	},
	{
		id: "red-dead",
		names: ["red dead redemption", "red dead redemption 2", "red dead"],
		exe: ["rdr2"],
		petals: "seven",
		colors: ["#e0744a", "#7a2a14"]
	},
	{
		id: "the-witcher",
		names: ["the witcher", "witcher 3", "witcher"],
		petals: "clover",
		colors: ["#8aa0bd", "#3b4a64"]
	},
	{
		id: "hollow-knight",
		names: ["hollow knight"],
		exe: ["hollow_knight"],
		petals: "six",
		colors: ["#a9bde0", "#2a3a62"]
	},
	{
		id: "stardew-valley",
		names: ["stardew valley", "stardew"],
		petals: "eight",
		colors: ["#9ee06a", "#3f8a2a"]
	},
	{ id: "terraria", names: ["terraria"], petals: "ten", colors: ["#8fdc6a", "#3c8a2c"] },
	{
		id: "geometry-dash",
		names: ["geometry dash"],
		exe: ["geometrydash"],
		petals: "clover",
		colors: ["#5be0ff", "#1a7fd0"]
	},
	{ id: "osu", names: ["=osu"], petals: "daisy", colors: ["#ff8ac4", "#c9307a"] },
	{
		id: "euro-truck",
		names: ["euro truck simulator", "euro truck simulator 2", "ets2"],
		exe: ["eurotrucks2"],
		petals: "seven",
		colors: ["#5aa8ff", "#1d4ea3"]
	},
	{
		id: "forza",
		names: ["forza horizon", "forza motorsport", "forza"],
		exe: ["forzahorizon5"],
		petals: "five",
		colors: ["#ffb36b", "#e2541b"]
	},
	{
		id: "ea-fc",
		names: ["ea sports fc", "ea fc", "fc 25", "fc 26", "fifa"],
		petals: "sun",
		colors: ["#6fe0d0", "#127a7a"]
	},
	{
		id: "nba-2k",
		names: ["nba 2k", "nba 2k25", "nba 2k26"],
		petals: "ten",
		colors: ["#ffb070", "#d9560f"]
	},
	{
		id: "pes",
		names: ["=pes", "efootball", "pro evolution soccer"],
		exe: ["efootball"],
		petals: "clover",
		colors: ["#58e0a0", "#0f7a50"]
	},
	{
		id: "the-sims",
		names: ["the sims", "the sims 4", "sims 4", "sims"],
		exe: ["sims4"],
		petals: "daisy",
		colors: ["#7dff9b", "#18a84a"]
	},
	{
		id: "cities-skylines",
		names: ["cities skylines", "cities skylines 2"],
		exe: ["cities2"],
		petals: "eight",
		colors: ["#8ed4ff", "#2e6da4"]
	},
	{
		id: "age-of-empires",
		names: ["age of empires", "age of empires ii", "age of empires iv", "age of empires 2"],
		petals: "seven",
		colors: ["#c98a2e", "#6e4311"]
	},
	{ id: "factorio", names: ["factorio"], petals: "ten", colors: ["#ffb35a", "#c4601a"] },
	{ id: "hearthstone", names: ["hearthstone"], petals: "eight", colors: ["#e08a3a", "#8f3d10"] },
	{
		id: "world-of-warcraft",
		names: ["world of warcraft", "warcraft"],
		exe: ["wow"],
		petals: "six",
		colors: ["#7fb9ff", "#1c3f94"]
	},
	{
		id: "diablo",
		names: ["diablo", "diablo iv", "diablo 4"],
		petals: "seven",
		colors: ["#e0503a", "#6b0f0a"]
	},
	{
		id: "free-fire",
		names: ["free fire", "garena free fire"],
		petals: "ten",
		colors: ["#ff8a4a", "#d62b10"]
	},
	{
		id: "curseforge",
		names: ["curseforge", "curse forge"],
		petals: "clover",
		colors: ["#f6a13c", "#b5530f"]
	},
	{
		id: "modrinth",
		names: ["modrinth", "modrinth app"],
		petals: "daisy",
		colors: ["#7fe0a0", "#1e8a52"]
	},
	{
		id: "prism-launcher",
		names: ["prism launcher", "prismlauncher"],
		exe: ["prismlauncher"],
		petals: "eight",
		colors: ["#ffb3ff", "#7a3fd0"]
	},
	{
		id: "playnite",
		names: ["playnite"],
		exe: ["playnite"],
		petals: "six",
		colors: ["#7aa8ff", "#2b4fb8"]
	},
	{
		id: "retroarch",
		names: ["retroarch"],
		exe: ["retroarch"],
		petals: "clover",
		colors: ["#b6a0ff", "#4b3aa8"]
	},
	{
		id: "dolphin-emulator",
		names: ["dolphin emulator", "=dolphin"],
		exe: ["dolphin"],
		petals: "ten",
		colors: ["#8fe0ff", "#1f7fb8"]
	},
	{
		id: "pcsx2",
		names: ["pcsx2"],
		exe: ["pcsx2"],
		petals: "daisy",
		colors: ["#6aa8ff", "#1d3f9a"]
	},
	{
		id: "rpcs3",
		names: ["rpcs3"],
		exe: ["rpcs3"],
		petals: "seven",
		colors: ["#7a8fb0", "#2c3a5c"]
	},
	{
		id: "ryujinx",
		names: ["ryujinx"],
		exe: ["ryujinx"],
		petals: "eight",
		colors: ["#ff7a7a", "#b31b1b"]
	},
	{
		id: "moonlight",
		names: ["moonlight game streaming", "=moonlight"],
		exe: ["moonlight"],
		petals: "sun",
		colors: ["#b6d4ff", "#3a5fb0"]
	},
	{
		id: "parsec",
		names: ["parsec"],
		exe: ["parsecd"],
		petals: "clover",
		colors: ["#7fe6d8", "#11807a"]
	},
	{
		id: "playstation",
		names: ["playstation", "ps remote play", "remote play"],
		petals: "six",
		colors: ["#5a9bff", "#1a3ea8"]
	},
	{
		id: "itch",
		names: ["itch app", "itch.io", "=itch"],
		exe: ["itch"],
		petals: "ten",
		colors: ["#ff7a7a", "#c4262e"]
	},
	{
		id: "bluestacks",
		names: ["bluestacks", "bluestacks x"],
		exe: ["hd-player"],
		petals: "seven",
		colors: ["#8ae05a", "#2f8a22"]
	},
	{
		id: "ldplayer",
		names: ["ldplayer", "ld player"],
		exe: ["dnplayer"],
		petals: "daisy",
		colors: ["#7fe6c8", "#128a6a"]
	},
	{
		id: "solitaire",
		names: ["solitaire", "microsoft solitaire collection", "solitaire collection"],
		petals: "sun",
		colors: ["#9ae6b4", "#2f855a"]
	}
]);
