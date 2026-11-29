import * as T from "../../projects/games/domino-rush/vendor/three.module.js";
import { composeExhibitsRoom } from "./compose-room.js?v=20261111";
import { gamepadMenu, readGamepad } from "./gamepad.js?v=20261111";
import { attachVrInput, vrSessionOptions, vrSticks } from "./xr-input.js?v=20261112d";
import {
    ADJACENT, DOOR_ENTRANCES, OCTAGON_APOTHEM, ZONES, ZONE_MAP,
    buildArchitecture, faceFrame, inDoorway, inOctagon, roomLocalToWorld, worldToRoomLocal, zoneAt,
} from "./world-layout.js?v=20261111";

const ASSET_VERSION = "20261111";
const mod = path => `${path}?v=${ASSET_VERSION}`;

const viewport = document.querySelector("#viewport");
const status = document.querySelector("#status");
const links = [...document.querySelectorAll("#exhibits a")];
const project = document.querySelector("#project");
const vr = document.querySelector("#vr");
const menuToggle = document.querySelector("#menu-toggle");
const mapChoices = document.querySelector("#map-choices");
const callCreatures = document.querySelector("#call-creatures");
const carveButton = document.querySelector("#carve");
const carvingProgress = document.querySelector("#carving-progress");
const fitButton = document.querySelector("#fit");
const fitProgress = document.querySelector("#fit-progress");
const fitTarget = document.querySelector("#fit-target");
const fitTargetLabel = document.querySelector("#fit-target-label");
const destination = document.querySelector("#destination");
const aim = document.querySelector("#aim");

function setMenu(open) {
    document.body.toggleAttribute("data-menu-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    if (open) menuToggle.focus();
    else viewport.querySelector("canvas")?.focus();
}
menuToggle.addEventListener("click", () => setMenu(!document.body.hasAttribute("data-menu-open")));

const ROOM_SPECS = [
    {
        id: "river",
        buttonId: "river-door",
        menuLabel: "Riverbank",
        focalLocal: [0, 1.0, -3.0],
        hint: "Riverbank · Follow the sandy path through the sunlit trees.",
        load: () => import(mod("./riverbank.js")).then(m => m.createRiverbank()),
    },
    {
        id: "library",
        buttonId: "library-door",
        menuLabel: "Library & Datatree",
        focalLocal: [0, 1.6, -2.5],
        hint: "Library & Datatree · Browse the reading hall or explore the Datatree archive wall.",
        load: () => import(mod("./library.js")).then(m => m.createLibrary()),
    },
    {
        id: "games",
        buttonId: "games-door",
        menuLabel: "Games & Worlds (Aquarium · Jump · Ball Pit)",
        focalLocal: [0, 1.5, -1.5],
        hint: "Games & Worlds · Games Aquarium (left), Jump Racket figures (center), and the Ball Pit (right).",
        load: () => composeExhibitsRoom({
            floorColor: 0x4c3c34,
            bgColor: 0x1d191a,
            defaultHint: "Games & Worlds · Games Aquarium (left), Jump Racket figures (center), and the Ball Pit (right).",
            bays: [
                {
                    id: "aquarium",
                    title: "Games Aquarium",
                    hint: "Games Aquarium · Select a creature species then tap the tank floor to spawn it.",
                    projectHref: "../../projects/games/games-aquarium/index.html",
                    x: -3.7,
                    z: -1.5,
                    rotY: Math.PI / 2,
                    scale: 0.72,
                    load: () => import(mod("./aquarium-room.js")).then(m => m.createAquariumRoom()),
                },
                {
                    id: "jump",
                    title: "Jump",
                    hint: "Jump · Original blocky Racket figures jumping and moving on their own.",
                    projectHref: "/projects/jump/index.html",
                    x: 0,
                    z: -5.6,
                    rotY: 0,
                    scale: 0.85,
                    load: () => import(mod("./jump.js")).then(m => m.createJumpRoom()),
                },
                {
                    id: "ball-pit",
                    title: "Ball Pit",
                    hint: "Ball Pit · Please enjoy an extra hour in the ball pit. Click the pool to splash.",
                    x: 3.5,
                    z: -1.4,
                    rotY: -Math.PI / 2,
                    scale: 0.9,
                    load: () => import("./ball-pit.js?v=20261112c").then(m => m.createBallPitRoom()),
                },
            ],
        }),
    },
    {
        id: "art-deco",
        buttonId: "art-deco-door",
        menuLabel: "Art Deco salon",
        focalLocal: [0, 1.6, -1.6],
        hint: "Art Deco salon · Stroll past L-system brass sunbursts and craft 3D designs on the east L-system panel.",
        load: () => import("./art-deco.js?v=20261112").then(m => m.createArtDecoRoom()),
    },
    {
        id: "workshop",
        buttonId: "workshop-door",
        menuLabel: "Sculpture & Code Studio (Bonsai · Zipper · Map)",
        focalLocal: [0, 1.4, -1.5],
        hint: "Sculpture & Code Studio · Pocket Bonsai (left), Zipper studio (center), and Map conversion (right).",
        load: () => composeExhibitsRoom({
            floorColor: 0x524238,
            bgColor: 0x201d20,
            defaultHint: "Sculpture & Code Studio · Pocket Bonsai (left), Zipper studio (center), and Map conversion (right).",
            bays: [
                {
                    id: "solids",
                    title: "Pocket Bonsai",
                    hint: "Pocket Bonsai · Select generation plaques to reshape the voxel solid.",
                    projectHref: "./solids.html",
                    x: -3.75,
                    z: -1.4,
                    rotY: Math.PI / 2,
                    scale: 0.78,
                    load: () => import(mod("./solids.js")).then(m => m.createSolidsRoom()),
                },
                {
                    id: "program",
                    title: "Zipper studio",
                    hint: "Zipper studio · Step, run, or reset the spatial instruction machine.",
                    projectHref: "./program.html",
                    x: 0,
                    z: -5.5,
                    rotY: 0,
                    scale: 0.9,
                    load: () => import(mod("./program.js")).then(m => m.createProgramRoom()),
                },
                {
                    id: "converter",
                    title: "Map conversion",
                    hint: "Map conversion · Select the globe or plaques to turn and convert points.",
                    projectHref: "./converter.html",
                    x: 3.75,
                    z: -1.5,
                    rotY: -Math.PI / 2,
                    scale: 0.68,
                    load: () => import(mod("./converter.js")).then(m => m.createConverterRoom()),
                },
            ],
        }),
    },
    {
        id: "space",
        buttonId: "space-door",
        menuLabel: "Space Hangar (Station · Asteroid)",
        focalLocal: [0, 1.6, -1.4],
        projectHref: "../../projects/games/accumulative-station/index.html",
        hint: "Space Hangar · Build on Accumulative Station (left) or tend crops on Asteroid Farmer (right).",
        load: () => import(mod("./space-room.js")).then(m => m.createSpaceRoom(msg => {
            if (activeZoneId === "space") status.textContent = msg;
        })),
    },
];

const ROOM_ALIASES = {
    aquarium: "games",
    jump: "games",
    ballpit: "games",
    "ball-pit": "games",
    lworld: "games",
    solids: "workshop",
    program: "workshop",
    converter: "workshop",
    datatree: "library",
    station: "space",
    asteroid: "space",
};

function wallMapSpec(name, faceIndex, offset, image) {
    const { nx, nz, tx, tz, theta } = faceFrame(faceIndex);
    const radial = OCTAGON_APOTHEM - 0.08;
    return {
        name,
        x: nx * radial + tx * offset,
        z: nz * radial + tz * offset,
        rotY: theta + Math.PI,
        image,
    };
}

// Framed Entirety map pictures mounted on the SW and SE octagon gallery walls.
const galleryMaps = [
    wallMapSpec("Mediterranean", 7, -2.9, "/projects/entirety/mediterrainean.png"),
    wallMapSpec("Japan", 7, 2.9, "/projects/entirety/japan_with_cells_1.png"),
    wallMapSpec("Europe", 1, -2.9, "/projects/entirety/europe_colour.png"),
    wallMapSpec("Africa", 1, 2.9, "/projects/entirety/africafire.png"),
];

const CARVE_POS = [-4.2, -7.2];
const STARS_POS = [3.4, -7.2];
const FIT_POS = [6.4, -3.5];
const BEHOLDER_POS = [-5.8, -3.5];

const exhibits = [
    { x: galleryMaps[0].x, z: galleryMaps[0].z, image: null, note: "Entirety · Explore Mediterranean, Japan, Europe, and Africa gallery maps on the south-west and south-east walls." },
    { x: CARVE_POS[0], z: CARVE_POS[1], image: null, note: "Raymarcher · Orbiting UFOs zap away the stone block until they reveal a hidden torus." },
    { x: STARS_POS[0], z: STARS_POS[1], image: null, note: "Stars & Ships · Free-standing 3D stars and ships arching into a living roof over the courtyard." },
    { x: 0, z: 4.2, image: null, note: "Creatures · Fox and Bunny explore the courtyard — call them over to meet them." },
    { x: FIT_POS[0], z: FIT_POS[1], image: null, note: "Letter fitting · Choose a reference shape on the left and reconstruct it with solid letters on the right." },
    { x: BEHOLDER_POS[0], z: BEHOLDER_POS[1], image: null, note: "Crawl of the Beholder · Tabletop VR dungeon crawl with retro 3D diorama, party status, and live controls." },
];

const scene = new T.Scene();
const skyColor = new T.Color(0x03050a);
const riverColor = new T.Color(0xe8c5a5);
const indoorColor = new T.Color(0x161210);
const spaceColor = new T.Color(0x060c18);
const outdoorFog = new T.Fog(0x03050a, 54, 112);
const riverFog = new T.Fog(0xe8c5a5, 36, 80);
scene.background = skyColor.clone();
scene.fog = outdoorFog;

const rig = new T.Group();
const camera = new T.PerspectiveCamera(66, 1, 0.06, 115);
rig.position.set(0, 0, 10.2);
camera.position.y = 1.68;
scene.add(rig);
rig.add(camera);

const matCache = color => new T.MeshStandardMaterial({ color, roughness: 0.92 });
const stone = matCache(0xe5ca9e);
const brick = matCache(0x9b4837);
const bronze = matCache(0x765540);
const frameWood = new T.MeshStandardMaterial({ color: 0x3b281d, roughness: 0.68 });
const matCream = new T.MeshStandardMaterial({ color: 0xeadcc5, roughness: 0.9 });
const greenery = [matCache(0x597340), matCache(0x425931), matCache(0x809050)];
const floorTilesPalette = [0xd5b88c, 0xc3a783, 0xe2c49b, 0xbfa180].map(matCache);

const arch = buildArchitecture(scene);
const wallMeshes = [...arch.wallMeshes];
const floorMeshes = [...arch.floorMeshes];

const obstacles = [];
const roomLight = new T.PointLight(0xfff0dd, 0, 26, 1.1);
roomLight.position.set(0, 3.8, 0);
scene.add(roomLight);

function addMesh(geometry, finish, x, y, z) {
    const object = new T.Mesh(geometry, finish);
    object.position.set(x, y, z);
    scene.add(object);
    return object;
}

function addBox(w, h, d, x, y, z, finish) {
    return addMesh(new T.BoxGeometry(w, h, d), finish, x, y, z);
}

function column(x, z) {
    addBox(0.75, 0.17, 0.75, x, 0.085, z, stone);
    addMesh(new T.CylinderGeometry(0.21, 0.28, 3, 12), stone, x, 1.66, z);
    addBox(0.68, 0.22, 0.68, x, 3.28, z, stone);
    obstacles.push({ kind: "circle", x, z, r: 0.65 });
}

function planter(x, z) {
    addMesh(new T.CylinderGeometry(0.46, 0.32, 0.65, 12), brick, x, 0.325, z);
    addMesh(new T.CylinderGeometry(0.055, 0.08, 1.2, 7), bronze, x, 1.12, z);
    for (let layer = 0; layer < 3; layer++) {
        addMesh(new T.DodecahedronGeometry(0.49 - layer * 0.08), greenery[layer],
            x + (layer % 2) * 0.12, 1.48 + layer * 0.38, z);
    }
    obstacles.push({ kind: "circle", x, z, r: 0.75 });
}

function plaqueMaterial(title) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#392922";
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = "#dbba85";
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, 492, 92);
    ctx.fillStyle = "#ffedcb";
    ctx.font = "40px Georgia";
    ctx.textAlign = "center";
    ctx.fillText(title, 256, 71, 454);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({ map: texture });
}

function mosaicMesh(index) {
    const palette = [
        [0x345856, 0x7d9b81, 0xc6b58d],
        [0x673d42, 0xb67457, 0xe4b17c],
        [0x343e60, 0x65798e, 0xd0ac74],
        [0x566244, 0x8a9760, 0xcfb88a],
    ][index % 4];
    const tiles = new T.InstancedMesh(new T.PlaneGeometry(0.112, 0.112), new T.MeshBasicMaterial(), 20 * 14);
    const transform = new T.Matrix4();
    const color = new T.Color();
    for (let y = 0; y < 14; y++) {
        for (let x = 0; x < 20; x++) {
            const cell = y * 20 + x;
            const diamond = Math.abs(x - 9.5) + Math.abs(y - 6.5);
            const band = diamond === 6 || x === 0 || y === 0 || x === 19 || y === 13 ? 2 :
                Math.floor(diamond / 2) % 2;
            tiles.setMatrixAt(cell, transform.makeTranslation((x - 9.5) * 0.118, (y - 6.5) * 0.118, 0));
            tiles.setColorAt(cell, color.setHex(palette[band]).multiplyScalar(0.93 + (cell % 7) * 0.017));
        }
    }
    return tiles;
}

function buildCourtyard() {
    scene.add(new T.HemisphereLight(0xfff0cc, 0xa36751, 2.0));
    const sun = new T.DirectionalLight(0xffd6a1, 2.35);
    sun.position.set(-9, 13, 6);
    scene.add(sun);

    const octRadius = (OCTAGON_APOTHEM + 0.15) / Math.cos(Math.PI / 8);
    const subfloor = new T.Mesh(
        new T.CircleGeometry(octRadius, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8),
        matCache(0x8d7258),
    );
    subfloor.position.y = -0.025;
    scene.add(subfloor);
    floorMeshes.push(subfloor);

    const tileCoords = [];
    for (let x = -16; x <= 16; x++) {
        for (let z = -16; z <= 16; z++) {
            if (inOctagon(x, z, OCTAGON_APOTHEM + 0.25)) tileCoords.push([x, z]);
        }
    }
    const tiles = new T.InstancedMesh(new T.BoxGeometry(0.986, 0.14, 0.986), matCache(0xffffff), tileCoords.length);
    const placement = new T.Matrix4();
    tileCoords.forEach(([x, z], idx) => {
        tiles.setMatrixAt(idx, placement.makeTranslation(x, -0.085, z));
        tiles.setColorAt(idx, floorTilesPalette[Math.abs(x * 13 + z * 7) % 4].color);
    });
    scene.add(tiles);

    // Octagonal Roman peristyle columns framing doorways & SW/SE map gallery walls (no crossbars so overhead plaques stay clear).
    const colApothem = 12.6;
    const colCornerR = colApothem / Math.cos(Math.PI / 8);
    const doorFaces = new Set(ZONES.filter(z => z.faceIndex !== undefined).map(z => z.faceIndex));

    for (let k = 0; k < 8; k++) {
        const cornerAngle = (k + 0.5) * Math.PI / 4;
        const vx = Math.sin(cornerAngle) * colCornerR;
        const vz = Math.cos(cornerAngle) * colCornerR;
        column(vx, vz);

        const { nx, nz, tx, tz } = faceFrame(k);
        const colOffsets = doorFaces.has(k) ? [-3.0, 3.0] : [0];
        for (const u of colOffsets) {
            column(nx * colApothem + tx * u, nz * colApothem + tz * u);
        }
        if (doorFaces.has(k) && k !== 0) {
            for (const u of [-4.6, 4.6]) {
                planter(nx * 13.7 + tx * u, nz * 13.7 + tz * u);
            }
        }
    }

    // Obstacle reservations for main-courtyard carving & letter-fit pedestals.
    obstacles.push({ kind: "circle", x: CARVE_POS[0], z: CARVE_POS[1], r: 1.05 });
    obstacles.push({ kind: "box", x: FIT_POS[0], z: FIT_POS[1], hx: 2.25, hz: 1.25 });

    // Mount framed Entirety Map Gallery pictures along the SW & SE courtyard gallery walls.
    for (const [index, entry] of galleryMaps.entries()) {
        const holder = new T.Group();
        holder.position.set(entry.x, 0, entry.z);
        holder.rotation.y = entry.rotY;
        const frame = new T.Mesh(new T.BoxGeometry(3.75, 2.38, 0.12), frameWood);
        frame.position.set(0, 2.08, 0.04);
        const matte = new T.Mesh(new T.BoxGeometry(3.48, 2.12, 0.03), matCream);
        matte.position.set(0, 2.08, 0.095);
        entry.panel = new T.Mesh(new T.PlaneGeometry(3.26, 1.9), new T.MeshBasicMaterial({ color: 0xc29864 }));
        entry.panel.position.set(0, 2.08, 0.114);
        entry.panel.userData.galleryMap = entry;
        entry.mosaic = mosaicMesh(index);
        entry.mosaic.scale.set(1.36, 1.12, 1);
        entry.mosaic.position.set(0, 2.08, 0.116);
        const label = new T.Mesh(new T.PlaneGeometry(2.35, 0.48), plaqueMaterial(`Entirety · ${entry.name}`));
        label.position.set(0, 0.62, 0.04);
        holder.add(frame, matte, entry.panel, entry.mosaic, label);
        scene.add(holder);
    }
}

function loadMap(entry) {
    if (!entry.texture) {
        entry.texture = new T.TextureLoader().loadAsync(entry.image).then(texture => {
            texture.colorSpace = T.SRGBColorSpace;
            const ratio = texture.image.width / texture.image.height;
            entry.panel.scale.set(Math.min(1, ratio * 1.9 / 3.26), Math.min(1, 3.26 / (ratio * 1.9)), 1);
            entry.panel.material.map = texture;
            entry.panel.material.color.setHex(0xffffff);
            entry.panel.material.needsUpdate = true;
            entry.mosaic.visible = false;
            return texture;
        }).catch(error => {
            entry.texture = null;
            throw error;
        });
    }
    return entry.texture;
}

// Material state helpers for smooth look-based fading without overwriting dynamic opacities.
function collectMaterials(root) {
    const map = new Map();
    root.traverse(obj => {
        if (!obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
            if (mat.userData?.dynamicFade) continue;
            if (!map.has(mat)) map.set(mat, { mat, origTransparent: mat.transparent, origOpacity: mat.opacity ?? 1 });
        }
    });
    return [...map.values()];
}

function applyFade(state, nextFade) {
    state.fade = nextFade;
    const clamped = nextFade <= 0.01 ? 0 : nextFade >= 0.99 ? 1 : nextFade;
    state.group.visible = clamped > 0;
    if (Math.abs(clamped - state.appliedFade) < 0.002) return;
    if (state.appliedFade >= 0.999 && clamped < 0.999) {
        for (const item of state.materials) {
            item.origTransparent = item.mat.transparent;
            item.origOpacity = item.mat.opacity ?? 1;
        }
    }
    for (const item of state.materials) {
        if (clamped >= 0.999) {
            item.mat.transparent = item.origTransparent;
            item.mat.opacity = item.origOpacity;
        } else if (clamped > 0) {
            item.mat.transparent = true;
            item.mat.opacity = item.origOpacity * clamped;
        }
    }
    state.appliedFade = clamped;
}

// Room management in one continuous octagon-hub world.
const roomStates = new Map();
for (const spec of ROOM_SPECS) {
    const zone = ZONE_MAP.get(spec.id);
    const [fx, fz] = roomLocalToWorld(zone, spec.focalLocal[0], spec.focalLocal[2]);
    roomStates.set(spec.id, {
        spec,
        zone,
        button: document.getElementById(spec.buttonId),
        focalWorld: new T.Vector3(fx, spec.focalLocal[1], fz),
        promise: null,
        room: null,
        group: null,
        materials: [],
        fade: 0,
        appliedFade: 1,
        active: false,
    });
}

function mountRoom(state, room) {
    const { zone } = state;
    const group = new T.Group();
    group.position.set(zone.cx, 0, zone.cz);
    group.rotation.y = zone.yaw;
    group.visible = false;
    scene.add(group);

    for (const child of [...room.scene.children]) {
        if (child.isLight) continue;
        if (child === room.exit) continue;
        if (!zone.ownWalls && child === room.surface) continue;
        group.add(child);
    }

    if (zone.ownWalls && room.surface) floorMeshes.push(room.surface);
    if (["art-deco", "library", "space"].includes(zone.id)) {
        group.updateMatrixWorld(true);
        const box = new T.Box3();
        group.traverse(obj => {
            if (!obj.isMesh || obj === room.surface) return;
            box.setFromObject(obj);
            if (box.max.y - box.min.y >= 2.2) wallMeshes.push(obj);
        });
    }

    state.room = room;
    state.group = group;
    state.materials = collectMaterials(group);
    state.appliedFade = 1;
    applyFade(state, 0);
}

function loadZone(id) {
    const state = roomStates.get(id);
    if (!state) return Promise.resolve(null);
    if (!state.promise) {
        state.promise = state.spec.load().then(room => {
            mountRoom(state, room);
            return state;
        }).catch(err => {
            console.warn(`Could not load room ${id}`, err);
            state.promise = null;
            return null;
        });
    }
    return state.promise;
}

// Main courtyard interactive exhibits + look-based pause/fade wrappers.
let carvingState = null;
let fitState = null;
let creaturesState = null;
let starsState = null;
let carvingRequest = null;
let fitRequest = null;
let creatureRequest = null;
let starsRequest = null;

function createExhibitFadeState(group, api, focalPos) {
    const state = {
        group,
        api,
        focalWorld: focalPos,
        materials: collectMaterials(group),
        fade: 0,
        appliedFade: 1,
    };
    applyFade(state, 0);
    return state;
}

function loadCarving() {
    if (!carvingRequest) {
        carvingRequest = import(mod("./carving.js")).then(async m => {
            const api = await m.createCarving(scene, CARVE_POS[0], CARVE_POS[1]);
            carvingState = createExhibitFadeState(api.group, api, new T.Vector3(CARVE_POS[0], 1.3, CARVE_POS[1]));
            return carvingState;
        }).catch(err => {
            console.warn("Could not load carving exhibit", err);
            carvingRequest = null;
            return null;
        });
    }
    return carvingRequest;
}

function loadLetterFit() {
    if (!fitRequest) {
        fitRequest = import(mod("./letter-fit.js")).then(m => {
            const api = m.createLetterFit(scene, FIT_POS[0], FIT_POS[1]);
            fitState = createExhibitFadeState(api.group, api, new T.Vector3(FIT_POS[0], 1.1, FIT_POS[1]));
            return fitState;
        }).catch(err => {
            console.warn("Could not load letter fitting", err);
            fitRequest = null;
            return null;
        });
    }
    return fitRequest;
}

function loadCreatures() {
    if (!creatureRequest) {
        creatureRequest = import(mod("./creatures.js")).then(m => m.createCreatures(scene)).then(api => {
            creaturesState = createExhibitFadeState(api.group, api, new T.Vector3(0, 0.5, 4.2));
            return creaturesState;
        }).catch(err => {
            console.warn("Could not load creatures", err);
            creatureRequest = null;
            return null;
        });
    }
    return creatureRequest;
}

function loadStarsExhibit() {
    if (!starsRequest) {
        starsRequest = import("./orbit.js?v=20261112b").then(m => m.createStarsExhibit(scene, STARS_POS[0], STARS_POS[1], msg => {
            status.textContent = msg;
        })).then(api => {
            starsState = createExhibitFadeState(api.group, api, new T.Vector3(0, 5.2, 0));
            return starsState;
        }).catch(err => {
            console.warn("Could not load 3D Stars & Ships exhibit", err);
            starsRequest = null;
            return null;
        });
    }
    return starsRequest;
}

let beholderRequest = null;
let beholderState = null;

function loadBeholder() {
    if (!beholderRequest) {
        beholderRequest = import("./beholder-table.js?v=20261129b").then(async m => {
            const api = await m.createBeholderExhibit(scene, BEHOLDER_POS[0], BEHOLDER_POS[1]);
            beholderState = createExhibitFadeState(api.group, api, new T.Vector3(BEHOLDER_POS[0], 0.9, BEHOLDER_POS[1]));
            return beholderState;
        }).catch(err => {
            console.warn("Could not load Crawl of the Beholder exhibit", err);
            beholderRequest = null;
            return null;
        });
    }
    return beholderRequest;
}

// Navigation & smooth sliding collision across the continuous world.
let yaw = 0;
let pitch = 0;
let activeExhibit = -1;
let activeZoneId = "courtyard";
let activeSubKey = "";
let lastSubHint = "";
let visibleMapName = null;
let rightMove = false;
const keys = new Set();
const POSE_STORAGE_KEY = "courtyard.pose.v1";
let pendingVrYaw = 0;
let lastSavedPose = "";
let lastSaveAt = -Infinity;

function readSavedPose() {
    try {
        const raw = localStorage.getItem(POSE_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        const { x, y = 0, z, yaw: savedYaw = 0, pitch: savedPitch = 0, vrYaw = 0 } = parsed;
        if (![x, y, z, savedYaw, savedPitch, vrYaw].every(Number.isFinite)) return null;
        if (!inDoorway(x, z)) {
            const zone = zoneAt(x, z, 0);
            if (!zone || !zoneCanStand(zone, x, z, false)) return null;
        }
        return {
            x,
            y,
            z,
            yaw: savedYaw,
            pitch: T.MathUtils.clamp(savedPitch, -1.25, 1.25),
            vrYaw,
        };
    } catch {
        return null;
    }
}

function capturePose(renderer) {
    const inXr = Boolean(renderer?.xr?.isPresenting);
    const hasView = viewDir.lengthSq() > 0.01;
    const savedYaw = inXr && hasView ? Math.atan2(-viewDir.x, -viewDir.z) : yaw;
    const savedPitch = inXr && hasView ? T.MathUtils.clamp(Math.asin(T.MathUtils.clamp(viewDir.y, -1, 1)), -1.25, 1.25) : pitch;
    return {
        x: Math.round(rig.position.x * 1000) / 1000,
        y: Math.round(rig.position.y * 1000) / 1000,
        z: Math.round(rig.position.z * 1000) / 1000,
        yaw: Math.round(savedYaw * 1000) / 1000,
        pitch: Math.round(savedPitch * 1000) / 1000,
        vrYaw: Math.round((inXr ? rig.rotation.y : pendingVrYaw) * 1000) / 1000,
    };
}

function persistPose(renderer, now = Infinity) {
    if (now !== Infinity && now - lastSaveAt < 300) return;
    const serialized = JSON.stringify(capturePose(renderer));
    if (serialized === lastSavedPose) return;
    lastSavedPose = serialized;
    lastSaveAt = now === Infinity ? performance.now() : now;
    try {
        localStorage.setItem(POSE_STORAGE_KEY, serialized);
    } catch {
        // Ignore storage errors in restricted browsing modes.
    }
}

function zoneCanStand(zone, x, z, allowLoadedOnly = true) {
    if (!zone) return false;
    if (zone.id === "courtyard") {
        if (!inOctagon(x, z, OCTAGON_APOTHEM - 0.6)) return false;
        for (const ob of obstacles) {
            if (ob.kind === "circle" && Math.hypot(x - ob.x, z - ob.z) < ob.r) return false;
            if (ob.kind === "box" && Math.abs(x - ob.x) < ob.hx && Math.abs(z - ob.z) < ob.hz) return false;
        }
        return true;
    }
    const [lx, lz] = worldToRoomLocal(zone, x, z);
    const margin = zone.outdoor ? 0.45 : 0.52;
    if (Math.abs(lx) > zone.halfW - margin || Math.abs(lz) > zone.halfD - margin) {
        return false;
    }
    const st = roomStates.get(zone.id);
    if (st?.room?.canStand) {
        if (st.room.canStand(lx, lz) === false) return false;
    } else if (!allowLoadedOnly && st) {
        return true;
    }
    return true;
}

function canStandWorld(x, z) {
    if (inDoorway(x, z)) return true;
    const zone = zoneAt(x, z, 0);
    return zone ? zoneCanStand(zone, x, z) : false;
}

function heightAt(x, z) {
    const riverZone = ZONE_MAP.get("river");
    if (!riverZone) return 0;
    const [lx, lz] = worldToRoomLocal(riverZone, x, z);
    if (Math.abs(lx) <= riverZone.halfW && Math.abs(lz) <= riverZone.halfD) {
        const riverRoom = roomStates.get("river")?.room;
        if (riverRoom) return riverRoom.height(lx, lz);
    }
    return 0;
}

function moveRig(distance, forward, right, heading) {
    if (distance === 0 || (forward === 0 && right === 0)) return;
    const speed = distance / Math.max(1, Math.hypot(forward, right));
    const dx = speed * (right * Math.cos(heading) - forward * Math.sin(heading));
    const dz = -speed * (right * Math.sin(heading) + forward * Math.cos(heading));
    const nx = rig.position.x + dx;
    const nz = rig.position.z + dz;
    let tx = rig.position.x;
    let tz = rig.position.z;
    if (canStandWorld(nx, nz)) {
        tx = nx;
        tz = nz;
    } else if (canStandWorld(nx, rig.position.z)) {
        tx = nx;
    } else if (canStandWorld(rig.position.x, nz)) {
        tz = nz;
    } else {
        return;
    }
    rig.position.set(tx, heightAt(tx, tz), tz);
}

async function goToZone(zoneId) {
    setMenu(false);
    const zone = ZONE_MAP.get(zoneId);
    if (!zone) return;
    const [wx, wz] = roomLocalToWorld(zone, ...zone.spawnLocal);
    yaw = zone.spawnYaw ?? 0;
    pitch = -0.06;
    pendingVrYaw = 0;
    rig.position.set(wx, heightAt(wx, wz), wz);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    const st = roomStates.get(zoneId);
    if (!st) return;
    if (!st.room) status.textContent = st.spec.hint;
    await loadZone(zoneId);
    if (st.room && st.group && zoneAt(rig.position.x, rig.position.z, 0.75)?.id === zoneId) {
        rig.position.set(wx, heightAt(wx, wz), wz);
        applyFade(st, 1);
        if (!st.active) {
            st.active = true;
            st.room.enter?.();
        }
    }
}

function visitMap(entry) {
    setMenu(false);
    const standDist = 3.6;
    const wx = entry.x + Math.sin(entry.rotY) * standDist;
    const wz = entry.z + Math.cos(entry.rotY) * standDist;
    rig.position.set(wx, 0, wz);
    yaw = entry.rotY;
    pitch = 0.04;
    pendingVrYaw = 0;
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    loadMap(entry).catch(() => {});
    activeExhibit = 0;
    project.href = links[0].href;
    project.hidden = false;
    status.textContent = `Entirety · ${entry.name} map mounted in the courtyard gallery.`;
}

function visitExhibit(index) {
    setMenu(false);
    if (index === 0) {
        visitMap(galleryMaps[0]);
        return;
    }
    if (index === 1) {
        rig.position.set(CARVE_POS[0], 0, CARVE_POS[1] + 3.2);
        loadCarving().then(st => { if (st && !st.api.started) st.api.start(); });
    } else if (index === 2) {
        rig.position.set(STARS_POS[0], 0, STARS_POS[1] + 4.4);
        loadStarsExhibit();
    } else if (index === 3) {
        rig.position.set(3.0, 0, 7.6);
        loadCreatures();
    } else if (index === 4) {
        rig.position.set(FIT_POS[0], 0, FIT_POS[1] + 2.7);
        loadLetterFit();
    } else if (index === 5) {
        rig.position.set(BEHOLDER_POS[0] + 1.95, 0, BEHOLDER_POS[1]);
        loadBeholder();
        yaw = Math.PI / 2;
        pitch = -0.34;
        pendingVrYaw = 0;
        camera.rotation.set(pitch, yaw, 0, "YXZ");
        return;
    }
    yaw = 0;
    pitch = index === 2 ? 0.14 : 0;
    pendingVrYaw = 0;
    camera.rotation.set(pitch, yaw, 0, "YXZ");
}

async function restoreSavedPose(pose) {
    rig.position.set(pose.x, pose.y, pose.z);
    yaw = pose.yaw;
    pitch = pose.pitch;
    pendingVrYaw = pose.vrYaw;
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    loadCarving();
    loadCreatures();
    loadLetterFit();
    loadStarsExhibit();
    loadBeholder();
    const restoreZone = zoneAt(pose.x, pose.z, 0) || zoneAt(pose.x, pose.z, 0.75);
    if (!restoreZone || restoreZone.id === "courtyard") return;
    const st = await loadZone(restoreZone.id);
    if (st?.room && st.group && zoneAt(rig.position.x, rig.position.z, 0.75)?.id === restoreZone.id) {
        if (Math.hypot(rig.position.x - pose.x, rig.position.z - pose.z) < 0.05) {
            if (!canStandWorld(pose.x, pose.z)) {
                await goToZone(restoreZone.id);
                return;
            }
            rig.position.y = heightAt(rig.position.x, rig.position.z);
        }
        applyFade(st, 1);
        if (!st.active) {
            st.active = true;
            st.room.enter?.();
        }
    }
}

// Look vectors and visibility/pausing computation.
const viewPos = new T.Vector3();
const viewDir = new T.Vector3();
const viewQuat = new T.Quaternion();
const tmpVec = new T.Vector3();

function updateViewVectors(renderer, frame) {
    rig.updateMatrixWorld(true);
    if (renderer.xr.isPresenting && frame) {
        const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
        if (pose) {
            viewPos.copy(pose.transform.position).applyMatrix4(rig.matrixWorld);
            viewQuat.copy(pose.transform.orientation).premultiply(rig.quaternion);
            viewDir.set(0, 0, -1).applyQuaternion(viewQuat).normalize();
            return;
        }
    }
    camera.getWorldPosition(viewPos);
    camera.getWorldDirection(viewDir);
}

function isLookedAt(point, minDot = 0.22, nearDist = 2.8, maxDist = 28) {
    tmpVec.copy(point).sub(viewPos);
    const dist = tmpVec.length();
    if (dist > maxDist) return false;
    if (dist <= nearDist) return true;
    return tmpVec.divideScalar(dist).dot(viewDir) >= minDot;
}

function updateEnvironment(zone, dt) {
    const id = zone?.id ?? "courtyard";
    const targetBg = id === "courtyard" ? skyColor : id === "river" ? riverColor : id === "space" ? spaceColor : indoorColor;
    scene.background.lerp(targetBg, Math.min(1, dt * 6));
    scene.fog = id === "courtyard" ? outdoorFog : id === "river" ? riverFog : null;

    if (zone && !zone.outdoor) {
        roomLight.position.set(zone.cx, Math.min(zone.height - 0.5, 4.0) || 3.6, zone.cz);
        roomLight.intensity = T.MathUtils.lerp(roomLight.intensity, 1.45, Math.min(1, dt * 6));
    } else {
        roomLight.intensity = T.MathUtils.lerp(roomLight.intensity, 0, Math.min(1, dt * 6));
    }
}

const ctxPoint = new T.Vector3();

function updateContextUI(zone) {
    const inCourtyard = !zone || zone.id === "courtyard";
    const st = zone ? roomStates.get(zone.id) : null;
    if (!inCourtyard) {
        callCreatures.hidden = carveButton.hidden = carvingProgress.hidden = true;
        fitButton.hidden = fitProgress.hidden = fitTargetLabel.hidden = true;
        mapChoices.hidden = true;
        activeExhibit = -1;
        visibleMapName = null;
        const [lx, lz] = worldToRoomLocal(zone, rig.position.x, rig.position.z);
        const ctx = st?.room?.contextAt?.(lx, lz);
        const subKey = ctx?.key ?? "";
        const subHint = ctx?.hint ?? st?.spec.hint ?? zone.name;
        if (zone.id !== activeZoneId || subKey !== activeSubKey || subHint !== lastSubHint) {
            activeZoneId = zone.id;
            activeSubKey = subKey;
            lastSubHint = subHint;
            links.forEach(link => link.setAttribute("aria-current", "false"));
            const href = ctx ? ctx.projectHref : st?.spec.projectHref;
            if (href) {
                project.href = href;
                project.hidden = false;
            } else {
                project.hidden = true;
            }
            status.textContent = subHint;
        }
        return;
    }

    activeZoneId = "courtyard";
    activeSubKey = "";
    lastSubHint = "";
    const nearbyMap = galleryMaps.find(m => Math.hypot(m.x - rig.position.x, m.z - rig.position.z) < 4.8 &&
        isLookedAt(ctxPoint.set(m.x, 2.0, m.z), 0.15, 2.2, 6.0));
    const nearCarve = Math.hypot(CARVE_POS[0] - rig.position.x, CARVE_POS[1] - rig.position.z) < 4.2 &&
        isLookedAt(ctxPoint.set(CARVE_POS[0], 1.3, CARVE_POS[1]), 0.12, 2.2, 5.5);
    const nearStars = viewDir.y > 0.36 || (Math.hypot(STARS_POS[0] - rig.position.x, STARS_POS[1] - rig.position.z) < 5.5 &&
        isLookedAt(ctxPoint.set(STARS_POS[0], 2.2, STARS_POS[1]), 0.12, 2.5, 6.5));
    const nearFit = Math.hypot(FIT_POS[0] - rig.position.x, FIT_POS[1] - rig.position.z) < 4.0 &&
        isLookedAt(ctxPoint.set(FIT_POS[0], 1.1, FIT_POS[1]), 0.12, 2.2, 5.5);
    const nearBeholder = Math.hypot(BEHOLDER_POS[0] - rig.position.x, BEHOLDER_POS[1] - rig.position.z) < 4.6 &&
        isLookedAt(ctxPoint.set(BEHOLDER_POS[0], 0.9, BEHOLDER_POS[1]), 0.12, 2.2, 5.8);
    const nearCreatures = rig.position.z > 1.5 && Math.hypot(rig.position.x, rig.position.z - 4.4) < 5.0;
    const index = nearbyMap ? 0 : nearCarve ? 1 : nearStars ? 2 : nearFit ? 4 : nearBeholder ? 5 : nearCreatures ? 3 : -1;

    callCreatures.hidden = index !== 3;
    carveButton.hidden = index !== 1;
    carvingProgress.hidden = index !== 1;
    fitButton.hidden = fitProgress.hidden = fitTargetLabel.hidden = index !== 4;
    mapChoices.hidden = index !== 0;

    const nearbyName = nearbyMap?.name ?? null;
    if (index === activeExhibit && nearbyName === visibleMapName) return;
    activeExhibit = index;
    visibleMapName = nearbyName;
    links.forEach((link, i) => link.setAttribute("aria-current", String(i === index)));
    project.hidden = index < 0;
    if (index >= 0) project.href = links[index].href;
    status.textContent = index === 0 ? `Entirety Gallery · Viewing the ${nearbyMap?.name ?? "Mediterranean"} map.` :
        index === 1 ? "Raymarcher · Orbiting UFOs zap away the stone block until they reveal a hidden torus." :
        index === 3 ? "Creatures roam the center of the courtyard. Call them over to meet them." :
        index < 0 ? "Walk or teleport through open doorways around the octagon courtyard to explore every wing." :
        exhibits[index].note;
}

function updateRoomsAndExhibits(now, frame, dt, frameMs, renderer) {
    const currentZone = zoneAt(rig.position.x, rig.position.z, 0) || zoneAt(rig.position.x, rig.position.z, 0.75);
    updateEnvironment(currentZone, dt);
    updateContextUI(currentZone);
    const currentId = currentZone?.id ?? "courtyard";
    const adj = ADJACENT.get(currentId) || new Set();
    const doorsHere = DOOR_ENTRANCES.get(currentId) || [];

    aim.hidden = !(currentZone && roomStates.get(currentZone.id)?.room?.aimSelect && !renderer.xr.isPresenting);

    // Trigger on-demand loading for current zone and looked-at adjacent rooms.
    if (roomStates.has(currentId)) loadZone(currentId);
    for (const neighborId of adj) {
        if (!roomStates.has(neighborId)) continue;
        if (doorsHere.some(d => d.to === neighborId && isLookedAt(d.pos, 0.14, 4.0, 26))) {
            loadZone(neighborId);
        }
    }

    const fadeStep = dt * 5.2;
    for (const st of roomStates.values()) {
        if (!st.room || !st.group) continue;
        const inThis = currentId === st.zone.id;
        const seeDoor = adj.has(st.zone.id) && doorsHere.some(d => d.to === st.zone.id && isLookedAt(d.pos, 0.10, 4.0, 26));
        const focalLook = inThis ? isLookedAt(st.focalWorld, 0.22, st.spec.nearDist ?? 3.2, 42) : seeDoor;

        const targetFade = st.zone.ownWalls ? (inThis || seeDoor ? 1 : 0) : (focalLook ? 1 : 0);
        const nextFade = st.fade < targetFade ? Math.min(targetFade, st.fade + fadeStep) :
            Math.max(targetFade, st.fade - fadeStep);
        applyFade(st, nextFade);

        const shouldRun = focalLook && nextFade > 0.05;
        if (shouldRun && !st.active) {
            st.active = true;
            st.room.enter?.();
        } else if (!shouldRun && st.active) {
            st.active = false;
            st.room.leave?.();
        }
        if (st.active) st.room.update?.(now, frame, renderer.xr, renderer);
    }

    // Main-courtyard exhibit pause & fade logic.
    const nearCourtyard = currentId === "courtyard" || adj.has("courtyard");
    const courtyardDoorLook = currentId !== "courtyard" &&
        doorsHere.some(d => d.to === "courtyard" && isLookedAt(d.pos, 0.12, 4.0, 22));

    if (carvingState) {
        const active = nearCourtyard && (currentId === "courtyard" ? isLookedAt(carvingState.focalWorld, 0.22, 3.2, 30) : courtyardDoorLook);
        const nextFade = active ? Math.min(1, carvingState.fade + fadeStep) : Math.max(0, carvingState.fade - fadeStep);
        applyFade(carvingState, nextFade);
        if (active && nextFade > 0.05) {
            if (!carvingState.api.started) carvingState.api.start();
            const stats = carvingState.api.update(dt);
            carveButton.disabled = stats.active;
            const progress = stats.nextRay === 0 ? "" : `${stats.nextRay}/${stats.rayCount} rays · ${stats.removed} chips`;
            if (carvingProgress.value !== progress) carvingProgress.value = progress;
        }
    }

    if (fitState) {
        const active = nearCourtyard && (currentId === "courtyard" ? isLookedAt(fitState.focalWorld, 0.22, 3.2, 28) : courtyardDoorLook);
        const nextFade = active ? Math.min(1, fitState.fade + fadeStep) : Math.max(0, fitState.fade - fadeStep);
        applyFade(fitState, nextFade);
        if (active && nextFade > 0.05) {
            const { running, letters, error, initial, examined, worstMs, meanFrameMs } = fitState.api.update(frameMs);
            fitButton.disabled = running;
            const progress = examined === 0 ? "" :
                `${letters || "Sampling"} · voxel error ${initial} → ${error} · ${examined} candidates · worst CPU step ${worstMs.toFixed(1)} ms · mean frame interval ${meanFrameMs.toFixed(1)} ms`;
            if (fitProgress.value !== progress) fitProgress.value = progress;
        }
    }

    if (creaturesState) {
        const positions = creaturesState.api.positions?.() ?? [];
        const lookingAtCreature = positions.length
            ? positions.some(pos => isLookedAt(pos, 0.20, 3.8, 28))
            : isLookedAt(creaturesState.focalWorld, 0.20, 4.0, 28);
        const active = nearCourtyard && (currentId === "courtyard" ? lookingAtCreature : courtyardDoorLook);
        const nextFade = active ? Math.min(1, creaturesState.fade + fadeStep) : Math.max(0, creaturesState.fade - fadeStep);
        applyFade(creaturesState, nextFade);
        if (active && nextFade > 0.05) creaturesState.api.update(now / 1000, dt);
    }

    if (starsState) {
        const active = nearCourtyard && (currentId === "courtyard" || courtyardDoorLook);
        const nextFade = active ? Math.min(1, starsState.fade + fadeStep) : Math.max(0, starsState.fade - fadeStep);
        applyFade(starsState, nextFade);
        if (active && nextFade > 0.05) starsState.api.update(dt);
    }

    if (beholderState) {
        const active = nearCourtyard && (currentId === "courtyard" ? isLookedAt(beholderState.focalWorld, 0.22, 3.2, 28) : courtyardDoorLook);
        const nextFade = active ? Math.min(1, beholderState.fade + fadeStep) : Math.max(0, beholderState.fade - fadeStep);
        applyFade(beholderState, nextFade);
        if (active && nextFade > 0.05) beholderState.api.update(dt, renderer.xr.getSession(), renderer, camera);
    }
}

// Unified interaction handler (desktop click, crosshair Space/A, and XR select).
function interactAlongRay(ray) {
    const wallDist = ray.intersectObjects(wallMeshes, false)[0]?.distance ?? Infinity;

    // 1. Current or adjacent active room selection.
    const currentZone = zoneAt(rig.position.x, rig.position.z, 0.45);
    const activeRoom = currentZone && roomStates.get(currentZone.id);
    if (activeRoom?.room?.select?.(ray)) return true;

    // 2. Courtyard interactive objects (blocked behind solid walls).
    if (beholderState?.fade > 0.1) {
        const hit = ray.intersectObjects(beholderState.api.targets, false)[0];
        if (hit && hit.distance < wallDist) {
            if (beholderState.api.select(ray)) return true;
        }
    }
    if (carvingState?.fade > 0.1) {
        const hit = ray.intersectObjects(carvingState.api.targets, false)[0];
        if (hit && hit.distance < wallDist) {
            carvingState.api.start();
            status.textContent = "Raymarcher · Firing rays at stone to carve the torus.";
            return true;
        }
    }

    if (fitState?.fade > 0.1) {
        const hit = ray.intersectObjects(fitState.api.targets, false)[0];
        if (hit && hit.distance < wallDist) {
            if (hit.object === fitState.api.targets[1]) {
                const kind = fitState.api.toggleTarget();
                fitTarget.value = kind;
                status.textContent = `Letter fitting · Switched reference shape to ${kind}.`;
            } else {
                fitState.api.start();
                status.textContent = "Letter fitting · Searching solid letter strokes to match the target.";
            }
            return true;
        }
    }

    if (starsState?.fade > 0.1 && starsState.api.select(ray)) return true;

    const mapPanels = galleryMaps.map(m => m.panel).filter(Boolean);
    const mapHit = ray.intersectObjects(mapPanels, false)[0];
    if (mapHit && mapHit.distance < wallDist) {
        const entry = mapHit.object.userData.galleryMap;
        visitMap(entry);
        return true;
    }

    return false;
}

function selectCenter() {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(), camera);
    interactAlongRay(ray);
}

function bindDesktop(renderer) {
    const surface = renderer.domElement;
    surface.tabIndex = 0;
    let pointer = null;
    surface.addEventListener("contextmenu", event => event.preventDefault());
    surface.addEventListener("pointerdown", event => {
        surface.focus();
        if (event.button === 2) rightMove = true;
        else rightMove = Boolean(event.buttons & 2);
        pointer = { id: event.pointerId, button: event.button, x: event.clientX, y: event.clientY, distance: 0 };
        surface.setPointerCapture(event.pointerId);
    });
    surface.addEventListener("pointermove", event => {
        if (pointer?.id !== event.pointerId) return;
        rightMove = Boolean(event.buttons & 2);
        pointer.distance += Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
        yaw += (rightMove ? -1 : 1) * (event.clientX - pointer.x) * 0.004;
        pitch = T.MathUtils.clamp(pitch + (event.clientY - pointer.y) * 0.004, -1.25, 1.25);
        pendingVrYaw = 0;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
    });
    surface.addEventListener("pointerup", event => {
        rightMove = Boolean(event.buttons & 2);
        if (pointer?.id !== event.pointerId || pointer.button !== 0 || pointer.distance > 5) return;
        const rect = surface.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
            1 - (event.clientY - rect.top) / rect.height * 2), camera);
        interactAlongRay(ray);
    });
    const clearPointer = () => {
        pointer = null;
        rightMove = false;
    };
    surface.addEventListener("lostpointercapture", clearPointer);
    surface.addEventListener("pointercancel", clearPointer);
    window.addEventListener("keydown", event => {
        if (event.code === "Escape") {
            event.preventDefault();
            if (!event.repeat) setMenu(!document.body.hasAttribute("data-menu-open"));
            return;
        }
        if (event.target === surface && event.code === "Space") {
            event.preventDefault();
            if (!event.repeat) selectCenter();
            return;
        }
        if (event.target instanceof HTMLSelectElement) return;
        const key = event.key.toLowerCase();
        if (event.altKey || event.metaKey || event.ctrlKey || !["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) return;
        keys.add(key);
        event.preventDefault();
    });
    window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
    window.addEventListener("blur", () => {
        keys.clear();
        rightMove = false;
    });
    links.forEach((link, index) => link.addEventListener("click", event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        visitExhibit(index);
    }));
}

function walk(dt, [strafe = 0, travel = 0, lookX = 0, lookY = 0] = []) {
    yaw -= lookX * dt * 2;
    pitch = T.MathUtils.clamp(pitch - lookY * dt * 2, -1.25, 1.25);
    const forward = Number(rightMove || keys.has("w") || keys.has("arrowup")) - Number(keys.has("s") || keys.has("arrowdown")) - travel;
    const right = Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft")) + strafe;
    if (forward || right || lookX || lookY) pendingVrYaw = 0;
    moveRig(dt * 3.4, forward, right, yaw);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
}

const up = new T.Vector3(0, 1, 0);
const VR_TURN_ANGLE = Math.PI / 4;
const TELEPORT_STEPS = 28;
const TELEPORT_DT = 0.085;
const TELEPORT_SPEED = 10.5;
const TELEPORT_GRAVITY = -9.8;
const TELEPORT_VALID_COLOR = 0x7ef7d4;
const TELEPORT_BLOCKED_COLOR = 0xff6b5b;
let turnReady = true;
let sessionHasStick = false;
let teleportTarget = null;
let teleportVisual = null;
let worldGrab = null;
const grabTmpVec = new T.Vector3();
const grabFwd = new T.Vector3();
const headOffset = new T.Vector3();
const vrInputs = [];

function controllerLocalYaw(controller) {
    grabFwd.set(0, 0, -1).applyQuaternion(controller.quaternion);
    if (Math.hypot(grabFwd.x, grabFwd.z) > 0.15) {
        return Math.atan2(-grabFwd.x, -grabFwd.z);
    }
    grabFwd.set(1, 0, 0).applyQuaternion(controller.quaternion);
    return Math.atan2(grabFwd.z, grabFwd.x);
}

function createTeleportVisual() {
    if (teleportVisual) return teleportVisual;
    const arcPositions = new Float32Array((TELEPORT_STEPS + 1) * 3);
    const arcGeom = new T.BufferGeometry();
    const posAttr = new T.BufferAttribute(arcPositions, 3);
    posAttr.setUsage(T.DynamicDrawUsage);
    arcGeom.setAttribute("position", posAttr);
    const arcMat = new T.LineBasicMaterial({ color: TELEPORT_VALID_COLOR, transparent: true, opacity: 0.92, depthWrite: false });
    const arcLine = new T.Line(arcGeom, arcMat);
    arcLine.frustumCulled = false;

    const ringMat = new T.MeshBasicMaterial({ color: TELEPORT_VALID_COLOR, side: T.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
    const fillMat = new T.MeshBasicMaterial({ color: TELEPORT_VALID_COLOR, side: T.DoubleSide, transparent: true, opacity: 0.24, depthWrite: false });
    const outerRing = new T.Mesh(new T.RingGeometry(0.30, 0.39, 36).rotateX(-Math.PI / 2), ringMat);
    const innerRing = new T.Mesh(
        new T.RingGeometry(0.08, 0.13, 24).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false })
    );
    const fillDisc = new T.Mesh(new T.CircleGeometry(0.29, 36).rotateX(-Math.PI / 2), fillMat);
    const reticle = new T.Group();
    reticle.add(fillDisc, outerRing, innerRing);

    const group = new T.Group();
    group.visible = false;
    group.renderOrder = 2;
    group.add(arcLine, reticle);
    scene.add(group);

    teleportVisual = {
        group,
        hide() { group.visible = false; },
        update(points, count, result, now) {
            for (let i = 0; i < count; i++) {
                arcPositions[i * 3] = points[i].x;
                arcPositions[i * 3 + 1] = points[i].y;
                arcPositions[i * 3 + 2] = points[i].z;
            }
            posAttr.needsUpdate = true;
            arcGeom.setDrawRange(0, count);
            const color = result.valid ? TELEPORT_VALID_COLOR : TELEPORT_BLOCKED_COLOR;
            arcMat.color.setHex(color);
            ringMat.color.setHex(color);
            fillMat.color.setHex(color);
            fillDisc.visible = result.valid;
            innerRing.visible = result.valid;
            reticle.position.set(result.point.x, result.point.y, result.point.z).addScaledVector(result.normal, 0.025);
            reticle.quaternion.setFromUnitVectors(up, result.normal);
            reticle.scale.setScalar(result.valid ? 1 + 0.06 * Math.sin(now * 0.008) : 0.72);
            group.visible = true;
        },
    };
    return teleportVisual;
}

const arcPoints = Array.from({ length: TELEPORT_STEPS + 1 }, () => new T.Vector3());
const arcOrigin = new T.Vector3();
const arcDir = new T.Vector3();
const arcQuat = new T.Quaternion();
const segVec = new T.Vector3();
const segNormal = new T.Vector3();
const segRay = new T.Raycaster();

function hitWorldNormal(hit) {
    if (!hit?.face?.normal) return segNormal.copy(up);
    return segNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
}

function traceTeleportArc(controller) {
    controller.getWorldPosition(arcOrigin);
    arcDir.set(0, 0, -1).applyQuaternion(controller.getWorldQuaternion(arcQuat)).normalize();
    arcPoints[0].copy(arcOrigin);
    let count = 1;

    for (let i = 1; i <= TELEPORT_STEPS; i++) {
        const t = i * TELEPORT_DT;
        const curr = arcPoints[i];
        curr.copy(arcOrigin).addScaledVector(arcDir, TELEPORT_SPEED * t);
        curr.y += 0.5 * TELEPORT_GRAVITY * t * t;

        const prev = arcPoints[i - 1];
        segVec.copy(curr).sub(prev);
        const segLen = segVec.length();
        if (segLen <= 1e-5) continue;

        segRay.ray.origin.copy(prev);
        segRay.ray.direction.copy(segVec).divideScalar(segLen);
        segRay.near = 0;
        segRay.far = segLen;

        const wallHit = raycastFirst(segRay, wallMeshes);
        const floorHit = raycastFirst(segRay, floorMeshes);
        if (wallHit && (!floorHit || wallHit.distance <= floorHit.distance)) {
            curr.copy(wallHit.point);
            count = i + 1;
            return { points: arcPoints, count, valid: false, point: curr, normal: hitWorldNormal(wallHit) };
        }
        if (floorHit) {
            curr.copy(floorHit.point);
            count = i + 1;
            const valid = canStandWorld(floorHit.point.x, floorHit.point.z);
            const normal = hitWorldNormal(floorHit);
            return {
                points: arcPoints,
                count,
                valid: valid && normal.y > 0.5,
                x: floorHit.point.x,
                y: heightAt(floorHit.point.x, floorHit.point.z),
                z: floorHit.point.z,
                point: curr,
                normal: normal.y > 0.5 ? up : normal,
            };
        }
        count = i + 1;
        if (curr.y < -3) break;
    }

    const last = arcPoints[count - 1];
    return { points: arcPoints, count, valid: false, point: last, normal: up };
}

function raycastFirst(ray, objects) {
    return ray.intersectObjects(objects, false)[0] ?? null;
}

function resolveStickInput(stick, stickIndex) {
    const bySource = vrInputs.find(inp => inp.source === stick.source && inp.ray.visible);
    if (bySource) return bySource;
    if (stick.handedness) {
        const byHand = vrInputs.find(inp => inp.handedness === stick.handedness && inp.ray.visible);
        if (byHand) return byHand;
    }
    if (vrInputs[stickIndex]?.ray.visible) return vrInputs[stickIndex];
    return vrInputs.find(inp => inp.ray.visible) ?? null;
}

function applyTeleportTarget(target) {
    if (!target?.valid) return false;
    rig.position.set(target.x - headOffset.x, target.y, target.z - headOffset.z);
    rig.updateMatrixWorld(true);
    return true;
}

function walkVr(renderer, frame) {
    const pose = frame?.getViewerPose(renderer.xr.getReferenceSpace());
    if (!pose) {
        teleportVisual?.hide();
        teleportTarget = null;
        return;
    }

    if (worldGrab) {
        const ctrl = worldGrab.controller;
        if (!ctrl.visible) {
            worldGrab = null;
        } else {
            const curLocalYaw = controllerLocalYaw(ctrl);
            let stepYaw = curLocalYaw - worldGrab.lastLocalYaw;
            stepYaw = ((stepYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
            worldGrab.accumYaw += stepYaw;
            worldGrab.lastLocalYaw = curLocalYaw;
            rig.rotation.y = worldGrab.startRigYaw - worldGrab.accumYaw;
            rig.updateMatrixWorld(true);
            ctrl.getWorldPosition(grabTmpVec);
            rig.position.add(worldGrab.anchorWorld).sub(grabTmpVec);
            rig.updateMatrixWorld(true);
        }
    }

    headOffset.copy(pose.transform.position).setY(0).applyAxisAngle(up, rig.rotation.y);
    const sticks = vrSticks(frame.session.inputSources);
    sessionHasStick = sticks.length > 0;

    if (!sticks.some(s => Math.abs(s.x) >= 0.3)) turnReady = true;
    const lateralSticks = sticks.filter(s => Math.abs(s.x) >= 0.65 && Math.abs(s.x) > Math.abs(s.y) * 1.15);
    const turnStick = lateralSticks.find(s => s.handedness === "right") ?? lateralSticks[0];
    if (turnReady && turnStick) {
        turnReady = false;
        const delta = -Math.sign(turnStick.x) * VR_TURN_ANGLE;
        rig.position.add(headOffset).sub(headOffset.clone().applyAxisAngle(up, delta));
        rig.rotation.y += delta;
        rig.updateMatrixWorld(true);
        headOffset.applyAxisAngle(up, delta);
    }

    let aimStick = null;
    let aimIndex = -1;
    sticks.forEach((s, index) => {
        const wasAiming = teleportTarget?.source === s.source;
        const active = wasAiming ? s.y <= -0.25 : (s.y <= -0.45 && -s.y >= Math.abs(s.x) * 0.8);
        if (active && (!aimStick || s.y < aimStick.y)) {
            aimStick = s;
            aimIndex = index;
        }
    });

    const aimInput = aimStick ? resolveStickInput(aimStick, aimIndex) : null;
    if (aimInput?.ray?.visible) {
        const trace = traceTeleportArc(aimInput.ray);
        teleportTarget = { input: aimInput, source: aimStick.source, ...trace };
        createTeleportVisual().update(trace.points, trace.count, trace, performance.now());
    } else {
        teleportVisual?.hide();
        teleportTarget = null;
    }
}

async function bindVR(renderer, inputs) {
    if (!navigator.xr || !await navigator.xr.isSessionSupported("immersive-vr")) return;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    vrInputs.length = 0;
    for (let i = 0; i < 2; i++) {
        const input = attachVrInput(renderer.xr, rig, i);
        input.source = null;
        input.handedness = "";
        inputs.push(input);
        vrInputs.push(input);
        const controller = input.ray;
        controller.addEventListener("connected", event => {
            input.source = event.data;
            input.handedness = event.data?.handedness || "";
        });
        controller.addEventListener("disconnected", () => {
            if (worldGrab?.input === input) worldGrab = null;
            if (teleportTarget?.input === input) {
                teleportVisual?.hide();
                teleportTarget = null;
            }
            input.source = null;
            input.handedness = "";
        });
        controller.addEventListener("squeezestart", () => {
            if (!controller.visible) return;
            rig.updateMatrixWorld(true);
            const startLocalYaw = controllerLocalYaw(controller);
            worldGrab = {
                input,
                controller,
                anchorWorld: controller.getWorldPosition(new T.Vector3()),
                lastLocalYaw: startLocalYaw,
                accumYaw: 0,
                startRigYaw: rig.rotation.y,
            };
        });
        controller.addEventListener("squeezeend", () => {
            if (worldGrab?.input === input) worldGrab = null;
        });
        controller.addEventListener("selectstart", () => {
            if (!controller.visible) {
                controller.userData.selectOutcome = "ignore";
                return;
            }
            if (teleportTarget?.input === input) {
                applyTeleportTarget(teleportTarget);
                controller.userData.selectOutcome = "teleported";
                return;
            }
            controller.userData.selectOutcome = "interact";
        });
        controller.addEventListener("select", () => {
            const outcome = controller.userData.selectOutcome;
            controller.userData.selectOutcome = undefined;
            if (outcome === "ignore" || outcome === "teleported") return;
            if (!controller.visible) return;
            if (outcome === undefined && teleportTarget?.input === input) {
                applyTeleportTarget(teleportTarget);
                return;
            }
            const ray = new T.Raycaster(controller.getWorldPosition(new T.Vector3()),
                new T.Vector3(0, 0, -1).applyQuaternion(controller.getWorldQuaternion(new T.Quaternion())));
            if (interactAlongRay(ray)) return;

            if (!sessionHasStick) {
                const wallHit = raycastFirst(ray, wallMeshes);
                const wallDist = wallHit?.distance ?? Infinity;
                const floorHit = raycastFirst(ray, floorMeshes);
                if (floorHit && floorHit.distance < wallDist && ray.ray.direction.y < -0.02 &&
                    canStandWorld(floorHit.point.x, floorHit.point.z)) {
                    rig.position.set(floorHit.point.x - headOffset.x, heightAt(floorHit.point.x, floorHit.point.z), floorHit.point.z - headOffset.z);
                    rig.updateMatrixWorld(true);
                }
            }
        });
    }
    vr.hidden = false;
    vr.addEventListener("click", async () => {
        setMenu(false);
        vr.disabled = true;
        try {
            const session = await navigator.xr.requestSession("immersive-vr", vrSessionOptions);
            turnReady = true;
            sessionHasStick = false;
            teleportTarget = null;
            teleportVisual?.hide();
            rig.rotation.y = pendingVrYaw;
            session.addEventListener("end", () => {
                worldGrab = null;
                teleportVisual?.hide();
                teleportTarget = null;
                turnReady = true;
                rig.rotation.y = 0;
                pendingVrYaw = 0;
                vr.disabled = false;
                vr.hidden = false;
            }, { once: true });
            await renderer.xr.setSession(session);
            vr.hidden = true;
        } catch (error) {
            vr.disabled = false;
            vr.hidden = false;
            status.textContent = `VR could not start: ${error.message}`;
        }
    });
}

function start() {
    const renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    viewport.append(renderer.domElement);
    function resize() {
        camera.aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
        camera.updateProjectionMatrix();
        renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    }
    resize();
    window.addEventListener("resize", resize);

    buildCourtyard();
    galleryMaps.forEach(entry => loadMap(entry).catch(() => {}));

    for (const [index, link] of links.entries()) {
        destination.add(new Option(link.textContent, "exhibit:" + index));
    }
    for (const st of roomStates.values()) {
        destination.add(new Option(st.spec.menuLabel ?? st.zone.name, st.spec.buttonId));
        st.button?.addEventListener("click", () => goToZone(st.zone.id));
    }
    destination.add(new Option("Stars & Ships · 3D Orbit", "./orbit.html"));
    destination.add(new Option("Quell · water puzzles", "../../projects/games/quell/index.html"));
    destination.add(new Option("Glassworks · VR glass puzzle", "../../projects/games/glassworks/index.html"));
    destination.add(new Option("Asteroid Farmer · 2D", "../../projects/games/asteroid-farmer/index.html"));
    destination.add(new Option("Accumulative Station · 2D", "../../projects/games/accumulative-station/index.html"));
    destination.add(new Option("Games Aquarium · 2D", "../../projects/games/games-aquarium/index.html"));
    destination.add(new Option("L-World · original editor", "./lworld-room.html"));

    document.querySelector("#visit").addEventListener("click", () => {
        setMenu(false);
        const byRoom = [...roomStates.values()].find(st => st.spec.buttonId === destination.value);
        if (byRoom) goToZone(byRoom.zone.id);
        else if (destination.value.startsWith("exhibit:")) visitExhibit(Number(destination.value.split(":")[1]));
        else location.href = destination.value;
    });

    const requestedRoom = new URLSearchParams(location.search).get("room");
    const resolvedRoom = ROOM_ALIASES[requestedRoom] ?? requestedRoom;
    const savedPose = !requestedRoom ? readSavedPose() : null;
    if (requestedRoom === "orbit") {
        visitExhibit(2);
        loadCarving();
        loadCreatures();
        loadLetterFit();
        loadBeholder();
    } else if (resolvedRoom && roomStates.has(resolvedRoom)) {
        goToZone(resolvedRoom);
    } else if (savedPose) {
        restoreSavedPose(savedPose);
    } else {
        loadCarving();
        loadCreatures();
        loadLetterFit();
        loadStarsExhibit();
        loadBeholder();
    }

    mapChoices.querySelectorAll("button").forEach(button =>
        button.addEventListener("click", () => visitMap(galleryMaps[Number(button.dataset.map)])));

    callCreatures.addEventListener("click", async () => {
        await loadCreatures();
        if (creaturesState) creaturesState.api.call(rig.position);
    });
    carveButton.addEventListener("click", async () => {
        await loadCarving();
        carvingState?.api.start();
    });
    fitButton.addEventListener("click", async () => {
        await loadLetterFit();
        fitState?.api.start();
    });
    fitTarget.addEventListener("change", async () => {
        await loadLetterFit();
        fitState?.api.setTarget(fitTarget.value);
    });

    bindDesktop(renderer);
    const inputs = [];
    bindVR(renderer, inputs).catch(() => { vr.hidden = true; });
    const pollGamepad = readGamepad();
    const useMenu = gamepadMenu("#menu-toggle, #vr, main button, main a[href], #destination");

    window.addEventListener("pagehide", () => persistPose(renderer));
    window.addEventListener("beforeunload", () => persistPose(renderer));
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") persistPose(renderer);
    });

    let previous = performance.now();
    renderer.setAnimationLoop((now, frame) => {
        const frameMs = Math.max(0, now - previous);
        const dt = Math.min(0.05, frameMs / 1000);
        previous = now;

        if (renderer.xr.isPresenting) {
            for (const input of inputs) input.update();
            walkVr(renderer, frame, dt);
        } else {
            const pad = pollGamepad();
            walk(dt, pad?.axes);
            if (pad) {
                if (pad.pressed[9]) setMenu(!document.body.hasAttribute("data-menu-open"));
                if (document.activeElement === renderer.domElement && pad.pressed[0]) selectCenter();
                else if (document.activeElement === destination && [0, 14, 15].some(idx => pad.pressed[idx])) {
                    if (pad.pressed[0]) document.querySelector("#visit").click();
                    else destination.selectedIndex = (destination.selectedIndex + (pad.pressed[14] ? -1 : 1) + destination.length) % destination.length;
                } else {
                    useMenu(pad);
                }
            }
        }

        updateViewVectors(renderer, frame);
        updateRoomsAndExhibits(now, frame, dt, frameMs, renderer);
        persistPose(renderer, now);
        renderer.render(scene, camera);
    });
}

try {
    start();
    window.__courtyard = {
        T,
        get rig() { return rig; },
        get camera() { return camera; },
        get scene() { return scene; },
        get beholderState() { return beholderState; },
        interactAlongRay
    };
} catch (error) {
    setMenu(true);
    document.querySelector("#destinations").hidden = true;
    document.querySelector("#exhibits").parentElement.hidden = false;
    for (const st of roomStates.values()) {
        if (st.button) st.button.hidden = true;
    }
    status.textContent = "3D is unavailable here. The exhibit links open the projects directly.";
    console.error(error);
}
