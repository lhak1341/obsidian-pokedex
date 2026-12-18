import { FONT_ROLE_KEYS, fontSourceOptions } from "./font-roles.js";
/**
 * The role's two rows, keyed by its saved keys (`fontBody`, `fontBodyCustom`).
 * The tab's `setControlValue` writes them (trim the family name) and must call
 * `refreshDomState()` after a source change, or the custom row keeps the
 * visibility it had before.
 */
export function fontRoleDefinitions(opts) {
    const keys = FONT_ROLE_KEYS[opts.role];
    return [
        {
            name: opts.name,
            desc: opts.desc,
            aliases: ['font', 'typeface'],
            control: { type: 'dropdown', key: keys.source, options: fontSourceOptions(opts.defaultLabel) },
        },
        {
            name: `Custom ${opts.name.toLowerCase()}`,
            visible: () => opts.settings()[keys.source] === 'custom',
            control: { type: 'text', key: keys.custom, placeholder: 'Font family name' },
        },
    ];
}
