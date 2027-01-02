#!/usr/bin/env node
// Enforce the import and module-ownership boundaries from ARCHITECTURE.md §9.2,
// §9.3, §8.3 and §14.
//
// Three classes of rule:
//   1. Workspace: a portal may not import another portal or the server; the
//      shared package stays framework-free.
//   2. Server modules: exactly twelve modules, one public `index.ts` each, no
//      cross-module repository or table access, no cycles, and activity
//      modules carry no code until their owning phase.
//   3. Frontend source: `src/features` has exactly the nine frontend module
//      boundaries, each with an `index.ts`, and a feature never imports another
//      feature's internals.
//
// Usage:
//   node scripts/lint-boundaries.mjs
//   node scripts/lint-boundaries.mjs --root <fixture-dir>   # seeded proofs

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

const rootArgument = process.argv.indexOf("--root")
const root =
  rootArgument !== -1 && process.argv[rootArgument + 1]
    ? path.resolve(process.argv[rootArgument + 1])
    : process.cwd()

const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".cts"])

const MODULES = [
  "identity",
  "profile",
  "market",
  "services",
  "errands",
  "logistics",
  "finance",
  "messaging",
  "admin",
  "platform",
  "engineering",
  "security",
  "lab",
]

/**
 * Modules allowed to contain code. All twelve architecture modules now have
 * an owning programme (the original ten plus engineering update management and
 * HSI security intelligence). The remaining guard still rejects any code placed
 * in an unknown module folder.
 */
const CODE_MODULES = new Set([
  "identity",
  "profile",
  "platform",
  "admin",
  "finance",
  "services",
  "market",
  "errands",
  "messaging",
  "logistics",
  "engineering",
  "security",
  "lab",
])

const modulesRoot = path.join(root, "server", "src", "modules")

/**
 * Frontend feature boundaries (ARCHITECTURE.md §8.3, §14.1). `platform` is a
 * server-only module; the nine user-facing modules each own a folder under
 * `src/features`. A feature imports shared packages and its own files, never
 * another feature's internals.
 */
const FRONTEND_MODULES = [
  "identity",
  "profile",
  "market",
  "services",
  "errands",
  "logistics",
  "finance",
  "messaging",
  "admin",
]

/** Workspace packages named by ARCHITECTURE.md §14.1. */
const WORKSPACE_PACKAGES = ["api-client", "design", "shared"]

function walk(directory, output) {
  const entries = readdirSync(directory)
  for (const entry of entries) {
    if (entry === "node_modules" || entry === "dist" || entry.startsWith(".")) continue
    const full = path.join(directory, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      walk(full, output)
    } else if (sourceExtensions.has(path.extname(full))) {
      output.push(full)
    }
  }
}

const files = []
for (const directory of ["apps", "packages", "server"]) {
  const full = path.join(root, directory)
  try {
    if (statSync(full).isDirectory()) walk(full, files)
  } catch {
    // A workspace folder may not exist yet; nothing to check.
  }
}

const frontendFiles = []
const srcRoot = path.join(root, "src")
if (existsSync(srcRoot)) {
  walk(srcRoot, frontendFiles)
}

function areaOf(file) {
  const relative = path.relative(root, file).split(path.sep).join("/")
  if (relative.startsWith("apps/")) return "app"
  if (relative.startsWith("server/")) return "server"
  if (relative.startsWith("packages/shared/")) return "shared"
  if (relative.startsWith("packages/design/")) return "design"
  if (relative.startsWith("packages/api-client/")) return "api-client"
  return "other"
}

const rules = [
  {
    area: "app",
    pattern: /from\s+['"](@hivorr\/app-|@hivorr\/server)/,
    message: "an app may not import another app or the server",
  },
  {
    area: "app",
    pattern: /from\s+['"](?:\.\.?\/)+(?:\.\.\/)*(?:apps|server)\//,
    message: "an app may not import another app or the server by path",
  },
  {
    area: "app",
    pattern: /from\s+['"](?:\.\.?\/)+(?:\.\.\/)*src\//,
    message: "an app may not import the prototype source by path; use @hivorr/design",
  },
  {
    area: "server",
    pattern: /from\s+['"](@hivorr\/app-|(?:\.\.?\/)+(?:\.\.\/)*apps\/)/,
    message: "the server may not import a portal application",
  },
  {
    area: "shared",
    pattern: /from\s+['"](react|react-dom|@hivorr\/|node:)/,
    message: "the shared package must stay framework-free and server-free",
  },
  {
    area: "design",
    pattern: /from\s+['"](@hivorr\/server|@hivorr\/app-)/,
    message: "the design package may not import the server or an app",
  },
  {
    area: "api-client",
    pattern: /from\s+['"](@hivorr\/server|@hivorr\/app-)/,
    message: "the api-client may not import the server or an app",
  },
]

const violations = []

for (const file of files) {
  const area = areaOf(file)
  const contents = readFileSync(file, "utf8")
  const lines = contents.split("\n")
  for (const rule of rules) {
    if (rule.area !== area) continue
    lines.forEach((line, index) => {
      if (rule.pattern.test(line)) {
        violations.push(
          `${path.relative(root, file)}:${index + 1} - ${rule.message}\n    ${line.trim()}`,
        )
      }
    })
  }
}

// --- Server module boundaries ------------------------------------------------

function relativeToModules(absolute) {
  const relative = path.relative(modulesRoot, absolute).split(path.sep).join("/")
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined
  return relative
}

function moduleOf(absolute) {
  const relative = relativeToModules(absolute)
  if (relative === undefined) return undefined
  const [name] = relative.split("/")
  return name || undefined
}

function lineOf(contents, index) {
  return contents.slice(0, index).split("\n").length
}

/** Collect static, dynamic and side-effect import/require specifiers with offsets. */
function importSpecifiers(contents) {
  const found = []
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\s+["']([^"']+)["']/g,
  ]
  for (const pattern of patterns) {
    let match
    while ((match = pattern.exec(contents)) !== null) {
      found.push({ specifier: match[1], index: match.index })
    }
  }
  return found
}

/** Mapbox SDK/package specifiers are never allowed outside the integration. */
function isMapboxPackage(specifier) {
  return /^(?:@mapbox\/|mapbox(?:-|$))/i.test(specifier)
}

/** Resolve a relative specifier to the Mapbox integration folder. */
function resolvesToMapboxIntegration(root, fromFile, specifier) {
  if (!specifier.startsWith(".")) return false
  const target = path.resolve(path.dirname(fromFile), specifier)
  const relative = path
    .relative(path.join(root, "server", "src", "integrations", "mapbox"), target)
    .split(path.sep)
    .join("/")
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
}

function isModuleIndex(absolute, module) {
  const relative = path.relative(path.join(modulesRoot, module), absolute).split(path.sep).join("/")
  return relative === "" || relative === "index" || relative === "index.ts"
}

function isRepositoryPath(relative) {
  return /(^|\/)repository(\/|$)|\.repository(\.|$)/.test(relative)
}

const SERVER_MODULES_EXIST = existsSync(modulesRoot)

if (existsSync(path.join(root, "server"))) {
  if (!SERVER_MODULES_EXIST) {
    violations.push("server/src/modules: missing; the twelve module boundaries are required")
  } else {
    const present = readdirSync(modulesRoot).filter((entry) =>
      statSync(path.join(modulesRoot, entry)).isDirectory(),
    )

    for (const module of MODULES) {
      const directory = path.join(modulesRoot, module)
      if (!present.includes(module)) {
        violations.push(
          `server/src/modules/${module}: missing module folder (ARCHITECTURE.md §9.2)`,
        )
        continue
      }
      if (!existsSync(path.join(directory, "index.ts"))) {
        violations.push(`server/src/modules/${module}: missing public index.ts`)
      }
    }

    for (const entry of present) {
      if (!MODULES.includes(entry)) {
        violations.push(
          `server/src/modules/${entry}: unknown module folder; the architecture defines twelve`,
        )
      }
    }

    const edges = new Map(MODULES.map((module) => [module, new Set()]))

    for (const file of files) {
      const module = moduleOf(file)
      if (!module) continue

      const contents = readFileSync(file, "utf8")
      const relativeFile = path.relative(root, file).split(path.sep).join("/")
      const relativeWithinModule = path
        .relative(path.join(modulesRoot, module), file)
        .split(path.sep)
        .join("/")

      if (!CODE_MODULES.has(module) && relativeWithinModule !== "index.ts") {
        violations.push(
          `${relativeFile} - module "${module}" is a boundary only during EP-01; it may contain index.ts and nothing else`,
        )
      }

      for (const imported of importSpecifiers(contents)) {
        if (
          isMapboxPackage(imported.specifier) ||
          resolvesToMapboxIntegration(root, file, imported.specifier)
        ) {
          violations.push(
            `${relativeFile}:${lineOf(contents, imported.index)} - module "${module}" may not import Mapbox directly; consume the platform GeoProvider interface\n    ${imported.specifier}`,
          )
        }
      }

      for (const match of contents.matchAll(/from\s+["']([^"']+)["']/g)) {
        const specifier = match[1]
        if (!specifier.startsWith(".")) continue

        const target = path.resolve(path.dirname(file), specifier)
        const targetModule = moduleOf(target)
        if (!targetModule || targetModule === module) continue

        const relativeTarget = path
          .relative(path.join(modulesRoot, targetModule), target)
          .split(path.sep)
          .join("/")
        const line = lineOf(contents, match.index ?? 0)

        if (isRepositoryPath(relativeTarget)) {
          violations.push(
            `${relativeFile}:${line} - module "${module}" may not import another module's repository; use "${targetModule}/index.ts"\n    ${specifier}`,
          )
          continue
        }

        if (!isModuleIndex(target, targetModule)) {
          violations.push(
            `${relativeFile}:${line} - module "${module}" may only import "${targetModule}" through its public index\n    ${specifier}`,
          )
          continue
        }

        edges.get(module)?.add(targetModule)
      }

      if (relativeFile.endsWith(".controller.ts")) {
        if (/\.query\s*\(/.test(contents)) {
          violations.push(
            `${relativeFile} - a controller may not execute SQL; move the query to the service or repository`,
          )
        }
        for (const match of contents.matchAll(/from\s+["']([^"']+)["']/g)) {
          if (isRepositoryPath(match[1])) {
            violations.push(`${relativeFile} - a controller may not import a repository`)
          }
        }
      }

      const tablePattern =
        /\b(?:insert\s+into|update|delete\s+from|from|join)\s+(identity|profile|market|services|errands|logistics|finance|messaging|admin|platform|engineering|security|lab)\.([a-z_][a-z0-9_]*)/gi
      let tableMatch
      while ((tableMatch = tablePattern.exec(contents)) !== null) {
        const [statement, schema, table] = tableMatch
        // `schema.function(` is a public function call, not table access.
        if (contents[tableMatch.index + statement.length] === "(") continue
        if (schema.toLowerCase() === module) continue
        violations.push(
          `${relativeFile}:${lineOf(contents, tableMatch.index)} - module "${module}" may not access ${schema}.${table} directly; call the "${schema}" module interface`,
        )
      }
    }

    const cycle = findCycle(edges)
    if (cycle) {
      violations.push(
        `server/src/modules: dependency cycle ${cycle.join(" -> ")}; replace one edge with a domain event (ARCHITECTURE.md §9.3)`,
      )
    }
  }
}

function findCycle(edges) {
  const state = new Map()
  const stack = []
  let cycle

  function visit(node) {
    if (cycle) return
    state.set(node, 1)
    stack.push(node)
    for (const next of edges.get(node) ?? []) {
      if (state.get(next) === 1) {
        cycle = [...stack.slice(stack.indexOf(next)), next]
        return
      }
      if (!state.get(next)) visit(next)
    }
    stack.pop()
    state.set(node, 2)
  }

  for (const node of MODULES) {
    if (!state.get(node)) visit(node)
  }
  return cycle
}

// --- Frontend feature boundaries --------------------------------------------

const featuresRoot = path.join(srcRoot, "features")

function frontendModuleOf(absolute) {
  const relative = path.relative(featuresRoot, absolute).split(path.sep).join("/")
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined
  const [name] = relative.split("/")
  return name || undefined
}

if (existsSync(srcRoot)) {
  if (!existsSync(featuresRoot)) {
    violations.push("src/features: missing; the frontend module boundaries are required")
  } else {
    const present = readdirSync(featuresRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()

    for (const module of FRONTEND_MODULES) {
      const directory = path.join(featuresRoot, module)
      if (!present.includes(module)) {
        violations.push(
          `src/features/${module}: missing module folder (ARCHITECTURE.md §8.3, §14.1)`,
        )
        continue
      }
      if (!existsSync(path.join(directory, "index.ts"))) {
        violations.push(`src/features/${module}: missing public index.ts`)
      }
    }

    for (const entry of present) {
      if (!FRONTEND_MODULES.includes(entry)) {
        violations.push(
          `src/features/${entry}: unknown feature folder; ARCHITECTURE.md §14.1 defines ${FRONTEND_MODULES.join(", ")}`,
        )
      }
    }

    const appShellsRoot = path.join(srcRoot, "app", "shells")
    if (!existsSync(appShellsRoot)) {
      violations.push("src/app/shells: missing extracted shells directory (ARCHITECTURE.md §14.1)")
    }
    if (!existsSync(path.join(srcRoot, "app", "routes.tsx"))) {
      violations.push("src/app/routes.tsx: missing route table (ARCHITECTURE.md §14.1)")
    }
    if (!existsSync(path.join(srcRoot, "components"))) {
      violations.push(
        "src/components: missing app-level components directory (ARCHITECTURE.md §14.1)",
      )
    }
    if (existsSync(path.join(srcRoot, "app", "components"))) {
      violations.push(
        "src/app/components: components must live in src/components, not under src/app (ARCHITECTURE.md §14.1)",
      )
    }

    for (const file of frontendFiles) {
      const relativeFile = path.relative(root, file).split(path.sep).join("/")
      const contents = readFileSync(file, "utf8")

      for (const imported of importSpecifiers(contents)) {
        if (
          isMapboxPackage(imported.specifier) ||
          resolvesToMapboxIntegration(root, file, imported.specifier)
        ) {
          violations.push(
            `${relativeFile}:${lineOf(contents, imported.index)} - frontend source may not import Mapbox directly; consume the server platform geo interface\n    ${imported.specifier}`,
          )
        }
      }

      const module = frontendModuleOf(file)
      if (!module || !FRONTEND_MODULES.includes(module)) continue

      for (const match of contents.matchAll(/from\s+["']([^"']+)["']/g)) {
        const specifier = match[1]
        let target
        if (specifier.startsWith(".")) {
          target = path.resolve(path.dirname(file), specifier)
        } else if (specifier.startsWith("@/features/")) {
          target = path.join(srcRoot, specifier.slice(2))
        } else {
          continue
        }
        const targetModule = frontendModuleOf(target)
        if (!targetModule || targetModule === module) continue
        if (!FRONTEND_MODULES.includes(targetModule)) continue
        violations.push(
          `${relativeFile}:${lineOf(contents, match.index ?? 0)} - feature "${module}" may not import another feature's internals ("${targetModule}"); move shared behaviour to a package (ARCHITECTURE.md §14.3, §14.4)\n    ${specifier}`,
        )
      }
    }

    // Narrow recorded EP-04-054 exception: shared commerce presentation lives
    // under `src/components/commerce` (separate from the dormant shadcn kit
    // under `src/components/ui`). It may import only its own files, workspace
    // packages/icons and the app client helpers; no feature or shell coupling.
    const commerceRoot = path.join(srcRoot, "components", "commerce")
    const allowedAppHelpers = new Set([
      path.join(srcRoot, "app", "client.ts"),
      path.join(srcRoot, "app", "expect-result.ts"),
      path.join(srcRoot, "app", "denial-from.ts"),
    ])
    if (existsSync(commerceRoot)) {
      for (const file of frontendFiles) {
        const relativeToCommerce = path.relative(commerceRoot, file)
        if (relativeToCommerce.startsWith("..") || path.isAbsolute(relativeToCommerce)) continue
        const relativeFile = path.relative(root, file).split(path.sep).join("/")
        const contents = readFileSync(file, "utf8")
        for (const imported of importSpecifiers(contents)) {
          const specifier = imported.specifier
          if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue
          const target = specifier.startsWith("@/")
            ? path.join(srcRoot, specifier.slice(2))
            : path.resolve(path.dirname(file), specifier)
          const withinCommerce =
            target === commerceRoot ||
            (!path.relative(commerceRoot, target).startsWith("..") &&
              !path.isAbsolute(path.relative(commerceRoot, target)))
          const allowedHelper = [...allowedAppHelpers].some(
            (helper) => target === helper || target === helper.replace(/\.ts$/, ""),
          )
          if (withinCommerce || allowedHelper) continue
          violations.push(
            `${relativeFile}:${lineOf(contents, imported.index)} - shared commerce presentation may import only packages, its own files and app client helpers (EP-04-054 recorded narrow exception; separate from dormant src/components/ui)\n    ${specifier}`,
          )
        }
      }
    }

    // Shared commerce has a single public surface: other frontend files may
    // import the folder index but never deep-import its internals.
    if (existsSync(commerceRoot)) {
      for (const file of frontendFiles) {
        const relativeToCommerce = path.relative(commerceRoot, file)
        if (!relativeToCommerce.startsWith("..") && !path.isAbsolute(relativeToCommerce)) continue
        const relativeFile = path.relative(root, file).split(path.sep).join("/")
        const contents = readFileSync(file, "utf8")
        for (const imported of importSpecifiers(contents)) {
          const specifier = imported.specifier
          if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue
          const target = specifier.startsWith("@/")
            ? path.join(srcRoot, specifier.slice(2))
            : path.resolve(path.dirname(file), specifier)
          const relativeTarget = path.relative(commerceRoot, target)
          if (relativeTarget.startsWith("..") || path.isAbsolute(relativeTarget)) continue
          if (
            relativeTarget === "" ||
            relativeTarget === "index.ts" ||
            relativeTarget === "index"
          ) {
            continue
          }
          violations.push(
            `${relativeFile}:${lineOf(contents, imported.index)} - frontend files may not deep-import shared commerce internals; use the single public index (EP-04-054)\n    ${specifier}`,
          )
        }
      }
    }
  }
}

const packagesRoot = path.join(root, "packages")
if (existsSync(packagesRoot)) {
  const present = readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  for (const entry of present) {
    if (!WORKSPACE_PACKAGES.includes(entry)) {
      violations.push(
        `packages/${entry}: unknown workspace package; ARCHITECTURE.md §14.1 defines ${WORKSPACE_PACKAGES.join(", ")}`,
      )
    }
  }
}

if (violations.length > 0) {
  console.error("lint:boundaries: found boundary violations\n")
  for (const violation of violations) console.error(violation)
  process.exit(1)
}

console.log(
  `lint:boundaries: OK - ${files.length} workspace source file(s), ${frontendFiles.length} frontend source file(s) and ${MODULES.length} server module(s) checked`,
)
