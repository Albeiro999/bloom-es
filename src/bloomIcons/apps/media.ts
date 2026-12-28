import { withSymbols } from "../symbols";

export const media = withSymbols("media", [
	{ id: "spotify", names: ["spotify"], petals: "daisy", colors: ["#4be37c", "#119a45"] },
	{ id: "youtube", names: ["youtube"], petals: "seven", colors: ["#ff7469", "#e01a20", "#7f0a0e"] },
	{
		id: "youtube-music",
		names: ["youtube music"],
		petals: "eight",
		colors: ["#ff7a72", "#f01d2c", "#8a0613"]
	},
	{ id: "netflix", names: ["netflix"], petals: "five", colors: ["#ff6a6e", "#c8102e", "#5e0006"] },
	{
		id: "prime-video",
		names: ["prime video", "amazon prime video"],
		petals: "six",
		colors: ["#7fd6ff", "#1a7fd0", "#0a3d6e"]
	},
	{
		id: "disney-plus",
		names: ["disney plus", "disney+"],
		petals: "daisy",
		colors: ["#6f8cff", "#2540d6", "#06114a"]
	},
	{
		id: "max",
		names: ["hbo max", "=max"],
		petals: "six",
		colors: ["#c7a6ff", "#7a3ef0", "#2c0a6e"]
	},
	{
		id: "crunchyroll",
		names: ["crunchyroll"],
		petals: "eight",
		colors: ["#ff9a3d", "#f06a12", "#8f3300"]
	},
	{ id: "twitch", names: ["twitch"], petals: "five", colors: ["#c8a2ff", "#9146ff", "#4b1fa0"] },
	{
		id: "kick",
		names: ["=kick", "kick streaming"],
		petals: "six",
		colors: ["#a6ff7a", "#53e01f", "#1f9608"],
		ink: "#0c2b04"
	},
	{
		id: "vlc",
		names: ["vlc media player", "vlc"],
		petals: "clover",
		colors: ["#ff9a2e", "#e06000", "#8f3300"]
	},
	{
		id: "mpv",
		names: ["mpv", "mpv media player"],
		petals: "seven",
		colors: ["#8d95a5", "#4a5160", "#1a1d24"]
	},
	{ id: "itunes", names: ["itunes"], petals: "daisy", colors: ["#ff9bd9", "#d64fb4", "#5e1a52"] },
	{
		id: "apple-music",
		names: ["apple music"],
		petals: "five",
		colors: ["#ff7d8f", "#fa2d48", "#8f0d22"]
	},
	{
		id: "amazon-music",
		names: ["amazon music"],
		petals: "six",
		colors: ["#8fe9ff", "#1db3d9", "#0c5d75"]
	},
	{
		id: "tidal",
		names: ["=tidal", "tidal music"],
		petals: "eight",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{ id: "deezer", names: ["deezer"], petals: "seven", colors: ["#8fa6ff", "#4a52e0", "#20207a"] },
	{
		id: "soundcloud",
		names: ["soundcloud"],
		petals: "daisy",
		colors: ["#ff9a4a", "#f05a00", "#9c3300"]
	},
	{
		id: "plex",
		names: ["plex", "plex media server"],
		petals: "six",
		colors: ["#ffd45c", "#e5a00d", "#8a5a00"],
		ink: "#3d2600"
	},
	{ id: "stremio", names: ["stremio"], petals: "eight", colors: ["#a477ff", "#6c3bd9", "#2c1369"] },
	{ id: "kodi", names: ["kodi"], petals: "five", colors: ["#7fe8ff", "#17b8e0", "#0a5a7a"] },
	{
		id: "jellyfin",
		names: ["jellyfin"],
		petals: "daisy",
		colors: ["#7cc8ff", "#00a4dc", "#6a3fd6"]
	},
	{
		id: "obs-studio",
		names: ["obs studio", "=obs"],
		petals: "sun",
		colors: ["#7d8796", "#2b2f38", "#14171d"]
	},
	{
		id: "streamlabs",
		names: ["streamlabs", "streamlabs obs"],
		petals: "ten",
		colors: ["#7ff3a1", "#2fc26b", "#0f6e3a"]
	},
	{
		id: "audacity",
		names: ["audacity"],
		petals: "clover",
		colors: ["#7ad4ff", "#2a9fe0", "#0a4d7a"]
	},
	{
		id: "foobar2000",
		names: ["foobar2000", "foobar"],
		petals: "eight",
		colors: ["#9aa5b8", "#4a5162", "#1c202a"]
	},
	{
		id: "aimp",
		names: ["aimp"],
		petals: "six",
		colors: ["#ffe08a", "#ffb830", "#a35c00"],
		ink: "#3b2300"
	},
	{ id: "winamp", names: ["winamp"], petals: "seven", colors: ["#ff9a5a", "#ff5a1f", "#8f2a00"] },
	{
		id: "musicbee",
		names: ["musicbee", "music bee"],
		petals: "daisy",
		colors: ["#ffe36b", "#ffc107", "#9a6a00"],
		ink: "#3d2a00"
	},
	{
		id: "potplayer",
		names: ["potplayer", "pot player"],
		petals: "ten",
		colors: ["#ffe680", "#ffc814", "#a36c00"],
		ink: "#3a2a00"
	},
	{
		id: "media-player",
		names: [
			"windows media player",
			"reproductor de windows media",
			"reproductor multimedia de windows",
			"reproductor multimedia",
			"wmplayer"
		],
		exe: ["wmplayer"],
		petals: "eight",
		colors: ["#8fd0ff", "#2c7fe0", "#153f8a"]
	},
	{
		id: "clipchamp",
		names: ["clipchamp"],
		petals: "clover",
		colors: ["#7bd0ff", "#3da5f5", "#1d5fa8"]
	},
	{
		id: "handbrake",
		names: ["handbrake"],
		petals: "seven",
		colors: ["#ffe07a", "#f5b52a", "#8f5c00"],
		ink: "#3d2400"
	},
	{ id: "shotcut", names: ["shotcut"], petals: "six", colors: ["#7ef0d0", "#2ec9a6", "#0e6a58"] },
	{
		id: "kdenlive",
		names: ["kdenlive"],
		petals: "eight",
		colors: ["#9be88f", "#4fb84a", "#1d5a1c"]
	},
	{
		id: "fl-studio",
		names: ["fl studio", "flstudio"],
		exe: ["fl64"],
		petals: "five",
		colors: ["#ffb347", "#ff7a00", "#8a3b00"]
	},
	{
		id: "ableton",
		names: ["ableton live", "ableton"],
		petals: "six",
		colors: ["#a3aab8", "#2e333d", "#15181e"]
	},
	{
		id: "reaper",
		names: ["=reaper", "reaper daw"],
		petals: "eight",
		colors: ["#5fd6a2", "#1f9a6c", "#0b4d36"]
	},
	{
		id: "voicemod",
		names: ["voicemod"],
		petals: "daisy",
		colors: ["#ff7ad9", "#e03fb3", "#7a1a5e"]
	},
	{
		id: "voicemeeter",
		names: ["voicemeeter", "voicemeeter banana"],
		petals: "seven",
		colors: ["#6fe0d6", "#18a598", "#0a5450"]
	},
	{
		id: "equalizer-apo",
		names: ["equalizer apo", "equalizerapo"],
		petals: "eight",
		colors: ["#ffa0b4", "#ff5a7a", "#8f1f3a"]
	},
	{
		id: "dolby",
		names: ["dolby access", "dolby atmos", "dolby"],
		petals: "clover",
		colors: ["#8a94a8", "#3a4256", "#161b26"]
	},
	{ id: "shazam", names: ["shazam"], petals: "six", colors: ["#5ad0ff", "#0b8cff", "#0a3d9e"] },
	{
		id: "podcasts",
		names: ["apple podcasts", "=podcasts"],
		petals: "five",
		colors: ["#c58cff", "#a14dff", "#4b1a8a"]
	},
	{ id: "audible", names: ["audible"], petals: "eight", colors: ["#ffb347", "#ff8a00", "#8a4a00"] }
]);
