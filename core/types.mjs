/**
 * Shared JSDoc type definitions for Polyprism core engine and host adapters.
 * @module core/types
 */

/**
 * @typedef {'dark' | 'light'} ThemeAppearance
 */

/**
 * @typedef {Object} ThemePalette
 * @property {{ base: string, panel: string, elevated: string, overlay: string }} surface
 * @property {{ primary: string, secondary: string, muted: string }} text
 * @property {{ primary: string, hover: string, foreground: string }} accent
 * @property {{ subtle: string, default: string, strong: string }} border
 * @property {{ info: string, success: string, warning: string, danger: string }} status
 * @property {{ background: string, text: string }} code
 */

/**
 * @typedef {Object} ThemeTypography
 * @property {string} sans
 * @property {string} mono
 * @property {string} baseSize
 * @property {string} lineHeight
 */

/**
 * @typedef {Object} ThemeGeometry
 * @property {string} radiusSm
 * @property {string} radiusMd
 * @property {string} radiusLg
 * @property {'compact' | 'comfortable' | 'spacious' | string} density
 */

/**
 * @typedef {Object} ThemeMotion
 * @property {string} durationFast
 * @property {string} durationNormal
 * @property {string} easing
 */

/**
 * @typedef {Object} ThemeSpec
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {ThemeAppearance} appearance
 * @property {ThemePalette} palette
 * @property {ThemeTypography} typography
 * @property {ThemeGeometry} geometry
 * @property {ThemeMotion} motion
 */

/**
 * @typedef {Object} HostTokenMap
 * @property {Record<string, unknown>} [$meta]
 * @property {Record<string, string | string[]>} variables
 * @property {Record<string, string>} [staticVariables]
 * @property {string | string[]} [shadowPatches]
 */

/**
 * @typedef {Object} CdpEndpoint
 * @property {boolean} ok
 * @property {number} [port]
 * @property {string} [wsPath]
 * @property {string} [browserWsUrl]
 * @property {string} [reason]
 * @property {string} filePath
 */

/**
 * @typedef {Object} CdpTarget
 * @property {string} id
 * @property {string} type
 * @property {string} title
 * @property {string} url
 * @property {string} [webSocketDebuggerUrl]
 */

/**
 * @typedef {Object} ContrastCheckItem
 * @property {string} pair
 * @property {string} fg
 * @property {string} bg
 * @property {number} ratio
 * @property {number} threshold
 * @property {boolean} pass
 */

/**
 * @typedef {Object} WcagAuditResult
 * @property {boolean} ok
 * @property {ThemeAppearance} appearance
 * @property {ContrastCheckItem[]} checks
 */

/**
 * @typedef {Object} CompileResult
 * @property {string} themeId
 * @property {ThemeAppearance} appearance
 * @property {string} antiFoucBg
 * @property {string} mainCss
 * @property {string} shadowCss
 * @property {{
 *   polyprismVarCount: number,
 *   mappedHostVarCount: number,
 *   mappedHostVars: string[],
 *   unmappedTokens: string[],
 *   unknownTokenRefs: string[],
 *   safeMode: boolean
 * }} stats
 */

/**
 * @typedef {Object} HostEnvironmentInfo
 * @property {string} hostId
 * @property {string} platform
 * @property {string} userDataDir
 * @property {boolean} userDataExists
 * @property {string | null} executablePath
 * @property {CdpEndpoint} cdpEndpoint
 * @property {Array<{ name: string, path: string, kind: 'antigravity' | 'antigravity-ide' }>} shortcuts
 * @property {string[]} siblingPlugins
 */

/**
 * @typedef {Object} HostAdapter
 * @property {string} id
 * @property {string} name
 * @property {() => Promise<HostEnvironmentInfo>} detectEnvironment
 * @property {(targets: CdpTarget[]) => CdpTarget[]} filterTargets
 * @property {() => Promise<HostTokenMap>} loadTokenMap
 * @property {() => Promise<string>} loadPatchesCss
 */

export {};
