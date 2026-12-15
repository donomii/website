import * as THREE from 'three';
import { RTSCameraControls } from './rts-camera-controls.js?v=20261212-4';
import { loadCreatureModels, CREATURE_MODEL_COUNT } from './creature-models.js?v=20261212-4';
import { loadScenery } from './scenery.js?v=20261212-4';
import { createTown, validateTown, SAVE_KEY, addResident, tick } from './town-state.js?v=20261212-4';
import { TownScene } from './town-scene.js?v=20261212-4';
import { TownInterface } from './town-interface.js?v=20261212-4';
import { ResidentAI } from './town-ai.js?v=20261212-4';
import { TownInput } from './town-input.js?v=20261212-4';

function start() {
    const saved = localStorage.getItem(SAVE_KEY);
    const town = saved === null ? createTown() : validateTown(JSON.parse(saved));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb9d4d3);
    scene.fog = new THREE.Fog(0xb9d4d3, 85, 190);
    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 250);
    camera.position.set(30, 39, 42);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('canvas-container').append(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xfff2da, 0x617851, 2.4));
    const sun = new THREE.DirectionalLight(0xffe5bd, 3);
    sun.position.set(-25, 50, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 130 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshStandardMaterial({ color: 0x91a975, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const square = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshStandardMaterial({ color: 0xb9bf92, roughness: 1 }));
    square.rotation.x = -Math.PI / 2;
    square.position.y = 0.015;
    square.receiveShadow = true;
    scene.add(square);
    const grid = new THREE.GridHelper(44, 11, 0x879b71, 0xa3af86);
    grid.position.set(0, 0.025, 0);
    scene.add(grid);
    const controls = new RTSCameraControls(camera, renderer.domElement, { mapLimit: 60, minDistance: 8 });
    const view = new TownScene(scene, town);
    let ui;
    const save = () => {
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(validateTown(town))); }
        catch (error) { ui.message(`Town could not be saved: ${error.message}`); }
    };
    ui = new TownInterface(town, view, camera, renderer.domElement, controls, save);
    const ai = new ResidentAI(town, message => { document.getElementById('ai-status').textContent = message; });
    const input = new TownInput(scene, camera, renderer, controls, ui);
    const game = { town, view, camera, renderer, controls, ui, ai, input, models: null, scenery: null, save };
    window.creatureTown = game;
    const aiMode = document.getElementById('ai-mode');
    const savedMode = localStorage.getItem('creature-town-ai') ?? 'auto';
    if (['auto', 'browser', 'local', 'off'].includes(savedMode)) { aiMode.value = savedMode; ai.check(savedMode); }
    else { ai.stop(); document.getElementById('ai-status').textContent = 'Saved AI setting is invalid. Choose a Resident AI option to replace it.'; }
    aiMode.addEventListener('change', () => {
        localStorage.setItem('creature-town-ai', aiMode.value);
        ai.check(aiMode.value);
    });
    loadCreatureModels({
        onModelLoaded(model) {
            const resident = addResident(town, model.definition.id, model.definition.label);
            view.addActor(resident, model);
            ui.registerResident(resident);
        },
        onProgress(progress) {
            document.getElementById('model-status').textContent = `Residents: ${progress.loaded}/${CREATURE_MODEL_COUNT} arrived; ${progress.failed} failed.`;
        }
    }).then(result => {
        game.models = result;
        save();
        if (result.failed) ui.message(`${result.failed} residents could not load. Open Help for details; successfully loaded residents are playing.`);
        else ui.message(`All ${result.loaded} residents have arrived. Click someone to read their thoughts.`);
    }).catch(error => ui.message(`Resident loading failed: ${error.message}`));
    loadScenery(scene, { onProgress(progress) {
        document.getElementById('scenery-status').textContent = `Scenery: ${progress.loaded}/${progress.total} models; ${progress.failed} failed.`;
    } }).then(result => { game.scenery = result; }).catch(error => ui.message(`Scenery loading failed: ${error.message}`));
    let previous = performance.now(), lastUI = 0, lastSave = 0;
    renderer.setAnimationLoop(now => {
        const seconds = Math.max(0, (now - previous) / 1000);
        previous = now;
        if (!ui.paused) {
            tick(town, seconds, view.activeIds);
            ai.update(now / 1000, ui.selection?.residentId, view.activeIds);
        } else ui.paused = true;
        input.update(seconds);
        view.update(town.time);
        if (now - lastUI > 250) { ui.update(); lastUI = now; }
        else lastUI = lastUI;
        if (now - lastSave > 5000) { save(); lastSave = now; }
        else lastSave = lastSave;
        renderer.render(scene, camera);
    });
    window.addEventListener('resize', () => {
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(innerWidth, innerHeight);
    });
    window.addEventListener('pagehide', () => { save(); ai.stop(); renderer.setAnimationLoop(null); input.dispose(); });
}

try { start(); }
catch (error) {
    document.getElementById('town-message').textContent = `Town could not start: ${error.message}. Existing save has been kept.`;
    console.error(error);
}

