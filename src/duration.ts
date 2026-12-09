const splitMs = (milliseconds: number): [number, number, number] => {
	const safe = Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
	const totalSeconds = Math.floor(safe / 1000);

	return [
		Math.floor(totalSeconds / 3600),
		Math.floor((totalSeconds % 3600) / 60),
		totalSeconds % 60,
	];
};

export const formatDuration = (milliseconds: number): string => {
	const [hours, minutes, seconds] = splitMs(milliseconds);

	const parts: string[] = [];

	if (hours > 0) {
		parts.push(`${hours}h`);
	}

	if (minutes > 0) {
		parts.push(`${minutes}m`);
	}

	parts.push(`${seconds}s`);

	return parts.join(" ");
};

export const formatClock = (milliseconds: number): string =>
	splitMs(milliseconds)
		.map((unit) => unit.toString().padStart(2, "0"))
		.join(":");
