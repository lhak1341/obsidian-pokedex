<script lang="ts">
	import { STAT_COLORS, STAT_COLUMNS } from "../../data/constants";
	import type { StatBlock } from "../../data/types";
	import { statBarFraction, totalStat } from "../../utils/stats";

	// A Team member's six base stats on its card, at the team's generation: Card
	// view's stat strip with each value under its bar, on the same scale and
	// colours. As tall as the box it is given, so it never sets the card's
	// height. A column's title names its stat.
	let { stats }: { stats: StatBlock } = $props();
</script>

<div class="member-stats" title={`Base stat total ${totalStat(stats)}`}>
	{#each STAT_COLUMNS as { key, label } (key)}
		<span class="stat-col" title={`${label} ${stats[key]}`}>
			<span class="visually-hidden">{label}</span>
			<span class="stat-track"><i style:--pkdx-bar={STAT_COLORS[key]} style:--pkdx-bar-height={statBarFraction(stats[key])}></i></span>
			<b>{stats[key]}</b>
		</span>
	{/each}
</div>

<style>
	.member-stats {
		display: flex;
		gap: 2px;
		min-width: 0;
		height: 100%;
	}
	.stat-col {
		position: relative;
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		min-width: 0;
	}
	.stat-track {
		display: flex;
		flex: 1;
		align-items: flex-end;
		min-height: 0;
	}
	.stat-track i {
		display: block;
		width: 100%;
		min-height: 2px;
		height: calc(var(--pkdx-bar-height) * 100%);
		border-radius: 2px 2px 0 0;
		background: var(--pkdx-bar);
	}
	.stat-col b {
		margin-top: 2px;
		/* Set, or a theme's bold colour (--bold-color) takes it. */
		color: var(--lk-text);
		font-size: 0.56rem;
		font-weight: 500;
		line-height: 1;
		letter-spacing: -0.05em;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	/* Half of a narrower card has no room for six three-digit values. */
	@container member (width < 220px) {
		.stat-col b {
			display: none;
		}
	}
	/* The narrow strip in a narrow phone card's head (TeamScreen's .head-stats). */
	@container member-head (width < 290px) {
		.stat-col b {
			display: none;
		}
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
