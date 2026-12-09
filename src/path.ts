import { join, resolve } from "node:path";

const appRoot = resolve(import.meta.dir, "..");

// `resolve` already returns absolute paths unchanged, so this is a one-liner.
export const convertRelativePath = (path: string): string =>
	resolve(appRoot, path);

export const safePathSegment = (value: string): string => {
	const cleaned = value.replace(/[^a-zA-Z0-9_.@-]/g, "_");

	return cleaned === "" || /^\.+$/.test(cleaned) ? `_${cleaned}` : cleaned;
};

export const accountDataDirectory = (
	directory: string,
	account: string,
): string => {
	return convertRelativePath(join(directory, safePathSegment(account)));
};
