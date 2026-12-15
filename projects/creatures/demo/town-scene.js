import * as THREE from 'three';
import { GRID, BUILDINGS } from './town-state.js?v=20261212-4';
import { homeLayout } from './town-households.js?v=20261212-4';

function box(parent, width, height, depth, color, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

function plant(parent, x, z, color = 0x698b47) {
    box(parent, 0.25, 0.3, 0.25, 0xbd7852, x, 0.2, z);
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.33), new THREE.MeshStandardMaterial({ color }));
    leaves.position.set(x, 0.62, z);
    leaves.castShadow = true;
    parent.add(leaves);
}

function bed(parent, x, z, color) {
    box(parent, 0.65, 0.25, 0.72, 0x956349, x, 0.25, z);
    box(parent, 0.61, 0.14, 0.68, color, x, 0.45, z);
    box(parent, 0.5, 0.12, 0.2, 0xf4e7cb, x, 0.56, z - 0.22);
}

function table(parent, x, z) {
    box(parent, 1, 0.15, 0.7, 0x956349, x, 0.65, z);
    box(parent, 0.2, 0.6, 0.2, 0x7c533c, x, 0.3, z);
}

function makeBuilding(building) {
    const root = new THREE.Group();
    root.userData.buildingId = building.id;
    root.position.set(building.x * GRID, 0, building.z * GRID);
    box(root, 3.5, 0.12, 3.5, building.kind === 'garden' ? 0x80623c : 0xd8c4a0, 0, 0.06, 0);
    let roof = null;
    if (building.kind === 'cottage') {
        box(root, 3.5, 1.8, 0.15, 0xe9d4b3, 0, 0.95, -1.7);
        box(root, 0.15, 1.8, 3.5, 0xdfbd91, -1.7, 0.95, 0);
        box(root, 0.15, 1.8, 3.5, 0xdfbd91, 1.7, 0.95, 0);
        const furnishings = homeLayout(building);
        roof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 1.45, 4), new THREE.MeshStandardMaterial({ color: 0xad5e4d }));
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 2.55;
        roof.castShadow = true;
        root.add(roof);
        furnishings.forEach(({ kind, x, z }) => {
            const decoration = new THREE.Group();
            root.add(decoration);
            if (kind === 'bed') bed(decoration, x, z, 0x7f9b91);
            else if (kind === 'table') table(decoration, x, z);
            else plant(decoration, x, z);
        });
    } else if (building.kind === 'cafe') {
        box(root, 3.3, 1.2, 0.25, 0xf0cf9a, 0, 0.6, -1.5);
        box(root, 2.5, 0.7, 0.6, 0xc17f60, 0, 0.4, -0.7);
        box(root, 3.5, 0.15, 2.2, 0xe9a06d, 0, 2.25, -0.5);
        for (const x of [-1.5, 1.5]) box(root, 0.12, 2.25, 0.12, 0x8d6551, x, 1.12, -0.5);
        table(root, 0, 0.8);
        box(root, 0.45, 0.15, 0.45, 0xffdbaf, 0, 0.8, 0.8);
    } else if (building.kind === 'garden') {
        for (const x of [-1.1, 0, 1.1]) for (const z of [-1, 0, 1]) plant(root, x, z, z === 0 ? 0xc8a950 : 0x698b47);
        box(root, 3.5, 0.25, 0.12, 0xc5a879, 0, 0.2, -1.7);
    } else if (building.kind === 'workshop') {
        box(root, 3.5, 1.6, 0.15, 0xa9bac0, 0, 0.85, -1.7);
        table(root, -0.7, 0);
        table(root, 0.7, -0.7);
        box(root, 0.4, 0.5, 0.4, 0x536879, -0.7, 1, 0);
        box(root, 3.6, 0.2, 2.4, 0x728e91, 0, 2, -0.4);
    } else {
        box(root, 2.4, 0.18, 0.6, 0xa58058, 0, 0.65, 0);
        box(root, 2.4, 0.5, 0.15, 0xa58058, 0, 1, -0.28);
        for (const x of [-0.85, 0.85]) box(root, 0.16, 0.65, 0.5, 0x625b4f, x, 0.33, 0);
        plant(root, 1.3, -1);
    }
    box(root, 1.4, 0.03, 0.4, 0xdcc9a4, 0, 0.02, 1.8);
    return { root, roof, signature: JSON.stringify([building.x, building.z, building.furniture]) };
}

function dispose(root) {
    root.traverse(object => {
        if (object.isMesh) {
            object.geometry.dispose();
            object.material.dispose();
        } else return;
    });
    root.removeFromParent();
}

export class TownScene {
    constructor(scene, town) {
        this.scene = scene;
        this.town = town;
        this.actors = new Map();
        this.buildings = new Map();
        this.activeIds = new Set();
        this.selection = null;
        this.ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.24, 48), new THREE.MeshBasicMaterial({ color: 0xffdf87, side: THREE.DoubleSide, depthWrite: false }));
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.visible = false;
        scene.add(this.ring);
        this.preview = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.15, 3.5), new THREE.MeshBasicMaterial({ color: 0x7ee8aa, transparent: true, opacity: 0.6 }));
        this.preview.visible = false;
        scene.add(this.preview);
        this.syncBuildings();
    }

    syncBuildings() {
        for (const building of this.town.buildings) {
            const existing = this.buildings.get(building.id);
            if (!existing || existing.signature !== JSON.stringify([building.x, building.z, building.furniture])) {
                if (existing) dispose(existing.root);
                else this.buildings.delete(building.id);
                const item = makeBuilding(building);
                this.buildings.set(building.id, item);
                this.scene.add(item.root);
            } else continue;
        }
        this.select(this.selection);
    }

    addActor(resident, model) {
        const actor = model.createActor();
        actor.object.userData.residentId = resident.id;
        actor.object.position.set(resident.x, 0.15, resident.z);
        const bounds = new THREE.Box3().setFromObject(actor.object).getSize(new THREE.Vector3());
        const extent = Math.max(bounds.x, bounds.y, bounds.z);
        if (!Number.isFinite(extent) || extent <= 0) throw new Error(`${resident.label} has invalid rendered bounds.`);
        else this.actors.set(resident.id, { actor, height: model.height || 1.5, extent, rotation: 0, baseScale: actor.object.scale.clone(), x: resident.x, z: resident.z });
        this.activeIds.add(resident.id);
        this.scene.add(actor.object);
    }

    select(selection) {
        this.selection = selection;
        this.ring.visible = Boolean(selection);
        for (const [id, building] of this.buildings) {
            if (building.roof) building.roof.visible = selection?.buildingId !== id;
            else continue;
        }
    }

    update(time) {
        const focused = this.town.residents.find(resident => resident.id === this.selection?.residentId);
        for (const [id, building] of this.buildings) {
            if (building.roof) building.roof.visible = this.selection?.buildingId !== id && !(focused?.targetId === id && focused.spotId && focused.path.length === 0);
            else continue;
        }
        for (const resident of this.town.residents) {
            const item = this.actors.get(resident.id);
            if (item) {
                const object = item.actor.object;
                const dx = resident.x - item.x;
                const dz = resident.z - item.z;
                if (Math.hypot(dx, dz) > 0.001) item.rotation = Math.atan2(dx, dz);
                else item.rotation = item.rotation;
                item.x = resident.x;
                item.z = resident.z;
                const indoors = Boolean(resident.spotId && resident.path.length === 0 && resident.remaining > 0);
                const sleeping = indoors && resident.activity === 'sleep';
                const size = sleeping ? 0.68 / item.extent : indoors ? 0.9 / item.extent : 1;
                object.scale.copy(item.baseScale).multiplyScalar(size);
                object.position.set(resident.x, sleeping ? 0.6 : 0.12, resident.z + (sleeping ? 0.34 : indoors && resident.activity !== 'sleep' ? 0.35 : 0));
                object.rotation.set(sleeping ? -Math.PI / 2 : 0, indoors ? 0 : item.rotation, 0);
                item.actor.update(time, resident.path.length > 0);
                if (this.selection?.residentId === resident.id) this.ring.position.set(resident.x, 0.18, resident.z);
                else continue;
            } else continue;
        }
        const selected = this.buildings.get(this.selection?.buildingId);
        if (selected) this.ring.position.set(selected.root.position.x, 0.18, selected.root.position.z);
        else return;
    }

    pick(raycaster) {
        const objects = [...this.actors.values()].map(item => item.actor.object).concat([...this.buildings.values()].map(item => item.root));
        for (const hit of raycaster.intersectObjects(objects, true)) {
            let object = hit.object;
            while (object) {
                if (object.userData.residentId) return { residentId: object.userData.residentId };
                else if (object.userData.buildingId) return { buildingId: object.userData.buildingId };
                else object = object.parent;
            }
        }
        return null;
    }
}
