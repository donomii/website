import * as THREE from 'three';
import { BUILDINGS, FURNITURE, GRID, placementError, placeBuilding, moveBuilding, furnish, assignHome, household, capacity, choices, decide } from './town-state.js?v=20261212-4';
import { venueLayout, venueReservations } from './town-venues.js?v=20261212-4';
import { bedAssignments } from './town-households.js?v=20261212-4';

const el = (tag, text = '', className = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = className;
    return element;
};
const clock = seconds => `Day ${1 + Math.floor(seconds / 600)}, ${String(8 + Math.floor(seconds / 60) % 12).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export class TownInterface {
    constructor(town, view, camera, canvas, controls, save) {
        Object.assign(this, { town, view, camera, canvas, controls, save });
        this.selection = null;
        this.mode = '';
        this.movingId = null;
        this.paused = false;
        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();
        this.down = null;
        this.panel = document.getElementById('resident-inspector');
        this.logSignature = '';
        this.build = document.getElementById('build-kind');
        for (const [kind, definition] of Object.entries(BUILDINGS)) this.build.add(new Option(`${definition.label} · ${definition.cost} coins`, kind));
        this.build.addEventListener('change', () => {
            this.mode = this.build.value;
            this.movingId = null;
            this.message(this.mode ? `Click a clear site to place a ${BUILDINGS[this.mode].label}. Escape cancels.` : 'Click a resident or building to inspect it.');
            this.view.preview.visible = false;
        });
        document.getElementById('town-speed').addEventListener('change', event => { this.paused = event.target.value === 'paused'; });
        document.getElementById('resident-list').addEventListener('change', event => {
            const resident = town.residents.find(r => r.id === event.target.value);
            if (resident) {
                this.select({ residentId: resident.id });
                controls.target.set(resident.x, 0, resident.z);
                controls.distance = 22;
                controls.updateCamera();
            } else this.select(null);
        });
        canvas.addEventListener('pointerdown', event => { this.down = { x: event.clientX, y: event.clientY, button: event.button }; });
        canvas.addEventListener('pointermove', event => this.preview(event));
        canvas.addEventListener('pointerup', event => {
            if (this.down?.button === 0 && Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y) < 5) this.click(event);
            else this.down = null;
        });
        window.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                this.build.value = '';
                this.mode = '';
                this.movingId = null;
                this.view.preview.visible = false;
                this.select(null);
            } else return;
        });
    }

    message(text) {
        document.getElementById('town-message').textContent = text;
    }

    ground(event) {
        return this.controls.pointerGroundIntersection(event, new THREE.Vector3());
    }

    preview(event) {
        const point = this.ground(event);
        if (this.mode && point) {
            const x = Math.round(point.x / GRID), z = Math.round(point.z / GRID);
            const error = placementError(this.town, this.mode, x, z, this.movingId);
            this.view.preview.position.set(x * GRID, 0.15, z * GRID);
            this.view.preview.material.color.set(error ? 0xef786a : 0x7ee8aa);
            this.view.preview.visible = true;
        } else this.view.preview.visible = false;
    }

    click(event) {
        this.down = null;
        if (this.mode) {
            const point = this.ground(event);
            if (point) {
                try {
                    const moving = Boolean(this.movingId);
                    const building = moving ? moveBuilding(this.town, this.movingId, Math.round(point.x / GRID), Math.round(point.z / GRID)) : placeBuilding(this.town, this.mode, Math.round(point.x / GRID), Math.round(point.z / GRID));
                    this.view.syncBuildings();
                    this.save();
                    if (moving) {
                        this.mode = '';
                        this.movingId = null;
                        this.view.preview.visible = false;
                        this.message(`${building.name} moved. Its household, furniture and activities were preserved.`);
                    } else this.message(`${building.name} built. Click a resident to assign a home, or keep placing buildings.`);
                    this.select({ buildingId: building.id });
                } catch (error) { this.message(error.message); }
            } else this.message('Point at the town ground to place a building.');
        } else {
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
            this.raycaster.setFromCamera(this.pointer, this.camera);
            this.select(this.view.pick(this.raycaster));
        }
    }

    select(selection) {
        this.selection = selection;
        this.view.select(selection);
        this.panel.replaceChildren();
        this.panel.hidden = !selection;
        this.logSignature = '';
        if (selection?.residentId) this.residentPanel(this.town.residents.find(r => r.id === selection.residentId));
        else if (selection?.buildingId) this.buildingPanel(this.town.buildings.find(b => b.id === selection.buildingId));
        else this.message('Click a resident or building to inspect it.');
        this.update();
    }

    nameInput(record) {
        const label = el('label', 'Name ');
        const input = el('input');
        input.value = record.name;
        input.maxLength = 60;
        input.addEventListener('change', () => {
            const name = input.value.trim();
            if (name) { record.name = name; this.save(); }
            else { input.value = record.name; this.message('A name cannot be empty.'); }
        });
        label.append(input);
        this.panel.append(label);
    }

    residentPanel(resident) {
        this.panel.append(el('p', resident.label, 'eyebrow'));
        this.nameInput(resident);
        this.panel.append(el('p', `Aspiration: ${resident.aspiration}.`, 'aspiration'));
        const traits = Object.entries(resident.traits).map(([key, value]) => `${key}: ${value}/100`).join(' · ');
        this.panel.append(el('p', `Personality — ${traits}. Higher values mean stronger preferences.`, 'explanation'));
        this.panel.append(el('p', '', 'activity'));
        this.panel.append(el('p', '', 'needs'));
        const homeLabel = el('label', 'Home ');
        const homes = el('select');
        homes.setAttribute('aria-label', 'Resident home');
        homes.add(new Option('Choose a cottage with a free bed', ''));
        for (const b of this.town.buildings.filter(item => item.kind === 'cottage')) homes.add(new Option(`${b.name} (${household(this.town, b.id).length}/${capacity(b)} beds)`, b.id));
        homes.value = resident.homeId ?? '';
        homes.addEventListener('change', () => {
            try { assignHome(this.town, resident, homes.value); this.save(); this.select(this.selection); }
            catch (error) { homes.value = resident.homeId ?? ''; this.message(error.message); }
        });
        homeLabel.append(homes);
        const currentHome = this.town.buildings.find(b => b.id === resident.homeId);
        const bedLabel = currentHome ? `Assigned bed ${bedAssignments(this.town, currentHome).get(resident.id) + 1}. ` : '';
        this.panel.append(homeLabel, el('p', bedLabel + 'Assign a home here. Add beds by selecting that cottage.', 'explanation'));
        this.panel.append(el('p', '', 'relationships'));
        const suggestion = el('label', 'Suggest activity ');
        const actions = el('select');
        actions.setAttribute('aria-label', 'Suggest activity');
        actions.add(new Option('Choose an activity…', ''));
        const labels = { sleep: 'Sleep', eat: 'Eat', work: 'Work', garden: 'Garden', socialize: 'Meet neighbours', relax: 'Relax at the table', tend: 'Tend a houseplant', explore: 'Walk around', rest: 'Rest on a bench' };
        for (const option of choices(this.town, resident)) actions.add(new Option(`${labels[option.action]} · ${option.name}${option.available === false ? ' (wait outside)' : ''}`, `${option.action}:${option.targetId}`));
        actions.addEventListener('change', () => {
            const option = choices(this.town, resident).find(item => `${item.action}:${item.targetId}` === actions.value);
            if (option) {
                try {
                    decide(this.town, resident, { ...option, diary: `The player suggested I ${option.action} at ${option.name}.` }, 'player');
                    this.save();
                    this.select(this.selection);
                } catch (error) { this.message(error.message); }
            } else this.message('That activity is no longer available. Select the resident again to refresh the choices.');
        });
        suggestion.append(actions);
        const memories = el('details', '', 'memory-details');
        memories.append(el('summary', 'Memories'), el('p', 'Completed experiences remain here after older journal entries have scrolled away. The AI uses these memories when deciding what to do next.', 'explanation'), el('ol', '', 'memories'));
        this.panel.append(suggestion, el('p', 'Suggest one activity; they finish it before choosing for themselves again.', 'explanation'), memories);
        this.panel.append(el('h2', 'Thoughts & happenings'), el('p', 'AI entries are character diary lines generated on this device. Events describe what actually happened in the simulation.', 'explanation'));
        const log = el('ol', '', 'journal');
        log.setAttribute('aria-label', 'Resident thought journal');
        this.panel.append(log);
    }

    buildingPanel(building) {
        this.panel.append(el('p', BUILDINGS[building.kind].label, 'eyebrow'));
        this.nameInput(building);
        const locationLabel = el('label', 'Location ');
        const location = el('select');
        location.setAttribute('aria-label', 'Building location');
        location.add(new Option(`Keep here (${building.x}, ${building.z})`, 'keep'));
        location.add(new Option('Move this building…', 'move'));
        location.addEventListener('change', () => {
            if (location.value === 'move') {
                this.mode = building.kind;
                this.movingId = building.id;
                this.build.value = '';
                this.message(`Click a clear site to move ${building.name}. Moving costs no coins. Escape cancels.`);
            } else {
                this.mode = '';
                this.movingId = null;
                this.view.preview.visible = false;
            }
        });
        locationLabel.append(location);
        this.panel.append(locationLabel, el('p', 'Choose Move, then click a clear plot. The building, furniture and anyone inside move together. Travellers find the new entrance. No coins are charged.', 'explanation'));
        if (building.kind === 'cottage') {
            this.panel.append(el('p', `${household(this.town, building.id).length}/${capacity(building)} beds occupied. The roof is lifted while this home is selected.`));
            const furnishingLabel = el('label', 'Add furnishing ');
            const select = el('select');
            select.setAttribute('aria-label', 'Add furnishing');
            select.add(new Option('Choose a furnishing', ''));
            for (const [kind, item] of Object.entries(FURNITURE)) select.add(new Option(`${item.label} · ${item.cost} coins`, kind));
            select.addEventListener('change', () => {
                try { furnish(this.town, building, select.value); this.view.syncBuildings(); this.save(); this.select(this.selection); }
                catch (error) { select.value = ''; this.message(error.message); }
            });
            furnishingLabel.append(select);
            this.panel.append(furnishingLabel, el('p', 'Beds give each housemate their own sleeping place. Tables unlock relaxing at home; plants unlock tending. Both activities restore enjoyment. Up to six additions per home.', 'explanation'));
            const beds = bedAssignments(this.town, building);
            this.panel.append(el('p', `Household: ${household(this.town, building.id).map(r => `${r.name} — bed ${beds.get(r.id) + 1}`).join(', ') || 'No one assigned yet.'}`));
            this.panel.append(el('p', `Added furnishings: ${building.furniture.join(', ') || 'None'}.`));
        } else {
            const effects = { cafe: 'Residents eat here to satisfy hunger.', garden: 'Gardening restores enjoyment.', workshop: 'Completed work earns three town coins.', bench: 'Neighbours can chat here or rest to recover energy, including residents who have no home yet.' };
            this.panel.append(el('p', effects[building.kind]), el('p', '', 'venue-occupancy'), el('p', 'Places are reserved while travelling or using the venue. When full, new visitors wait outside. Build another venue to reduce waiting.', 'explanation'));
        }
    }

    updateVenue() {
        const building = this.town.buildings.find(b => b.id === this.selection?.buildingId);
        const status = this.panel.querySelector('.venue-occupancy');
        if (building && status) {
            const waiting = this.town.residents.filter(r => r.targetId === building.id && r.waiting).length;
            status.textContent = `${venueReservations(this.town, building).length}/${venueLayout(building).length} places reserved · ${waiting} waiting outside`;
        } else return;
    }

    update() {
        this.updateVenue();
        document.getElementById('town-clock').textContent = clock(this.town.time);
        document.getElementById('town-coins').textContent = `${Math.floor(this.town.coins)} coins`;
        const resident = this.town.residents.find(r => r.id === this.selection?.residentId);
        if (resident && this.panel.querySelector('.journal')) {
            const target = this.town.buildings.find(b => b.id === resident.targetId);
            this.panel.querySelector('.activity').textContent = `${resident.waiting ? resident.path.length ? 'Going to wait outside' : 'Waiting outside' : resident.path.length ? 'Heading to' : 'Spending time at'} ${target?.name ?? 'the square'} · ${resident.activity}`;
            this.panel.querySelector('.needs').textContent = `Satisfaction (higher is better): food ${Math.round(resident.needs.hunger)} · energy ${Math.round(resident.needs.energy)} · company ${Math.round(resident.needs.social)} · enjoyment ${Math.round(resident.needs.joy)}`;
            this.panel.querySelector('.relationships').textContent = 'Friendships: ' + (Object.entries(resident.relationships).sort((a,b) => b[1]-a[1]).slice(0,3).map(([id, value]) => `${this.town.residents.find(r => r.id === id)?.name ?? id} ${value}/100`).join(', ') || 'Still getting acquainted.');
            const signature = JSON.stringify([resident.journal, resident.memories]);
            if (signature !== this.logSignature) {
                const log = this.panel.querySelector('.journal');
                const top = log.scrollTop;
                log.replaceChildren(...resident.journal.slice().reverse().map(entry => {
                    const item = el('li');
                    item.append(el('small', `${clock(entry.time)} · ${entry.source}`), el('p', entry.text));
                    return item;
                }));
                log.scrollTop = top;
                const memories = this.panel.querySelector('.memories');
                memories.replaceChildren(...(resident.memories ?? []).slice().reverse().map(memory => el('li', `${memory.text}${memory.count > 1 ? ' (' + memory.count + ' times)' : ''}`)));
                if (memories.childElementCount === 0) memories.append(el('li', 'No lasting experiences recorded yet.'));
                else memories.setAttribute('aria-label', 'Remembered experiences');
                this.logSignature = signature;
            } else return;
        } else return;
    }

    registerResident(resident) {
        document.getElementById('resident-list').add(new Option(`${resident.name} · ${resident.label}`, resident.id));
    }
}
