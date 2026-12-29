import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import {
	doneReminder,
	dueReminders,
	nextTime,
	putReminder,
	readReminders,
	REMINDER_TEXT_MAX,
	REMINDERS_KEY,
	REMINDERS_MAX,
	snoozeReminder,
	type Reminder
} from "../reminders";
import { useSettingsSync } from "./useSettingsSync";

// A sleeping PC stops the clock behind timers, so a long wait is taken in steps.
const MAX_WAIT_MS = 60_000;

/**
 * The saved reminders. One that is due stays in the list until it is done or
 * put off, so what came due with the PC off shows when Bloom is back.
 */
export function useReminders(enabled: boolean) {
	const [list, setList] = useState(() => readReminders(localStorage.getItem(REMINDERS_KEY)));
	const [now, setNow] = useState(() => Date.now());
	const listRef = useRef(list);
	listRef.current = list;

	useSettingsSync({
		[REMINDERS_KEY]: {
			set: (raw: unknown) => setList(readReminders(String(raw))),
			defaultValue: "[]",
			raw: true
		}
	});

	// One that repeats and is still there rings again at its next time.
	const next = list
		.map((reminder) => (reminder.at > now ? reminder.at : nextTime(reminder, now)))
		.filter(Number.isFinite)
		.sort((a, b) => a - b)[0];
	useEffect(() => {
		if (!enabled || next === undefined) return;
		let timer: ReturnType<typeof setTimeout>;
		// Between steps nobody hears: there is news only when one comes due.
		const wait = () => {
			const left = next - Date.now();
			timer = setTimeout(
				() => (Date.now() < next ? wait() : setNow(Date.now())),
				Math.min(MAX_WAIT_MS, Math.max(0, left))
			);
		};
		wait();
		return () => clearTimeout(timer);
	}, [enabled, next]);

	const save = (changed: Reminder[]) => {
		const value = JSON.stringify(changed);
		listRef.current = changed;
		setList(changed);
		localStorage.setItem(REMINDERS_KEY, value);
		invoke("save_setting", { key: REMINDERS_KEY, value }).catch(console.error);
	};

	return {
		list,
		due: enabled ? dueReminders(list, now) : [],
		add: (text: string, at: number, every?: string) => {
			if (listRef.current.length >= REMINDERS_MAX) return;
			const id = crypto.randomUUID();
			const reminder = { id, text: text.slice(0, REMINDER_TEXT_MAX), at, every };
			save(putReminder(listRef.current, reminder));
		},
		done: (reminder: Reminder) => save(doneReminder(listRef.current, reminder, Date.now())),
		remove: (id: string) => save(listRef.current.filter((reminder) => reminder.id !== id)),
		snooze: (reminder: Reminder, minutes: number) =>
			save(snoozeReminder(listRef.current, reminder, minutes, Date.now()))
	};
}
