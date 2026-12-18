import type { SettingDefinition } from 'obsidian';
import { type FontRole, type FontRoleSettings } from './font-roles.ts';
/** The saved keys the rows bind, so a tab that types its control keys can take the rows as they are. */
export type FontRoleKey = keyof FontRoleSettings;
export interface FontRoleDefinitionOptions {
    role: FontRole;
    name: string;
    desc: string;
    /** Label of the theme-following choice, such as `'Task default (theme fonts)'`. */
    defaultLabel?: string;
    /** The plugin's live settings, read on each render to show or hide the custom row. */
    settings: () => FontRoleSettings;
}
/**
 * The role's two rows, keyed by its saved keys (`fontBody`, `fontBodyCustom`).
 * The tab's `setControlValue` writes them (trim the family name) and must call
 * `refreshDomState()` after a source change, or the custom row keeps the
 * visibility it had before.
 */
export declare function fontRoleDefinitions(opts: FontRoleDefinitionOptions): SettingDefinition<FontRoleKey>[];
