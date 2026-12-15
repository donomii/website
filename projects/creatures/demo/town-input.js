import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

export class TownInput {
    constructor(scene, camera, renderer, controls, ui) {
        Object.assign(this, { scene, camera, renderer, controls, ui });
        this.keys = new Set();
        this.pressed = new Set();
        this.rig = new THREE.Group();
        scene.add(this.rig);
        this.rig.add(camera);
        this.ray = new THREE.Raycaster();
        this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.point = new THREE.Vector3();
        this.marker = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.65, 32), new THREE.MeshBasicMaterial({ color: 0xffdf87, side: THREE.DoubleSide }));
        this.marker.rotation.x = -Math.PI / 2;
        this.marker.visible = false;
        scene.add(this.marker);
        this.controllers = [];
        this.savedCamera = null;
        this.keyDown = event => {
            if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
            else this.keys.add(event.code);
        };
        this.keyUp = event => this.keys.delete(event.code);
        window.addEventListener('keydown', this.keyDown);
        window.addEventListener('keyup', this.keyUp);
        window.addEventListener('blur', () => this.keys.clear());
        renderer.xr.enabled = true;
        const support = navigator.xr?.isSessionSupported('immersive-vr') ?? Promise.resolve(false);
        support.then(available => {
            if (available) {
                const vr = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking'] });
                vr.id = 'vr-entry';
                document.body.append(vr);
            } else document.getElementById('vr-status').textContent = 'Immersive VR is unavailable in this browser.';
        }).catch(error => { document.getElementById('vr-status').textContent = `VR check failed: ${error.message}`; });
        const factory = new XRControllerModelFactory();
        for (let index = 0; index < 2; index++) {
            const controller = renderer.xr.getController(index);
            controller.userData.turnReady = true;
            controller.addEventListener('connected', event => { controller.userData.source = event.data; });
            controller.addEventListener('disconnected', () => { controller.userData.source = null; });
            controller.addEventListener('selectstart', () => this.selectXR(controller));
            const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -15)]), new THREE.LineBasicMaterial({ color: 0xffdf87 }));
            controller.add(line);
            this.rig.add(controller);
            const grip = renderer.xr.getControllerGrip(index);
            grip.add(factory.createControllerModel(grip));
            this.rig.add(grip);
            this.controllers.push(controller);
        }
        renderer.xr.addEventListener('sessionstart', () => {
            this.savedCamera = { position: camera.position.clone(), quaternion: camera.quaternion.clone() };
            controls.setEnabled(false);
            this.rig.position.set(0, 0, 16);
            camera.position.set(0, 0, 0);
            camera.quaternion.identity();
        });
        renderer.xr.addEventListener('sessionend', () => {
            this.rig.position.set(0, 0, 0);
            this.rig.quaternion.identity();
            camera.position.copy(this.savedCamera.position);
            camera.quaternion.copy(this.savedCamera.quaternion);
            controls.setEnabled(true);
            this.marker.visible = false;
        });
    }

    pointXR(controller) {
        controller.updateWorldMatrix(true, false);
        this.ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
        this.ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
        return this.ray.ray.intersectPlane(this.plane, this.point);
    }

    selectXR(controller) {
        const point = this.pointXR(controller);
        if (controller.userData.teleport && point && Math.abs(point.x) < 60 && Math.abs(point.z) < 60) {
            const head = this.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
            this.rig.position.x += point.x - head.x;
            this.rig.position.z += point.z - head.z;
        } else this.ui.select(this.ui.view.pick(this.ray));
    }

    update(seconds) {
        const dt = Math.min(seconds, 0.1);
        if (this.renderer.xr.isPresenting) {
            this.marker.visible = false;
            for (const controller of this.controllers) {
                const axes = controller.userData.source?.gamepad?.axes ?? [];
                const x = axes.length > 2 ? axes[2] : axes[0] ?? 0;
                const y = axes.length > 3 ? axes[3] : axes[1] ?? 0;
                controller.userData.teleport = y < -0.5;
                if (Math.abs(x) > 0.65 && controller.userData.turnReady) {
                    const head = this.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
                    this.rig.position.sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), -Math.sign(x) * Math.PI / 2).add(head);
                    this.rig.rotation.y -= Math.sign(x) * Math.PI / 2;
                    controller.userData.turnReady = false;
                } else if (Math.abs(x) < 0.3) controller.userData.turnReady = true;
                else controller.userData.teleport = y < -0.5;
                const point = this.pointXR(controller);
                if (controller.userData.teleport && point && Math.abs(point.x) < 60 && Math.abs(point.z) < 60) {
                    this.marker.position.copy(point);
                    this.marker.position.y = 0.05;
                    this.marker.visible = true;
                } else continue;
            }
        } else {
            const gamepad = [...(navigator.getGamepads?.() ?? [])].find(pad => pad?.mapping === 'standard');
            const axis = value => Math.abs(value ?? 0) > 0.15 ? value : 0;
            const dx = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) + axis(gamepad?.axes[0]);
            const dz = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) + axis(gamepad?.axes[1]);
            const turn = Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ')) + axis(gamepad?.axes[2]);
            const zoom = Number(this.keys.has('Minus')) - Number(this.keys.has('Equal')) + axis(gamepad?.axes[3]);
            const movement = new THREE.Vector3(dx, 0, dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.controls.azimuthAngle);
            this.controls.target.addScaledVector(movement, dt * 12);
            this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -60, 60);
            this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -60, 60);
            this.controls.azimuthAngle -= turn * dt;
            this.controls.distance = THREE.MathUtils.clamp(this.controls.distance + zoom * dt * 18, 8, 120);
            this.controls.updateCamera();
            const select = this.keys.has('Enter') || Boolean(gamepad?.buttons[0]?.pressed);
            if (select && !this.pressed.has('select')) {
                const rect = this.renderer.domElement.getBoundingClientRect();
                this.ui.click({ clientX: rect.width / 2, clientY: rect.height / 2 });
                this.pressed.add('select');
            } else if (!select) this.pressed.delete('select');
            else return;
        }
    }

    dispose() {
        window.removeEventListener('keydown', this.keyDown);
        window.removeEventListener('keyup', this.keyUp);
    }
}

