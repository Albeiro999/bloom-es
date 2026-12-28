import { describe, expect, test } from "bun:test";
import { errorCode, errorMessage } from "../src/errorMessages";

describe("errorCode", () => {
	test("reads the prefix of the backend, whatever the detail", () => {
		expect(errorCode("ERR_IN_USE:E:\\")).toBe("ERR_IN_USE");
		expect(errorCode("ERR_NOT_FOUND")).toBe("ERR_NOT_FOUND");
		expect(errorCode(new Error("ERR_BUSY:setup"))).toBe("ERR_BUSY");
	});
	test("anything else has none", () => {
		for (const error of ["Please wait", "ERR_OTHER:x", "x ERR_BUSY:y", null, undefined])
			expect(errorCode(error)).toBeNull();
	});
});

test("a raw phrase of the backend never reaches the user", () => {
	expect(errorMessage("Failed to open", "Fallback")).toBe("Fallback");
	expect(errorMessage("ERR_BUSY:setup", "Fallback")).not.toContain("setup");
});
