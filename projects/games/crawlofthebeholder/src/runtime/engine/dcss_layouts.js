// Compact adaptations of DCSS layout_basic, layout_cave_pods, and the
// Swamp/Shoals heightmap builders. See SPEC.md for source paths and departures.
// DCSS: Copyright 1997-2025 Linley Henzell, the dev team and contributors.
// Adapted algorithms are distributed under GPL-2.0-or-later; see vendor/crawl/LICENSE.
(function () {
  window.CotBRuntime.installDcssLayouts = function (context) {
    const PROFILES = CrawlMap.profiles;
    const steps = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    // Maximum dry steps from entry to exit: small expedition, campaign, broad branch.
    const ROUTE_STEPS = { short: 18, campaign: 24, broad: 48 };
    const layoutRouteLimit = (width) => width > 24 ? ROUTE_STEPS.broad : width <= 18 ? ROUTE_STEPS.short : ROUTE_STEPS.campaign;
    const key = (p) => `${p.x},${p.y}`;
    const interior = (g, x, y) => y > 0 && y < g.length - 1 && x > 0 && x < g[0].length - 1;

    const layoutDistances = CrawlMap.layoutDistances;

    function connectVaultEntry(grid, room, width, height, start) {
      const reached = layoutDistances(grid, start);
      const inside = (x, y) => x >= room.x && y >= room.y && x < room.x + width && y < room.y + height;
      const queue = [];
      const seen = new Set();
      for (let y = room.y; y < room.y + height; y += 1) for (let x = room.x; x < room.x + width; x += 1) {
        if (grid[y][x] === "+") {
          for (const [dx, dy] of steps) {
            if (!inside(x + dx, y + dy) && interior(grid, x + dx, y + dy)) {
              queue.push({ x: x + dx, y: y + dy, path: [] });
            } else {
              continue;
            }
          }
        } else {
          continue;
        }
      }
      for (const cell of queue) {
        if (reached.has(key(cell))) {
          cell.path.forEach((p) => { grid[p.y][p.x] = "."; });
          return;
        } else {
          for (const [dx, dy] of steps) {
            const p = { x: cell.x + dx, y: cell.y + dy };
            if (interior(grid, p.x, p.y) && !inside(p.x, p.y) && !seen.has(key(p))) {
              seen.add(key(p));
              queue.push({ ...p, path: [...cell.path, cell] });
            } else {
              continue;
            }
          }
        }
      }
    }

    function generateDcssLayout(opts = {}) {
      const branch = opts.branch || opts.biome?.key || "dungeon";
      const profile = PROFILES[branch] || PROFILES.dungeon;
      const cfg = { ...profile, ...opts };
      if (!Number.isInteger(cfg.width) || !Number.isInteger(cfg.height) || cfg.width < 14 || cfg.height < 12 || cfg.width > profile.width || cfg.height > profile.height) {
        throw new Error(`DCSS ${branch} layout requires integer dimensions 14..${profile.width} by 12..${profile.height}; got ${cfg.width} by ${cfg.height}.`);
      } else {
        return CrawlMap.generate({ ...cfg, branch: Object.hasOwn(PROFILES, branch) ? branch : "dungeon" });
      }
    }

    Object.assign(context, { DCSS_LAYOUT_PROFILES: PROFILES, generateDcssLayout, layoutDistances, layoutRouteLimit, connectVaultEntry });
  };
}());
