import { withSymbols } from "../symbols";

export const code = withSymbols("code", [
	{
		id: "vscode",
		names: ["visual studio code", "vs code"],
		exe: ["code"],
		petals: "clover",
		colors: ["#4db8ff", "#0a6fc2"]
	},
	{
		id: "antigravity",
		names: ["antigravity"],
		petals: "six",
		colors: ["#5b8cff", "#23b07d", "#f4b400"]
	},
	{
		id: "visual-studio",
		names: ["visual studio", "visual studio installer"],
		exe: ["devenv"],
		petals: "clover",
		colors: ["#c9a2ff", "#5c2d91"]
	},
	{
		id: "cursor",
		names: ["cursor ide", "=cursor"],
		exe: ["cursor"],
		petals: "five",
		colors: ["#a3b1da", "#3a4670"]
	},
	{
		id: "windsurf",
		names: ["windsurf"],
		exe: ["windsurf"],
		petals: "eight",
		colors: ["#7cf0d8", "#0f8f9a"]
	},
	{ id: "zed", names: ["zed editor", "=zed"], petals: "six", colors: ["#9ab9ff", "#2d4fb3"] },
	{
		id: "sublime-text",
		names: ["sublime text", "=sublime"],
		exe: ["sublime_text"],
		petals: "sun",
		colors: ["#ffc38a", "#e06a1c"]
	},
	{
		id: "notepad-plus-plus",
		names: ["notepad++", "notepad plus plus"],
		exe: ["notepad++"],
		petals: "seven",
		colors: ["#b8f29a", "#3f9e35"]
	},
	{
		id: "vim",
		names: ["=vim", "=gvim", "=nvim", "neovim"],
		exe: ["gvim", "nvim"],
		petals: "daisy",
		colors: ["#a6e88c", "#1f7a2c"]
	},
	{
		id: "intellij",
		names: ["intellij idea", "intellij"],
		exe: ["idea64", "idea"],
		petals: "five",
		colors: ["#c58aff", "#6b2bd6"]
	},
	{
		id: "pycharm",
		names: ["pycharm"],
		exe: ["pycharm64"],
		petals: "eight",
		colors: ["#3ef0a6", "#0b7d55"]
	},
	{
		id: "webstorm",
		names: ["webstorm"],
		exe: ["webstorm64"],
		petals: "six",
		colors: ["#7fd9ff", "#0a6ab0"]
	},
	{
		id: "phpstorm",
		names: ["phpstorm"],
		exe: ["phpstorm64"],
		petals: "seven",
		colors: ["#9a9cff", "#4a3fc4"]
	},
	{
		id: "clion",
		names: ["clion"],
		exe: ["clion64"],
		petals: "five",
		colors: ["#9be86a", "#37861a"]
	},
	{
		id: "rider",
		names: ["=rider", "jetbrains rider"],
		petals: "daisy",
		colors: ["#ff8ac0", "#c42a7e"]
	},
	{
		id: "goland",
		names: ["goland"],
		exe: ["goland64"],
		petals: "eight",
		colors: ["#6ef0d4", "#0a8a7a"]
	},
	{
		id: "datagrip",
		names: ["datagrip"],
		exe: ["datagrip64"],
		petals: "sun",
		colors: ["#ffd66b", "#e09a1a"],
		ink: "#4a2e00"
	},
	{
		id: "rustrover",
		names: ["rustrover"],
		exe: ["rustrover64"],
		petals: "seven",
		colors: ["#ffa470", "#d6501c"]
	},
	{
		id: "android-studio",
		names: ["android studio"],
		exe: ["studio64", "studio"],
		petals: "six",
		colors: ["#9ae08a", "#2f8f3a"]
	},
	{
		id: "eclipse",
		names: ["eclipse ide", "=eclipse"],
		exe: ["eclipse"],
		petals: "eight",
		colors: ["#a79bd8", "#3a2f6e"]
	},
	{
		id: "netbeans",
		names: ["netbeans", "apache netbeans"],
		petals: "clover",
		colors: ["#5aa9ff", "#1f4fb0"]
	},
	{
		id: "git",
		names: ["=git", "git gui", "git cmd"],
		exe: ["git-gui"],
		petals: "clover",
		colors: ["#ff7a59", "#c83a1b"]
	},
	{
		id: "gitbash",
		names: ["git bash"],
		exe: ["git-bash"],
		petals: "seven",
		colors: ["#7d90a6", "#2b3644"]
	},
	{
		id: "github",
		names: ["github desktop"],
		exe: ["githubdesktop"],
		petals: "five",
		colors: ["#8d95a5", "#2a2e37"]
	},
	{ id: "gitlab", names: ["gitlab"], petals: "eight", colors: ["#ffc071", "#e8702a"] },
	{ id: "gitkraken", names: ["gitkraken"], petals: "six", colors: ["#8fe3a1", "#2f7a4a"] },
	{ id: "sourcetree", names: ["sourcetree"], petals: "daisy", colors: ["#4f9dff", "#1c4ea8"] },
	{
		id: "docker",
		names: ["docker desktop", "=docker"],
		exe: ["docker desktop"],
		petals: "seven",
		colors: ["#7fd3ff", "#1a8ad4"]
	},
	{ id: "postman", names: ["postman"], petals: "sun", colors: ["#ff9f6b", "#e8601c"] },
	{ id: "insomnia", names: ["insomnia"], petals: "ten", colors: ["#8d7cff", "#3c2fa0"] },
	{
		id: "nodejs",
		names: ["nodejs", "node js", "node.js"],
		petals: "five",
		colors: ["#9ee08a", "#4b9a2a"]
	},
	{
		id: "python",
		names: ["python", "python launcher"],
		exe: ["python"],
		petals: "eight",
		colors: ["#7fb3ff", "#2b5fb0"]
	},
	{
		id: "idle",
		names: ["=idle", "python idle"],
		exe: ["idle"],
		petals: "clover",
		colors: ["#ffd76b", "#c9a22a"],
		ink: "#4a3500"
	},
	{
		id: "java",
		names: ["=java", "openjdk"],
		exe: ["javaw"],
		petals: "ten",
		colors: ["#ff8a5b", "#c0441a"]
	},
	{ id: "rust", names: ["=rust", "rustup"], petals: "sun", colors: ["#d98a55", "#8a3e18"] },
	{ id: "go", names: ["=go", "golang"], petals: "daisy", colors: ["#7fe8ff", "#0d9ed6"] },
	{ id: "workbench", names: ["mysql workbench"], petals: "six", colors: ["#4cc9d6", "#00788a"] },
	{
		id: "mysql",
		names: ["mysql", "mysql server"],
		petals: "seven",
		colors: ["#5aa7e0", "#1d5e8c"]
	},
	{
		id: "postgresql",
		names: ["pgadmin", "pgadmin 4", "postgresql"],
		petals: "eight",
		colors: ["#8fd3ff", "#2f6fae"]
	},
	{ id: "mongodb", names: ["mongodb compass"], petals: "sun", colors: ["#8ff0a0", "#11823f"] },
	{ id: "dbeaver", names: ["dbeaver"], petals: "five", colors: ["#c9a27a", "#7a5230"] },
	{
		id: "sqlite",
		names: ["db browser for sqlite", "=sqlite"],
		exe: ["db4s", "sqlitebrowser"],
		petals: "clover",
		colors: ["#7fc6ff", "#2b78c4"]
	},
	{
		id: "redis",
		names: ["redisinsight", "redis insight", "=redis"],
		exe: ["redisinsight"],
		petals: "seven",
		colors: ["#ff7a7a", "#c42424"]
	},
	{ id: "staruml", names: ["staruml"], petals: "ten", colors: ["#ffb01f", "#e0264f", "#4a1c96"] },
	{
		id: "windbg",
		names: ["windbg", "windbg preview"],
		exe: ["windbg", "windbgx"],
		petals: "daisy",
		colors: ["#c2c8d6", "#4a5268"]
	},
	{
		id: "xampp",
		names: ["xampp", "xampp control panel"],
		petals: "six",
		colors: ["#ffa34d", "#e0601a"]
	},
	{ id: "laragon", names: ["laragon"], petals: "eight", colors: ["#93d8ff", "#2079dc"] },
	{
		id: "arduino",
		names: ["arduino ide", "arduino"],
		exe: ["arduino"],
		petals: "five",
		colors: ["#7de8e8", "#00878f"]
	},
	{ id: "putty", names: ["putty"], petals: "clover", colors: ["#d3e39a", "#6b8a2a"] },
	{
		id: "filezilla",
		names: ["filezilla"],
		exe: ["filezilla"],
		petals: "seven",
		colors: ["#ff9a9a", "#d43a3a"]
	},
	{ id: "winscp", names: ["winscp"], petals: "six", colors: ["#5ab0f0", "#1e6aa8"] },
	{
		id: "wireshark",
		names: ["wireshark"],
		exe: ["wireshark"],
		petals: "eight",
		colors: ["#5ab7ff", "#1b5fb0"]
	},
	{
		id: "jupyter",
		names: ["jupyter", "jupyterlab"],
		petals: "daisy",
		colors: ["#ffa050", "#d2601c"]
	},
	{ id: "rstudio", names: ["rstudio"], petals: "seven", colors: ["#75b4ff", "#2d6fc2"] },
	{
		id: "matlab",
		names: ["matlab"],
		exe: ["matlab"],
		petals: "five",
		colors: ["#ffb48a", "#d05a22"]
	},
	{ id: "warp", names: ["=warp", "warp terminal"], petals: "sun", colors: ["#8fb0ff", "#3d5fd6"] },
	{ id: "wezterm", names: ["wezterm"], petals: "daisy", colors: ["#7aa9ff", "#2f4fb8"] },
	{
		id: "tabby",
		names: ["=tabby", "tabby terminal"],
		petals: "eight",
		colors: ["#8be0c0", "#1d8a6a"]
	},
	{
		id: "hyper",
		names: ["=hyper", "hyper terminal"],
		petals: "six",
		colors: ["#ff7ad0", "#b82a8a"]
	},
	{
		id: "alacritty",
		names: ["alacritty"],
		exe: ["alacritty"],
		petals: "seven",
		colors: ["#ffd27a", "#d9902a"],
		ink: "#4a2e00"
	},
	{
		id: "devhome",
		names: ["dev home", "devhome"],
		petals: "clover",
		colors: ["#7ad6ff", "#1f8fd6"]
	},
	{
		id: "bruno",
		names: ["bruno api", "=bruno"],
		petals: "ten",
		colors: ["#ffd76b", "#c9a22a"],
		ink: "#4a3500"
	},
	{
		id: "processing",
		names: ["processing ide", "=processing"],
		petals: "five",
		colors: ["#a3c0ff", "#3a70f5", "#1c2f94"]
	},
	{
		id: "cisco-packet-tracer",
		names: ["cisco packet tracer", "packet tracer"],
		petals: "eight",
		colors: ["#4fa8ff", "#1c5fb0"]
	},
	{
		id: "dev-cpp",
		names: ["dev c++", "devcpp"],
		exe: ["devcpp"],
		petals: "clover",
		colors: ["#a0e0ff", "#3b8fc0"]
	},
	{
		id: "code-blocks",
		names: ["code blocks", "codeblocks"],
		exe: ["codeblocks"],
		petals: "six",
		colors: ["#ffbd5a", "#d07a14"]
	},
	{
		id: "scratch",
		names: ["scratch 3", "=scratch"],
		petals: "sun",
		colors: ["#ffd95a", "#e98a00"],
		ink: "#5a3600"
	},
	{
		id: "pseint",
		names: ["pseint"],
		exe: ["pseint"],
		petals: "daisy",
		colors: ["#ff9ec8", "#c9447a"]
	},
	{
		id: "thonny",
		names: ["thonny"],
		exe: ["thonny"],
		petals: "seven",
		colors: ["#8fd0ff", "#2a7ab8"]
	}
]);
