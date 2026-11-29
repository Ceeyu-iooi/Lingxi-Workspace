/* Used by Papilot ChipSelect (MIT). */
export const viewOf = (node?: Node | null): Window => node?.ownerDocument?.defaultView ?? window;
export const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && 'nodeType' in value && typeof (value as Node).contains === 'function';
