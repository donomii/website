import { homeLayout, bedAssignments, activitySpot, remember, memorySummary, MEMORY_KINDS } from './town-households.js?v=20261212-4';

import { GRID, LIMIT, insideBuilding, layoutConnected, routeToBuilding, routeToPoint, roamingRoute, waitingRoute } from './town-navigation.js?v=20261212-4';
import { venueLayout, venueSpot } from './town-venues.js?v=20261212-4';
export { GRID, LIMIT };
export const SQUARE_ID = 'town-square';
export const SAVE_KEY = 'creature-town-v1';
export const BUILDINGS = Object.freeze({
    cottage: { label: 'Cottage', cost: 45, activity: 'sleep', capacity: 4 },
    cafe: { label: 'Café', cost: 65, activity: 'eat', capacity: 0 },
    garden: { label: 'Garden', cost: 25, activity: 'garden', capacity: 0 },
    workshop: { label: 'Workshop', cost: 55, activity: 'work', capacity: 0 },
    bench: { label: 'Bench', cost: 10, activity: 'socialize', capacity: 0 }
});
export const FURNITURE = Object.freeze({
    bed: { label: 'Bed', cost: 12, effect: 'One more household space' },
    table: { label: 'Table', cost: 10, effect: 'A place to relax at home' },
    plant: { label: 'Plant', cost: 6, effect: 'A plant residents can tend for enjoyment' }
});
const NAMES = ['Ada', 'Bram', 'Clover', 'Dara', 'Ember', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jun', 'Kit', 'Lumi', 'Moss', 'Nori', 'Olive', 'Pip', 'Quill', 'Rue', 'Sage', 'Tavi', 'Uma', 'Vale', 'Wren', 'Yuki'];
const SURNAMES = ['Willow', 'Pebble', 'Meadow', 'Copper', 'Thistle', 'Brook', 'Cedar', 'Moon', 'Acorn', 'Reed', 'Flint', 'Cloud'];
const ASPIRATIONS = ['make the town feel welcoming', 'grow a beautiful garden', 'become a skilled maker', 'make a close friend', 'find quiet moments', 'try something unfamiliar'];
const ACTIONS = ['eat', 'sleep', 'socialize', 'garden', 'work', 'explore', 'relax', 'tend', 'rest'];
const clamp = value => Math.max(0, Math.min(100, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const activePlan = resident => resident.path.length > 0 || resident.remaining > 0;

export function hashId(text) {
    let hash = 2166136261;
    for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    return hash;
}

export function journal(town, resident, source, text) {
    resident.journal.push({ time: town.time, source, text });
    resident.journal = resident.journal.slice(-100);
}

export function createTown() {
    const town = { version: 1, time: 0, coins: 500, nextBuilding: 1, buildings: [], residents: [] };
    for (const [kind, x, z] of [
        ['cottage', -3, -3], ['cottage', -1, -3], ['cottage', 1, -3], ['cottage', 3, -3],
        ['cottage', -3, 1], ['cottage', 3, 1], ['cafe', -3, -1], ['garden', 3, -1],
        ['workshop', 0, 2], ['bench', 0, -1], ['garden', -3, 3], ['bench', 3, 3], ['cafe', -1, 1], ['workshop', 1, 1]
    ]) town.buildings.push(makeBuilding(town, kind, x, z));
    return town;
}

function makeBuilding(town, kind, x, z) {
    const number = town.nextBuilding++;
    return { id: `place-${number}`, kind, name: `${BUILDINGS[kind].label} ${number}`, x, z, furniture: [] };
}

export function capacity(building) {
    return BUILDINGS[building.kind].capacity + building.furniture.filter(item => item === 'bed').length;
}

function arrivalPosition(town, seed) {
    const side = LIMIT * 4 + 1;
    for (let offset = 0; offset < side * side; offset++) {
        const index = (seed + offset * 37) % (side * side);
        const point = { x: (index % side - LIMIT * 2) * GRID / 2, z: (Math.floor(index / side) - LIMIT * 2) * GRID / 2 };
        const occupied = town.buildings.some(b => Math.abs(b.x * GRID - point.x) < GRID / 2 && Math.abs(b.z * GRID - point.z) < GRID / 2) || town.residents.some(r => distance(r, point) < 1.5);
        if (!occupied) return point;
        else continue;
    }
    throw new Error('The town has no clear arrival space for another resident.');
}

export function addResident(town, id, label) {
    const existing = town.residents.find(resident => resident.id === id);
    if (existing) {
        return existing;
    } else {
        const seed = hashId(id);
        const resident = {
            id, label, name: `${NAMES[seed % NAMES.length]} ${SURNAMES[(seed >>> 7) % SURNAMES.length]}`,
            traits: { sociability: seed % 101, curiosity: (seed >>> 5) % 101, diligence: (seed >>> 12) % 101, kindness: (seed >>> 18) % 101 },
            aspiration: ASPIRATIONS[(seed >>> 4) % ASPIRATIONS.length],
            ...arrivalPosition(town, seed), homeId: null, bedIndex: null, spotId: null,
            needs: { hunger: 45 + seed % 40, energy: 45 + (seed >>> 4) % 40, social: 40 + (seed >>> 8) % 40, joy: 50 },
            activity: 'explore', targetId: null, path: [], remaining: 1 + seed % 8, waiting: false,
            relationships: {}, journal: [], memories: [], lastAI: -1000, playerRevision: 0, playerPlan: false
        };
        town.residents.push(resident);
        const home = town.buildings.find(building => building.kind === 'cottage' && household(town, building.id).length < capacity(building));
        if (home) {
            resident.homeId = home.id;
            resident.bedIndex = bedAssignments(town, home).get(resident.id);
            remember(town, resident, 'home', home.id, `I moved into ${home.name}.`);
            journal(town, resident, 'arrival', `I moved into ${home.name}. I hope to ${resident.aspiration}.`);
        } else {
            journal(town, resident, 'arrival', `I hope to ${resident.aspiration}. I still need a home; build a cottage and assign me a bed.`);
        }
        return resident;
    }
}

export function household(town, id) {
    return town.residents.filter(resident => resident.homeId === id);
}

export function placementError(town, kind, x, z, movingId = null) {
    const moving = town.buildings.find(b => b.id === movingId);
    if (movingId && !moving) return 'Choose an existing building to move.';
    else if (!Object.hasOwn(BUILDINGS, kind)) return 'Choose a building type.';
    else if (!Number.isInteger(x) || !Number.isInteger(z) || Math.abs(x) > LIMIT || Math.abs(z) > LIMIT - 1) return 'Build inside the marked town square.';
    else if (!moving && town.coins < BUILDINGS[kind].cost) return 'Not enough coins. Residents earn coins at workshops.';
    else if (town.buildings.some(b => b.id !== movingId && b.x === x && Math.abs(b.z - z) <= 1)) return 'Leave this site and the tile in front of each entrance clear.';
    else if (town.residents.some(r => !(moving && insideBuilding(r, moving)) && Math.abs(r.x / GRID - x) < 0.5 && Math.abs(r.z / GRID - z) < 0.5)) return 'A resident is standing here. Choose another site.';
    else if (!layoutConnected(town.buildings.filter(b => b.id !== movingId).concat([{ x, z }]))) return 'Keep connecting routes open across the town.';
    else return '';
}

function replanResidents(town, buildings, oldBuilding = null, newBuilding = null) {
    const proposed = { ...town, buildings, residents: town.residents.map(resident => {
        const carried = oldBuilding && insideBuilding(resident, oldBuilding);
        return { ...resident, x: resident.x + (carried ? (newBuilding.x - oldBuilding.x) * GRID : 0), z: resident.z + (carried ? (newBuilding.z - oldBuilding.z) * GRID : 0) };
    }) };
    return proposed.residents.map(resident => {
        if (resident.path.length === 0 && !(oldBuilding && resident.targetId === oldBuilding.id && resident.waiting)) return { x: resident.x, z: resident.z, path: [] };
        else {
            const destination = buildings.find(b => b.id === resident.targetId);
            if (destination) {
                const path = resident.waiting ? waitingRoute(proposed, resident, destination) : route(proposed, resident, destination);
                const spot = homeLayout(destination).concat(venueLayout(destination)).find(item => item.id === resident.spotId);
                if (spot) path.push({ x: destination.x * GRID + spot.x, z: destination.z * GRID + spot.z });
                else if (!resident.waiting) path[path.length - 1] = { x: destination.x * GRID, z: destination.z * GRID };
                else resident.spotId = null;
                return { x: resident.x, z: resident.z, path };
            } else {
                const end = resident.path.at(-1);
                const path = buildings.some(b => insideBuilding(end, b)) ? roamingRoute(proposed, resident, hashId(resident.id) + Math.floor(town.time)) : routeToPoint(proposed, resident, end);
                return { x: resident.x, z: resident.z, path };
            }
        }
    });
}

export function placeBuilding(town, kind, x, z) {
    const error = placementError(town, kind, x, z);
    if (error) throw new Error(error);
    else {
        const draft = { nextBuilding: town.nextBuilding };
        const building = makeBuilding(draft, kind, x, z);
        const plans = replanResidents(town, town.buildings.concat(building));
        town.coins -= BUILDINGS[kind].cost;
        town.nextBuilding = draft.nextBuilding;
        town.buildings.push(building);
        town.residents.forEach((resident, index) => Object.assign(resident, plans[index]));
        return building;
    }
}

export function moveBuilding(town, id, x, z) {
    const building = town.buildings.find(b => b.id === id);
    const error = placementError(town, building?.kind, x, z, id);
    if (error) throw new Error(error);
    else {
        const moved = { ...building, x, z };
        const plans = replanResidents(town, town.buildings.map(b => b === building ? moved : b), building, moved);
        building.x = x;
        building.z = z;
        town.residents.forEach((resident, index) => Object.assign(resident, plans[index]));
        return building;
    }
}

export function furnish(town, building, kind) {
    if (!town.buildings.includes(building) || building.kind !== 'cottage') throw new Error('Furnish an existing cottage.');
    else if (!Object.hasOwn(FURNITURE, kind)) throw new Error('Choose a bed, table or plant.');
    else if (building.furniture.length >= 6) throw new Error('This cottage already has six added furnishings.');
    else if (town.coins < FURNITURE[kind].cost) throw new Error('Not enough coins for that furnishing.');
    else {
        town.coins -= FURNITURE[kind].cost;
        building.furniture.push(kind);
    }
}

export function assignHome(town, resident, homeId) {
    const home = town.buildings.find(b => b.id === homeId && b.kind === 'cottage');
    if (!town.residents.includes(resident)) throw new Error('Choose an existing resident.');
    else if (!home) throw new Error('Choose an existing cottage.');
    else if (resident.homeId === homeId) return;
    else if (household(town, homeId).length >= capacity(home)) throw new Error('This cottage is full. Add a bed or choose another home.');
    else {
        resident.homeId = homeId;
        resident.bedIndex = null;
        resident.bedIndex = bedAssignments(town, home).get(resident.id);
        resident.path = [];
        resident.remaining = 0;
        resident.spotId = null;
        resident.playerRevision = (resident.playerRevision ?? 0) + 1;
        resident.playerPlan = false;
        resident.waiting = false;
        remember(town, resident, 'home', home.id, `My new home is ${home.name}.`);
        journal(town, resident, 'simulation', `My new home is ${home.name}.`);
    }
}

// All building routes approach the open front tile before entering the room.
export function route(town, resident, building) {
    return routeToBuilding(town, resident, building);
}

export function choices(town, resident) {
    const venues = town.buildings.filter(b => b.kind !== 'cottage' || b.id === resident.homeId);
    const options = venues.map(b => ({ targetId: b.id, name: b.name, action: BUILDINGS[b.kind].activity, available: b.kind === 'cottage' || Boolean(venueSpot(town, resident, b)) }));
    options.push(...venues.filter(b => b.kind === 'bench').map(b => ({ targetId: b.id, name: b.name, action: 'rest', available: Boolean(venueSpot(town, resident, b)) })));
    options.push({ targetId: SQUARE_ID, name: 'Town square', action: 'explore' });
    const home = venues.find(b => b.id === resident.homeId);
    if (home) {
        for (const action of ['relax', 'tend']) {
            if (activitySpot(town, resident, home, action)) options.push({ targetId: home.id, name: home.name, action });
            else continue;
        }
    } else return options;
    return options;
}

export function decide(town, resident, decision, source = 'AI') {
    const building = town.buildings.find(b => b.id === decision?.targetId);
    if (!town.residents.includes(resident) || !['AI', 'simulation', 'player'].includes(source)) throw new Error('The decision has an unknown resident or source.');
    else if (!decision || !ACTIONS.includes(decision.action) || typeof decision.diary !== 'string' || decision.diary.length < 1 || decision.diary.length > 500) throw new Error('The resident decision has an invalid activity or diary.');
    else if (!choices(town, resident).some(option => option.targetId === decision.targetId && option.action === decision.action)) throw new Error('The resident chose an unavailable activity or place.');
    else {
        const initialPath = building ? route(town, resident, building) : roamingRoute(town, resident, hashId(resident.id) + Math.floor(town.time));
        const spot = building ? activitySpot(town, resident, building, decision.action) ?? venueSpot(town, resident, building) : null;
        const waiting = Boolean(building && building.kind !== 'cottage' && !spot);
        const path = waiting ? waitingRoute(town, resident, building) : initialPath;
        if (spot) path.push({ x: building.x * GRID + spot.x, z: building.z * GRID + spot.z });
        else if (building && !waiting) path[path.length - 1] = { x: building.x * GRID, z: building.z * GRID };
        else resident.spotId = null;
        resident.spotId = spot?.id ?? null;
        resident.bedIndex = decision.action === 'sleep' ? bedAssignments(town, building).get(resident.id) : resident.bedIndex;
        resident.playerRevision = (resident.playerRevision ?? 0) + Number(source === 'player');
        resident.playerPlan = source === 'player';
        resident.activity = decision.action;
        resident.targetId = building?.id ?? null;
        resident.path = path;
        resident.waiting = waiting;
        resident.remaining = waiting ? 1 : 9 + (hashId(resident.id) % 8);
        journal(town, resident, source, decision.diary);
        if (waiting) journal(town, resident, 'simulation', `${building.name} is full. I will wait outside until a place is free.`);
        else resident.waiting = false;
        if (source === 'AI' || source === 'player') resident.lastAI = town.time;
        else resident.lastAI = resident.lastAI;
    }
}

function chooseRoutine(town, resident) {
    const n = resident.needs;
    const scores = { eat: 100 - n.hunger, sleep: 100 - n.energy, socialize: (100 - n.social) * (0.5 + resident.traits.sociability / 100), garden: (100 - n.joy) * (0.6 + resident.traits.curiosity / 100), work: 20 + resident.traits.diligence / 6, relax: (100 - n.joy) * (1.2 - resident.traits.sociability / 150), tend: (100 - n.joy) * (0.6 + resident.traits.kindness / 120), rest: 100 - n.energy, explore: 10 + resident.traits.curiosity / 10 };
    const score = option => {
        const venue = town.buildings.find(b => b.id === option.targetId);
        const crowd = town.residents.filter(r => r !== resident && r.targetId === option.targetId && activePlan(r)).length;
        const travel = venue ? Math.hypot(venue.x * GRID - resident.x, venue.z * GRID - resident.z) : 0;
        return scores[option.action] - crowd * 1.5 - travel * 0.35 + hashId(resident.id + option.targetId) % 7;
    };
    const options = choices(town, resident).sort((a, b) => score(b) - score(a));
    const option = options[0];
    if (option) {
        try {
            decide(town, resident, { ...option, diary: `I am heading to ${option.name} to ${option.action}.` }, 'simulation');
        } catch (error) {
            resident.path = [];
            resident.remaining = 5;
            resident.activity = 'explore';
            resident.targetId = null;
            resident.spotId = null;
            resident.playerPlan = false;
            resident.waiting = false;
            journal(town, resident, 'error', error.message);
        }
    } else {
        resident.remaining = 10;
        journal(town, resident, 'simulation', 'I need somewhere to spend my time. Build a café, garden or workshop.');
    }
}

function completeActivity(town, resident, activeIds) {
    const n = resident.needs;
    const building = town.buildings.find(b => b.id === resident.targetId);
    switch (resident.activity) {
        case 'eat': n.hunger = clamp(n.hunger + 40); break;
        case 'sleep': n.energy = clamp(n.energy + 45); n.joy = clamp(n.joy + (building?.furniture.length ?? 0) * 3); break;
        case 'garden': n.joy = clamp(n.joy + 30); n.energy = clamp(n.energy - 2); break;
        case 'relax': n.joy = clamp(n.joy + 30); n.energy = clamp(n.energy + 8); break;
        case 'rest': n.energy = clamp(n.energy + 30); n.joy = clamp(n.joy + 5); break;
        case 'tend': n.joy = clamp(n.joy + 24); break;
        case 'work': town.coins += 3; n.energy = clamp(n.energy - 6); n.joy = clamp(n.joy + resident.traits.diligence / 15); break;
        case 'socialize': {
            const friend = town.residents.find(other => other !== resident && activeIds.has(other.id) && distance(resident, other) < 5);
            if (friend) {
                n.social = clamp(n.social + 35);
                friend.needs.social = clamp(friend.needs.social + 20);
                resident.relationships[friend.id] = Math.min(100, (resident.relationships[friend.id] ?? 0) + 3);
                friend.relationships[resident.id] = Math.min(100, (friend.relationships[resident.id] ?? 0) + 3);
                journal(town, resident, 'simulation', `I spent time with ${friend.name}. We are getting to know each other.`);
                journal(town, friend, 'simulation', `${resident.name} stopped for a chat with me.`);
                remember(town, resident, 'conversation', friend.id, `I chatted with ${friend.name}.`);
                remember(town, friend, 'conversation', resident.id, `${resident.name} spent time with me.`);
            } else {
                n.energy = clamp(n.energy + 18);
                journal(town, resident, 'simulation', 'No neighbour was nearby, so I rested on the bench.');
            }
            break;
        }
        default: n.joy = clamp(n.joy + 10); break;
    }
    resident.playerPlan = false;
    const descriptions = {
        sleep: `I rested in my own bed at ${building?.name}.`,
        relax: `I unwound at the table in ${building?.name}.`,
        tend: `I tended a plant in ${building?.name}.`
    };
    const event = descriptions[resident.activity] ?? `Finished ${resident.activity} at ${building?.name ?? 'the town square'}.`;
    journal(town, resident, 'simulation', event);
    if (building && MEMORY_KINDS.includes(resident.activity)) remember(town, resident, resident.activity, building.id, event);
    else return;
}

function enterVenue(town, resident) {
    const building = town.buildings.find(b => b.id === resident.targetId);
    const spot = venueSpot(town, resident, building);
    if (spot) {
        try {
            resident.path = route(town, resident, building).concat([{ x: building.x * GRID + spot.x, z: building.z * GRID + spot.z }]);
            resident.spotId = spot.id;
            resident.waiting = false;
            resident.remaining = 9 + hashId(resident.id) % 8;
            journal(town, resident, 'simulation', `A place opened at ${building.name}; I can go in now.`);
        } catch (error) { resident.remaining = 2; journal(town, resident, 'error', error.message); }
    } else resident.remaining = 1;
}

export function tick(town, seconds, activeIds) {
    const dt = Math.min(0.1, Math.max(0, seconds));
    town.time += dt;
    for (const resident of town.residents) {
        if (!activeIds.has(resident.id)) continue;
        else {
            resident.needs.hunger = clamp(resident.needs.hunger - dt * 0.3);
            resident.needs.energy = clamp(resident.needs.energy - dt * 0.16);
            resident.needs.social = clamp(resident.needs.social - dt * 0.18);
            resident.needs.joy = clamp(resident.needs.joy - dt * 0.12);
            const target = resident.path[0];
            if (target) {
                const length = distance(resident, target);
                const step = dt * (1.8 + resident.traits.curiosity / 150);
                if (length <= step) {
                    resident.x = target.x;
                    resident.z = target.z;
                    resident.path.shift();
                } else {
                    resident.x += (target.x - resident.x) / length * step;
                    resident.z += (target.z - resident.z) / length * step;
                }
            } else if (resident.waiting) {
                resident.remaining -= dt;
                if (resident.remaining <= 0) enterVenue(town, resident);
                else continue;
            } else if (resident.remaining > 0) {
                resident.remaining -= dt;
                if (resident.remaining <= 0) completeActivity(town, resident, activeIds);
                else continue;
            } else chooseRoutine(town, resident);
        }
    }
}

export function snapshot(town, resident) {
    return {
        resident: { id: resident.id, name: resident.name, personality: resident.traits, aspiration: resident.aspiration, needs: resident.needs, activity: resident.activity, homeId: resident.homeId, location: { x: resident.x, z: resident.z } },
        choices: choices(town, resident),
        memories: memorySummary(resident),
        household: town.residents.filter(other => other.homeId && other.homeId === resident.homeId).map(other => other.name),
        neighbours: town.residents.filter(other => other !== resident && distance(other, resident) < 8).slice(0,6).map(other => ({ name: other.name, relationship: resident.relationships[other.id] ?? 0 })),
        journal: resident.journal.slice(-5).map(entry => entry.text)
    };
}

export function validateTown(town) {
    const require = (condition, message) => { if (!condition) throw new Error(`Saved town rejected: ${message}`); else return true; };
    const bounded = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
    const text = value => typeof value === 'string' && value.length > 0 && value.length <= 500;
    require(town?.version === 1, 'unsupported version');
    require(bounded(town.time, 0, 1e12) && bounded(town.coins, 0, 1e12) && Number.isInteger(town.nextBuilding) && town.nextBuilding > 0, 'invalid clock, coins or building sequence');
    require(Array.isArray(town.buildings) && town.buildings.length <= 121 && Array.isArray(town.residents) && town.residents.length <= 500, 'invalid population or buildings');
    const ids = new Set();
    for (const b of town.buildings) {
        require(text(b.id) && /^place-[1-9][0-9]*$/.test(b.id) && Number(b.id.slice(6)) < town.nextBuilding && !ids.has(b.id) && text(b.name) && Object.hasOwn(BUILDINGS, b.kind), 'invalid building identity');
        ids.add(b.id);
        require(Number.isInteger(b.x) && Number.isInteger(b.z) && Math.abs(b.x) <= LIMIT && Math.abs(b.z) < LIMIT, 'invalid building position');
        require(Array.isArray(b.furniture) && b.furniture.length <= 6 && b.furniture.every(item => Object.hasOwn(FURNITURE, item)), 'invalid furnishings');
        require(!town.buildings.some(other => other !== b && other.x === b.x && Math.abs(other.z - b.z) <= 1), 'blocked building entrance');
    }
    const residentIds = new Set();
    const reservations = new Set();
    for (const r of town.residents) {
        require(text(r.id) && !residentIds.has(r.id) && text(r.name) && text(r.label) && text(r.aspiration), 'invalid resident identity');
        residentIds.add(r.id);
        require(bounded(r.x, -24, 24) && bounded(r.z, -24, 24) && bounded(r.remaining, -1, 1000) && Number.isFinite(r.lastAI), 'invalid resident location or activity time');
        require(r.homeId === null || town.buildings.some(b => b.id === r.homeId && b.kind === 'cottage'), 'unknown home');
        const home = town.buildings.find(b => b.id === r.homeId);
        require(r.bedIndex === undefined || (r.bedIndex === null && !home) || (home && Number.isInteger(r.bedIndex) && bounded(r.bedIndex, 0, capacity(home) - 1)), 'invalid assigned bed');
        const destination = town.buildings.find(b => b.id === r.targetId);
        require(r.spotId === undefined || r.spotId === null || (destination && homeLayout(destination).concat(venueLayout(destination)).some(item => item.id === r.spotId)), 'unknown activity furnishing');
        require(r.memories === undefined || (Array.isArray(r.memories) && r.memories.length <= 24 && r.memories.every(m => m && MEMORY_KINDS.includes(m.kind) && text(m.subjectId) && text(m.text) && bounded(m.time, 0, town.time) && Number.isSafeInteger(m.count) && m.count > 0)), 'invalid memory');
        require(r.targetId === null || ids.has(r.targetId), 'unknown destination');
        require(ACTIONS.includes(r.activity) && Array.isArray(r.path) && r.path.length <= 150 && r.path.every(p => bounded(p.x, -24, 24) && bounded(p.z, -24, 24)), 'invalid route');
        require(r.playerRevision === undefined || (Number.isSafeInteger(r.playerRevision) && r.playerRevision >= 0), 'invalid player instruction revision');
        require(r.playerPlan === undefined || typeof r.playerPlan === 'boolean', 'invalid player activity');
        require(r.waiting === undefined || typeof r.waiting === 'boolean', 'invalid waiting state');
        require(!r.waiting || (destination && destination.kind !== 'cottage' && !r.spotId && (r.activity === BUILDINGS[destination.kind].activity || (destination.kind === 'bench' && r.activity === 'rest'))), 'invalid venue queue');
        require(r.needs && ['hunger','energy','social','joy'].every(key => bounded(r.needs[key], 0, 100)), 'invalid needs');
        require(r.traits && ['sociability','curiosity','diligence','kindness'].every(key => bounded(r.traits[key], 0, 100)), 'invalid personality');
        require(r.relationships && typeof r.relationships === 'object' && !Array.isArray(r.relationships) && Object.values(r.relationships).every(value => bounded(value, 0, 100)), 'invalid relationships');
        require(Array.isArray(r.journal) && r.journal.length <= 100 && r.journal.every(e => bounded(e.time, 0, town.time) && ['arrival','simulation','AI','error','player'].includes(e.source) && text(e.text)), 'invalid journal');
    }
    for (const b of town.buildings) {
        const occupants = household(town, b.id);
        const assigned = occupants.filter(r => Number.isInteger(r.bedIndex)).map(r => r.bedIndex);
        require(occupants.length <= capacity(b), 'overfilled home');
        require(new Set(assigned).size === assigned.length, 'duplicate assigned bed');
    }
    for (const r of town.residents) {
        require(Object.keys(r.relationships).every(id => residentIds.has(id)), 'unknown relationship');
        require((r.memories ?? []).every(m => (m.kind === 'conversation' ? residentIds : ids).has(m.subjectId)), 'unknown memory subject');
        if (r.spotId && activePlan(r)) {
            const reservation = r.targetId + ':' + r.spotId;
            require(!reservations.has(reservation), 'duplicate reserved activity spot');
            reservations.add(reservation);
        } else continue;
    }
    return town;
}
