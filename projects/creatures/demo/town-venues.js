const SITES = {
    cafe: [[-1, 0.3], [1, 0.3], [-1, 1.2], [1, 1.2]],
    workshop: [[-0.9, -0.7], [0.9, -0.7], [-0.9, 0.7], [0.9, 0.7]],
    garden: [[-1, -0.75], [0, -0.75], [1, -0.75], [-1, 0.75], [0, 0.75], [1, 0.75]],
    bench: [[-0.85, 0.5], [0, 0.5], [0.85, 0.5]]
};

export function venueLayout(building) {
    return (SITES[building.kind] ?? []).map(([x, z], index) => ({ id: 'venue-' + index, x, z }));
}

export function venueReservations(town, building) {
    return town.residents.filter(resident => resident.targetId === building.id && resident.spotId?.startsWith('venue-') && (resident.path.length > 0 || resident.remaining > 0));
}

export function venueSpot(town, resident, building) {
    const busy = new Set(venueReservations(town, building).filter(other => other !== resident).map(other => other.spotId));
    const spots = venueLayout(building);
    return spots.find(spot => resident.targetId === building.id && spot.id === resident.spotId && !busy.has(spot.id)) ?? spots.find(spot => !busy.has(spot.id)) ?? null;
}

