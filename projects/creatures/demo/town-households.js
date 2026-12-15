// Furniture coordinates are shared by the simulation and the dollhouse renderer.
const BASE_BEDS = [
    { id: 'bed-0', kind: 'bed', x: -1.05, z: -1.15 },
    { id: 'bed-1', kind: 'bed', x: 1.05, z: -1.15 },
    { id: 'bed-2', kind: 'bed', x: -1.05, z: 0.4 },
    { id: 'bed-3', kind: 'bed', x: 1.05, z: 0.4 }
];
const ADDITION_SITES = [[0, -1.15], [0, 0.4], [-1.05, 1.2], [1.05, 1.2], [-1.05, -0.35], [1.05, -0.35]];
export const MEMORY_KINDS = ['home', 'eat', 'sleep', 'garden', 'work', 'conversation', 'relax', 'tend', 'rest'];

export function homeLayout(building) {
    if (building.kind !== 'cottage') return [];
    else return BASE_BEDS.map(item => ({ ...item })).concat(building.furniture.map((kind, index) => ({
        id: 'added-' + index, kind, x: ADDITION_SITES[index][0], z: ADDITION_SITES[index][1]
    })));
}

export function bedAssignments(town, home) {
    const occupants = town.residents.filter(resident => resident.homeId === home.id);
    const assignments = new Map(occupants.filter(resident => Number.isInteger(resident.bedIndex)).map(resident => [resident.id, resident.bedIndex]));
    const occupied = new Set(assignments.values());
    const beds = homeLayout(home).filter(item => item.kind === 'bed');
    for (const resident of occupants) {
        if (assignments.has(resident.id)) continue;
        else {
            const index = beds.findIndex((bed, number) => !occupied.has(number));
            if (index < 0) throw new Error(`No free bed in ${home.name} for ${resident.name}.`);
            else { assignments.set(resident.id, index); occupied.add(index); }
        }
    }
    return assignments;
}

export function activitySpot(town, resident, building, action) {
    const layout = homeLayout(building);
    if (action === 'sleep' && building.id === resident.homeId) {
        return layout.filter(item => item.kind === 'bed')[bedAssignments(town, building).get(resident.id)];
    } else if (action === 'relax' || action === 'tend') {
        const kind = action === 'relax' ? 'table' : 'plant';
        return layout.find(item => item.kind === kind && !town.residents.some(other => other !== resident && other.targetId === building.id && other.spotId === item.id && (other.path.length > 0 || other.remaining > 0))) ?? null;
    } else return null;
}

export function remember(town, resident, kind, subjectId, text) {
    const subjects = kind === 'conversation' ? town.residents : town.buildings;
    if (!town.residents.includes(resident) || !subjects.some(subject => subject.id === subjectId)) throw new Error('Cannot remember an unknown resident or event subject.');
    else if (!MEMORY_KINDS.includes(kind) || typeof text !== 'string' || text.length < 1 || text.length > 500) throw new Error('Cannot record an invalid resident memory.');
    else {
        const memories = resident.memories ?? [];
        const previous = memories.find(memory => memory.kind === kind && memory.subjectId === subjectId);
        const memory = { kind, subjectId, text, time: town.time, count: (previous?.count ?? 0) + 1 };
        resident.memories = memories.filter(item => item !== previous).concat(memory).slice(-24);
    }
}

export function memorySummary(resident) {
    return (resident.memories ?? []).slice(-8).map(memory => ({ event: memory.text, times: memory.count }));
}

