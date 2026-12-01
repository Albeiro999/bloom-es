import { describe, expect, test } from "bun:test";
import {
	advancePomodoro,
	calendarPanelWidth,
	nextPhase,
	PHASE_SECONDS,
	timerButtonLabelKey,
	type PomodoroState
} from "../src/pomodoro";

describe("advancePomodoro", () => {
	test("pasa a la fase siguiente y carga sus segundos", () => {
		expect(advancePomodoro({ phase: "work", round: 1 })).toEqual({
			state: { phase: "short-break", round: 1 },
			seconds: 300
		});
	});
	test("el descanso largo vuelve a trabajo en la ronda 1 con 25 min", () => {
		expect(advancePomodoro({ phase: "long-break", round: 4 })).toEqual({
			state: { phase: "work", round: 1 },
			seconds: 1500
		});
	});
});

describe("nextPhase", () => {
	test("trabajo pasa a descanso corto en la misma ronda", () => {
		expect(nextPhase({ phase: "work", round: 1 })).toEqual({ phase: "short-break", round: 1 });
	});
	test("descanso corto pasa a trabajo en la ronda siguiente", () => {
		expect(nextPhase({ phase: "short-break", round: 1 })).toEqual({ phase: "work", round: 2 });
	});
	test("el trabajo de la ronda 4 pasa a descanso largo", () => {
		expect(nextPhase({ phase: "work", round: 4 })).toEqual({ phase: "long-break", round: 4 });
	});
	test("el descanso largo vuelve a la ronda 1", () => {
		expect(nextPhase({ phase: "long-break", round: 4 })).toEqual({ phase: "work", round: 1 });
	});
	test("la ronda siempre queda entre 1 y 4 en muchos ciclos", () => {
		let s: PomodoroState = { phase: "work", round: 1 };
		for (let i = 0; i < 50; i++) {
			s = nextPhase(s);
			expect(s.round).toBeGreaterThanOrEqual(1);
			expect(s.round).toBeLessThanOrEqual(4);
		}
	});
});

describe("PHASE_SECONDS", () => {
	test("25 min, 5 min y 15 min", () => {
		expect(PHASE_SECONDS).toEqual({ work: 1500, "short-break": 300, "long-break": 900 });
	});
});

describe("calendarPanelWidth", () => {
	test("con temporizador usa el ancho de dos columnas", () => {
		expect(calendarPanelWidth(true)).toBe(480);
	});
	test("sin temporizador usa el ancho del calendario solo", () => {
		expect(calendarPanelWidth(false)).toBe(260);
	});
});

describe("timerButtonLabelKey", () => {
	const base = { running: false, seconds: 0, finished: false, pomodoro: false };
	test("corriendo pausa", () => {
		expect(timerButtonLabelKey({ ...base, running: true, seconds: 5 })).toBe("notch.calendar.pause");
	});
	test("pausado reanuda", () => {
		expect(timerButtonLabelKey({ ...base, seconds: 5 })).toBe("notch.calendar.resume");
	});
	test("terminado sin Pomodoro reinicia", () => {
		expect(timerButtonLabelKey({ ...base, finished: true })).toBe("notch.calendar.restart");
	});
	test("terminado con Pomodoro dice siguiente fase", () => {
		expect(timerButtonLabelKey({ ...base, finished: true, pomodoro: true })).toBe(
			"notch.pomodoro.next"
		);
	});
	test("en reposo inicia", () => {
		expect(timerButtonLabelKey(base)).toBe("notch.calendar.start");
	});
});
