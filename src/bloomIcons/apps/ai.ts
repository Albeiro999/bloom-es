import { withSymbols } from "../symbols";

export const ai = withSymbols("ai", [
	{ id: "claude", names: ["claude"], petals: "sun", colors: ["#e59a78", "#c4593a"] },
	{ id: "chatgpt", names: ["chatgpt", "chat gpt"], petals: "six", colors: ["#86b3a6", "#17433b"] },
	{ id: "gemini", names: ["gemini"], petals: "eight", colors: ["#8ab4f8", "#4285f4", "#a86bf0"] },
	{
		id: "copilot",
		names: ["microsoft copilot", "copilot cli", "copilot"],
		exe: ["copilot"],
		petals: "seven",
		colors: ["#8fe0f5", "#2f7df0", "#7a4fe0"]
	},
	{
		id: "codex",
		names: ["codex", "openai codex"],
		petals: "clover",
		colors: ["#9aa6bd", "#2b3446"]
	},
	{ id: "perplexity", names: ["perplexity"], petals: "daisy", colors: ["#5ed6cf", "#1f8a86"] },
	{ id: "grok", names: ["grok"], petals: "five", colors: ["#a6a29c", "#2c2a28"] },
	{
		id: "deepseek",
		names: ["deepseek", "deep seek"],
		petals: "seven",
		colors: ["#7f98ff", "#4d6bfe"]
	},
	{
		id: "mistral",
		names: ["mistral", "le chat", "mistral le chat"],
		petals: "eight",
		colors: ["#ffd27a", "#ff7a1a"],
		ink: "#4a1d00"
	},
	{ id: "ollama", names: ["ollama"], petals: "six", colors: ["#9aa0ab", "#2b2e35"] },
	{ id: "lm-studio", names: ["lm studio"], petals: "seven", colors: ["#b9a5ff", "#5a3fe0"] },
	{
		id: "midjourney",
		names: ["midjourney", "mid journey"],
		petals: "clover",
		colors: ["#a4a9c2", "#2f3350"]
	},
	{
		id: "hermes",
		names: ["hermes agent", "=hermes"],
		petals: "eight",
		colors: ["#d6bd8c", "#55401f"]
	},
	{
		id: "notebooklm",
		names: ["notebooklm", "notebook lm"],
		petals: "clover",
		colors: ["#cdb8ff", "#8a64e8"]
	},
	{
		id: "huggingface",
		names: ["hugging face", "huggingface"],
		petals: "six",
		colors: ["#ffe27a", "#ffb020"],
		ink: "#5a3200"
	},
	{
		id: "opencode",
		names: ["opencode", "open code"],
		petals: "clover",
		colors: ["#7d8fa6", "#222a36"]
	},
	{ id: "poe", names: ["=poe", "poe ai"], petals: "eight", colors: ["#ff9ecb", "#d6457f"] },
	{
		id: "character-ai",
		names: ["character ai", "character.ai"],
		petals: "daisy",
		colors: ["#9be7ff", "#2a9fd6"]
	},
	{
		id: "comfyui",
		names: ["comfyui", "comfy ui"],
		petals: "clover",
		colors: ["#8fa2ff", "#2a35b8"]
	},
	{ id: "jan", names: ["=jan"], petals: "seven", colors: ["#a7d8ff", "#3c8fdd"] },
	{ id: "manus", names: ["manus"], petals: "six", colors: ["#b3a89e", "#38302c"] }
]);
