export const GRID = 4;
export const LIMIT = 5;
const key = (x, z) => x + ',' + z;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function insideBuilding(point, building) {
    return Math.abs(point.x - building.x * GRID) < 1.8 && Math.abs(point.z - building.z * GRID) < 1.8;
}

function clearSegment(from, to, buildings) {
    return buildings.every(building => {
        let near = 0, far = 1;
        for (const axis of ['x', 'z']) {
            const delta = to[axis] - from[axis];
            const low = building[axis] * GRID - 1.8, high = building[axis] * GRID + 1.8;
            if (Math.abs(delta) < 0.00001) {
                if (from[axis] <= low || from[axis] >= high) return true;
                else continue;
            } else {
                const first = (low - from[axis]) / delta, second = (high - from[axis]) / delta;
                near = Math.max(near, Math.min(first, second));
                far = Math.min(far, Math.max(first, second));
            }
        }
        return near >= far;
    });
}

function freeCells(buildings) {
    const occupied = new Set(buildings.map(b => key(b.x, b.z)));
    const cells = [];
    for (let x = -LIMIT; x <= LIMIT; x++) for (let z = -LIMIT; z <= LIMIT; z++) {
        if (!occupied.has(key(x, z))) cells.push({ x, z });
        else continue;
    }
    return cells;
}

export function layoutConnected(buildings) {
    const cells = freeCells(buildings);
    const available = new Set(cells.map(c => key(c.x, c.z)));
    const queue = [cells[0]], visited = new Set([key(cells[0].x, cells[0].z)]);
    for (let cursor = 0; cursor < queue.length; cursor++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const point = { x: queue[cursor].x + dx, z: queue[cursor].z + dz }, id = key(point.x, point.z);
        if (available.has(id) && !visited.has(id)) { visited.add(id); queue.push(point); }
        else continue;
    }
    return visited.size === cells.length;
}

function gridPath(buildings, start, end) {
    const available = new Set(freeCells(buildings).map(c => key(c.x, c.z)));
    const queue = [start], previous = new Map([[key(start.x, start.z), null]]);
    for (let cursor = 0; cursor < queue.length; cursor++) {
        const point = queue[cursor];
        if (point.x === end.x && point.z === end.z) {
            const path = [];
            let next = point;
            while (next) {
                path.unshift({ x: next.x * GRID, z: next.z * GRID });
                next = previous.get(key(next.x, next.z));
            }
            return path;
        } else {
            for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
                const next = { x: point.x + dx, z: point.z + dz }, id = key(next.x, next.z);
                if (available.has(id) && !previous.has(id)) { previous.set(id, point); queue.push(next); }
                else continue;
            }
        }
    }
    throw new Error('No clear route through the town. Keep entrances and connecting paths open.');
}

function connectToGrid(town, point) {
    const room = town.buildings.find(b => insideBuilding(point, b));
    if (room) {
        const front = { x: room.x, z: room.z + 1 };
        return { cell: front, path: [{ x: point.x, z: room.z * GRID + 2.15 }, { x: front.x * GRID, z: front.z * GRID }] };
    } else {
        const cells = freeCells(town.buildings).sort((a, b) => distance(point, { x: a.x * GRID, z: a.z * GRID }) - distance(point, { x: b.x * GRID, z: b.z * GRID }));
        const cell = cells.find(c => clearSegment(point, { x: c.x * GRID, z: c.z * GRID }, town.buildings));
        if (!cell) throw new Error('This resident cannot reach a clear town path.');
        else {
            const centre = { x: cell.x * GRID, z: cell.z * GRID };
            return { cell, path: distance(point, centre) > 0.001 ? [centre] : [] };
        }
    }
}

export function routeToPoint(town, resident, destination) {
    if (town.buildings.some(b => insideBuilding(destination, b))) throw new Error('A walking destination must be outside buildings.');
    else {
        const start = connectToGrid(town, resident), end = connectToGrid(town, destination);
        const route = start.path.concat(gridPath(town.buildings, start.cell, end.cell).slice(1), end.path.slice().reverse(), [{ ...destination }]);
        return route.filter((point, index) => distance(point, index === 0 ? resident : route[index - 1]) > 0.001);
    }
}

export function routeToBuilding(town, resident, building) {
    const front = { x: building.x * GRID, z: (building.z + 1) * GRID };
    return routeToPoint(town, resident, front).concat([{ x: building.x * GRID, z: building.z * GRID }]);
}

function openDestinations(town, resident) {
    return freeCells(town.buildings).flatMap(cell => [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]].map(([dx, dz]) => ({ x: cell.x * GRID + dx, z: cell.z * GRID + dz }))).filter(point =>
        !town.residents.some(other => other !== resident && (distance(other, point) < 0.9 || distance(other.path.at(-1) ?? other, point) < 0.9)));
}

export function roamingRoute(town, resident, seed) {
    const points = openDestinations(town, resident);
    for (let offset = 0; offset < points.length; offset++) {
        const destination = points[(seed + offset) % points.length];
        if (distance(resident, destination) > 2) return routeToPoint(town, resident, destination);
        else continue;
    }
    return [];
}

export function waitingRoute(town, resident, building) {
    const centre = { x: building.x * GRID, z: building.z * GRID };
    const points = openDestinations(town, resident).sort((a, b) => distance(a, centre) - distance(b, centre));
    if (points.length) return routeToPoint(town, resident, points[0]);
    else return [];
}

