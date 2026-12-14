<script lang="ts">
	import { STAT_COLORS, STAT_COLUMNS } from "../../data/constants";
	import type { StatBlock } from "../../data/types";
	import { statBarFraction, totalStat } from "../../utils/stats";

	let { stats }: { stats: StatBlock } = $props();
</script>

<div class="stat-bars">
	{#each STAT_COLUMNS as col (col.key)}
		<span class="bar-label">{col.label}</span>
		<span class="bar-value">{stats[col.key]}</span>
		<div class="bar-track">
			<div class="bar-fill" style:width="{statBarFraction(stats[col.key]) * 100}%" style:background={STAT_COLORS[col.key]}></div>
		</div>
	{/each}
	<div class="stat-total">
		<span class="stat-total-label">Total</span>
		<span class="stat-total-value">{totalStat(stats)}</span>
	</div>
</div>

<style>
	/* Each stat puts three bare cells in this one grid, so the label, number
	and track columns line up across every row. */
	.stat-bars {
		display: grid;
		/* Label and number columns fit their content: fixed 36px and 32px
		columns left "HP" ~44px from its "80" while "SpA" touched "100". */
		grid-template-columns: max-content max-content 1fr;
		align-items: center;
		row-gap: 4px;
		column-gap: 10px;
	}
	/* The total's label and number take the label and number columns, so the
	number sits under the stats'. Not one area spanning both with the number
	pushed to its end: neither item then makes room for the other, and with
	only two-digit stats (Bulbasaur) "318" overlapped "Total" by 3.5px. Here
	each column grows to fit its total item instead. */
	.stat-total {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: baseline;
		margin-top: 4px;
		padding-top: 6px;
		border-top: 1px solid var(--lk-border);
		font-weight: 700;
	}
	.stat-total-label {
		grid-column: 1;
		grid-row: 1;
		color: var(--lk-text);
		font-size: 0.85em;
		white-space: nowrap;
	}
	.stat-total-value {
		grid-column: 2;
		grid-row: 1;
		justify-self: end;
		font-family: var(--lk-font-code);
		font-size: 0.85em;
	}
	.bar-label {
		font-weight: 600;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.bar-value {
		text-align: right;
		font-family: var(--lk-font-code);
		font-size: 0.85em;
	}
	.bar-track {
		background: var(--lk-border);
		border-radius: 4px;
		height: 8px;
		overflow: hidden;
	}
	.bar-fill {
		height: 100%;
	}
</style>
