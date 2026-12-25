const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-13" as "13 Dec 2026". Read as text, never through Date: midnight UTC
// is the day before west of Greenwich.
export function formatDay(isoDay: string): string {
	const [year, month, day] = isoDay.split("-").map(Number);
	return `${day} ${MONTHS[month - 1]} ${year}`;
}
