import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const root = process.cwd();
export default defineConfig({
  define: {
    __LINGXI_VERSION__: JSON.stringify(
      readFileSync(resolve(root, "VERSION"), "utf8").trim(),
    ),
  },
  root: resolve(root, "frontend/app"),
  publicDir: resolve(root, "static"),
  plugins: [
    {name:"lingxi-design-source",generateBundle(){this.emitFile({type:"asset",fileName:"design.md",source:readFileSync(resolve(root,"DESIGN.md"),"utf8")});}},
    react(),
    vue({ include: /GitTimeline\.vue$/ }),
    {
      name: "lingxi-interaction-runtime",
      resolveId(id) {
        if(id === "virtual:lingxi-interface-styles")return resolve(root,"src/shared/interface-styles.ts");
        if(id === "virtual:lingxi-count-motion")return resolve(root,"frontend/app/count-motion.ts");
        if(id === "virtual:lingxi-number-motion")return resolve(root,"frontend/app/number-motion.ts");
        if(id === "virtual:lingxi-theme-presets")return resolve(root,"src/shared/theme-presets.ts");
        if(id === "virtual:lingxi-accent-colors")return resolve(root,"src/shared/accent-colors.ts");
        if (id === "virtual:lingxi-runtime") return "\0lingxi-runtime";
        if (id === "virtual:lingxi-standalone") return "\0lingxi-standalone";
        if (id === "virtual:lingxi-appearance") return "\0lingxi-appearance";
      },
      load(id) {
        if (!["\0lingxi-runtime", "\0lingxi-standalone", "\0lingxi-appearance"].includes(id)) return;
        const standalone = id !== "\0lingxi-runtime",
          appearanceOnly = id === "\0lingxi-appearance",
          order = appearanceOnly ? ["theme.ts", "rounded-selects.ts"] : standalone
            ? [
                "theme.ts",
                "ui-core.ts",
                "usage-charts.ts",
                "rounded-selects.ts",
                "standalone-ui.ts",
              ]
            : (JSON.parse(
                readFileSync(
                  resolve(root, "frontend/app/controller-order.json"),
                  "utf8",
                ),
              ) as string[]),
          source = order
            .map((file) =>
              readFileSync(
                resolve(root, "frontend/compat", file),
                "utf8",
              ).replace(/^\/\/ @ts-nocheck\s*/, "").replace(/^import .*?;\s*$/gm, ""),
            )
            .join("\n;\n");
        return `import {interfaceStyles,interfaceStyle} from "virtual:lingxi-interface-styles";
import {compareTable,sortableHeaders,sessionShell,mountSessionTree,resetSessionTree,cancelSessionDetails} from "../../frontend/app/usage-sessions";
import {heatLevel,inspectMatrix,segmentedBar} from "../../frontend/app/workbench-charts";
import {agendaBucket, agendaDay, agendaOrder, agendaLabels} from "../../frontend/app/task-agenda"; import {accountRingsHTML} from "../../frontend/app/quota-arcs"; import {helpButton} from "../../frontend/app/help"; import {designPalette} from "../../src/shared/design-palette"; import {presentActivity} from "../../frontend/app/usage-activity-morph"; import {formatCount,formatRate,compactCount,tokenCountTitle} from "../../src/shared/session-usage"; import {isNamedUserSession} from "../../src/shared/session-visibility"; import {skillCategories} from "../../src/shared/skill-presentation"; import {extraAgentSources,extraAgentIds,isExtraAgent} from "../../src/shared/local-agent-sources"; import {decimalAxis} from "../../src/shared/chart-scale"; import {animateNumber} from "virtual:lingxi-number-motion"; import {animateCount,animateExactCount} from "virtual:lingxi-count-motion"; import {modelFamilies} from "../../src/shared/model-families"; import {modelBrand} from "../../src/shared/model-brand"; import {quotaWindows as readQuotaWindows} from "../../src/shared/usage-presentation"; import {marked} from "marked"; import DOMPurify from "dompurify"; import {themePresets,presetPalette} from "virtual:lingxi-theme-presets"; import {accentColors} from "virtual:lingxi-accent-colors"; export function ${appearanceOnly ? "installAppearance" : standalone ? "installStandalone" : "installRuntime"}(){\nfunction onReady(callback){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',callback,{once:true});else queueMicrotask(()=>callback(new Event('DOMContentLoaded')));}\n${source}\n${standalone ? "" : "return appReady.then(()=>({render,refresh,getUser:()=>user}));"}\n}`;
      },
    },
  ],
  build: {
    outDir: resolve(root, ".runtime/web-ui"),
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
    rolldownOptions: {
      input: {
        app: resolve(root, "frontend/app/index.html"),
        kit: resolve(root, "frontend/app/ui-kit.html"),
        preview: resolve(root, "frontend/app/preview.html"),
        previewDark: resolve(root, "frontend/app/preview-dark.html"),
        prices: resolve(root, "frontend/app/prices.html"),
        developer: resolve(root,"frontend/app/developer.html"),
        gitTimeline: resolve(root, "frontend/app/git-timeline.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: { "/api": { target: process.env.WORKBENCH_DEV_API || `http://127.0.0.1:${process.env.WORKBENCH_PORT || "8765"}`, changeOrigin: true } },
  },
});
